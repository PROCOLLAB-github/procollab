/** @format */

import { computed, DestroyRef, inject, Injectable, signal } from "@angular/core";
import { Validators } from "@angular/forms";
import { NavService } from "@api/shared/nav.service";
import {
  EMPTY,
  combineLatest,
  distinctUntilChanged,
  finalize,
  forkJoin,
  map,
  Observable,
  of,
  switchMap,
  tap,
} from "rxjs";
import { Project } from "@domain/project/project.model";
import { ActivatedRoute, Router } from "@angular/router";
import { Goal } from "@domain/project/goals.model";
import { Partner } from "@domain/project/partner.model";
import { Resource } from "@domain/project/resource.model";
import { Invite } from "@domain/invite/invite.model";
import { HttpErrorResponse } from "@angular/common/http";
import { ValidationService } from "@corelib";
import { SnackbarService } from "@domain/shared/snackbar.service";
import { takeUntilDestroyed, toObservable } from "@angular/core/rxjs-interop";
import { SkillsRepositoryPort as SkillsService } from "@domain/skills/ports/skills.repository.port";
import { ProjectFormService } from "./project-form.service";
import { ProjectGoalService } from "./project-goals.service";
import { ProjectPartnerService } from "./project-partner.service";
import { ProjectResourceService } from "./project-resources.service";
import { ProjectAchievementsService } from "./project-achievements.service";
import { ProjectAdditionalService } from "./project-additional.service";
import { ProjectsEditUIInfoService } from "./ui/projects-edit-ui-info.service";
import { ProjectVacancyUIService } from "./ui/project-vacancy-ui.service";
import { ProjectTeamUIService } from "./ui/project-team-ui.service";
import { ProjectContactsService } from "./project-contacts.service";
import { ProjectVacancyService } from "./project-vacancy.service";
import { LoggerService } from "@core/lib/services/logger/logger.service";
import { IndustryRepositoryPort } from "@domain/industry/ports/industry.repository.port";
import { AssignProjectProgramUseCase } from "../../../program/use-cases/assign-project-program";
import { DeleteProjectUseCase } from "../../use-cases/delete-project.use-case";
import { UpdateFormUseCase } from "../../use-cases/update-form.use-case";
import {
  AsyncState,
  failure,
  initial,
  isLoading,
  loading,
  success,
} from "@domain/shared/async-state";
import { AppRoutes } from "@api/paths/app-routes";
import { SearchesService } from "@api/searches/searches.service";
import { ProjectStepService } from "@api/project/project-step.service";
import { EditStep } from "@core/lib/models/edit-step";

/** Фасад редактирования проекта: сбор/отправка формы, привязка к программе, удаление, поиск навыков. */
@Injectable()
export class ProjectsEditInfoService {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly searchesService = inject(SearchesService);
  private readonly navService = inject(NavService);
  private readonly validationService = inject(ValidationService);
  private readonly snackBarService = inject(SnackbarService);
  private readonly logger = inject(LoggerService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly projectStepService = inject(ProjectStepService);
  private readonly projectTeamUIService = inject(ProjectTeamUIService);
  private readonly projectVacancyUIService = inject(ProjectVacancyUIService);
  private readonly projectsEditUIInfoService = inject(ProjectsEditUIInfoService);
  private readonly projectFormService = inject(ProjectFormService);
  private readonly projectVacancyService = inject(ProjectVacancyService);
  private readonly projectGoalsService = inject(ProjectGoalService);

  private readonly industryRepository = inject(IndustryRepositoryPort);
  private readonly skillsService = inject(SkillsService);

  private readonly projectPartnerService = inject(ProjectPartnerService);
  private readonly projectResourceService = inject(ProjectResourceService);

  private readonly projectAchievementsService = inject(ProjectAchievementsService);
  private readonly projectAdditionalService = inject(ProjectAdditionalService);
  private readonly projectContactsService = inject(ProjectContactsService);

  private readonly assignProjectProgramUseCase = inject(AssignProjectProgramUseCase);
  private readonly deleteProjectUseCase = inject(DeleteProjectUseCase);
  private readonly updateFormUseCase = inject(UpdateFormUseCase);

  private readonly explicitLink = signal(false);
  readonly sections = computed(
    () =>
      this.projectAdditionalService.sections() ??
      (this.explicitLink() ? undefined : this.invitationProject()?.partnerProgram?.sections),
  );
  private readonly sharedProject = computed(
    () => (this.invitationProject()?.partnerProgram?.programLinkCount ?? 0) > 1,
  );
  readonly projectLinkQuery = computed(() => {
    const programLinkId = this.explicitLink() ? this.activeProgramLinkId() : null;
    return programLinkId ? { programLinkId } : {};
  });
  readonly programFieldsInMain = computed(
    () =>
      this.sections()?.programData === false &&
      (this.projectAdditionalService.partnerProgramFields().length > 0 ||
        this.projectAdditionalService.pending() ||
        this.projectAdditionalService.loadFailed()),
  );
  readonly additionalUploading = this.projectAdditionalService.uploading;
  readonly editingStep = this.projectStepService.currentStep;

  isStepVisible(step: EditStep): boolean {
    const sections = this.sections();
    switch (step) {
      case "contacts":
        return sections?.partners !== false;
      case "achievements":
        return sections?.achievements !== false;
      case "vacancies":
        return sections?.vacancies !== false;
      case "additional":
        return (this.explicitLink() || !this.sharedProject()) && sections?.programData !== false;
      default:
        return true;
    }
  }

  // Получаем сигналы из сервиса
  readonly achievements = this.projectFormService.achievements;

  // Id связи проекта и программы
  readonly activeProgramLinkId = this.projectAdditionalService.activeProgramLinkId;
  private readonly leaderId = this.projectsEditUIInfoService.leaderId;

  readonly isCompetitive = this.projectAdditionalService.isCompetitive;
  readonly submitted = this.projectAdditionalService.submitted;
  private readonly isProjectAssignToProgram =
    this.projectsEditUIInfoService.isProjectAssignToProgram;

  private readonly fromProgram = this.projectsEditUIInfoService.fromProgram;
  private readonly fromProgramOpen = this.projectsEditUIInfoService.fromProgramOpen;

  // Получаем форму проекта из сервиса
  readonly projectForm = this.projectFormService.getForm();

  // Получаем форму дополнительных полей из сервиса
  readonly additionalForm = this.projectAdditionalService.getAdditionalForm();

  // Геттеры для работы с целями
  readonly goals = computed(() => this.projectGoalsService.goals);

  readonly partners = computed(() => this.projectPartnerService.partners);

  readonly resources = computed(() => this.projectResourceService.resources);

  // Observables для данных
  readonly industries$ = toObservable(this.industryRepository.industries).pipe(
    map(industries =>
      industries.map(industry => ({ value: industry.id, id: industry.id, label: industry.name })),
    ),
    takeUntilDestroyed(this.destroyRef),
  );

  readonly invitationProject = signal<Project | null>(null);
  readonly profileId = signal<number>(+this.route.snapshot.params["projectId"]);

  // Сигналы для управления состоянием
  readonly inlineSkills = this.searchesService.inlineSkills;
  readonly nestedSkills$ = this.skillsService.getSkillsNested();

  // Состояние отправки форм
  readonly submitMode = signal<"draft" | "published" | null>(null);

  readonly projSubmitInitiated = signal<boolean>(false);
  readonly projFormIsSubmitting$ = signal<AsyncState<void>>(initial());

  readonly projFormIsSubmittingAsDraft = computed(
    () => this.submitMode() === "draft" && isLoading(this.projFormIsSubmitting$()),
  );
  readonly projFormIsSubmittingAsPublished = computed(
    () => this.submitMode() === "published" && isLoading(this.projFormIsSubmitting$()),
  );

  readonly openGroupIds = signal<Set<number>>(new Set());

  readonly hasOpenSkillsGroups = computed(() => this.openGroupIds().size > 0);

  initializationEditInfo(): void {
    this.navService.setNavTitle("Создание проекта");

    // Получение текущего шага редактирования из query параметров
    this.setupEditingStep();

    // Получение Id лидера проекта
    this.setupLeaderIdSubscription();
  }

  initializationLoadingProjectData(): void {
    this.loadProgramTagsAndProject();
  }

  // Методы для управления состоянием ошибок через сервис
  setAssignProjectToProgramError(error: { non_field_errors: string[] }): void {
    this.projectAdditionalService.setAssignProjectToProgramError(error);
  }

  assignProjectToProgram(): void {
    this.assignProjectProgramUseCase
      .execute(
        Number(this.route.snapshot.paramMap.get("projectId")),
        this.projectForm.get("partnerProgramId")?.value,
      )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: r => {
          if (!r.ok) {
            if (r.error.cause instanceof HttpErrorResponse) {
              if (r.error.cause.status >= 500) {
                this.setAssignProjectToProgramError({
                  non_field_errors: ["Произошла ошибка на сервере. Попробуйте позже."],
                });
              } else if (r.error.cause.status === 400) {
                const message = r.error.cause.error?.non_field_errors?.[0];
                this.snackBarService.error(message ?? "Не удалось привязать проект к программе");
              }
            }
            return;
          }

          this.projectsEditUIInfoService.applyOpenAssignProjectModal(r.value);
          this.router.navigate([AppRoutes.projects.edit(r.value.newProjectId)], {
            queryParams: { editingStep: "main" },
          });
        },
      });
  }

  onGroupToggled(isOpen: boolean, skillsGroupId: number): void {
    this.openGroupIds.update(set => {
      const next = new Set(set);
      next.clear();
      if (isOpen) next.add(skillsGroupId);
      return next;
    });
  }

  deleteProject(): void {
    const programId = this.projectForm.get("partnerProgramId")?.value;

    this.deleteProjectUseCase
      .execute(Number(this.route.snapshot.paramMap.get("projectId")))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: result => {
          if (!result.ok) {
            return;
          }

          if (this.fromProgram()) {
            this.router.navigateByUrl(AppRoutes.program.detail(programId));
          } else {
            this.router.navigateByUrl(AppRoutes.projects.my());
          }
        },
      });
  }

  saveProjectAsPublished(): void {
    if (this.frozenSubmission()) return;
    if (this.projectFormService.coverResetPending) return;
    if (isLoading(this.projFormIsSubmitting$()) || !this.additionalContextReady()) return;
    if (!this.submissionAvailable()) return;
    this.projectForm.get("draft")?.patchValue(false);
    this.submitMode.set("published");

    if (!this.validateProjectForms(false)) return;

    if (!this.isCompetitive() || this.projectAdditionalService.submitted()) {
      this.projFormIsSubmitting$.set(loading());
      if (this.activeProgramLinkId() && !this.projectAdditionalService.submitted()) {
        this.sendAdditionalFields(this.activeProgramLinkId()!, false);
      } else this.submitProjectForm();
      return;
    }

    this.projectsEditUIInfoService.applySendDescision();
  }

  saveProjectAsDraft(): void {
    if (this.frozenSubmission()) return;
    if (this.projectFormService.coverResetPending) return;
    if (isLoading(this.projFormIsSubmitting$()) || !this.additionalContextReady()) return;
    this.clearAllValidationErrors();
    this.projectForm.get("draft")?.patchValue(true);
    this.submitMode.set("draft");
    if (!this.validateProjectForms(true)) return;
    this.projFormIsSubmitting$.set(loading());

    if (this.activeProgramLinkId() && !this.projectAdditionalService.submitted()) {
      this.sendAdditionalFields(this.activeProgramLinkId()!, false);
    } else {
      this.submitProjectForm();
    }
  }

  /** Сохраняет форму; перед публикацией подтверждает намеренную очистку файлов в режиме черновика. */
  submitProjectForm(): void {
    if (this.frozenSubmission()) return;
    if (this.projectFormService.coverResetPending) return;
    if (!this.additionalContextReady()) return;
    const isDraft = this.projectForm.get("draft")?.value === true;
    // Поля могли измениться, пока сохранялись дополнительные сведения программы.
    if (!this.validateProjectForms(isDraft)) return;

    const projectId = Number(this.route.snapshot.paramMap.get("projectId"));
    this.persistProject(projectId, isDraft)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.completeSubmitedProjectForm(projectId),
        error: err => this.handleProjectSubmitError(err),
      });
  }

  private persistProject(projectId: number, isDraft: boolean): Observable<unknown> {
    const rawPayload = this.projectFormService.getFormValue();
    const payload = { ...rawPayload, draft: isDraft };
    if (this.activeProgramLinkId()) {
      if (this.additionalForm.get("project_description")) delete payload.description;
      if (this.additionalForm.get("project_presentation")) delete payload.presentationAddress;
    }
    // Редактирование проверенной связи не является командой привязки/отвязки.
    // Сохраняем control и отдельный сценарий привязки, не изменяя исходные данные формы.
    if (this.activeProgramLinkId() || this.sharedProject()) delete payload.partnerProgramId;
    if (!this.isStepVisible("achievements")) delete payload.achievements;
    if (this.isStepVisible("vacancies") && this.projectVacancyUIService.isDirty()) {
      this.projectVacancyService.submitVacancy(projectId);
    }

    return this.saveProjectPayload(projectId, payload, isDraft).pipe(
      switchMap(result => {
        if (!result.ok) {
          const cause = result.error.kind === "unknown" ? result.error.cause : result.error;
          this.handleProjectSubmitError(cause);
          return EMPTY;
        }

        return this.saveOrEditGoals(projectId);
      }),
      switchMap(() => (this.isStepVisible("contacts") ? this.savePartners(projectId) : of(null))),
      switchMap(() =>
        this.isStepVisible("contacts") ? this.saveOrEditResources(projectId) : of(null),
      ),
    );
  }

  /**
   * Backend принимает пустые файловые поля только с draft: true. Сначала явно
   * сохраняем очистку и ждём подтверждения, затем публикуем без этих полей.
   * Простое удаление ключей из payload могло бы скрыть несохранённую очистку
   * после сетевой ошибки. Остальные поля и серверные правила не меняются.
   */
  private saveProjectPayload(projectId: number, payload: Partial<Project>, isDraft: boolean) {
    const clearedFiles: Partial<Project> = {};
    const publicationPayload = { ...payload };
    for (const field of ["presentationAddress", "coverImageAddress"] as const) {
      if (payload[field] === "") {
        clearedFiles[field] = "";
        delete publicationPayload[field];
      }
    }
    if (isDraft || Object.keys(clearedFiles).length === 0) {
      return this.updateFormUseCase.execute({ id: projectId, data: payload });
    }
    return this.updateFormUseCase
      .execute({ id: projectId, data: { ...clearedFiles, draft: true } })
      .pipe(
        switchMap(result =>
          result.ok
            ? this.updateFormUseCase.execute({ id: projectId, data: publicationPayload })
            : of(result),
        ),
      );
  }

  closeSendingDescisionModal(): void {
    this.projectsEditUIInfoService.applyCloseSendDescisionModal();
    if (this.frozenSubmission()) return;
    if (isLoading(this.projFormIsSubmitting$()) || !this.additionalContextReady()) return;
    if (!this.submissionAvailable()) return;
    if (!this.validateProjectForms(false)) return;
    this.projFormIsSubmitting$.set(loading());
    if (this.projectAdditionalService.submitted()) this.submitProjectForm();
    else if (this.activeProgramLinkId())
      this.sendAdditionalFields(this.activeProgramLinkId()!, this.isCompetitive());
  }

  loadProgramTagsAndProject(): void {
    // Сброс состояния перед загрузкой
    this.isProjectAssignToProgram.set(false);

    this.route.data
      .pipe(
        map(d => d["data"]),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(
        ([project, goals, partners, resources, invites]: [
          Project,
          Goal[],
          Partner[],
          Resource[],
          Invite[],
        ]) => {
          // Используем сервис для инициализации данных проекта
          this.projectFormService.initializeProjectData(project);
          this.projectAchievementsService.syncAchievementsItems(
            this.projectFormService.achievements,
          );
          this.projectGoalsService.initializeGoalsFromProject(goals);
          this.projectPartnerService.initializePartnerFromProject(partners);
          this.projectResourceService.initializeResourcesFromProject(resources);
          this.projectTeamUIService.applySetInvites(invites);
          this.projectTeamUIService.applySetCollaborators(project.collaborators);

          // Синхронизируем ссылки после инициализации данных проекта
          this.projectContactsService.syncLinksItems(this.projectFormService.links);

          this.projectVacancyUIService.applySetVacancies(project.vacancies);
        },
      );

    // Params change before the new resolver data arrives. Clear the old relation immediately,
    // and wait for a matching resolved Project before requesting canonical definitions.
    combineLatest([this.route.params, this.route.queryParams, this.route.data])
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(([params, query, data]) => {
        const id = Number(params["projectId"]);
        const project: Project | undefined = data["data"]?.[0];
        const matches = Number.isSafeInteger(id) && id > 0 && project?.id === id;
        if (this.profileId() !== id) this.projectTeamUIService.applyCloseInviteModal();
        this.profileId.set(id);
        this.invitationProject.set(matches ? project : null);
        this.explicitLink.set(!!query["programLinkId"]);
        this.projectAdditionalService.setContext(
          matches ? id : null,
          query["programLinkId"],
          this.explicitLink() || this.sharedProject()
            ? undefined
            : project?.partnerProgram?.programLinkId,
        );
        this.isProjectAssignToProgram.set(this.projectAdditionalService.hasProgramLink());
      });
  }

  onSearchSkill(query: string): void {
    this.searchesService.onSearchSkill(query);
  }

  private setupEditingStep(): void {
    const stepFromUrl = this.route.snapshot.queryParams["editingStep"] as EditStep;
    if (stepFromUrl) {
      this.projectStepService.setStepFromRoute(stepFromUrl);
    }

    this.route.queryParams.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(params => {
      const step = params["editingStep"] as EditStep;
      this.fromProgram.set(params["fromProgram"]);

      const seen = this.projectsEditUIInfoService.hasSeenFromProgramModal();
      // Заявка с явной связью уже открывает данные нужного конкурса.
      // fromProgram по-прежнему нужен для возврата к программе.
      if (this.fromProgram() && !params["programLinkId"] && !seen) {
        this.fromProgramOpen.set(true);
        this.projectsEditUIInfoService.markSeenFromProgramModal();
      } else {
        this.fromProgramOpen.set(false);
      }

      if (step && step !== this.editingStep()) {
        this.projectStepService.setStepFromRoute(step);
      }
    });
  }

  private setupLeaderIdSubscription(): void {
    this.route.data
      .pipe(
        distinctUntilChanged(),
        map(d => d["data"]),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(([project]: [Project]) => {
        this.leaderId.set(project.leader);
      });
  }

  private readonly relaxedRequiredFields = new Set<string>();

  /** Проверка до запросов и повторно после асинхронного сохранения полей программы. */
  private validateProjectForms(isDraft: boolean): boolean {
    // В редакторе конкретной заявки обязательные ответы задаёт форма программы.
    // Одного параметра в адресе недостаточно — связь с проектом должен подтвердить API.
    const linked = !!this.activeProgramLinkId();
    const application = linked && (this.isCompetitive() || this.explicitLink());
    // В обоих режимах описание из анкеты заменяет скрытое общее поле.
    const programDescription = linked && !!this.additionalForm.get("project_description");
    for (const key of [
      "region",
      "industryId",
      "description",
      "coverImageAddress",
      "targetAudience",
      "problem",
    ]) {
      const field = this.projectForm.get(key);
      if (!field) continue;
      const relaxed = application || (key === "description" && programDescription);
      if (relaxed && field.hasValidator(Validators.required)) {
        this.relaxedRequiredFields.add(key);
        field.removeValidators(Validators.required);
      } else if (!relaxed && this.relaxedRequiredFields.delete(key)) {
        field.addValidators(Validators.required);
      } else if (!relaxed) continue;
      field.updateValueAndValidity({ onlySelf: true, emitEvent: false });
    }
    this.projectForm.updateValueAndValidity({ emitEvent: false });
    const ignoreAchievements = !this.isStepVisible("achievements") && this.achievements.enabled;
    if (ignoreAchievements) this.achievements.disable({ emitEvent: false });
    const projectValid = this.validationService.getFormValidation(this.projectForm);
    if (ignoreAchievements) this.achievements.enable({ emitEvent: false });
    const additionalValid =
      isDraft ||
      this.projectAdditionalService.submitted() ||
      this.validationService.getFormValidation(this.additionalForm);
    const vacancyInvalid =
      this.isStepVisible("vacancies") && this.projectVacancyUIService.applyValidateForm();
    if (projectValid && additionalValid && !vacancyInvalid) return true;

    this.projectForm.markAllAsTouched();
    if (!isDraft) this.additionalForm.markAllAsTouched();
    this.projSubmitInitiated.set(!isDraft);
    this.submitMode.set(null);
    this.projFormIsSubmitting$.set(initial());
    this.snackBarService.error("Проверьте обязательные поля и исправьте ошибки перед сохранением.");
    this.projectStepService.setStepFromRoute(
      !additionalValid
        ? this.isStepVisible("additional")
          ? "additional"
          : "main"
        : !projectValid
          ? this.isStepVisible("achievements") && this.achievements.invalid
            ? "achievements"
            : "main"
          : "vacancies",
    );
    return false;
  }

  private clearAllValidationErrors(): void {
    // Очистка основной формы
    this.projectFormService.clearAllValidationErrors();
    this.projectAchievementsService.clearAllAchievementsErrors(this.achievements);

    // Очистка ошибок целей теперь входит в clearAllValidationErrors() ProjectFormService
  }

  private saveOrEditGoals(projectId: number) {
    const goals = this.goals().value as Goal[];

    const newGoals = goals.filter(g => !g.id);
    const existingGoals = goals.filter(g => g.id);

    const requests: Observable<any>[] = [];

    if (newGoals.length > 0) {
      requests.push(this.projectGoalsService.saveGoals(projectId, newGoals));
    }

    if (existingGoals.length > 0) {
      requests.push(this.projectGoalsService.editGoals(projectId, existingGoals));
    }

    if (requests.length === 0) {
      return of(null);
    }

    return forkJoin(requests).pipe(
      tap(() => {
        this.projectGoalsService.syncGoalItems(this.projectGoalsService.goals);
      }),
    );
  }

  private savePartners(projectId: number) {
    const partners = this.partners().value;

    if (!partners.length) {
      return of([]);
    }

    return this.projectPartnerService.savePartners(projectId);
  }

  private saveOrEditResources(projectId: number) {
    const resources = this.resources().value;
    const hasExistingResources = resources.some((r: Resource) => r.id != null);

    if (!resources.length) {
      return of([]);
    }

    return hasExistingResources
      ? this.projectResourceService.editResources(projectId)
      : this.projectResourceService.saveResources(projectId);
  }

  private completeSubmitedProjectForm(projectId: number) {
    this.snackBarService.success("данные успешно сохранены");
    this.submitMode.set(null);
    this.projFormIsSubmitting$.set(success(undefined));
    const queryParams = this.projectLinkQuery();
    const detailRoute = AppRoutes.projects.detail(projectId);
    this.router.navigateByUrl(
      queryParams.programLinkId
        ? this.router.createUrlTree([detailRoute], { queryParams })
        : detailRoute,
    );
  }

  private handleProjectSubmitError(error?: unknown): void {
    this.submitMode.set(null);
    this.projFormIsSubmitting$.set(failure("ошибка при сохранении данных"));
    this.snackBarService.error("ошибка при сохранении данных");

    if (
      error instanceof HttpErrorResponse &&
      Array.isArray(error.error?.error) &&
      error.error.error.includes("Срок подачи проектов в программу завершен.")
    ) {
      this.projectsEditUIInfoService.applyOpenSendDescisionLateModal();
    }
  }

  private additionalContextReady(): boolean {
    if (this.additionalUploading()) return false;
    if (!this.projectAdditionalService.hasProgramLink() || this.activeProgramLinkId()) return true;
    this.projectStepService.setStepFromRoute(
      this.isStepVisible("additional") ? "additional" : "main",
    );
    this.projFormIsSubmitting$.set(failure("additional_fields_unavailable"));
    return false;
  }

  /** A closed competitive link must never silently fall through to normal publishing. */
  private submissionAvailable(): boolean {
    if (
      !this.isCompetitive() ||
      this.projectAdditionalService.submitted() ||
      this.projectAdditionalService.canSubmit()
    ) {
      return true;
    }
    this.projFormIsSubmitting$.set(failure("submission_unavailable"));
    if (!this.projectAdditionalService.submissionOpen()) {
      this.projectsEditUIInfoService.applyOpenSendDescisionLateModal();
    } else {
      this.snackBarService.error(
        "Сейчас проект нельзя сдать. Обновите дополнительные сведения программы.",
      );
    }
    return false;
  }

  private frozenSubmission(): boolean {
    if (!this.isCompetitive() || !this.submitted()) return false;
    this.snackBarService.error("Проект зафиксирован после сдачи в программу.");
    return true;
  }

  private sendAdditionalFields(programLinkId: number, submit: boolean): void {
    let fieldsSaved = false;
    const projectId = this.profileId();
    const keepDraft = this.invitationProject()?.draft !== false;
    const beforeSubmit = () => {
      if (
        this.activeProgramLinkId() !== programLinkId ||
        this.profileId() !== projectId ||
        this.projectFormService.coverResetPending ||
        !this.additionalContextReady() ||
        !this.submissionAvailable() ||
        !this.validateProjectForms(false)
      )
        return EMPTY;
      // Только команда сдачи переводит конкурсный черновик в опубликованное состояние.
      return this.persistProject(projectId, keepDraft);
    };
    this.projectAdditionalService
      .save(programLinkId, submit, submit ? beforeSubmit : undefined)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          if (!fieldsSaved && isLoading(this.projFormIsSubmitting$()))
            this.projFormIsSubmitting$.set(initial());
        }),
      )
      .subscribe({
        error: err => this.handleProjectSubmitError(err),
        next: result => {
          if (!result.ok) {
            this.projFormIsSubmitting$.set(failure(result.error.kind));
            if (result.error.kind === "submission_closed") {
              this.projectsEditUIInfoService.applyOpenSendDescisionLateModal();
            }
            this.projectStepService.setStepFromRoute(
              this.isStepVisible("additional") ? "additional" : "main",
            );
            return;
          }
          fieldsSaved = true;
          if (submit) this.completeSubmitedProjectForm(projectId);
          else this.submitProjectForm();
        },
      });
  }
}
