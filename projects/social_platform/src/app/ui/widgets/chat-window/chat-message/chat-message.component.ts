/** @format */

import { CdkContextMenuTrigger, CdkMenu, CdkMenuItem, CdkMenuTrigger } from "@angular/cdk/menu";
import { ChangeDetectionStrategy, Component, inject, input, output } from "@angular/core";
import { ProfileInfoService } from "@api/profile/facades/profile-info.service";
import { DayjsPipe } from "@corelib";
import { ChatMessage } from "@domain/chat/chat-message.model";
import { SnackbarService } from "@domain/shared/snackbar.service";
import { IconComponent } from "@ui/primitives";
import { AvatarComponent } from "@ui/primitives/avatar/avatar.component";
import { ChatAttachmentComponent } from "../chat-attachment.component";
import { ButtonDirective } from "@uilib";
import { MessageHoldDirective } from "../message-hold.directive";

@Component({
  selector: "app-chat-message",
  templateUrl: "./chat-message.component.html",
  styleUrl: "./chat-message.component.scss",
  imports: [
    AvatarComponent,
    ButtonDirective,
    ChatAttachmentComponent,
    IconComponent,
    DayjsPipe,
    CdkContextMenuTrigger,
    CdkMenu,
    CdkMenuItem,
    CdkMenuTrigger,
    MessageHoldDirective,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatMessageComponent {
  private readonly snackbar = inject(SnackbarService);

  protected readonly profile = inject(ProfileInfoService).profile;
  readonly chatMessage = input.required<ChatMessage>();
  readonly projectId = input<number>();
  readonly sendTimedOut = input(false);
  readonly reply = output<number>();
  readonly edit = output<number>();
  readonly delete = output<number>();
  readonly retry = output<number>();

  protected async onCopyContent(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.chatMessage().text);
      this.snackbar.success("Сообщение скопировано");
    } catch {
      this.snackbar.error("Не удалось скопировать сообщение");
    }
  }
}
