/** @format */

import {
  Component,
  OnInit,
  DestroyRef,
  signal,
  inject,
  computed,
  effect,
  ChangeDetectionStrategy,
} from "@angular/core";
import { RouterLink, RouterOutlet } from "@angular/router";
import { ProgramSidebarCardComponent } from "./program-sidebar-card/program-sidebar-card.component";
import { ButtonComponent } from "@ui/primitives";
import { DeleteConfirmComponent } from "./delete-confirm/delete-confirm.component";
import { ModalComponent } from "@ui/primitives/modal/modal.component";
import { isProgramsSectionActive, NavComponent } from "./nav/nav.component";
import { SnackbarComponent } from "./snackbar/snackbar.component";
import {
  AlertDirective,
  DialogBodyDirective,
  DialogHeaderComponent,
  ProfileControlPanelComponent,
  SidebarComponent,
  type NavItem,
} from "@uilib";
import { OfficeInfoService } from "@api/office/facades/office-info.service";
import { OfficeUIInfoService } from "@api/office/facades/ui/office-ui-info.service";
import { AppRoutes } from "@api/paths/app-routes";
import { ChatSoundService } from "@api/chat/facades/chat-sound.service";
import { ChatUnreadStateService } from "@api/chat/chat-unread-state.service";
import { AuthRegisterService } from "@api/auth/facades/auth-register.service";
import { AuthUIInfoService } from "@api/auth/facades/ui/auth-ui-info.service";
import { ProgramShellInfoService } from "@api/program/facades/program-shell-info.service";
import { ProfileInfoService } from "@api/profile/facades/profile-info.service";
import { AsyncPipe } from "@angular/common";
import { NotificationService } from "@ui/services/notification/notification.service";
import { NotificationListComponent } from "@ui/widgets/notification-list/notification-list.component";
import { SolutionInvitationInboxComponent } from "@ui/widgets/solution-invitation-inbox/solution-invitation-inbox.component";
import { SolutionInvitationInboxService } from "@api/solution/facades/solution-invitation-inbox.service";

/** Корневой компонент рабочего пространства с навигацией и управлением состоянием. */
@Component({
  selector: "app-office",
  templateUrl: "./office.component.html",
  styleUrl: "./office.component.scss",
  imports: [
    SidebarComponent,
    NavComponent,
    RouterOutlet,
    ModalComponent,
    ButtonComponent,
    AlertDirective,
    DialogBodyDirective,
    DialogHeaderComponent,
    DeleteConfirmComponent,
    SnackbarComponent,
    RouterLink,
    ProfileControlPanelComponent,
    ProgramSidebarCardComponent,
    AsyncPipe,
    NotificationListComponent,
    SolutionInvitationInboxComponent,
  ],
  providers: [
    OfficeInfoService,
    OfficeUIInfoService,
    AuthUIInfoService,
    AuthRegisterService,
    SolutionInvitationInboxService,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OfficeComponent implements OnInit {
  readonly notificationService = inject(NotificationService);
  readonly solutionInbox = inject(SolutionInvitationInboxService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly officeInfoService = inject(OfficeInfoService);
  private readonly officeUIInfoService = inject(OfficeUIInfoService);
  private readonly authRegisterService = inject(AuthRegisterService);
  public readonly chatUnreadState = inject(ChatUnreadStateService);
  private readonly programShellInfoService = inject(ProgramShellInfoService);
  private readonly profileInfoService = inject(ProfileInfoService);

  protected readonly profile = this.profileInfoService.profile;

  protected readonly invites = this.officeInfoService.invites;

  protected readonly waitVerificationModal = this.officeInfoService.waitVerificationModal;
  protected readonly verificationNoticeError = this.officeInfoService.verificationNoticeError;
  protected readonly verificationAcknowledgementPending =
    this.officeUIInfoService.verificationAcknowledgementPending;

  protected readonly inviteErrorModal = this.officeUIInfoService.inviteErrorModal;

  protected readonly programs = this.programShellInfoService.actualPrograms;

  protected readonly navItems = computed(() => {
    const items: NavItem[] = [...this.officeUIInfoService.navItems()];
    const programIndex = items.findIndex(item => item.link === "program/all");
    if (programIndex !== -1) {
      items[programIndex] = { ...items[programIndex], isActiveRoute: isProgramsSectionActive };
    }
    if (this.profile()?.relations.hasEvaluationAccess) {
      const index = items.findIndex(item => item.link === "program/all");
      if (index !== -1) {
        items.splice(index + 1, 0, { name: "оценивание", icon: "check", link: "evaluation" });
      }
    }
    return items;
  });
  protected readonly AppRoutes = AppRoutes;

  protected currentYear = signal(new Date().getFullYear());

  constructor() {
    inject(ChatSoundService);
    effect(() => this.solutionInbox.bindUser(this.profile()?.id ?? null));
  }

  ngOnInit(): void {
    this.notificationService.start();
    this.destroyRef.onDestroy(() => this.notificationService.stop());
    this.officeInfoService.initializationOffice();
    this.programShellInfoService.ensureProgramsLoaded();
  }

  onAcceptWaitVerification() {
    this.officeInfoService.onAcknowledgeVerificationNotice();
  }

  onRejectInvite(inviteId: number): void {
    this.officeInfoService.onRejectInvite(inviteId);
  }

  onAcceptInvite(inviteId: number): void {
    this.officeInfoService.onAcceptInvite(inviteId);
  }

  onLogout() {
    this.programShellInfoService.invalidatePrograms();
    this.officeInfoService.onLogout();
  }

  downloadPolicy(event: Event): void {
    event.stopPropagation();
    this.authRegisterService.downloadPolicy();
  }
}
