/** @format */

import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { FileService } from "@core/lib/services/file/file.service";
import { ChatFile } from "@domain/chat/chat-message.model";
import { FileItemComponent } from "@ui/primitives/file-item/file-item.component";

@Component({
  selector: "app-chat-attachment",
  imports: [FileItemComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (downloadLink(); as link) {
      <app-file-item
        [name]="file().name"
        [link]="link"
        [type]="file().extension"
        [size]="file().size"
      />
    } @else {
      <p class="text-body-10">{{ file().name }} — файл недоступен</p>
    }
  `,
})
export class ChatAttachmentComponent {
  private readonly fileService = inject(FileService);
  readonly file = input.required<ChatFile>();
  readonly chatType = input.required<"directs" | "projects" | "channels">();
  readonly chatId = input.required<number | string>();
  readonly messageId = input<number>();
  protected readonly downloadLink = computed(() => {
    const link = this.file().link;
    const prefix = "/chats/" + this.chatType() + "/" + this.chatId() + "/messages/";
    const messageId = this.messageId();
    return link &&
      this.fileService.isChatAttachmentLink(link) &&
      link.startsWith(messageId === undefined ? prefix : prefix + messageId + "/files/")
      ? link
      : null;
  });
}
