/** @format */
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from "@angular/core";
import { takeUntilDestroyed, toSignal } from "@angular/core/rxjs-interop";
import { NgTemplateOutlet } from "@angular/common";
import { presentationHref } from "@utils/program-case-analytics";
import { expertInitials, expertScopeLabel } from "./expert-presentation";
import { FormControl, ReactiveFormsModule, Validators } from "@angular/forms";
import { PluralizePipe } from "@corelib";
import { finalize, Observable } from "rxjs";
import { EvaluationUseCase } from "@api/program/use-cases/evaluation.use-case";
import {
  AllocationProjectInfo,
  ExpertAllocationPlan,
  ExpertCasePool,
  ExpertQuotaPreview,
} from "@domain/program/expert-allocation.model";
import { ExpertRow, ExpertWorkspace } from "@domain/program/evaluation-workspace.model";
import { ModalComponent } from "@ui/primitives/modal/modal.component";
import { evaluationError } from "@utils/evaluation-workspace";
import {
  AlertDirective,
  AvatarComponent,
  ButtonDirective,
  ChoiceDirective,
  DialogHeaderComponent,
  FieldDirective,
} from "@uilib";
import { ExpertQuotaComponent } from "./expert-quota.component";

type AllocationStep = "options" | "plan" | "pools" | "pool" | "project";

@Component({
  selector: "app-expert-allocation",
  imports: [
    AlertDirective,
    AvatarComponent,
    NgTemplateOutlet,
    ButtonDirective,
    ChoiceDirective,
    DialogHeaderComponent,
    ExpertQuotaComponent,
    FieldDirective,
    ModalComponent,
    PluralizePipe,
    ReactiveFormsModule,
  ],
  templateUrl: "./expert-allocation.component.html",
  styleUrl: "./expert-allocation.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ExpertAllocationComponent {
  protected readonly href = presentationHref;
  protected readonly initials = expertInitials;
  protected readonly scopeLabel = expertScopeLabel;
  readonly programId = input.required<number>();
  readonly workspace = input.required<ExpertWorkspace>();
  readonly updated = output<ExpertWorkspace>();
  readonly closed = output<void>();
  readonly busyChange = output<boolean>();

  private readonly api = inject(EvaluationUseCase);
  private readonly destroyRef = inject(DestroyRef);
  private readonly panel = viewChild.required<ElementRef<HTMLElement>>("panel");
  protected readonly step = signal<AllocationStep>("options");
  protected readonly plan = signal<ExpertAllocationPlan | null>(null);
  protected readonly pools = signal<ExpertCasePool[]>([]);
  protected readonly error = signal("");
  protected readonly busy = signal(false);
  protected readonly quota = new FormControl<number | null>(1, [
    Validators.required,
    Validators.min(1),
    Validators.max(1000),
    Validators.pattern(/^\d+$/),
  ]);
  private readonly quotaValue = toSignal(this.quota.valueChanges, { initialValue: 1 });
  protected readonly quotaChanged = computed(
    () => this.quotaValue() !== this.workspace().requiredEvaluators,
  );
  protected readonly quotaPreview = signal<ExpertQuotaPreview | null>(null);
  protected readonly search = new FormControl("", { nonNullable: true });
  private readonly query = toSignal(this.search.valueChanges, { initialValue: "" });
  protected readonly poolCase = signal<string | null>(null);
  protected readonly projectId = signal<number | null>(null);
  protected readonly selected = signal<number[]>([]);
  protected readonly title = computed(() => {
    switch (this.step()) {
      case "options":
        return "Распределить проекты";
      case "plan":
        return this.plan()?.shortages.length
          ? "Не все эксперты назначены"
          : this.plan()
            ? "Предпросмотр распределения"
            : "Автоматическое распределение";
      case "pools":
        return "Эксперты по кейсам";
      case "pool":
        return "Эксперты для кейса «" + (this.poolCase() ?? "Без выбранного кейса") + "»";
      case "project":
        return "Эксперты проекта";
    }
  });
  protected readonly roster = computed(() =>
    this.workspace().experts.filter(
      (expert): expert is ExpertRow & { id: number } =>
        expert.status === "joined" && typeof expert.id === "number" && !expert.isOrganizer,
    ),
  );
  protected readonly projects = computed(() => {
    const plan = this.plan();
    const projects = new Map<number, AllocationProjectInfo>();
    for (const row of [...(plan?.assignments ?? []), ...(plan?.shortages ?? [])]) {
      projects.set(row.projectId, row);
    }
    return [...projects.values()].map(project => ({
      ...project,
      additions: plan?.assignments.filter(row => row.projectId === project.projectId) ?? [],
      missing: plan?.shortages.find(row => row.projectId === project.projectId)?.missing ?? 0,
      existing: this.workspace().projects?.find(row => row.id === project.projectId)?.experts ?? [],
    }));
  });
  protected readonly activeProject = computed(() =>
    this.projects().find(row => row.projectId === this.projectId()),
  );
  protected readonly previousExperts = computed(() => {
    const active = new Set(
      this.workspace()
        .experts.filter(row => row.status === "joined")
        .map(row => row.id),
    );
    const query = this.query().trim().toLocaleLowerCase("ru");
    return (this.activeProject()?.existing ?? []).filter(
      row =>
        !active.has(row.expertId) &&
        `${row.name ?? ""} ${row.email}`.toLocaleLowerCase("ru").includes(query),
    );
  });
  protected readonly projectRoster = computed(() => {
    const project = this.activeProject();
    if (!project) return [];
    const pool = this.pools().find(item => item.caseName === project.caseName)?.expertIds ?? [];
    const existing = new Set(project.existing.map(expert => expert.expertId));
    const query = this.query().trim().toLocaleLowerCase("ru");
    return this.workspace()
      .experts.filter(expert =>
        `${expert.name ?? ""} ${expert.email}`.toLocaleLowerCase("ru").includes(query),
      )
      .map(expert => {
        const id = typeof expert.id === "number" && expert.status === "joined" ? expert.id : null;
        const assigned = id !== null && existing.has(id);
        let reason: string | null;
        if (id === null) reason = "Приглашение еще не принято";
        else if (assigned) reason = "Уже назначен — останется в составе";
        else if (expert.isOrganizer) reason = "Организатора можно назначить вручную";
        else if (!pool.includes(id)) reason = "Не выбран для этого кейса";
        else reason = this.projectCandidateReason(expert, id);
        return {
          expert,
          id,
          reason,
          checked: assigned || (id !== null && this.selected().includes(id)),
        };
      });
  });
  protected readonly poolCandidates = computed(() =>
    this.roster().filter(expert => this.scopeIncludes(expert, this.poolCase())),
  );
  protected readonly poolRoster = computed(() =>
    this.matchingRoster(expert => this.scopeIncludes(expert, this.poolCase())),
  );
  protected readonly poolMissing = computed(() => {
    const missing = new Map<string | null, number>();
    for (const project of this.workspace().projects ?? []) {
      if (project.experts.length < this.workspace().requiredEvaluators) {
        missing.set(project.caseName, (missing.get(project.caseName) ?? 0) + 1);
      }
    }
    return missing;
  });
  protected readonly poolHasExperts = computed(() =>
    [...this.poolMissing().keys()].every(name =>
      this.pools().some(pool => pool.caseName === name && pool.expertIds.length),
    ),
  );
  protected readonly canStartAllocation = computed(() =>
    this.defaultPools().some(
      pool => this.poolMissing().has(pool.caseName) && pool.expertIds.length > 0,
    ),
  );
  protected readonly hasOverrides = signal(false);
  private seed = 0;
  private activePools?: ExpertCasePool[];

  ngOnInit(): void {
    this.resetQuota();
    this.quota.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.quotaPreview.set(null));
    this.pools.set(this.defaultPools());
  }

  protected resetQuota(): void {
    this.quota.reset(this.workspace().requiredEvaluators ?? 1);
    this.quotaPreview.set(null);
    this.error.set("");
  }

  protected previewQuota(): void {
    const quota = this.quota.value;
    if (this.busy() || quota === null || this.quota.invalid || !this.quotaChanged()) return;
    this.perform(this.api.previewExpertQuota(this.programId(), quota), value => {
      this.quotaPreview.set(value);
    });
  }

  protected saveQuota(): void {
    const review = this.quotaPreview();
    if (!review || this.busy() || this.quota.value !== review.requiredEvaluators) return;
    this.perform(this.api.saveExpertQuota(this.programId(), review), value => {
      this.updated.emit(value);
      this.quota.reset(value.requiredEvaluators ?? 1);
      this.quotaPreview.set(null);
    });
  }

  protected openPool(caseName: string | null): void {
    this.poolCase.set(caseName);
    this.selected.set(this.pools().find(pool => pool.caseName === caseName)?.expertIds ?? []);
    this.show("pool");
  }

  protected selectAllPool(): void {
    this.selected.set(this.poolCandidates().map(expert => expert.id));
  }

  protected savePool(): void {
    this.pools.update(pools =>
      pools.map(pool =>
        pool.caseName === this.poolCase() ? { ...pool, expertIds: this.selected() } : pool,
      ),
    );
    this.show("pools");
  }

  protected setupPools(): void {
    this.pools.set(this.activePools ?? this.defaultPools());
    this.show("pools");
  }

  protected preview(custom = false): void {
    if (this.busy() || this.quotaChanged()) return;
    if (!this.poolMissing().size) {
      this.show("plan");
      return;
    }
    if (!custom && !this.canStartAllocation()) {
      this.setupPools();
      return;
    }
    const pools = custom
      ? this.pools().map(pool => ({ ...pool, expertIds: [...pool.expertIds] }))
      : undefined;
    this.calculate(pools, 0);
  }

  protected reroll(): void {
    const plan = this.plan();
    if (!plan?.canReroll || this.hasOverrides()) return;
    this.calculate(this.activePools, (this.seed + 1) % 2147483648, plan.planToken);
  }

  protected editProject(id: number): void {
    this.projectId.set(id);
    this.pools.set(this.activePools ?? this.defaultPools());
    this.selected.set(this.activeProject()?.additions.map(row => row.expertId) ?? []);
    this.show("project");
  }

  protected toggleSelected(id: number, checked: boolean): void {
    this.selected.update(ids => this.toggle(ids, id, checked));
  }

  protected saveProject(): void {
    const project = this.activeProject();
    if (
      !project ||
      this.selected().length + project.existing.length !== this.workspace().requiredEvaluators
    )
      return;
    const projectId = project.projectId;
    const overrides = new Map(
      this.projects().map(row => [row.projectId, row.additions.map(expert => expert.expertId)]),
    );
    overrides.set(projectId, this.selected());
    this.calculate(
      this.activePools,
      this.seed,
      undefined,
      [...overrides].map(([id, expertIds]) => ({ projectId: id, expertIds })),
    );
  }

  protected apply(): void {
    const plan = this.plan();
    if (!plan?.assignments.length || plan.shortages.length || this.busy()) return;
    this.perform(this.api.applyExpertAllocation(this.programId(), plan.planToken), value => {
      this.updated.emit(value);
      this.closed.emit();
    });
  }

  protected show(step: AllocationStep): void {
    this.focusPanel();
    this.error.set("");
    this.search.reset();
    this.step.set(step);
  }

  protected close(): void {
    if (!this.busy()) this.closed.emit();
  }

  private focusPanel(): void {
    // Кнопка текущего шага исчезнет или станет недоступна на время расчёта.
    this.panel().nativeElement.focus({ preventScroll: true });
  }

  private calculate(
    pools: ExpertCasePool[] | undefined,
    seed: number,
    previousPlanToken?: string,
    assignmentOverrides?: { projectId: number; expertIds: number[] }[],
  ): void {
    if (this.busy() || this.quotaChanged() || !this.roster().length) return;
    const expertIds = pools
      ? [...new Set(pools.flatMap(pool => pool.expertIds))]
      : this.roster().map(expert => expert.id);
    if (!expertIds.length) return;
    this.focusPanel();
    this.perform(
      this.api.previewExpertAllocation(this.programId(), {
        expertIds,
        casePools: pools,
        revision: this.workspace().revision,
        seed,
        previousPlanToken,
        assignmentOverrides,
      }),
      plan => {
        this.activePools = pools;
        this.seed = seed;
        this.hasOverrides.set(!!assignmentOverrides?.length);
        this.plan.set(plan);
        this.show("plan");
      },
    );
  }

  private projectCandidateReason(expert: ExpertRow, id: number): string | null {
    const currentProject = this.workspace().projects?.find(row => row.id === this.projectId());
    if (
      expert.userId &&
      (expert.userId === currentProject?.leaderId ||
        currentProject?.teamUserIds.includes(expert.userId))
    ) {
      return "Проект собственной команды";
    }
    if (
      !this.selected().includes(id) &&
      this.selected().length + (currentProject?.experts.length ?? 0) >=
        this.workspace().requiredEvaluators
    ) {
      return "Сначала снимите другого эксперта";
    }
    return null;
  }

  private scopeIncludes(expert: ExpertRow, caseName: string | null): boolean {
    return expert.allCases !== false || !!expert.caseNames?.includes(caseName);
  }

  private matchingRoster(eligible: (expert: ExpertRow & { id: number }) => boolean) {
    const query = this.query().trim().toLocaleLowerCase("ru");
    return this.roster().filter(
      expert =>
        eligible(expert) &&
        `${expert.name ?? ""} ${expert.email}`.toLocaleLowerCase("ru").includes(query),
    );
  }

  private defaultPools(): ExpertCasePool[] {
    const cases = new Set((this.workspace().projects ?? []).map(project => project.caseName));
    return [...cases].map(caseName => ({
      caseName,
      expertIds: this.roster()
        .filter(expert => this.scopeIncludes(expert, caseName))
        .map(expert => expert.id),
    }));
  }

  private toggle(ids: number[], id: number, checked: boolean): number[] {
    return checked ? [...new Set([...ids, id])] : ids.filter(value => value !== id);
  }

  private perform<T>(request: Observable<T>, accept: (value: T) => void): void {
    this.busy.set(true);
    this.busyChange.emit(true);
    this.error.set("");
    request
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.busy.set(false);
          this.busyChange.emit(false);
        }),
      )
      .subscribe({
        next: accept,
        error: failure => this.error.set(evaluationError(failure)),
      });
  }
}
