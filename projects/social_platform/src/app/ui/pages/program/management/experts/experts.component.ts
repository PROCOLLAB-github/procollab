/** @format */
import { PluralizePipe } from "@corelib";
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
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from "@angular/forms";
import {
  Observable,
  catchError,
  exhaustMap,
  filter,
  finalize,
  map,
  of,
  take,
  timeout,
  timer,
} from "rxjs";
import { saveAs } from "file-saver";
import { ProgramProjectAssignmentSelection } from "@api/program/facades/detail/program-project-assignment-selection.service";
import { EvaluationUseCase } from "@api/program/use-cases/evaluation.use-case";
import { SnackbarService } from "@domain/shared/snackbar.service";
import {
  DistributionProject,
  ExpertRow,
  ExpertsBulkWrite,
  ExpertWorkspace,
  ProjectExpertsWrite,
} from "@domain/program/evaluation-workspace.model";
import { evaluationError } from "@utils/evaluation-workspace";
import { Router } from "@angular/router";
import { AppRoutes } from "@api/paths/app-routes";
import { presentationHref } from "@utils/program-case-analytics";
import { ExpertAllocationComponent } from "./expert-allocation.component";
import { ExpertRosterComponent } from "./expert-roster.component";
import { expertDialogBodyClass, expertInitials, expertScopeLabel } from "./expert-presentation";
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

type ExpertDialog = "invite" | "assign" | "assign-many" | "revoke" | "scope";
type ExpertStatusFilter = ExpertRow["status"] | "all";

@Component({
  selector: "app-management-experts",
  imports: [
    NgTemplateOutlet,
    PluralizePipe,
    ReactiveFormsModule,
    AlertDirective,
    AvatarComponent,
    ButtonDirective,
    ChoiceDirective,
    DialogHeaderComponent,
    FieldDirective,
    IconComponent,
    ModalComponent,
    ExpertAllocationComponent,
    ExpertRosterComponent,
    RowActionsComponent,
    SectionHeaderComponent,
    StateComponent,
  ],
  templateUrl: "./experts.component.html",
  styleUrls: [
    "../program-native-button.scss",
    "../program-native-field.scss",
    "./expert-table.scss",
    "./experts.component.scss",
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ManagementExpertsComponent {
  readonly programId = input.required<number>();
  readonly floatingPosition = input<{ center: number; width: number; rosterWidth: number } | null>(
    null,
  );
  readonly tab = input<"experts" | "distribution">("experts");
  readonly allocationExpertId = input<number | null>(null);
  readonly allocationProjectLinkId = input<number | null>(null);
  readonly busyChange = output<boolean>();
  readonly dirtyChange = output<boolean>();
  readonly allocationExpertChange = output<string>();
  readonly confirmDiscard = input.required<() => Promise<boolean>>();
  private readonly api = inject(EvaluationUseCase);
  private readonly snackbar = inject(SnackbarService);
  private readonly incomingAssignment = inject(ProgramProjectAssignmentSelection);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly allocationOpen = signal(false);
  protected readonly workspace = signal<ExpertWorkspace | null>(null);
  protected readonly loading = signal(false);
  protected readonly deliveryRefreshPaused = signal(false);
  protected readonly busy = signal(false);
  protected readonly stale = signal(false);
  protected readonly error = signal("");
  protected readonly exporting = signal(false);
  protected readonly email = new FormControl("", {
    nonNullable: true,
    validators: [Validators.required, Validators.email, Validators.maxLength(254)],
  });
  private readonly inviteEmail = toSignal(this.email.valueChanges, { initialValue: "" });
  protected readonly inviteAttempted = signal(false);
  protected readonly paths = AppRoutes;
  protected readonly href = presentationHref;
  protected readonly search = new FormControl("", { nonNullable: true });
  private readonly query = toSignal(this.search.valueChanges, { initialValue: "" });
  protected readonly status = signal<ExpertStatusFilter>("all");
  protected readonly filtersOpen = signal<"experts" | "distribution" | null>(null);
  protected readonly filterDraft = new FormGroup({
    status: new FormControl<ExpertStatusFilter>("all", { nonNullable: true }),
    case: new FormControl("all", { nonNullable: true }),
    expert: new FormControl("all", { nonNullable: true }),
    unassigned: new FormControl(false, { nonNullable: true }),
  });
  protected readonly filterCount = computed(() =>
    this.tab() === "experts"
      ? Number(this.status() !== "all")
      : Number(this.caseScope() !== "all") +
        Number(this.distributionFilter() !== "all") +
        Number(this.unassignedOnly()),
  );
  protected readonly caseScope = signal("all");
  protected readonly distributionFilter = signal("all");
  protected readonly distributionHasFilters = computed(
    () => !!this.query().trim() || this.filterCount() > 0,
  );
  protected readonly unassignedOnly = signal(false);
  protected readonly missingOnly = computed(() => this.distributionFilter() === "missing");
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
  private readonly initialScopeAll = signal(true);
  protected readonly scopeCases = signal<ReadonlySet<string | null>>(new Set());
  protected readonly caseOptions = computed(() => {
    const workspace = this.workspace();
    const cases = workspace?.cases ?? [];
    // Сохраняем назначенную область доступа даже после ухода последнего проекта без кейса.
    const withoutCase =
      workspace?.projects?.some(project => project.caseName === null) ||
      this.scopeExpert()?.caseNames?.includes(null) ||
      (this.modal() === "scope" &&
        !this.scopeExpert() &&
        this.selectedRoster().some(expert => expert.caseNames?.includes(null)));
    return withoutCase ? [...cases, null] : cases;
  });
  protected readonly scopeChanged = computed(() => {
    const expert = this.scopeExpert();
    if (!expert) {
      return (
        this.scopeAll() !== this.initialScopeAll() ||
        (!this.scopeAll() && this.scopeCases().size > 0)
      );
    }
    if (this.scopeAll()) return expert.allCases === false;
    if (expert.allCases !== false) return true;
    const original = expert.caseNames ?? [];
    const selected = this.scopeCases();
    return original.length !== selected.size || original.some(name => !selected.has(name));
  });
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
    ...new Set([
      ...(this.workspace()?.cases ?? []),
      ...(this.workspace()?.projects ?? []).map(project => project.caseName ?? null),
      null,
    ]),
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
        (!this.unassignedOnly() || !project.experts.length) &&
        this.matchesDistributionFilter(project),
    );
  });
  protected readonly selectedProjectIds = signal<ReadonlySet<number>>(new Set());
  protected readonly projectSelection = computed(() =>
    this.visibleProjects().filter(project => this.selectedProjectIds().has(project.id)),
  );
  protected readonly allProjectsSelected = computed(
    () =>
      !!this.visibleProjects().length &&
      this.projectSelection().length === this.visibleProjects().length,
  );
  protected readonly selectedCase = computed(() => this.projectSelection()[0]?.caseName ?? null);
  protected readonly selectedProjectNames = computed(() =>
    this.projectSelection()
      .map(project => project.name)
      .join(" · "),
  );
  protected readonly mixedProjectCases = computed(() =>
    this.projectSelection().some(project => project.caseName !== this.selectedCase()),
  );
  protected readonly assignmentSearch = new FormControl("", { nonNullable: true });
  private readonly assignmentQuery = toSignal(this.assignmentSearch.valueChanges, {
    initialValue: "",
  });
  protected readonly rowCount = computed(() =>
    this.tab() === "experts" ? this.visibleExperts().length : this.visibleProjects().length,
  );
  protected readonly currentPage = computed(() =>
    Math.min(this.page(), Math.max(0, Math.ceil(this.rowCount() / this.pageSize) - 1)),
  );
  protected readonly initials = expertInitials;
  protected readonly scopeLabel = expertScopeLabel;
  protected readonly dialogBodyClass = expertDialogBodyClass;
  protected readonly caseKey = (name: string | null) => JSON.stringify(name);
  protected readonly completed = (project: DistributionProject) =>
    project.experts.filter(expert => expert.completed).length;
  private matchesDistributionFilter(project: DistributionProject): boolean {
    const filter = this.distributionFilter();
    if (filter === "missing") return this.needsExperts(project);
    if (filter === "completed")
      return this.completed(project) >= (this.workspace()?.requiredEvaluators ?? 1);
    return (
      filter === "all" || project.experts.some(expert => filter === "expert:" + expert.expertId)
    );
  }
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
  protected readonly assignmentCandidates = computed(() => {
    const query = this.assignmentQuery().trim().toLocaleLowerCase("ru");
    return (this.workspace()?.experts ?? [])
      .filter(expert =>
        `${expert.name ?? ""} ${expert.email}`.toLocaleLowerCase("ru").includes(query),
      )
      .map(expert => ({
        expert,
        id: expert.status === "joined" && typeof expert.id === "number" ? expert.id : null,
        reason: this.assignmentReason(expert),
      }));
  });
  protected readonly batchAdditions = computed(() =>
    this.projectSelection().some(project =>
      [...this.expertIds()].some(id => !project.experts.some(expert => expert.expertId === id)),
    ),
  );
  protected readonly addIds = computed(() => {
    const current = new Set(this.selectedProject()?.experts.map(e => e.expertId));
    return [...this.expertIds()].filter(id => !current.has(id));
  });
  protected readonly historicalExperts = computed(() => {
    const roster = new Set(this.eligibleExperts().map(e => e.id));
    return this.selectedProject()?.experts.filter(e => !roster.has(e.expertId)) ?? [];
  });
  private readonly removedAssignments = computed(
    () => this.selectedProject()?.experts.some(e => !this.expertIds().has(e.expertId)) ?? false,
  );
  protected readonly changed = computed(
    () => this.addIds().length > 0 || this.removedAssignments(),
  );
  private readonly dirty = computed(() => {
    switch (this.modal()) {
      case "invite":
        return !!this.inviteEmail().trim() || this.scopeChanged();
      case "scope":
        return this.scopeChanged();
      case "assign":
        return this.changed();
      case "assign-many":
        return this.batchAdditions();
      default:
        return false;
    }
  });
  private readonly sequence = signal(0);
  private openedProjectRequest: { programId: number; linkId: number } | null = null;

  constructor() {
    effect(() => {
      const id = this.programId();
      untracked(() => {
        this.clearRosterSelection();
        this.clearProjectSelection();
        this.finishMutation();
        this.reload(id);
      });
    });
    let previousExpert: string | null = null;
    effect(() => {
      const id = this.allocationExpertId();
      const expert = id === null ? null : "expert:" + id;
      untracked(() => {
        if (expert !== null) {
          this.distributionFilter.set(expert);
          this.unassignedOnly.set(false);
        } else if (this.distributionFilter() === previousExpert) {
          this.distributionFilter.set("all");
        }
        previousExpert = expert;
      });
    });
    effect(() => this.dirtyChange.emit(this.dirty()));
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
      this.distributionFilter();
      this.unassignedOnly();
      untracked(() => {
        this.page.set(0);
        this.clearProjectSelection();
      });
    });
    effect(() => {
      this.query();
      this.status();
      this.tab();
      untracked(() => this.clearRosterSelection());
    });
    effect(() => {
      const programId = this.programId();
      const workspace = this.workspace();
      if (this.tab() !== "distribution" || this.loading() || !workspace || this.busy()) return;

      untracked(() => this.openIncomingAssignment(programId, workspace.projects ?? []));
    });
    effect(cleanup => {
      const id = this.programId();
      const sequence = this.sequence();
      this.deliveryRefreshPaused.set(false);
      if (this.tab() !== "experts" || this.loading() || !this.hasQueuedInvitations()) return;
      const refresh = timer(3000, 5000)
        .pipe(
          take(24),
          filter(() => this.canRefreshDelivery()),
          exhaustMap(() => {
            const previous = this.workspace();
            return this.api.workspace(id).pipe(
              timeout(10000),
              map(updated => ({ previous, updated })),
              catchError(() => of(null)),
            );
          }),
        )
        .subscribe({
          next: result => {
            if (
              result &&
              id === this.programId() &&
              sequence === this.sequence() &&
              result.previous === this.workspace() &&
              this.canRefreshDelivery()
            ) {
              this.workspace.set(result.updated);
            }
          },
          complete: () => {
            if (id === this.programId() && sequence === this.sequence()) {
              this.deliveryRefreshPaused.set(this.hasQueuedInvitations());
            }
          },
        });
      cleanup(() => refresh.unsubscribe());
    });
    effect(() => this.busyChange.emit(this.busy()));
  }

  private openIncomingAssignment(programId: number, projects: DistributionProject[]): void {
    const incoming = this.incomingAssignment.take(programId);
    if (!incoming?.length) return;

    const available = new Map(projects.map(project => [project.id, project]));
    const linked = new Map(projects.map(project => [project.programLinkId, project]));
    const selected = incoming.map(project =>
      project.projectId === undefined ? linked.get(project.id) : available.get(project.projectId),
    );
    const targets = selected.filter((project): project is DistributionProject => !!project);
    const cases = new Set(targets.map(project => project.caseName));

    if (
      targets.length !== incoming.length ||
      new Set(targets.map(project => project.id)).size !== targets.length ||
      cases.size !== 1
    ) {
      this.error.set("Выбранные проекты изменились. Выберите сданные проекты одного кейса заново.");
      return;
    }

    this.selectedProjectIds.set(new Set(targets.map(project => project.id)));
    this.openProjectSelection();
  }

  protected canRefreshDelivery(): boolean {
    return !this.loading() && !this.busy() && !this.stale() && !this.modal();
  }

  protected refreshDeliveryStatus(): void {
    if (this.tab() === "experts" && this.deliveryRefreshPaused() && this.canRefreshDelivery()) {
      this.reload();
    }
  }

  protected reload(id = this.programId()): void {
    const sequence = this.sequence() + 1;
    this.sequence.set(sequence);
    this.error.set("");
    this.loading.set(true);
    this.api
      .workspace(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: data => {
          if (sequence !== this.sequence()) return;
          this.workspace.set(data);
          this.stale.set(false);
          this.selectProject(this.selectedProjectId());
          this.loading.set(false);
        },
        error: error => {
          if (sequence !== this.sequence()) return;
          this.workspace.set(null);
          this.error.set(evaluationError(error));
          this.loading.set(false);
        },
      });
  }

  protected acceptAllocation(value: ExpertWorkspace): void {
    this.workspace.set(value);
    this.clearProjectSelection();
    this.snackbar.success("Изменения распределения сохранены.");
  }

  protected openModal(modal: ExpertDialog): void {
    if (modal === "invite") {
      const current = this.workspace();
      this.email.reset();
      this.inviteAttempted.set(false);
      this.resetScope(
        null,
        !current?.cases?.length && !current?.projects?.some(project => project.caseName === null),
      );
    }
    this.modalError.set("");
    this.confirmingReplace.set(false);
    this.modal.set(modal);
  }

  protected async closeModal(): Promise<boolean> {
    const dialog = this.modal();
    if (this.busy()) return false;
    if (this.dirty() && !(await this.confirmDiscard()())) return false;
    if (this.busy() || this.modal() !== dialog) return false;
    this.finishMutation();
    this.modalError.set("");
    this.email.reset();
    this.selectProject(null);
    return true;
  }

  protected openProject(id: number): void {
    this.assignmentSearch.reset();
    this.selectProject(id);
    this.openModal("assign");
  }

  protected toggleMissingProjects(): void {
    const showAll = this.missingOnly();
    this.unassignedOnly.set(false);
    this.distributionFilter.set(showAll ? "all" : "missing");
    if (this.allocationExpertId() !== null) this.allocationExpertChange.emit("all");
  }

  protected toggleProject(id: number): void {
    this.selectedProjectIds.update(selected => {
      const next = new Set(selected);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  protected toggleAllProjects(): void {
    this.selectedProjectIds.set(
      new Set(this.allProjectsSelected() ? [] : this.visibleProjects().map(project => project.id)),
    );
  }

  protected clearProjectSelection(): void {
    this.selectedProjectIds.set(new Set());
  }

  protected openProjectSelection(): void {
    const projects = this.projectSelection();
    if (!projects.length || this.mixedProjectCases() || this.busy() || this.stale()) return;
    if (projects.length === 1) {
      this.openProject(projects[0].id);
      return;
    }
    this.assignmentSearch.reset();
    this.selectProject(null);
    this.openModal("assign-many");
  }

  private assignmentReason(expert: ExpertRow): string | null {
    const id = expert.id;
    if (expert.status !== "joined" || typeof id !== "number") return "Приглашение еще не принято";
    const project = this.selectedProject();
    if (!project) return this.batchExpertReason(expert, id);
    if (this.isProtected(id)) return "Оценка сохранена — снять назначение нельзя";
    if (this.expertIds().has(id)) return null;
    if (!this.isAssigned(id)) {
      if (expert.allCases === false && !expert.caseNames?.includes(project.caseName))
        return "Эксперт другого кейса";
      if (
        expert.userId &&
        (project.teamUserIds.includes(expert.userId) || project.leaderId === expert.userId)
      )
        return "Проект собственной команды";
    }
    if (this.exceedsProjectLimit(id)) return "Достигнут лимит экспертов";
    return null;
  }

  private batchExpertReason(expert: ExpertRow, id: number): string | null {
    if (this.expertIds().has(id)) return null;
    const targets = this.projectSelection().filter(
      project => !project.experts.some(row => row.expertId === expert.id),
    );
    if (!targets.length) return "Уже назначен на все выбранные проекты";
    if (expert.allCases === false && !expert.caseNames?.includes(this.selectedCase()))
      return "Эксперт другого кейса";
    if (
      expert.userId &&
      targets.some(
        project =>
          expert.userId === project.leaderId || project.teamUserIds.includes(expert.userId!),
      )
    )
      return "Проект собственной команды";
    const limit = this.workspace()?.requiredEvaluators ?? 1;
    if (
      targets.some(project => {
        const additions = [...this.expertIds()].filter(
          id => !project.experts.some(row => row.expertId === id),
        );
        return project.experts.length + additions.length >= limit;
      })
    )
      return "У одного из проектов нет свободных мест";
    return null;
  }

  protected saveProjectSelection(): void {
    const workspace = this.workspace();
    const projects = this.projectSelection();
    if (
      !workspace ||
      projects.length < 2 ||
      projects.length > 10000 ||
      this.mixedProjectCases() ||
      !this.batchAdditions() ||
      this.busy() ||
      this.loading() ||
      this.stale()
    )
      return;
    this.mutate(
      this.api.saveProjectExperts(this.programId(), {
        revision: workspace.revision,
        projectIds: projects.map(project => project.id),
        expertIds: [...this.expertIds()],
        mode: "add",
      }),
      "Эксперты назначены.",
      updated => {
        this.workspace.set(updated);
        this.clearProjectSelection();
        this.finishMutation();
      },
    );
  }

  protected openFilters(): void {
    if (this.busy() || this.loading() || this.modal()) return;
    this.filterDraft.reset({
      status: this.status(),
      case: this.caseScope(),
      expert: this.distributionFilter(),
      unassigned: this.unassignedOnly(),
    });
    this.filtersOpen.set(this.tab());
  }

  protected applyFilters(): void {
    const draft = this.filterDraft.getRawValue();
    if (this.filtersOpen() === "experts") {
      this.status.set(draft.status);
    } else if (this.filtersOpen() === "distribution") {
      this.caseScope.set(draft.case);
      this.distributionFilter.set(draft.expert);
      this.unassignedOnly.set(draft.unassigned);
      if (this.allocationExpertId() !== null) this.allocationExpertChange.emit(draft.expert);
    }
    this.filtersOpen.set(null);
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

  protected readonly rowActions = (expert: ExpertRow): RowAction[] => {
    const actions: RowAction[] = [{ id: "scope", label: "Изменить кейсы" }];
    if (expert.userId) {
      actions.unshift({
        id: "profile",
        label: "Открыть профиль",
        routerLink: this.paths.profile.detail(expert.userId),
      });
    }
    if (expert.status === "joined") {
      actions.unshift({ id: "assignments", label: "Посмотреть назначения" });
    } else if (expert.invitationId) {
      actions.push({ id: "resend", label: "Отправить приглашение повторно" });
      if (expert.status !== "revoked") {
        actions.push({ id: "revoke", label: "Отозвать приглашение", destructive: true });
      }
    }
    return actions;
  };

  protected rowAction(expert: ExpertRow, action: string): void {
    if (action === "assignments" && expert.status === "joined") {
      void this.router.navigate([this.paths.program.management(this.programId(), "projects")], {
        queryParams: { tab: "allocation", expert: expert.id },
      });
    } else if (action === "scope") {
      this.openCaseScope(expert);
    } else if (action === "resend" && expert.invitationId) {
      this.invitationAction(expert.invitationId, "resend");
    } else if (action === "revoke") {
      this.askRevoke(expert);
    }
  }

  protected expertRowClick(event: MouseEvent, expert: ExpertRow): void {
    const target = event.target;
    if (
      event.defaultPrevented ||
      !(target instanceof Element) ||
      target.closest("a, button, input, label, .experts__row-actions") ||
      target.ownerDocument.getSelection()?.toString()
    ) {
      return;
    }
    this.toggleRosterExpert(expert.id);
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
    this.initialScopeAll.set(this.scopeAll());
    this.scopeCases.set(
      new Set(expert?.caseNames?.filter(name => this.caseOptions().includes(name)) ?? []),
    );
  }

  protected toggleScopeCase(name: string | null): void {
    if (this.busy()) return;
    const selected = new Set(this.scopeAll() ? this.caseOptions() : this.scopeCases());
    if (selected.has(name)) selected.delete(name);
    else selected.add(name);
    this.scopeCases.set(selected);
    this.scopeAll.set(false);
  }

  protected saveCaseScope(): void {
    const workspace = this.workspace();
    if (
      !workspace ||
      this.busy() ||
      this.stale() ||
      !this.caseSelectionReady() ||
      !this.scopeChanged()
    )
      return;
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

  protected revokeInvitations(): void {
    if (this.bulkRevoke()) {
      this.runBulkExperts("revoke");
    } else {
      const invitationId = this.revokedExpert()?.invitationId;
      if (invitationId) this.invitationAction(invitationId, "revoke");
    }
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

  protected async refreshRoster(): Promise<void> {
    if (!(await this.closeModal())) return;
    this.clearRosterSelection();
    this.reload();
  }

  protected askRevoke(expert: ExpertRow): void {
    this.revokedExpert.set(expert);
    this.openModal("revoke");
  }

  private finishMutation(): void {
    this.modal.set(null);
    this.filtersOpen.set(null);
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

  private exceedsProjectLimit(id: number): boolean {
    return (
      !!this.selectedProject() &&
      !this.expertIds().has(id) &&
      this.expertIds().size >= (this.workspace()?.requiredEvaluators ?? 1) &&
      (!this.isAssigned(id) || this.addIds().length > 0)
    );
  }

  protected toggleExpert(id: number): void {
    if (this.busy() || this.stale() || this.isProtected(id) || this.exceedsProjectLimit(id)) return;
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
    this.inviteAttempted.set(true);
    if (this.email.invalid || !this.caseSelectionReady()) return;
    const request = this.scopeAll()
      ? this.api.invite(this.programId(), this.email.value)
      : this.api.invite(this.programId(), this.email.value, {
          allCases: false,
          caseNames: [...this.scopeCases()],
        });
    this.mutate(
      request,
      "Приглашение создано. Статус отправки письма обновится автоматически.",
      () => {
        this.email.reset();
        this.finishMutation();
        this.reload();
      },
    );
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

  protected saveComposition(): void {
    this.save(this.removedAssignments() ? "replace" : "add");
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
        this.clearProjectSelection();
        this.finishMutation();
      },
    );
  }

  private mutate<T>(request: Observable<T>, message: string, apply: (response: T) => void): void {
    const id = this.programId();
    this.busy.set(true);
    this.error.set("");
    this.modalError.set("");
    request
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.busy.set(false)),
      )
      .subscribe({
        next: response => {
          if (id !== this.programId()) return;
          this.snackbar.success(message);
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
