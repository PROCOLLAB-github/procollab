/** @format */

import { inject, Injectable } from "@angular/core";
import { ChatUnreadStateService } from "@api/chat/chat-unread-state.service";
import { InviteInfoService } from "@api/invite/facades/invite-info.service";
import { ProfileInfoService } from "@api/profile/facades/profile-info.service";
import { ProgramShellInfoService } from "@api/program/facades/program-shell-info.service";
import { loggedOut } from "@domain/auth/events/logged-out.event";
import { EventBus } from "@domain/shared/event-bus";

@Injectable({ providedIn: "root" })
export class AccountSessionStateService {
  private readonly eventBus = inject(EventBus);
  private readonly invites = inject(InviteInfoService);
  private readonly profile = inject(ProfileInfoService);
  private readonly chat = inject(ChatUnreadStateService);
  private readonly programs = inject(ProgramShellInfoService);

  clear(): void {
    this.eventBus.emit(loggedOut());
    this.invites.invalidate();
    this.profile.invalidateProfile();
    this.profile.invalidateLeaderProjects();
    this.chat.invalidate();
    this.programs.invalidatePrograms();
  }
}
