/** @format */
import { HttpErrorResponse } from "@angular/common/http";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from "@angular/core";
import { takeUntilDestroyed, toSignal } from "@angular/core/rxjs-interop";
import { FormControl, ReactiveFormsModule, Validators } from "@angular/forms";
import { Observable, finalize } from "rxjs";
import { EvaluationUseCase } from "@api/program/use-cases/evaluation.use-case";
import {
  DistributionProject,
  ExpertRow,
  ExpertWorkspace,
  ProjectExpertsWrite,
} from "@domain/program/evaluation-workspace.model";
import { evaluationError } from "@utils/evaluation-workspace";
import { RouterLink } from "@angular/router";
import { AppRoutes } from "@api/paths/app-routes";
import { presentationHref } from "@utils/program-case-analytics";
import { ExpertAllocationComponent } from "./expert-allocation.component";
import { ModalComponent } from "@ui/primitives/modal/modal.component";
import {
  AlertDirective,
  AvatarComponent,
  ButtonDirective,
  ChoiceDirective,
  DialogHeaderComponent,
  FieldDirective,
  IconComponent,
  SectionHeaderComponent,
  StateComponent,
} from "@uilib";

@Component({
  selector: "app-management-experts",
  imports: [
    ReactiveFormsModule,
    RouterLink,
    AlertDirective,
    AvatarComponent,
    ButtonDirective,
    ChoiceDirective,
    DialogHeaderComponent,
    FieldDirective,
    IconComponent,
    ModalComponent,
    ExpertAllocationComponent,
    SectionHeaderComponent,
    StateComponent,
  ],
  templateUrl: "./experts.component.html",
  styleUrl: "./experts.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ManagementExpertsComponent {
  readonly programId = input.required<number>();
  readonly tab = input<"experts" | "distribution">("experts");
  readonly allocationExpertId = input<number | null>(null);
  readonly busyChange = output<boolean>();
  private readonly api = inject(EvaluationUseCase);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly allocationOpen = signal(false);
  protected readonly workspace = signal<ExpertWorkspace | null>(null);
  protected readonly loading = signal(false);
  protected readonly busy = signal(false);
  protected readonly stale = signal(false);
  protected readonly error = signal("");
  protected readonly success = signal("");
  protected readonly email = new FormControl("", {
    nonNullable: true,
    validators: [Validators.required, Validators.email],
  });
  protected readonly paths = AppRoutes;
  protected readonly href = presentationHref;
  protected readonly search = new FormControl("", { nonNullable: true });
  private readonly query = toSignal(this.search.valueChanges, { initialValue: "" });
  protected readonly status = signal("all");
  protected readonly caseScope = signal("all");
  protected readonly missingOnly = signal(false);
  protected readonly expertFilter = signal<number | null>(null);
  protected readonly modal = signal<"invite" | "assign" | "filters" | "revoke" | null>(null);
  protected readonly revokedExpert = signal<ExpertRow | null>(null);
  protected readonly confirmingReplace = signal(false);
  protected readonly modalError = signal("");
  protected readonly pageSize = 20;
  protected readonly page = signal(0);
  protected readonly visibleExperts = computed(() => {
    const query = this.query().trim().toLocaleLowerCase("ru");
    return (this.workspace()?.experts ?? []).filter(
      expert =>
        (this.status() === "all" || expert.status === this.status()) &&
        (expert.name ?? "").concat(" ", expert.email).toLocaleLowerCase("ru").includes(query),
    );
  });
  protected readonly distributionCases = computed(() => [
    ...new Set((this.workspace()?.projects ?? []).map(project => project.caseName)),
  ]);
  protected readonly attentionCount = computed(
    () => (this.workspace()?.projects ?? []).filter(project => this.needsExperts(project)).length,
  );
  protected readonly visibleProjects = computed(() => {
    const query = this.query().trim().toLocaleLowerCase("ru");
    return (this.workspace()?.projects ?? []).filter(
      project =>
        project.name.toLocaleLowerCase("ru").includes(query) &&
        (this.caseScope() === "all" || this.caseScope() === this.caseKey(project.caseName)) &&
        (!this.missingOnly() || this.needsExperts(project)) &&
        (!this.expertFilter() ||
          project.experts.some(expert => expert.expertId === this.expertFilter())),
    );
  });
  protected readonly rowCount = computed(() =>
    this.tab() === "experts" ? this.visibleExperts().length : this.visibleProjects().length,
  );
  protected readonly currentPage = computed(() =>
    Math.min(this.page(), Math.max(0, Math.ceil(this.rowCount() / this.pageSize) - 1)),
  );
  protected readonly casesLabel = (expert: ExpertRow): string =>
    expert.allCases === false
      ? expert.caseNames?.map(name => name ?? "Без кейса").join(", ") || "—"
      : "Все кейсы";
  protected readonly initials = (expert: ExpertRow): string =>
    (expert.name || expert.email)
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map(part => part[0])
      .join("");
  protected readonly caseKey = (name: string | null) => JSON.stringify(name);
  protected readonly completed = (project: DistributionProject) =>
    project.experts.filter(expert => expert.completed).length;
  private needsExperts(project: DistributionProject): boolean {
    return project.experts.length < (this.workspace()?.requiredEvaluators ?? 0);
  }
  protected pageRows<T>(rows: T[]): T[] {
    const offset = this.currentPage() * this.pageSize;
    return rows.slice(offset, offset + this.pageSize);
  }
  protected readonly selectedProjectId = signal<number | null>(null);
  protected readonly expertIds = signal<ReadonlySet<number>>(new Set());
  protected readonly selectedProject = computed(() =>
    this.workspace()?.projects?.find(p => p.id === this.selectedProjectId()),
  );
  protected readonly eligibleExperts = computed(
    () =>
      this.workspace()?.experts.filter(
        (e): e is ExpertRow & { id: number } => e.status === "joined" && typeof e.id === "number",
      ) ?? [],
  );
  protected readonly addIds = computed(() => {
    const current = new Set(this.selectedProject()?.experts.map(e => e.expertId));
    return [...this.expertIds()].filter(id => !current.has(id));
  });
  protected readonly historicalExperts = computed(() => {
    const roster = new Set(this.eligibleExperts().map(e => e.id));
    return this.selectedProject()?.experts.filter(e => !roster.has(e.expertId)) ?? [];
  });
  protected readonly changed = computed(
    () =>
      this.addIds().length > 0 ||
      (this.selectedProject()?.experts.some(e => !this.expertIds().has(e.expertId)) ?? false),
  );
  protected readonly statusLabels: Record<ExpertRow["status"], string> = {
    joined: "Подключён",
    pending: "Ожидает принятия",
    expired: "Срок приглашения истёк",
    revoked: "Приглашение отозвано",
  };
  private sequence = 0;

  constructor() {
    effect(() => {
      const id = this.programId();
      untracked(() => this.reload(id));
    });
    effect(() => {
      const id = this.allocationExpertId();
      untracked(() => this.expertFilter.set(id));
    });
    effect(() => {
      this.query();
      this.status();
      this.caseScope();
      this.missingOnly();
      this.expertFilter();
      untracked(() => this.page.set(0));
    });
    effect(() => this.busyChange.emit(this.busy()));
  }

  protected reload(id = this.programId()): void {
    const sequence = ++this.sequence;
    this.error.set("");
    this.loading.set(true);
    this.api
      .workspace(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: data => {
          if (sequence !== this.sequence) return;
          this.workspace.set(data);
          this.stale.set(false);
          this.selectProject(this.selectedProjectId());
          this.loading.set(false);
        },
        error: error => {
          if (sequence !== this.sequence) return;
          this.workspace.set(null);
          this.error.set(evaluationError(error));
          this.loading.set(false);
        },
      });
  }

  protected acceptAllocation(value: ExpertWorkspace): void {
    this.workspace.set(value);
    this.success.set("Изменения распределения сохранены.");
  }

  protected openModal(modal: "invite" | "assign" | "filters" | "revoke"): void {
    this.modalError.set("");
    this.confirmingReplace.set(false);
    this.modal.set(modal);
  }

  protected closeModal(): void {
    if (this.busy()) return;
    this.modal.set(null);
    this.confirmingReplace.set(false);
    this.revokedExpert.set(null);
    this.modalError.set("");
    this.email.reset();
    this.selectProject(null);
  }

  protected openProject(id: number): void {
    this.selectProject(id);
    this.openModal("assign");
  }

  protected askRevoke(expert: ExpertRow): void {
    this.revokedExpert.set(expert);
    this.openModal("revoke");
  }

  private finishMutation(): void {
    this.modal.set(null);
    this.confirmingReplace.set(false);
    this.revokedExpert.set(null);
  }

  protected selectProject(id: number | null): void {
    this.selectedProjectId.set(id);
    const project = this.selectedProject();
    this.expertIds.set(new Set(project?.experts.map(e => e.expertId) ?? []));
  }

  protected isAssigned(expertId: number): boolean {
    return this.selectedProject()?.experts.some(e => e.expertId === expertId) ?? false;
  }

  protected isProtected(expertId: number): boolean {
    return (
      this.selectedProject()?.experts.some(e => e.expertId === expertId && e.protected) ?? false
    );
  }

  protected toggleExpert(id: number): void {
    if (this.busy() || this.isProtected(id)) return;
    this.expertIds.update(ids => {
      const next = new Set(ids);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  protected invite(): void {
    if (this.busy()) return;
    this.email.setValue(this.email.value.trim());
    this.email.markAsTouched();
    if (this.email.invalid) return;
    this.mutate(this.api.invite(this.programId(), this.email.value), "Приглашение создано.", () => {
      this.email.reset();
      this.finishMutation();
      this.reload();
    });
  }

  protected invitationAction(invitationId: number, action: "revoke" | "resend"): void {
    if (this.busy()) return;
    const message =
      action === "revoke" ? "Приглашение отозвано." : "Приглашение отправлено повторно.";
    this.mutate(this.api.invitationAction(this.programId(), invitationId, action), message, () => {
      this.finishMutation();
      this.reload();
    });
  }

  protected save(mode: ProjectExpertsWrite["mode"]): void {
    const project = this.selectedProject();
    const workspace = this.workspace();
    if (!project || !workspace || this.busy() || this.loading() || this.stale()) return;
    const expertIds = mode === "add" ? this.addIds() : [...this.expertIds()];
    if (mode === "replace" && !this.changed()) return;
    if (mode === "add" && !expertIds.length) return;
    if (mode === "replace" && !this.confirmingReplace()) {
      this.confirmingReplace.set(true);
      return;
    }
    this.mutate(
      this.api.saveProjectExperts(this.programId(), {
        revision: workspace.revision,
        projectIds: [project.id],
        expertIds,
        mode,
      }),
      "Назначения сохранены.",
      updated => {
        this.workspace.set(updated);
        this.selectProject(null);
        this.finishMutation();
      },
    );
  }

  private mutate<T>(request: Observable<T>, message: string, apply: (response: T) => void): void {
    const id = this.programId();
    this.busy.set(true);
    this.error.set("");
    this.modalError.set("");
    this.success.set("");
    request
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.busy.set(false)),
      )
      .subscribe({
        next: response => {
          if (id !== this.programId()) return;
          this.success.set(message);
          apply(response);
        },
        error: error => {
          if (id !== this.programId()) return;
          if (error instanceof HttpErrorResponse && error.status === 409) this.stale.set(true);
          (this.modal() ? this.modalError : this.error).set(evaluationError(error));
        },
      });
  }
}
