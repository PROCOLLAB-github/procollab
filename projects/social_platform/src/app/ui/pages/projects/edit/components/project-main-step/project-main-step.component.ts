/** @format */

import { inject as injectReleaseLayout } from "@angular/core";
import { DesktopLayoutService as ReleaseDesktopLayoutService } from "../../../../../../../../../ui/src/lib/services/desktop-layout.service";

import { Component, inject, OnInit, ChangeDetectionStrategy, input } from "@angular/core";
import {
  AbstractControl,
  FormBuilder,
  FormsModule,
  ReactiveFormsModule,
  Validators,
} from "@angular/forms";
import { ErrorMessage } from "@core/lib/models/error/error-message";
import { directionProjectList } from "@core/consts/lists/direction-project-list.const";
import { trackProjectList } from "@core/consts/lists/track-project-list.const";
import { AvatarControlComponent } from "@ui/primitives/avatar-control/avatar-control.component";
import { InputComponent, SelectComponent, ButtonComponent } from "@ui/primitives";
import { TextareaComponent } from "@ui/primitives/textarea/textarea.component";
import { UploadFileComponent } from "@ui/primitives/upload-file/upload-file.component";
import { AsyncPipe, CommonModule } from "@angular/common";
import { ControlErrorPipe } from "@corelib";
import { ProjectFormService } from "@api/project/facades/edit/project-form.service";
import { IconComponent } from "@uilib";
import { ModalComponent } from "@ui/primitives/modal/modal.component";
import { AvatarComponent } from "@ui/primitives/avatar/avatar.component";
import { RouterLink } from "@angular/router";
import { AppRoutes } from "@api/paths/app-routes";
import { generateOptionsList } from "@utils/generate-options-list";
import { ProjectsEditInfoService } from "@api/project/facades/edit/projects-edit-info.service";
import { ProjectsEditUIInfoService } from "@api/project/facades/edit/ui/projects-edit-ui-info.service";
import { ProjectGoalsUIService } from "@api/project/facades/edit/ui/project-goals-ui.service";
import { ProjectGoalService } from "@api/project/facades/edit/project-goals.service";
import { ProjectContactsService } from "@api/project/facades/edit/project-contacts.service";
import { ProjectTeamUIService } from "@api/project/facades/edit/ui/project-team-ui.service";
import { RegionSelectComponent } from "@ui/widgets/region-select/region-select.component";
import { ProjectCoverResetService } from "@api/project/facades/edit/project-cover-reset.service";

/** Шаг редактирования проекта: основная информация. */
@Component({
  selector: "app-project-main-step",
  templateUrl: "./project-main-step.component.html",
  styleUrl: "./project-main-step.component.scss",
  imports: [
    CommonModule,
    ReactiveFormsModule,
    AvatarControlComponent,
    InputComponent,
    SelectComponent,
    IconComponent,
    TextareaComponent,
    ButtonComponent,
    UploadFileComponent,
    AsyncPipe,
    ControlErrorPipe,
    ModalComponent,
    AvatarComponent,
    FormsModule,
    RouterLink,
    RegionSelectComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProjectMainStepComponent implements OnInit {
  protected readonly releaseDesktop = injectReleaseLayout(ReleaseDesktopLayoutService).desktop;

  readonly projSubmitInitiated = input<boolean>(false);
  readonly showDescription = input(true);
  readonly showPresentation = input(true);

  private readonly fb = inject(FormBuilder);
  private readonly projectFormService = inject(ProjectFormService);
  protected readonly coverReset = inject(ProjectCoverResetService);
  protected readonly isDefaultCover = this.projectFormService.isDefaultCover;
  private readonly projectTeamUIService = inject(ProjectTeamUIService);

  private readonly projectsEditInfoService = inject(ProjectsEditInfoService);
  private readonly projectsEditUIInfoService = inject(ProjectsEditUIInfoService);

  private readonly projectGoalService = inject(ProjectGoalService);
  private readonly projectGoalsUIService = inject(ProjectGoalsUIService);

  private readonly projectContactsService = inject(ProjectContactsService);

  protected readonly projectId = this.projectsEditInfoService.profileId;

  // Получаем форму из сервиса
  protected readonly projectForm = this.projectsEditInfoService.projectForm;
  protected readonly goalForm = this.projectGoalService.getForm();

  // Id Лидера проекта
  protected readonly leaderId = this.projectsEditUIInfoService.leaderId;
  protected readonly industries$ = this.projectsEditInfoService.industries$;

  protected readonly goalLeaderShowModal = this.projectGoalsUIService.goalLeaderShowModal;
  protected readonly activeGoalIndex = this.projectGoalsUIService.activeGoalIndex;
  protected readonly selectedLeaderId = this.projectGoalsUIService.selectedLeaderId;

  protected readonly errorMessage = ErrorMessage;
  protected readonly trackList = trackProjectList;
  protected readonly directionList = directionProjectList;
  protected readonly trlList = generateOptionsList(9, "numbers");

  // Геттеры для удобного доступа к контролам формы
  protected readonly name = this.projectFormService.name;
  protected readonly region = this.projectFormService.region;

  protected readonly industry = this.projectFormService.industry;
  protected readonly description = this.projectFormService.description;

  protected readonly actuality = this.projectFormService.actuality;
  protected readonly implementationDeadline = this.projectFormService.implementationDeadline;

  protected readonly problem = this.projectFormService.problem;
  protected readonly targetAudience = this.projectFormService.targetAudience;
  protected readonly trl = this.projectFormService.trl;

  protected readonly partnerProgramId = this.projectFormService.partnerProgramId;
  protected readonly presentationAddress = this.projectFormService.presentationAddress;

  protected readonly coverImageAddress = this.projectFormService.coverImageAddress;
  protected readonly imageAddress = this.projectFormService.imageAddress;

  // Геттеры для работы со ссылками
  protected readonly link = this.projectContactsService.link;
  protected readonly links = this.projectContactsService.links;
  protected readonly linkControls = this.projectContactsService.linkControls;

  // Геттеры для работы с целями
  protected readonly goals = this.projectGoalService.goals;
  protected readonly goalItems = this.projectGoalsUIService.goalItems;
  protected readonly goalName = this.projectGoalService.goalName;
  protected readonly goalDate = this.projectGoalService.goalDate;
  protected readonly goalLeader = this.projectGoalService.goalLeader;
  protected readonly editIndex = this.projectFormService.editIndex;
  protected readonly collaborators = this.projectTeamUIService.collaborators;

  protected readonly AppRoutes = AppRoutes;

  protected readonly hasLinks = this.projectContactsService.hasLinks;
  protected readonly hasGoals = this.projectGoalsUIService.hasGoals;

  ngOnInit(): void {}

  /** Показывает реальные ошибки после отправки, не превращая валидное поле в обязательное. */
  protected showError(control: AbstractControl, errorName?: string): boolean {
    return (
      control.enabled &&
      (control.touched || this.projSubmitInitiated()) &&
      (errorName ? control.hasError(errorName) : control.invalid)
    );
  }

  addLink(): void {
    this.projectContactsService.addLink(this.links);
  }

  editLink(index: number): void {
    this.projectContactsService.editLink(index, this.links, this.projectForm);
  }

  removeLink(index: number): void {
    this.projectContactsService.removeLink(index, this.links);
  }

  addGoal(goalName?: string, goalDate?: string, goalLeader?: string): void {
    this.goals.push(
      this.fb.group({
        title: [goalName, [Validators.required]],
        completionDate: [goalDate, [Validators.required]],
        responsible: [goalLeader, [Validators.required]],
      }),
    );

    this.projectGoalService.addGoal(goalName, goalDate, goalLeader);
  }

  removeGoal(index: number, goalId: number): void {
    this.projectGoalService.removeGoal(index, goalId, this.projectId());
  }

  getSelectedLeaderForGoal(goalIndex: number) {
    return this.projectGoalService.getSelectedLeaderForGoal(goalIndex, this.collaborators());
  }

  onLeaderRadioChange(event: Event): void {
    this.projectGoalsUIService.applyOnLeaderRadioChange(event);
  }

  addLeader(): void {
    this.projectGoalsUIService.applyAddLeaderToGoal(this.goals);
  }

  toggleGoalLeaderModal(index?: number): void {
    this.projectGoalsUIService.applyToggleGoalLeaderModal(this.goals, index);
  }
}
