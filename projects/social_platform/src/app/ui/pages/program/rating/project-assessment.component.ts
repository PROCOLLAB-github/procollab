/** @format */
import { HttpErrorResponse, HttpParams } from "@angular/common/http";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from "@angular/core";
import { takeUntilDestroyed, toSignal } from "@angular/core/rxjs-interop";
import { FormControl, FormRecord } from "@angular/forms";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { finalize, Subscription } from "rxjs";
import { AppRoutes } from "@api/paths/app-routes";
import { ProgramDetailMainUIInfoService } from "@api/program/facades/detail/ui/program-detail-main-ui-info.service";
import { GetProjectRatingsUseCase } from "@api/program/use-cases/get-project-ratings.use-case";
import { RateProjectUseCase } from "@api/program/use-cases/rate-project.use-case";
import { ProjectRate } from "@domain/project/project-rate";
import { evaluationCriteriaForm } from "@utils/evaluation-criterion-control";
import { presentationHref } from "@utils/program-case-analytics";
import { AlertDirective, ButtonDirective } from "@uilib";
import { AssessmentFormComponent } from "./assessment-form/assessment-form.component";

type AssessmentValues = Record<string, string | number | boolean>;

@Component({
  selector: "app-project-assessment",
  imports: [RouterLink, AlertDirective, ButtonDirective, AssessmentFormComponent],
  templateUrl: "./project-assessment.component.html",
  styleUrl: "./project-assessment.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProjectAssessmentComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly detail = inject(ProgramDetailMainUIInfoService);
  private readonly getProjects = inject(GetProjectRatingsUseCase);
  private readonly rate = inject(RateProjectUseCase);
  private readonly destroyRef = inject(DestroyRef);
  private readonly params = toSignal(this.route.paramMap, {
    initialValue: this.route.snapshot.paramMap,
  });
  private readonly parentParams = toSignal(this.route.parent!.paramMap, {
    initialValue: this.route.parent!.snapshot.paramMap,
  });
  private readonly query = toSignal(this.route.queryParamMap, {
    initialValue: this.route.snapshot.queryParamMap,
  });
  private readonly ids = computed(
    () => ({
      programId: Number(this.params().get("programId") ?? this.parentParams().get("programId")),
      projectId: Number(this.params().get("projectId")),
    }),
    { equal: (a, b) => a.programId === b.programId && a.projectId === b.projectId },
  );
  private readonly fieldsForm = viewChild(AssessmentFormComponent);
  private request?: Subscription;
  private sequence = 0;
  protected readonly form = signal(new FormRecord<FormControl>({}));
  protected readonly project = signal<ProjectRate | null>(null);
  protected readonly loading = signal(false);
  protected readonly saving = signal(false);
  protected readonly unavailable = signal(false);
  protected readonly loadError = signal("");
  protected readonly saveError = signal("");
  protected readonly deadline = signal(false);
  protected readonly stale = signal(false);
  protected readonly saved = signal(false);
  protected readonly paths = AppRoutes;
  protected readonly presentationHref = presentationHref;
  protected readonly editing = signal(false);
  protected readonly returnUrl = computed(() => {
    const url = this.query().get("returnUrl");
    const cabinet = AppRoutes.office.evaluation();
    return this.router.parseUrl(url === cabinet || url?.startsWith(cabinet + "?") ? url : cabinet);
  });
  protected readonly editable = computed(() => {
    const project = this.project();
    return (
      !!project?.criterias.length &&
      project.canRate !== false &&
      !this.deadline() &&
      !this.detail.evaluationDateExpired()
    );
  });
  protected readonly blockedMessage = computed(() => {
    const project = this.project();
    if (!project) return "";
    if (this.deadline() || this.detail.evaluationDateExpired()) return "Срок оценивания завершён.";
    if (!project.criterias.length) return "Критерии оценивания пока не настроены.";
    if (project.canRate !== false) return "";
    switch (project.blockedReason) {
      case "evaluation_deadline_passed":
      case "evaluation_closed":
      case "deadline":
        return "Срок оценивания завершён.";
      case "not_submitted":
      case "draft":
        return "Проект ещё не сдан.";
      default:
        return project.blockedReason || "Оценивание этого проекта сейчас недоступно.";
    }
  });

  constructor() {
    effect(() => {
      const ids = this.ids();
      untracked(() => {
        this.saved.set(false);
        this.load(ids);
      });
    });
  }

  canLeave(): boolean {
    if (this.saving()) return false;
    return !this.editing() || !this.form().dirty || window.confirm("Выйти без сохранения оценки?");
  }

  protected reload(): void {
    if (this.canLeave()) this.load();
  }

  private load(ids = this.ids()): void {
    this.request?.unsubscribe();
    const sequence = ++this.sequence;
    this.project.set(null);
    this.form.set(evaluationCriteriaForm([]));
    this.editing.set(false);
    this.unavailable.set(false);
    this.loadError.set("");
    this.saveError.set("");
    this.stale.set(false);
    this.deadline.set(false);
    if (
      !Number.isSafeInteger(ids.programId) ||
      !Number.isSafeInteger(ids.projectId) ||
      ids.programId < 1 ||
      ids.projectId < 1
    ) {
      this.unavailable.set(true);
      this.loading.set(false);
      return;
    }
    this.loading.set(true);
    const params = new HttpParams().set("assigned_only", "1").set("project_id", ids.projectId);
    this.request = this.getProjects
      .execute(ids.programId, params)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(result => {
        if (sequence !== this.sequence) return;
        this.loading.set(false);
        if (!result.ok) {
          const cause = result.error.cause;
          this.loadError.set(
            cause instanceof HttpErrorResponse && [403, 404].includes(cause.status)
              ? "Проект не найден среди ваших назначений."
              : "Не удалось загрузить проект. Повторите попытку.",
          );
          return;
        }
        const project = result.value.results.find(row => row.id === ids.projectId);
        if (!project) {
          this.unavailable.set(true);
          return;
        }
        this.form.set(evaluationCriteriaForm(project.criterias));
        this.project.set(project);
        this.editing.set(!project.scored && this.editable());
      });
  }

  protected edit(): void {
    if (this.editable()) this.editing.set(true);
    this.saved.set(false);
  }

  protected save(): void {
    const project = this.project();
    const fields = this.fieldsForm();
    if (!project || !fields || !this.editing() || !this.editable() || this.saving() || this.stale())
      return;
    if (!fields.validateAndFocus()) return;
    const values: AssessmentValues = this.form().getRawValue();
    const ids = this.ids();
    const sequence = this.sequence;
    this.saving.set(true);
    this.saveError.set("");
    this.saved.set(false);
    this.rate
      .execute(project.id, project.criterias, values, project.criteriaRevision)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe(result => {
        if (sequence !== this.sequence) return;
        if (result.ok) {
          this.saved.set(true);
          this.load(ids);
          return;
        }
        const cause = result.error.cause;
        if (cause instanceof HttpErrorResponse && cause.status === 409) {
          if (cause.error?.error === "evaluation_deadline_passed") {
            this.deadline.set(true);
            this.editing.set(false);
            this.form.set(evaluationCriteriaForm(project.criterias));
            this.saveError.set("Срок оценивания завершился. Изменения не сохранены.");
            return;
          }
          this.stale.set(true);
          this.saveError.set("Критерии изменились. Обновите проект и проверьте оценку.");
          return;
        }
        this.saveError.set(
          "Не удалось сохранить оценку. Проверьте назначение и повторите попытку.",
        );
      });
  }
}
