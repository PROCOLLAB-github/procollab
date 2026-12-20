/** @format */

import { inject as injectReleaseLayout } from "@angular/core";
import { DesktopLayoutService as ReleaseDesktopLayoutService } from "../../../../../../ui/src/lib/services/desktop-layout.service";

import { CommonModule, Location } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  HostListener,
  inject,
  input,
  OnDestroy,
  OnInit,
  viewChild,
} from "@angular/core";
import { ButtonComponent } from "@ui/primitives";
import {
  ButtonDirective,
  DialogHeaderComponent,
  IconComponent,
  ImageFramingDirective,
  PageHeaderComponent,
} from "@uilib";
import { take } from "rxjs";
import { ModalComponent } from "@ui/primitives/modal/modal.component";
import { Router, RouterModule } from "@angular/router";
import { AvatarComponent } from "@ui/primitives/avatar/avatar.component";
import { ApproveSkillComponent } from "./approve-skill/approve-skill.component";
import { ProjectFormService } from "@api/project/project-form.service";
import { ProjectAdditionalService } from "@api/project/facades/edit/project-additional.service";
import { DetailInfoService } from "./services/detail-info.service";
import { DetailProfileInfoService } from "./services/profile/detail-profile-info.service";
import { DetailProgramInfoService } from "./services/program/detail-program-info.service";
import { DetailProjectInfoService } from "./services/project/detail-project-info.service";
import { ProgramPreviewToolbarComponent } from "@ui/pages/program/launch/preview-toolbar.component";
import { Program } from "@domain/program/program.model";
import { ProfileDetailUIInfoService } from "@api/profile/facades/detail/ui/profile-detail-ui-info.service";
import { ChatStateService } from "@domain/shared/chat-state.service";
import { ProgramLinksComponent } from "@ui/widgets/program-links/program-links.component";
import { AppRoutes } from "@api/paths/app-routes";
import { ProfileProjectInviteModalComponent } from "@ui/widgets/project-invite/profile-project-invite-modal.component";
import { ProjectEntryComponent } from "@ui/widgets/project-entry/project-entry.component";

/** Виджет детального просмотра сущности. */
@Component({
  selector: "app-detail",
  templateUrl: "./detail.component.html",
  styleUrls: ["./detail.component.scss", "./program-header.scss"],
  imports: [
    PageHeaderComponent,
    DialogHeaderComponent,
    ImageFramingDirective,
    ButtonDirective,
    ProgramPreviewToolbarComponent,
    CommonModule,
    RouterModule,
    IconComponent,
    ButtonComponent,
    ModalComponent,
    AvatarComponent,
    ApproveSkillComponent,
    ProgramLinksComponent,
    ProfileProjectInviteModalComponent,
    ProjectEntryComponent,
  ],
  providers: [
    ProfileDetailUIInfoService,
    DetailInfoService,
    DetailProfileInfoService,
    DetailProjectInfoService,
    DetailProgramInfoService,
    ProjectAdditionalService,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DeatilComponent implements OnInit, OnDestroy {
  readonly publicationsOnly = input(false);
  protected readonly releaseDesktop = injectReleaseLayout(ReleaseDesktopLayoutService).desktop;

  protected readonly AppRoutes = AppRoutes;
  private readonly projectAdditionalService = inject(ProjectAdditionalService);
  protected readonly location = inject(Location);
  protected readonly router = inject(Router);
  public readonly chatStateService = inject(ChatStateService);
  private readonly projectFormService = inject(ProjectFormService);

  private readonly programApplicationAction = viewChild<ElementRef<HTMLButtonElement>>(
    "programApplicationAction",
  );

  private readonly detailInfoService = inject(DetailInfoService);
  protected readonly detailProfileInfoService = inject(DetailProfileInfoService);
  private readonly detailProgramInfoService = inject(DetailProgramInfoService);
  private readonly detailProjectInfoService = inject(DetailProjectInfoService);

  protected readonly info = this.detailInfoService.info;
  protected readonly profile = this.detailProfileInfoService.profile;
  protected readonly profileProjects = this.detailProfileInfoService.profileProjects;
  protected readonly listType = this.detailInfoService.listType;

  // Переменные для отображения данных в зависимости от url
  protected readonly isProgramSubpage = computed(
    () =>
      this.publicationsOnly() ||
      this.detailProgramInfoService.isProjectsPage() ||
      this.detailProgramInfoService.isMembersPage() ||
      this.detailProgramInfoService.isProjectsRatingPage() ||
      this.detailProgramInfoService.isAnalyticsPage() ||
      this.detailProgramInfoService.isPublishedSolutionsPage(),
  );

  protected readonly isTeamPage = this.detailProjectInfoService.isTeamPage;
  protected readonly isVacanciesPage = this.detailProjectInfoService.isVacanciesPage;
  protected readonly isProjectChatPage = this.detailProjectInfoService.isProjectChatPage;
  protected readonly isProjectWorkSectionPage =
    this.detailProjectInfoService.isProjectWorkSectionPage;

  protected readonly isKanbanBoardPage = this.detailProjectInfoService.isKanbanBoardPage;
  protected readonly isGantDiagramPage = this.detailProjectInfoService.isGantDiagramPage;

  // Сторонние переменные для работы с роутингом или доп проверок
  protected readonly backPath = this.detailInfoService.backPath;
  protected readonly isInProject = this.detailInfoService.isInProject;
  protected readonly queryCourseId = this.detailInfoService.queryCourseId;

  protected readonly isSended = this.detailProfileInfoService.isSended;
  protected readonly isProfileFill = this.detailProfileInfoService.isProfileFill;
  protected readonly profileFillAcknowledgementPending =
    this.detailProfileInfoService.profileFillAcknowledgementPending;

  // Переменные для работы с модалкой подачи проекта
  protected readonly selectedProjectId = this.detailProfileInfoService.selectedProjectId;

  protected readonly userType = this.detailInfoService.userType;

  // Сигналы для работы с модальными окнами с текстом
  protected readonly errorMessageModal = this.detailInfoService.errorMessageModal;

  protected readonly additionalFields = this.detailProgramInfoService.additionalFields;

  // Переменные для работы с модалками
  protected readonly isAssignProjectToProgramModalOpen =
    this.detailProgramInfoService.isAssignProjectToProgramModalOpen;

  protected readonly isProgramEndedModalOpen =
    this.detailProgramInfoService.isProgramEndedModalOpen;

  protected readonly isProgramSubmissionProjectsEndedModalOpen =
    this.detailProgramInfoService.isProgramSubmissionProjectsEndedModalOpen;

  protected readonly isLeaveProjectModalOpen =
    this.detailProjectInfoService.isLeaveProjectModalOpen; // Флаг модального окна выхода

  protected readonly isEditDisable = this.detailProjectInfoService.isEditDisable; // Флаг недоступности редактирования
  protected readonly isEditDisableModal = this.detailProjectInfoService.isEditDisableModal; // Флаг недоступности редактирования для модалки
  protected readonly openSupport = this.detailProjectInfoService.openSupport; // Флаг модального окна поддержки
  protected readonly leaderLeaveModal = this.detailProjectInfoService.leaderLeaveModal; // Флаг модального окна предупреждения лидера
  protected readonly isDelayModalOpen = this.detailProfileInfoService.isDelayModalOpen;

  // Переменные для работы с подтверждением навыков
  protected readonly showApproveSkillModal = this.detailProfileInfoService.showApproveSkillModal;
  protected readonly showSendInviteModal = this.detailProfileInfoService.showSendInviteModal;

  protected readonly openSkills = this.detailProfileInfoService.openSkills;

  // Геттеры для работы с отображением данных разного типа доступа
  protected readonly canOpenProgramManagement = computed(
    () => this.detailInfoService.isUserManager() === true || this.info()?.canManageProgram === true,
  );
  protected readonly isUserMember = this.detailInfoService.isUserMember;
  protected readonly isUserExpert = this.detailInfoService.isUserExpert;
  protected readonly isProjectAssigned = this.detailInfoService.isProjectAssigned;
  protected readonly legacyEntryProgramId = this.detailProgramInfoService.legacyEntryProgramId;
  protected readonly programApplicationClosed = this.detailProgramInfoService.applicationClosed;
  protected readonly applicationPending = this.detailProgramInfoService.applicationPending;
  protected readonly applicationLabel = this.detailProgramInfoService.applicationLabel;

  // Сигналы для работы с модальными окнами с текстом
  protected readonly assignProjectToProgramModalMessage =
    this.detailProgramInfoService.assignProjectToProgramModalMessage;

  protected readonly projectForm = this.projectFormService.getForm();

  protected inviteTrigger: HTMLElement | null = null;
  protected readonly inviteForm = this.detailProfileInfoService.inviteForm;

  protected readonly isContactsModalOpen = this.detailInfoService.isContactsModalOpen;
  protected readonly contactLinks = this.detailInfoService.contactLinks;

  protected appWidth = window.innerWidth;

  protected get programCover(): string {
    return (
      (this.appWidth < 1000 && this.info()?.mobileCoverImageAddress) ||
      this.info()?.coverImageAddress ||
      "/assets/images/office/profile/detail/cover.png"
    );
  }

  protected get programCoverFraming() {
    const program = this.info();
    return (
      program?.imageFraming?.[
        this.appWidth < 1000 && program.mobileCoverImageAddress ? "mobileCover" : "cover"
      ] ?? null
    );
  }

  protected get programAvatarSize(): number {
    return this.appWidth < 1000 ? 105 : 123;
  }

  @HostListener("window:resize")
  onResize() {
    this.appWidth = window.innerWidth;
  }

  ngOnInit(): void {
    this.detailInfoService.initializationDetail();
  }

  ngOnDestroy(): void {
    this.detailInfoService.destroy();
  }

  // Методы для управления состоянием ошибок через сервис
  setAssignProjectToProgramError(error: { non_field_errors: string[] }): void {
    this.projectAdditionalService.setAssignProjectToProgramError(error);
  }

  acknowledgeProfileFillPrompt(continueFilling = false): void {
    this.detailProfileInfoService.acknowledgeProfileFillPrompt(continueFilling);
  }

  addNewProject(programId: number): void {
    this.detailProgramInfoService.addNewProject(programId);
  }

  closeProgramApplicationError(modal: ModalComponent): void {
    if (!this.isAssignProjectToProgramModalOpen()) return;

    const button = this.programApplicationAction()?.nativeElement;
    modal.overlayRef
      ?.detachments()
      .pipe(take(1))
      .subscribe(() => {
        if (
          button?.isConnected &&
          button.ownerDocument.activeElement === button.ownerDocument.body
        ) {
          button.focus();
        }
      });
    this.isAssignProjectToProgramModalOpen.set(false);
  }

  onCloseLeaveProjectModal(): void {
    this.detailProjectInfoService.onCloseLeaveProjectModal();
  }

  onUnableEditingProject(): void {
    this.detailProjectInfoService.onUnableEditingProject();
  }

  onLeave() {
    this.detailProjectInfoService.onLeave();
  }

  onCopyLink(profileId: number): void {
    this.detailProfileInfoService.onCopyLink(profileId);
  }

  onOpenSkill(skillId: number) {
    this.openSkills[skillId] = !this.openSkills[skillId];
  }

  onCloseModal(skillId: number) {
    this.openSkills[skillId] = false;
  }

  downloadCV() {
    this.detailProfileInfoService.downloadCV();
  }

  inviteUser(event: Event): void {
    this.inviteTrigger =
      (event.currentTarget as HTMLElement).querySelector("button") ??
      (event.currentTarget as HTMLElement);
    this.detailProfileInfoService.inviteUser();
  }

  sendInvite(): void {
    this.detailProfileInfoService.sendInvite();
  }

  redirectDetailInfo(): void {
    if (!this.info()?.preview) this.detailInfoService.redirectDetailInfo();
  }

  routingToMyProjects(): void {
    this.detailProjectInfoService.routingToMyProjects();
  }

  checkPrograRegistrationEnded(event: Event, program: Program): void {
    this.detailProgramInfoService.checkPrograRegistrationEnded(event, program);
  }

  getOpenProgramRegistrationLink(program: Program): string | null {
    return this.detailProgramInfoService.getOpenRegistrationLink(program);
  }
}
