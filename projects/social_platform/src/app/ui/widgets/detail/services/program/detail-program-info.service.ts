/** @format */

import { computed, DestroyRef, inject, Injectable, Injector, signal } from "@angular/core";
import { ProgramDetailMainUIInfoService } from "@api/program/facades/detail/ui/program-detail-main-ui-info.service";
import { ApplyProjectToProgramUseCase } from "@api/program/use-cases/apply-project-to-program.use-case";
import { GetProgramProjectAdditionalFieldsUseCase } from "@api/program/use-cases/get-program-project-additional-fields.use-case";
import {
  PartnerProgramFields,
  ProjectNewAdditionalProgramFields,
} from "@domain/program/partner-program-fields.model";

import { Router } from "@angular/router";
import { finalize, switchMap } from "rxjs";
import { ProjectFormService } from "@api/project/project-form.service";
import { Program, ProgramCurrentApplication } from "@domain/program/program.model";
import { LoggerService } from "@core/lib/services/logger/logger.service";
import { AppRoutes } from "@api/paths/app-routes";
import { PROGRAM_CASE_FIELD_NAME } from "@domain/program/program-case-field.const";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { GetSolutionContextUseCase } from "@api/solution/use-cases/solution.use-cases";
import {
  solutionApplicationRoute,
  solutionCreationBlockedMessage,
} from "@api/solution/solution-navigation";

@Injectable()
export class DetailProgramInfoService {
  private static readonly MIR_PROGRAM_NAME = "Кейс-чемпионат MIR";
  private static readonly MIR_REGISTRATION_LINK = "https://case-champ.ru/corporate#rec1176757836";

  private readonly router = inject(Router);
  private readonly logger = inject(LoggerService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly projectFormService = inject(ProjectFormService);
  private readonly programDetailMainUIInfoService = inject(ProgramDetailMainUIInfoService);

  private readonly applyProjectToProgramUseCase = inject(ApplyProjectToProgramUseCase);
  private readonly getProgramProjectAdditionalFieldsUseCase = inject(
    GetProgramProjectAdditionalFieldsUseCase,
  );

  private readonly injector = inject(Injector);

  readonly isProjectsPage = signal<boolean>(false);
  readonly isMembersPage = signal<boolean>(false);
  readonly isProjectsRatingPage = signal<boolean>(false);
  readonly isAnalyticsPage = signal<boolean>(false);
  readonly isPublishedSolutionsPage = signal(false);
  readonly additionalFields = signal<PartnerProgramFields[]>([]);
  readonly isAssignProjectToProgramModalOpen = signal(false);
  readonly isProgramEndedModalOpen = signal(false);
  readonly isProgramSubmissionProjectsEndedModalOpen = signal<boolean>(false);
  readonly assignProjectToProgramModalMessage = signal<string | null>(null);
  readonly registerDateExpired = this.programDetailMainUIInfoService.registerDateExpired;

  private readonly projectForm = this.projectFormService.getForm();

  readonly application = computed(
    () => this.programDetailMainUIInfoService.program()?.currentProjectApplication ?? null,
  );
  readonly applicationPending = signal(false);
  readonly applicationClosed = computed(() => {
    const program = this.programDetailMainUIInfoService.program();
    const deadline = program?.datetimeProjectSubmissionEnds || program?.datetimeRegistrationEnds;
    return (
      program?.solutionActionAvailable === false ||
      (!!deadline && Date.parse(deadline) < Date.now())
    );
  });
  readonly applicationLabel = computed(() =>
    this.programDetailMainUIInfoService.program()?.solutionStorageMode === "solution"
      ? "Моё решение"
      : this.application()?.submitted
        ? "вы подали проект"
        : this.application()
          ? "Продолжить черновик"
          : "Подать проект",
  );

  addNewProject(programId: number): void {
    const program = this.programDetailMainUIInfoService.program();
    if (!program || program.id !== programId || program.preview || !program.isUserMember) return;
    if (program.solutionStorageMode === "solution") {
      this.openSolution(programId);
      return;
    }
    if (
      this.applicationPending() ||
      this.application()?.submitted ||
      program.hasSubmittedTeamProject ||
      this.applicationClosed()
    )
      return;
    if (this.application()) {
      this.openApplication();
      return;
    }
    this.applicationPending.set(true);
    this.getProgramProjectAdditionalFieldsUseCase
      .execute(programId)
      .pipe(
        switchMap(filtersResult => {
          const fields = filtersResult.ok ? filtersResult.value.programFields : [];
          const newFieldsFormValues = fields
            .filter(
              field =>
                field.fieldType !== "file" &&
                field.fieldType !== "url" &&
                field.name !== PROGRAM_CASE_FIELD_NAME,
            )
            .map(field =>
              ProjectNewAdditionalProgramFields.fromField(field, this.placeholderFor(field)),
            );
          const body = { project: this.projectForm.value, programFieldValues: newFieldsFormValues };
          return this.applyProjectToProgramUseCase.execute(programId, body);
        }),
        finalize(() => this.applicationPending.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: result => {
          if (this.programDetailMainUIInfoService.program()?.id !== programId) return;
          if (!result.ok) {
            const error = result.error.cause as
              | { status?: number; error?: { detail?: string } }
              | undefined;
            if (error?.status === 400) {
              this.isAssignProjectToProgramModalOpen.set(true);
              this.assignProjectToProgramModalMessage.set(error.error?.detail ?? null);
            }
            return;
          }

          const response = result.value;
          const application: ProgramCurrentApplication = { ...response, submitted: false };
          this.programDetailMainUIInfoService.program.update(program =>
            program
              ? Object.assign(new Program(), program, { currentProjectApplication: application })
              : program,
          );
          this.openApplication(application);
        },
      });
  }

  private openSolution(programId: number): void {
    if (this.applicationPending()) return;
    this.applicationPending.set(true);
    this.injector
      .get(GetSolutionContextUseCase)
      .execute(programId)
      .pipe(
        finalize(() => this.applicationPending.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(result => {
        if (this.programDetailMainUIInfoService.program()?.id !== programId) return;
        if (result.ok && result.value.currentApplication) {
          const destination = solutionApplicationRoute(result.value.currentApplication);
          void this.router.navigate([destination.path], { queryParams: destination.queryParams });
        } else if (result.ok && result.value.canCreate) {
          void this.router.navigate([AppRoutes.program.solutionCreate(programId)]);
        } else {
          this.assignProjectToProgramModalMessage.set(
            result.ok
              ? solutionCreationBlockedMessage(result.value.blockedReason)
              : "Не удалось открыть заявку. Повторите попытку.",
          );
          this.isAssignProjectToProgramModalOpen.set(true);
        }
      });
  }

  private openApplication(application = this.application()): void {
    if (!application || application.submitted) return;
    this.router
      .navigate([AppRoutes.projects.edit(application.projectId)], {
        queryParams: {
          editingStep: "additional",
          fromProgram: true,
          programLinkId: application.programLinkId,
        },
      })
      .then(() => this.logger.debug("Route change from ProjectsComponent"));
  }

  private placeholderFor(field: PartnerProgramFields): string {
    if (field.fieldType === "checkbox") return "false";
    if (field.options.length > 0) return field.options[0];
    return "-";
  }

  /**
   * Использует ссылку из настроек программы и резервную ссылку MIR.
   */
  getRegistrationLink(program: Program): string | null {
    const link = program.registrationLink?.trim();
    if (link || program.registrationManaged) return link || null;
    const normalizedName = program.name.replace(/\s+/g, " ").trim();
    if (normalizedName.includes(DetailProgramInfoService.MIR_PROGRAM_NAME)) {
      return DetailProgramInfoService.MIR_REGISTRATION_LINK;
    }

    return null;
  }

  getOpenRegistrationLink(program: Program): string | null {
    return this.registrationClosedReason(program) ? null : this.getRegistrationLink(program);
  }

  private registrationClosedReason(program: Program): "registration" | "submission" | null {
    if (Date.now() > Date.parse(program.datetimeRegistrationEnds)) return "registration";
    if (Date.now() > Date.parse(program.datetimeProjectSubmissionEnds)) return "submission";
    return null;
  }

  /**
   * Блокирует регистрацию после дедлайна или открывает лендинг без PROCOLLAB в истории вкладки.
   * Если браузер блокирует новое окно, ссылка сохраняет штатный переход через target="_blank".
   */
  checkPrograRegistrationEnded(event: Event, program: Program): void {
    const closedReason = this.registrationClosedReason(program);
    if (closedReason) {
      event.preventDefault();
      event.stopPropagation();
      if (closedReason === "registration") this.isProgramEndedModalOpen.set(true);
      else this.isProgramSubmissionProjectsEndedModalOpen.set(true);
      return;
    }

    const registrationLink = this.getRegistrationLink(program);
    if (!registrationLink) return;

    const newTab = window.open("about:blank", "_blank");
    if (!newTab) return;

    event.preventDefault();
    newTab.opener = null;
    newTab.location.replace(registrationLink);
  }

  applyUpdateStage(
    stage: "projects" | "projects-rating" | "members" | "analytics" | "published-solutions",
    isStage: boolean,
  ): void {
    switch (stage) {
      case "projects":
        this.isProjectsPage.set(isStage);
        break;

      case "members":
        this.isMembersPage.set(isStage);
        break;

      case "projects-rating":
        this.isProjectsRatingPage.set(isStage);
        break;

      case "published-solutions":
        this.isPublishedSolutionsPage.set(isStage);
        break;

      case "analytics":
        this.isAnalyticsPage.set(isStage);
        break;
    }
  }
}
