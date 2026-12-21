/** @format */

import { inject as injectReleaseLayout } from "@angular/core";
import { DesktopLayoutService as ReleaseDesktopLayoutService } from "../../../../../../../ui/src/lib/services/desktop-layout.service";

import { DialogHeaderComponent, FormLayoutDirective } from "@uilib";

import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  OnDestroy,
  OnInit,
} from "@angular/core";
import { ReactiveFormsModule } from "@angular/forms";
import { RouterModule } from "@angular/router";
import { ErrorMessage } from "@core/lib/models/error/error-message";
import { ButtonComponent, IconComponent } from "@ui/primitives";
import { ModalComponent } from "@ui/primitives/modal/modal.component";
import { CommonModule } from "@angular/common";
import { ProjectNavigationComponent } from "./components/project-navigation/project-navigation.component";
import { ProjectStepService } from "@api/project/project-step.service";
import { ProjectMainStepComponent } from "./components/project-main-step/project-main-step.component";
import { ProjectFormService } from "@api/project/facades/edit/project-form.service";
import { ProjectPartnerResourcesStepComponent } from "./components/project-partner-resources-step/project-partner-resources-step.component";
import { ProjectAchievementStepComponent } from "./components/project-achievement-step/project-achievement-step.component";
import { ProjectVacancyStepComponent } from "./components/project-vacancy-step/project-vacancy-step.component";
import { ProjectTeamStepComponent } from "./components/project-team-step/project-team-step.component";
import { ProjectAdditionalStepComponent } from "./components/project-additional-step/project-additional-step.component";
import { navProjectItems } from "@core/consts/navigation/nav-project-items.const";
import { ProjectsEditInfoService } from "@api/project/facades/edit/projects-edit-info.service";
import { ProjectsEditUIInfoService } from "@api/project/facades/edit/ui/projects-edit-ui-info.service";
import { ProjectVacancyUIService } from "@api/project/facades/edit/ui/project-vacancy-ui.service";
import { ProjectAdditionalService } from "@api/project/facades/edit/project-additional.service";
import { ProjectGoalService } from "@api/project/facades/edit/project-goals.service";
import { ProjectPartnerService } from "@api/project/facades/edit/project-partner.service";
import { ProjectResourceService } from "@api/project/facades/edit/project-resources.service";
import { ProjectAchievementsService } from "@api/project/facades/edit/project-achievements.service";
import { ProjectVacancyService } from "@api/project/facades/edit/project-vacancy.service";
import { ProjectTeamUIService } from "@api/project/facades/edit/ui/project-team-ui.service";
import { ProjectTeamService } from "@api/project/facades/edit/project-team.service";
import { TooltipInfoService } from "@api/tooltip/tooltip-info.service";
import { ToggleFieldsInfoService } from "@api/toggle-fields/toggle-fields-info.service";
import { AppRoutes } from "@api/paths/app-routes";
import { EditStep } from "@core/lib/models/edit-step";
import { ProjectCoverResetService } from "@api/project/facades/edit/project-cover-reset.service";

/** Многошаговое редактирование проекта. */
@Component({
  selector: "app-edit",
  host: { "[class.program-application-editor]": "!!activeProgramLinkId()" },
  templateUrl: "./edit.component.html",
  styleUrl: "./edit.component.scss",
  imports: [
    FormLayoutDirective,
    ReactiveFormsModule,
    CommonModule,
    RouterModule,
    IconComponent,
    ButtonComponent,
    ModalComponent,
    DialogHeaderComponent,
    ProjectNavigationComponent,
    ProjectMainStepComponent,
    ProjectAchievementStepComponent,
    ProjectVacancyStepComponent,
    ProjectTeamStepComponent,
    ProjectAdditionalStepComponent,
    ProjectPartnerResourcesStepComponent,
  ],
  providers: [
    ProjectFormService,
    ProjectCoverResetService,
    ProjectVacancyService,
    ProjectVacancyUIService,
    ProjectTeamService,
    ProjectTeamUIService,
    ProjectAdditionalService,
    ProjectGoalService,
    ProjectAchievementsService,
    ProjectPartnerService,
    ProjectResourceService,
    ProjectsEditInfoService,
    ProjectsEditUIInfoService,
    TooltipInfoService,
    ToggleFieldsInfoService,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProjectEditComponent implements OnInit, AfterViewInit, OnDestroy {
  protected readonly releaseDesktop = injectReleaseLayout(ReleaseDesktopLayoutService).desktop;

  protected readonly coverReset = inject(ProjectCoverResetService);
  private readonly projectsEditInfoService = inject(ProjectsEditInfoService);
  protected readonly AppRoutes = AppRoutes;
  private readonly projectsEditUIInfoService = inject(ProjectsEditUIInfoService);

  private readonly projectStepService = inject(ProjectStepService);
  private readonly projectVacancyUIService = inject(ProjectVacancyUIService);
  private readonly projectGoalService = inject(ProjectGoalService);

  // Получаем форму проекта из сервиса
  protected readonly projectForm = this.projectsEditInfoService.projectForm;

  // Получаем форму вакансии из сервиса
  protected readonly vacancyForm = this.projectVacancyUIService.vacancyForm;

  // Получаем форму дополнительных полей из сервиса
  protected readonly additionalForm = this.projectsEditInfoService.additionalForm;

  protected readonly fromProgram = this.projectsEditUIInfoService.fromProgram;
  protected readonly fromProgramOpen = this.projectsEditUIInfoService.fromProgramOpen;

  // Маркер того является ли проект привязанный к конкурсной программе
  protected readonly isCompetitive = this.projectsEditInfoService.isCompetitive;
  protected readonly submitted = this.projectsEditInfoService.submitted;
  protected readonly isProjectAssignToProgram =
    this.projectsEditUIInfoService.isProjectAssignToProgram;

  // Маркер что проект привязан
  protected readonly isProjectBoundToProgram =
    this.projectsEditUIInfoService.isProjectBoundToProgram;

  // Текущий шаг редактирования
  protected readonly editingStep = this.projectStepService.currentStep;

  // Состояние компонента
  protected readonly isCompleted = this.projectsEditUIInfoService.isCompleted;
  protected readonly isSendDescisionLate = this.projectsEditUIInfoService.isSendDescisionLate;
  protected readonly isSendDescisionToPartnerProgramProject =
    this.projectsEditUIInfoService.isSendDescisionToPartnerProgramProject;

  // Сигналы для работы с модальными окнами с ошибкой
  protected readonly errorModalMessage = this.projectsEditUIInfoService.errorModalMessage;

  protected readonly onEditClicked = this.projectsEditUIInfoService.onEditClicked;
  protected readonly warningModalSeen = this.projectsEditUIInfoService.warningModalSeen;

  protected readonly profileId = this.projectsEditInfoService.profileId;

  // Состояние отправки форм
  protected readonly projSubmitInitiated = this.projectsEditInfoService.projSubmitInitiated;
  protected readonly projFormIsSubmittingAsPublished =
    this.projectsEditInfoService.projFormIsSubmittingAsPublished;

  protected readonly projFormIsSubmittingAsDraft =
    this.projectsEditInfoService.projFormIsSubmittingAsDraft;

  protected readonly navProjectItems = computed(() =>
    navProjectItems.filter(item => this.projectsEditInfoService.isStepVisible(item.step)),
  );
  protected readonly programFieldsInMain = this.projectsEditInfoService.programFieldsInMain;
  protected readonly additionalTabVisible = computed(() =>
    this.projectsEditInfoService.isStepVisible("additional"),
  );
  protected readonly additionalUploading = this.projectsEditInfoService.additionalUploading;
  protected readonly projectLinkQuery = this.projectsEditInfoService.projectLinkQuery;
  protected readonly activeProgramLinkId = this.projectsEditInfoService.activeProgramLinkId;
  protected readonly errorMessage = ErrorMessage;

  constructor() {
    effect(() => {
      if (!this.projectsEditInfoService.isStepVisible(this.editingStep())) {
        this.projectStepService.setStepFromRoute("main");
      }
    });
  }

  ngOnInit(): void {
    this.projectsEditInfoService.initializationEditInfo();
  }

  ngAfterViewInit(): void {
    // Загрузка данных программных тегов и проекта
    this.projectsEditInfoService.loadProgramTagsAndProject();
  }

  ngOnDestroy(): void {
    // Сброс состояния ProjectGoalService при уничтожении компонента
    this.projectGoalService.reset();
  }

  navigateStep(step: EditStep): void {
    this.projectStepService.navigateToStep(step);
  }

  deleteProject(): void {
    if (!confirm("Вы точно хотите удалить проект?")) {
      return;
    }

    this.projectsEditInfoService.deleteProject();
  }

  saveProjectAsPublished(): void {
    this.projectsEditInfoService.saveProjectAsPublished();
  }

  saveProjectAsDraft(): void {
    this.projectsEditInfoService.saveProjectAsDraft();
  }

  submitProjectForm(): void {
    this.projectsEditInfoService.submitProjectForm();
  }

  // Методы для работы с модальными окнами
  closeWarningModal(): void {
    this.projectsEditUIInfoService.applyCloseWarningModal();
  }

  closeSendingDescisionModal(): void {
    this.projectsEditInfoService.closeSendingDescisionModal();
  }
}
