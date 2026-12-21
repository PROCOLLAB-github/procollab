/** @format */

import { inject as injectReleaseLayout } from "@angular/core";
import { DesktopLayoutService as ReleaseDesktopLayoutService } from "../../../../../../ui/src/lib/services/desktop-layout.service";

import {
  Component,
  OnInit,
  computed,
  signal,
  inject,
  ChangeDetectionStrategy,
} from "@angular/core";
import { RouterLink, RouterOutlet } from "@angular/router";
import { ProgramSidebarCardComponent } from "./program-sidebar-card/program-sidebar-card.component";
import { ButtonComponent } from "@ui/primitives";
import { DeleteConfirmComponent } from "./delete-confirm/delete-confirm.component";
import { ModalComponent } from "@ui/primitives/modal/modal.component";
import { isProgramsSectionActive, NavComponent } from "./nav/nav.component";
import { SnackbarComponent } from "./snackbar/snackbar.component";
import { NavItem, ProfileControlPanelComponent, SidebarComponent } from "@uilib";
import { OfficeInfoService } from "@api/office/facades/office-info.service";
import { OfficeUIInfoService } from "@api/office/facades/ui/office-ui-info.service";
import { AppRoutes } from "@api/paths/app-routes";
import { ChatUnreadStateService } from "@api/chat/chat-unread-state.service";
import { AuthRegisterService } from "@api/auth/facades/auth-register.service";
import { AuthUIInfoService } from "@api/auth/facades/ui/auth-ui-info.service";
import { ProgramShellInfoService } from "@api/program/facades/program-shell-info.service";
import { ProfileInfoService } from "@api/profile/facades/profile-info.service";
import { NotificationService } from "@ui/services/notification/notification.service";
import { Notification } from "@domain/notification/notification.model";
import { SolutionInvitationInboxComponent } from "@ui/widgets/solution-invitation-inbox/solution-invitation-inbox.component";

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
    DeleteConfirmComponent,
    SnackbarComponent,
    RouterLink,
    ProfileControlPanelComponent,
    SolutionInvitationInboxComponent,
    ProgramSidebarCardComponent,
  ],
  providers: [
    OfficeInfoService,
    OfficeUIInfoService,
    AuthUIInfoService,
    AuthRegisterService,
    NotificationService,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OfficeComponent implements OnInit {
  protected readonly releaseDesktop = injectReleaseLayout(ReleaseDesktopLayoutService).desktop;

  private readonly officeInfoService = inject(OfficeInfoService);
  private readonly officeUIInfoService = inject(OfficeUIInfoService);
  private readonly authRegisterService = inject(AuthRegisterService);
  public readonly chatUnreadState = inject(ChatUnreadStateService);
  private readonly programShellInfoService = inject(ProgramShellInfoService);
  private readonly profileInfoService = inject(ProfileInfoService);
  private readonly notificationService = inject(NotificationService);

  protected readonly profile = this.profileInfoService.profile;

  protected readonly invites = this.officeInfoService.invites;

  protected readonly notifications = this.notificationService.notifications;
  protected readonly notificationUnreadCount = this.notificationService.unreadCount;
  protected readonly notificationsLoading = this.notificationService.loading;
  protected readonly notificationsLoadingMore = this.notificationService.loadingMore;
  protected readonly notificationsMarkingAllRead = this.notificationService.markingAllRead;
  protected readonly notificationsHasMore = this.notificationService.hasMore;
  protected readonly notificationsError = this.notificationService.error;

  protected readonly waitVerificationModal = this.officeUIInfoService.waitVerificationModal;
  protected readonly verificationAcknowledgementPending =
    this.officeUIInfoService.verificationAcknowledgementPending;

  protected readonly inviteErrorModal = this.officeUIInfoService.inviteErrorModal;

  protected readonly programs = this.programShellInfoService.actualPrograms;

  protected readonly navItems = computed(() => {
    const items: NavItem[] = this.officeUIInfoService.navItems().map(item =>
      item.link === "program"
        ? {
            ...item,
            link: "program/all",
            isActiveRoute: isProgramsSectionActive,
            children: [
              {
                name: "я организую",
                link: "program/managed",
                icon: "settings",
                iconViewBox: "0 0 13 13",
              },
            ],
          }
        : item,
    );
    const programIndex = items.findIndex(item => item.link === "program/all");
    if (programIndex !== -1 && this.profile()?.relations?.hasEvaluationAccess) {
      items.splice(programIndex + 1, 0, { name: "оценивание", icon: "check", link: "evaluation" });
    }
    return items;
  });
  protected readonly AppRoutes = AppRoutes;

  protected currentYear = signal(new Date().getFullYear());

  ngOnInit(): void {
    this.officeInfoService.initializationOffice();
    this.programShellInfoService.ensureProgramsLoaded();
    this.notificationService.initialize();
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

  onNotificationsOpenChange(open: boolean): void {
    this.notificationService.onPopupOpenChange(open);
  }

  onNotificationClick(notification: Notification): void {
    this.notificationService.openNotification(notification);
  }

  onMarkAllNotificationsRead(): void {
    this.notificationService.markAllRead();
  }

  onLoadMoreNotifications(): void {
    this.notificationService.loadMore();
  }

  onRetryNotifications(): void {
    this.notificationService.retry();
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
