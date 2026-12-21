/** @format */

import { computed, DestroyRef, inject, Injectable, Injector, signal } from "@angular/core";
import { ProgramDetailMainUIInfoService } from "@api/program/facades/detail/ui/program-detail-main-ui-info.service";
import { PartnerProgramFields } from "@domain/program/partner-program-fields.model";

import { Router } from "@angular/router";
import { finalize } from "rxjs";
import { Program } from "@domain/program/program.model";
import { LoggerService } from "@core/lib/services/logger/logger.service";
import { AppRoutes } from "@api/paths/app-routes";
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

  private readonly programDetailMainUIInfoService = inject(ProgramDetailMainUIInfoService);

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

  readonly legacyEntryProgramId = signal<number | null>(null);

  readonly application = computed(
    () => this.programDetailMainUIInfoService.program()?.currentProjectApplication ?? null,
  );
  readonly applicationPending = signal(false);
  readonly applicationClosed = computed(() => {
    const program = this.programDetailMainUIInfoService.program();
    if (this.application()?.submitted) return program?.solutionActionAvailable === false;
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
        ? "Открыть сданный проект"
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
    const application = this.application();
    if (
      this.applicationPending() ||
      (program.hasSubmittedTeamProject && !application) ||
      this.applicationClosed()
    ) {
      return;
    }
    if (application) {
      this.openApplication(application);
    } else {
      this.legacyEntryProgramId.set(programId);
    }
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
    if (!application) return;
    if (application.submitted) {
      void this.router.navigate([AppRoutes.projects.detail(application.projectId)], {
        queryParams: { programLinkId: application.programLinkId },
      });
      return;
    }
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

  /**
   * Использует ссылку из настроек программы и резервную ссылку MIR.
   */
  getRegistrationLink(program: Program): string | null {
    const link = program.registrationLink?.trim();
    if (link) {
      try {
        const { protocol } = new URL(link);
        return protocol === "https:" || protocol === "http:" ? link : null;
      } catch {
        return null;
      }
    }
    if (program.registrationManaged) return null;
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

  /** Повторно проверяет сроки и ссылку перед переходом в текущей вкладке. */
  checkPrograRegistrationEnded(event: Event, program: Program): void {
    const closedReason = this.registrationClosedReason(program);
    if (!closedReason && this.getRegistrationLink(program)) return;

    event.preventDefault();
    event.stopPropagation();
    if (closedReason === "registration") this.isProgramEndedModalOpen.set(true);
    if (closedReason === "submission") this.isProgramSubmissionProjectsEndedModalOpen.set(true);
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
