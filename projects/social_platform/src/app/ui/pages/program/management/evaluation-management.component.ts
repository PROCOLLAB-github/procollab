/** @format */
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  signal,
  viewChild,
} from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute, RouterLink } from "@angular/router";
import { map } from "rxjs";
import { ProgramDetailMainUIInfoService } from "@api/program/facades/detail/ui/program-detail-main-ui-info.service";
import { ButtonDirective, DialogHeaderComponent, StateComponent } from "@uilib";
import { ModalComponent } from "@ui/primitives/modal/modal.component";
import { ManagementCriteriaComponent } from "./criteria/criteria.component";
import { ManagementResultsComponent } from "./results/results.component";
import { ManagementExpertsComponent } from "./experts/experts.component";
import { ProgramManagementHeaderComponent } from "./management-header.component";

const SECTIONS = [
  { key: "criteria", label: "Критерии" },
  { key: "experts", label: "Эксперты" },
  { key: "allocation", label: "Назначения" },
  { key: "results", label: "Результаты" },
] as const;

@Component({
  selector: "app-evaluation-management",
  imports: [
    RouterLink,
    ButtonDirective,
    DialogHeaderComponent,
    StateComponent,
    ModalComponent,
    ProgramManagementHeaderComponent,
    ManagementCriteriaComponent,
    ManagementExpertsComponent,
    ManagementResultsComponent,
  ],
  templateUrl: "./evaluation-management.component.html",
  styleUrl: "./evaluation-management.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EvaluationManagementComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly currentProgram = inject(ProgramDetailMainUIInfoService).program;
  private readonly routeProgramId = toSignal(
    this.route.parent!.paramMap.pipe(map(params => Number(params.get("programId")))),
  );
  private readonly criteria = viewChild(ManagementCriteriaComponent);
  private readonly assignmentsHost = viewChild("assignments", { read: ElementRef<HTMLElement> });
  private readonly tab = toSignal(this.route.queryParamMap.pipe(map(params => params.get("tab"))));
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
  protected readonly sections = SECTIONS;
  protected readonly section = computed(
    () => SECTIONS.find(section => section.key === this.tab())?.key ?? "criteria",
  );
  protected readonly expertsBusy = signal(false);
  protected readonly discardOpen = signal(false);

  constructor() {
    inject(DestroyRef).onDestroy(() => this.resolveDiscard(false));
    effect(onCleanup => {
      const wrapper = this.assignmentsHost()?.nativeElement;
      if (!wrapper || this.section() !== "allocation") return;
      const scrollToAssignments = () => {
        const select = wrapper.querySelector("#evaluation-assignment-project");
        select?.scrollIntoView?.({ block: "nearest" });
        return !!select;
      };
      if (scrollToAssignments()) return;

      const observer = new MutationObserver(() => {
        if (scrollToAssignments()) observer.disconnect();
      });
      observer.observe(wrapper, { childList: true, subtree: true });
      onCleanup(() => observer.disconnect());
    });
  }

  protected readonly confirmDiscard = (): Promise<boolean> => {
    if (this.discardPending) return this.discardPending;
    this.discardOpen.set(true);
    this.discardPending = new Promise(resolve => (this.finishDiscard = resolve));
    return this.discardPending;
  };

  protected resolveDiscard(allow: boolean): void {
    this.discardOpen.set(false);
    this.finishDiscard?.(allow);
    this.finishDiscard = undefined;
    this.discardPending = null;
  }

  canLeave(): boolean | Promise<boolean> {
    const criteria = this.criteria();
    if (this.expertsBusy() || criteria?.loading() || criteria?.saving()) return false;
    return !criteria?.dirty() || this.confirmDiscard();
  }
}
