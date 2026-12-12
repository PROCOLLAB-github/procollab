/** @format */
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  output,
  signal,
} from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { FormControl, ReactiveFormsModule, Validators } from "@angular/forms";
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
  ButtonDirective,
  ChoiceDirective,
  DialogHeaderComponent,
  FieldDirective,
} from "@uilib";

type AllocationStep = "options" | "plan" | "pools" | "project";

@Component({
  selector: "app-expert-allocation",
  imports: [
    AlertDirective,
    ButtonDirective,
    ChoiceDirective,
    DialogHeaderComponent,
    FieldDirective,
    ModalComponent,
    ReactiveFormsModule,
  ],
  templateUrl: "./expert-allocation.component.html",
  styleUrl: "./expert-allocation.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ExpertAllocationComponent {
  readonly programId = input.required<number>();
  readonly workspace = input.required<ExpertWorkspace>();
  readonly updated = output<ExpertWorkspace>();
  readonly closed = output<void>();
  readonly busyChange = output<boolean>();

  private readonly api = inject(EvaluationUseCase);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly step = signal<AllocationStep>("options");
  protected readonly plan = signal<ExpertAllocationPlan | null>(null);
  protected readonly pools = signal<ExpertCasePool[]>([]);
  protected readonly error = signal("");
  protected readonly busy = signal(false);
  protected readonly quota = new FormControl(1, {
    nonNullable: true,
    validators: [
      Validators.required,
      Validators.min(1),
      Validators.max(1000),
      Validators.pattern(/^\d+$/),
    ],
  });
  protected readonly quotaPreview = signal<ExpertQuotaPreview | null>(null);
  protected readonly projectId = signal<number | null>(null);
  protected readonly selected = signal<number[]>([]);
  protected readonly titles: Record<AllocationStep, string> = {
    options: "Распределить проекты",
    plan: "Предпросмотр распределения",
    pools: "Эксперты по кейсам",
    project: "Изменить экспертов проекта",
  };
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
  protected readonly projectRoster = computed(() => {
    const project = this.activeProject();
    if (!project) return [];
    const pool = this.pools().find(item => item.caseName === project.caseName)?.expertIds ?? [];
    const existing = new Set(project.existing.map(expert => expert.expertId));
    return this.roster().filter(expert => pool.includes(expert.id) && !existing.has(expert.id));
  });
  protected readonly poolHasExperts = computed(() =>
    this.pools().some(pool => pool.expertIds.length),
  );
  private seed = 0;
  private activePools?: ExpertCasePool[];
  private previousOverrides?: { projectId: number; expertIds: number[] }[];

  ngOnInit(): void {
    this.resetQuota();
    this.pools.set(this.defaultPools());
  }

  protected resetQuota(): void {
    this.quota.reset(this.workspace().requiredEvaluators ?? 1);
    this.quotaPreview.set(null);
    this.error.set("");
  }

  protected quotaChanged(): boolean {
    return this.quota.value !== this.workspace().requiredEvaluators;
  }

  protected previewQuota(): void {
    if (this.busy() || this.quota.invalid || !this.quotaChanged()) return;
    this.perform(this.api.previewExpertQuota(this.programId(), this.quota.value), value => {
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

  protected changePool(pool: ExpertCasePool, id: number, checked: boolean): void {
    this.pools.update(pools =>
      pools.map(item =>
        item.caseName === pool.caseName
          ? { ...item, expertIds: this.toggle(item.expertIds, id, checked) }
          : item,
      ),
    );
  }

  protected setupPools(): void {
    this.pools.set(this.activePools ?? this.defaultPools());
    this.show("pools");
  }

  protected preview(custom = false): void {
    const pools = custom
      ? this.pools().map(pool => ({ ...pool, expertIds: [...pool.expertIds] }))
      : undefined;
    this.calculate(pools, 0);
  }

  protected reroll(): void {
    const plan = this.plan();
    if (!plan?.canReroll) return;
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
    const projectId = this.projectId();
    if (projectId === null) return;
    const overrides = new Map(this.previousOverrides?.map(row => [row.projectId, row.expertIds]));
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
    if (!plan?.assignments.length || this.busy()) return;
    this.perform(this.api.applyExpertAllocation(this.programId(), plan.planToken), value => {
      this.updated.emit(value);
      this.closed.emit();
    });
  }

  protected show(step: AllocationStep): void {
    this.error.set("");
    this.step.set(step);
  }

  protected close(): void {
    if (!this.busy()) this.closed.emit();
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
        this.previousOverrides = assignmentOverrides;
        this.plan.set(plan);
        this.show("plan");
      },
    );
  }

  private defaultPools(): ExpertCasePool[] {
    const cases = new Set((this.workspace().projects ?? []).map(project => project.caseName));
    return [...cases].map(caseName => ({
      caseName,
      expertIds: this.roster()
        .filter(expert => expert.allCases !== false || expert.caseNames?.includes(caseName))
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
