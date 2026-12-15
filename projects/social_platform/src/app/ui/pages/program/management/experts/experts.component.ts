/** @format */
import { NgTemplateOutlet } from "@angular/common";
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
import {
  EMPTY,
  Observable,
  catchError,
  exhaustMap,
  filter,
  finalize,
  map,
  take,
  timer,
} from "rxjs";
import { saveAs } from "file-saver";
import { EvaluationUseCase } from "@api/program/use-cases/evaluation.use-case";
import {
  DistributionProject,
  ExpertRow,
  ExpertsBulkWrite,
  ExpertWorkspace,
  ProjectExpertsWrite,
} from "@domain/program/evaluation-workspace.model";
import { evaluationError } from "@utils/evaluation-workspace";
import { Router, RouterLink } from "@angular/router";
import { AppRoutes } from "@api/paths/app-routes";
import { presentationHref } from "@utils/program-case-analytics";
import { ExpertAllocationComponent } from "./expert-allocation.component";
import {
  expertDeliveryLabel,
  expertStatusDescription,
  expertStatusLabel,
} from "./expert-presentation";
import { ModalComponent } from "@ui/primitives/modal/modal.component";
import { RowAction, RowActionsComponent } from "@ui/primitives/row-actions/row-actions.component";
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

type ExpertDialog = "invite" | "assign" | "filters" | "revoke" | "scope";

@Component({
  selector: "app-management-experts",
  imports: [
    NgTemplateOutlet,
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
    RowActionsComponent,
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
  readonly allocationProjectLinkId = input<number | null>(null);
  readonly busyChange = output<boolean>();
  private readonly api = inject(EvaluationUseCase);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly allocationOpen = signal(false);
  protected readonly workspace = signal<ExpertWorkspace | null>(null);
  protected readonly loading = signal(false);
  protected readonly busy = signal(false);
  protected readonly stale = signal(false);
  protected readonly error = signal("");
  protected readonly success = signal("");
  protected readonly exporting = signal(false);
  protected readonly email = new FormControl("", {
    nonNullable: true,
    validators: [Validators.required, Validators.email],
  });
  protected readonly paths = AppRoutes;
  protected readonly href = presentationHref;
  protected readonly search = new FormControl("", { nonNullable: true });
  private readonly query = toSignal(this.search.valueChanges, { initialValue: "" });
  protected readonly status = signal<ExpertRow["status"] | "all">("all");
  protected readonly caseScope = signal("all");
  protected readonly missingOnly = signal(false);
  protected readonly expertFilter = signal<number | null>(null);
  protected readonly modal = signal<ExpertDialog | null>(null);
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
  protected readonly selectedRosterIds = signal<ReadonlySet<ExpertRow["id"]>>(new Set());
  protected readonly selectedRoster = computed(() =>
    this.visibleExperts().filter(expert => this.selectedRosterIds().has(expert.id)),
  );
  protected readonly allRosterSelected = computed(
    () =>
      this.visibleExperts().length > 0 &&
      this.selectedRoster().length === this.visibleExperts().length,
  );
  protected readonly canBulkInvite = computed(
    () =>
      this.selectedRoster().length > 0 &&
      this.selectedRoster().every(expert => expert.status !== "joined" && expert.invitationId),
  );
  protected readonly bulkRevoke = signal(false);
  protected readonly scopeExpert = signal<ExpertRow | null>(null);
  protected readonly scopeAll = signal(true);
  protected readonly scopeCases = signal<ReadonlySet<string | null>>(new Set());
  protected readonly caseOptions = computed(() => [...(this.workspace()?.cases ?? []), null]);
  private readonly hasQueuedInvitations = computed(
    () =>
      this.workspace()?.experts.some(
        expert => expert.status === "pending" && expert.deliveryStatus === "queued",
      ) ?? false,
  );
  protected readonly caseSelectionReady = computed(
    () => this.scopeAll() || this.scopeCases().size > 0,
  );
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
  protected readonly label = expertStatusLabel;
  protected readonly statusDescription = expertStatusDescription;
  protected readonly deliveryLabel = expertDeliveryLabel;
  protected readonly statusLabels: Record<ExpertRow["status"], string> = {
    joined: "Подключён",
    pending: "Ожидает принятия",
    expired: "Срок приглашения истёк",
    revoked: "Приглашение отозвано",
  };
  private sequence = 0;
  private openedProjectRequest: { programId: number; linkId: number } | null = null;

  constructor() {
    effect(() => {
      const id = this.programId();
      untracked(() => {
        this.clearRosterSelection();
        this.finishMutation();
        this.reload(id);
      });
    });
    effect(() => {
      const id = this.allocationExpertId();
      untracked(() => this.expertFilter.set(id));
    });
    effect(() => {
      const linkId = this.allocationProjectLinkId();
      const programId = this.programId();
      if (linkId === null || this.tab() !== "distribution") {
        this.openedProjectRequest = null;
        return;
      }
      const project = this.workspace()?.projects?.find(row => row.programLinkId === linkId);
      if (
        this.loading() ||
        !project ||
        (this.openedProjectRequest?.programId === programId &&
          this.openedProjectRequest.linkId === linkId)
      )
        return;
      this.openedProjectRequest = { programId, linkId };
      untracked(() => this.openProject(project.id));
    });
    effect(() => {
      this.query();
      this.status();
      this.caseScope();
      this.missingOnly();
      this.expertFilter();
      untracked(() => this.page.set(0));
    });
    effect(() => {
      this.query();
      this.status();
      this.tab();
      untracked(() => this.clearRosterSelection());
    });
    effect(cleanup => {
      const id = this.programId();
      if (this.tab() !== "experts" || !this.hasQueuedInvitations()) return;
      const refresh = timer(4000, 4000)
        .pipe(
          filter(() => this.canRefreshDelivery()),
          take(15),
          exhaustMap(() => {
            const previous = this.workspace();
            return this.api.workspace(id).pipe(
              map(updated => ({ previous, updated })),
              catchError(() => EMPTY),
            );
          }),
        )
        .subscribe(({ previous, updated }) => {
          if (
            id === this.programId() &&
            previous === this.workspace() &&
            this.canRefreshDelivery()
          ) {
            this.workspace.set(updated);
          }
        });
      cleanup(() => refresh.unsubscribe());
    });
    effect(() => this.busyChange.emit(this.busy()));
  }

  private canRefreshDelivery(): boolean {
    return !this.loading() && !this.busy() && !this.stale() && !this.modal();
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

  protected openModal(modal: ExpertDialog): void {
    if (modal === "invite") this.resetScope(null);
    this.modalError.set("");
    this.confirmingReplace.set(false);
    this.modal.set(modal);
  }

  protected closeModal(): void {
    if (this.busy()) return;
    this.finishMutation();
    this.modalError.set("");
    this.email.reset();
    this.selectProject(null);
  }

  protected openProject(id: number): void {
    this.selectProject(id);
    this.openModal("assign");
  }

  protected setStatus(status: string): void {
    if (status === "all" || Object.prototype.hasOwnProperty.call(this.statusLabels, status)) {
      this.status.set(status as ExpertRow["status"] | "all");
    }
  }

  protected downloadExperts(): void {
    if (this.exporting() || !this.visibleExperts().length) return;
    const id = this.programId();
    this.exporting.set(true);
    this.error.set("");
    this.api
      .exportExperts(id, this.query().trim(), this.status())
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.exporting.set(false)),
      )
      .subscribe({
        next: file => {
          if (id === this.programId()) saveAs(file, `program-${id}-experts.xlsx`);
        },
        error: () => {
          if (id === this.programId()) this.error.set("Не удалось скачать список экспертов.");
        },
      });
  }

  protected rowActions(expert: ExpertRow): RowAction[] {
    const actions: RowAction[] = [{ id: "scope", label: "Изменить кейсы" }];
    if (expert.userId) actions.push({ id: "profile", label: "Открыть профиль" });
    if (expert.status === "joined") {
      actions.unshift({ id: "assignments", label: "Посмотреть назначения" });
    } else if (expert.invitationId) {
      actions.push({ id: "resend", label: "Отправить приглашение повторно" });
      if (expert.status !== "revoked") {
        actions.push({ id: "revoke", label: "Отозвать приглашение", destructive: true });
      }
    }
    return actions;
  }

  protected rowAction(expert: ExpertRow, action: string): void {
    if (action === "assignments" && expert.status === "joined") {
      void this.router.navigate([this.paths.program.management(this.programId(), "projects")], {
        queryParams: { tab: "allocation", expert: expert.id },
      });
    } else if (action === "profile" && expert.userId) {
      void this.router.navigateByUrl(this.paths.profile.detail(expert.userId));
    } else if (action === "scope") {
      this.openCaseScope(expert);
    } else if (action === "resend" && expert.invitationId) {
      this.invitationAction(expert.invitationId, "resend");
    } else if (action === "revoke") {
      this.askRevoke(expert);
    }
  }

  protected toggleRosterExpert(id: ExpertRow["id"]): void {
    if (this.busy()) return;
    this.selectedRosterIds.update(selected => {
      const next = new Set(selected);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  protected toggleAllRoster(): void {
    if (this.busy()) return;
    this.selectedRosterIds.set(
      this.allRosterSelected()
        ? new Set()
        : new Set(this.visibleExperts().map(expert => expert.id)),
    );
  }

  protected clearRosterSelection(): void {
    this.selectedRosterIds.set(new Set());
  }

  protected openCaseScope(expert: ExpertRow | null = null): void {
    if (this.busy() || this.stale() || (!expert && !this.selectedRoster().length)) return;
    this.resetScope(expert, expert !== null);
    this.openModal("scope");
  }

  private resetScope(expert: ExpertRow | null, allCases = true): void {
    this.scopeExpert.set(expert);
    this.scopeAll.set(allCases && expert?.allCases !== false);
    this.scopeCases.set(
      new Set(expert?.caseNames?.filter(name => this.caseOptions().includes(name)) ?? []),
    );
  }

  protected toggleScopeCase(name: string | null): void {
    if (this.busy() || this.scopeAll()) return;
    this.scopeCases.update(selected => {
      const next = new Set(selected);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  }

  protected saveCaseScope(): void {
    const workspace = this.workspace();
    if (!workspace || this.busy() || this.stale() || !this.caseSelectionReady()) return;
    const expert = this.scopeExpert();
    if (!expert) {
      this.runBulkExperts("cases");
      return;
    }
    const data = this.caseScopePayload(workspace.revision);
    if (expert.status === "joined" && typeof expert.id === "number") {
      this.mutate(
        this.api.saveCaseScope(this.programId(), expert.id, data),
        "Кейсы эксперта сохранены.",
        this.finishRosterMutation,
      );
    } else if (expert.invitationId) {
      this.mutate(
        this.api.saveInvitationCaseScope(this.programId(), expert.invitationId, data),
        "Кейсы эксперта сохранены.",
        this.finishRosterMutation,
      );
    }
  }

  private caseScopePayload(revision: string) {
    return {
      revision,
      allCases: this.scopeAll(),
      caseNames: this.scopeAll() ? [] : [...this.scopeCases()],
    };
  }

  protected askBulkRevoke(): void {
    if (!this.canBulkInvite() || this.busy() || this.stale()) return;
    this.bulkRevoke.set(true);
    this.openModal("revoke");
  }

  protected runBulkExperts(action: ExpertsBulkWrite["action"]): void {
    const workspace = this.workspace();
    const rows = this.selectedRoster();
    if (!workspace || !rows.length || this.busy() || this.stale()) return;
    if (action === "cases" ? !this.caseSelectionReady() : !this.canBulkInvite()) return;
    const messages = {
      cases: "Кейсы выбранных экспертов сохранены.",
      resend: "Выбранные приглашения переданы на отправку.",
      revoke: "Выбранные приглашения отозваны.",
    };
    this.mutate(
      this.api.bulkExperts(this.programId(), {
        ...this.caseScopePayload(workspace.revision),
        action,
        expertIds: rows.flatMap(expert =>
          typeof expert.id === "number" && expert.status === "joined" ? [expert.id] : [],
        ),
        invitationIds: rows.flatMap(expert => (expert.invitationId ? [expert.invitationId] : [])),
      }),
      messages[action],
      updated => {
        this.clearRosterSelection();
        this.finishRosterMutation(updated);
      },
    );
  }

  private readonly finishRosterMutation = (updated: ExpertWorkspace): void => {
    this.workspace.set(updated);
    this.finishMutation();
  };

  protected refreshRoster(): void {
    this.closeModal();
    this.clearRosterSelection();
    this.reload();
  }

  protected askRevoke(expert: ExpertRow): void {
    this.revokedExpert.set(expert);
    this.openModal("revoke");
  }

  private finishMutation(): void {
    this.modal.set(null);
    this.confirmingReplace.set(false);
    this.revokedExpert.set(null);
    this.bulkRevoke.set(false);
    this.resetScope(null);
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
    if (this.email.invalid || !this.caseSelectionReady()) return;
    const request = this.scopeAll()
      ? this.api.invite(this.programId(), this.email.value)
      : this.api.invite(this.programId(), this.email.value, {
          allCases: false,
          caseNames: [...this.scopeCases()],
        });
    this.mutate(request, "Приглашение создано.", () => {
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
      this.clearRosterSelection();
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
