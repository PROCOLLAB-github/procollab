/** @format */

import { computed, inject, Injectable, signal } from "@angular/core";
import { ProgramDetailMainUIInfoService } from "@api/program/facades/detail/ui/program-detail-main-ui-info.service";
import { PartnerProgramFields } from "@domain/program/partner-program-fields.model";

import { Router } from "@angular/router";
import { Program } from "@domain/program/program.model";
import { LoggerService } from "@core/lib/services/logger/logger.service";
import { AppRoutes } from "@api/paths/app-routes";
import { isProjectApplicationMode } from "@domain/program/project-application-mode";
@Injectable()
export class DetailProgramInfoService {
  private static readonly MIR_PROGRAM_NAME = "Кейс-чемпионат MIR";
  private static readonly MIR_REGISTRATION_LINK = "https://case-champ.ru/corporate#rec1176757836";

  private readonly router = inject(Router);
  private readonly logger = inject(LoggerService);

  private readonly programDetailMainUIInfoService = inject(ProgramDetailMainUIInfoService);

  readonly isProjectsPage = signal<boolean>(false);
  readonly isMembersPage = signal<boolean>(false);
  readonly isProjectsRatingPage = signal<boolean>(false);
  readonly isAnalyticsPage = signal<boolean>(false);
  readonly additionalFields = signal<PartnerProgramFields[]>([]);
  readonly isProgramEndedModalOpen = signal(false);
  readonly isProgramSubmissionProjectsEndedModalOpen = signal<boolean>(false);
  readonly registerDateExpired = this.programDetailMainUIInfoService.registerDateExpired;

  readonly legacyEntryProgramId = signal<number | null>(null);

  readonly application = computed(() => {
    const program = this.programDetailMainUIInfoService.program();
    return isProjectApplicationMode(program?.solutionStorageMode)
      ? (program?.currentProjectApplication ?? null)
      : null;
  });
  readonly applicationClosed = computed(() => {
    const program = this.programDetailMainUIInfoService.program();
    if (!program || !isProjectApplicationMode(program.solutionStorageMode)) return true;
    if (this.application()?.submitted) return program?.solutionActionAvailable === false;
    const deadline = program?.datetimeProjectSubmissionEnds || program?.datetimeRegistrationEnds;
    return (
      program?.solutionActionAvailable === false ||
      (!!deadline && Date.parse(deadline) < Date.now())
    );
  });
  readonly applicationLabel = computed(() =>
    this.application()?.submitted
      ? "Открыть сданный проект"
      : this.application()
        ? "Продолжить черновик"
        : "Подать проект",
  );

  addNewProject(programId: number): void {
    const program = this.programDetailMainUIInfoService.program();
    if (!program || program.id !== programId || program.preview || !program.isUserMember) return;
    const application = this.application();
    if ((program.hasSubmittedTeamProject && !application) || this.applicationClosed()) {
      return;
    }
    if (application) {
      this.openApplication(application);
    } else {
      this.legacyEntryProgramId.set(programId);
    }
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
    stage: "projects" | "projects-rating" | "members" | "analytics",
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

      case "analytics":
        this.isAnalyticsPage.set(isStage);
        break;
    }
  }
}
