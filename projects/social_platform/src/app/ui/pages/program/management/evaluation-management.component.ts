/** @format */
import {
  afterNextRender,
  ElementRef,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  HostListener,
  inject,
  signal,
  viewChild,
} from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { map } from "rxjs";
import { AppRoutes } from "@api/paths/app-routes";
import { programManagementStatus } from "@utils/program-deadlines";
import { ProgramDetailMainUIInfoService } from "@api/program/facades/detail/ui/program-detail-main-ui-info.service";
import { AlertDirective, ButtonDirective, DialogHeaderComponent } from "@uilib";
import { GetProgramUseCase } from "@api/program/use-cases/get-program.use-case";
import { ModalComponent } from "@ui/primitives/modal/modal.component";
import { ManagementCriteriaComponent } from "./criteria/criteria.component";
import { ManagementResultsComponent } from "./results/results.component";
import { SolutionExpertsComponent } from "./experts/solution-experts.component";
import { ManagementExpertsComponent } from "./experts/experts.component";
import { ProgramManagementHeaderComponent } from "./management-header.component";
import { EVALUATION_SECTIONS } from "./evaluation-sections";

@Component({
  selector: "app-evaluation-management",
  imports: [
    RouterLink,
    ButtonDirective,
    DialogHeaderComponent,
    AlertDirective,
    ModalComponent,
    ProgramManagementHeaderComponent,
    ManagementCriteriaComponent,
    ManagementExpertsComponent,
    SolutionExpertsComponent,
    ManagementResultsComponent,
  ],
  templateUrl: "./evaluation-management.component.html",
  styleUrl: "./evaluation-management.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EvaluationManagementComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly getProgram = inject(GetProgramUseCase);
  protected readonly currentProgram = inject(ProgramDetailMainUIInfoService).program;
  private readonly routeProgramId = toSignal(
    this.route.paramMap.pipe(map(params => Number(params.get("programId")))),
  );
  private readonly criteria = viewChild(ManagementCriteriaComponent);
  private readonly routeSection = toSignal(
    this.route.data.pipe(map(data => data["evaluationSection"])),
  );
  private readonly queryParams = toSignal(this.route.queryParamMap, { requireSync: true });
  protected readonly allocationExpertId = computed(() => this.selectionId("expert"));
  protected readonly allocationProjectLinkId = computed(() => this.selectionId("project"));

  private selectionId(param: string): number | null {
    const id = Number(this.queryParams().get(param));
    return Number.isSafeInteger(id) && id > 0 ? id : null;
  }
  protected readonly paths = AppRoutes;
  private discardPending: Promise<boolean> | null = null;
  private finishDiscard?: (allow: boolean) => void;

  protected readonly program = computed(() => {
    const program = this.currentProgram();
    return program?.isUserManager && program.id === this.routeProgramId() ? program : null;
  });
  protected readonly accessError = computed(() => {
    const program = this.currentProgram();
    return (
      !!program && (!program.id || (program.id === this.routeProgramId() && !program.isUserManager))
    );
  });
  protected readonly programStatus = computed(() => {
    const program = this.program();
    return !program || program.draft
      ? ""
      : programManagementStatus(program.datetimeRegistrationEnds, program.datetimeFinished);
  });
  protected readonly sections = EVALUATION_SECTIONS;
  protected readonly section = computed(
    () =>
      EVALUATION_SECTIONS.find(section => section.key === this.routeSection())?.key ?? "criteria",
  );
  protected readonly expertsBusy = signal(false);
  protected readonly projectExpertsDirty = signal(false);
  protected readonly solutionExpertStatus = signal({ dirty: false, busy: false });
  protected readonly discardOpen = signal(false);

  private readonly layout = viewChild.required<ElementRef<HTMLElement>>("layout");
  protected readonly floatingPosition = signal<{
    center: number;
    width: number;
    rosterWidth: number;
  } | null>(null);

  constructor() {
    const destroyRef = inject(DestroyRef);
    destroyRef.onDestroy(() => this.resolveDiscard(false));
    afterNextRender(() => {
      const layout = this.layout().nativeElement;
      const update = () => {
        const { left, width } = layout.getBoundingClientRect();
        if (width > 0) {
          this.floatingPosition.set({
            center: left + width / 2,
            width: Math.min(704, width, window.innerWidth - 32),
            rosterWidth: Math.min(848, width, window.innerWidth - 32),
          });
        }
      };
      const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
      observer?.observe(layout);
      window.addEventListener("resize", update);
      update();
      destroyRef.onDestroy(() => {
        observer?.disconnect();
        window.removeEventListener("resize", update);
      });
    });
  }

  protected readonly confirmDiscard = (): Promise<boolean> => {
    if (this.discardPending) return this.discardPending;
    this.discardOpen.set(true);
    this.discardPending = new Promise(resolve => (this.finishDiscard = resolve));
    return this.discardPending;
  };

  protected retryAccess(): void {
    const id = this.routeProgramId();
    if (!id || !Number.isSafeInteger(id) || id < 1) return;
    this.getProgram.invalidate(id);
    void this.router.navigateByUrl(this.router.url, {
      onSameUrlNavigation: "reload",
      replaceUrl: true,
    });
  }

  protected openSolutionExperts(programId: number): void {
    void this.router.navigateByUrl(AppRoutes.program.management(programId, "experts"));
  }

  protected updateAllocationExpert(filter: string): void {
    const current = this.allocationExpertId();
    if (this.section() !== "allocation" || current === null) return;
    const expert = filter.startsWith("expert:") ? Number(filter.slice(7)) : null;
    if (expert === current) return;
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { expert },
      queryParamsHandling: "merge",
      preserveFragment: true,
      replaceUrl: true,
    });
  }

  protected resolveDiscard(allow: boolean): void {
    this.discardOpen.set(false);
    this.finishDiscard?.(allow);
    this.finishDiscard = undefined;
    this.discardPending = null;
  }

  private editState(): "busy" | "dirty" | "clean" {
    const criteria = this.criteria();
    const isExpertSection = this.section() === "experts" || this.section() === "allocation";
    const solutionMode = this.program()?.solutionStorageMode === "solution";
    const solutionExperts = isExpertSection && solutionMode ? this.solutionExpertStatus() : null;
    const projectDirty = isExpertSection && !solutionMode && this.projectExpertsDirty();
    if (this.expertsBusy() || solutionExperts?.busy || criteria?.saving()) return "busy";
    return criteria?.dirty() || solutionExperts?.dirty || projectDirty ? "dirty" : "clean";
  }

  @HostListener("window:beforeunload", ["$event"])
  beforeUnload(event: BeforeUnloadEvent): void {
    if (this.editState() !== "clean") event.preventDefault();
  }

  canLeave(): boolean | Promise<boolean> {
    const state = this.editState();
    if (state === "busy" || this.criteria()?.loading()) return false;
    return state === "clean" || this.confirmDiscard();
  }
}
