/** @format */

import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { DayjsPipe } from "@corelib";
import { AvatarComponent } from "@ui/primitives/avatar/avatar.component";
import { IconComponent } from "@ui/primitives";
import { ChatListItem } from "@domain/chat/chat-item.model";
import { ChatReceiptComponent } from "../chat-receipt.component";

/**
 * Компонент карточки чата для отображения в списке чатов
 *
 * Отображает:
 * - Аватар чата/собеседника
 * - Название чата
 * - Последнее сообщение с именем автора или отметкой «Вы:»
 * - Дату последнего сообщения
 * - Индикатор непрочитанных сообщений
 *
 * @selector app-chat-card
 * @templateUrl ./chat-card.component.html
 * @styleUrl ./chat-card.component.scss
 */
@Component({
  selector: "app-chat-card",
  templateUrl: "./chat-card.component.html",
  styleUrl: "./chat-card.component.scss",
  imports: [AvatarComponent, ChatReceiptComponent, DayjsPipe, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatCardComponent {
  /** Данные чата для отображения */
  readonly chat = input.required<ChatListItem>();

  readonly project = input(false);
  readonly channel = input(false);
  readonly hasDraft = input(false);
  readonly currentUserId = input<number>();

  protected readonly ownPreview = computed(() => {
    const last = this.chat().lastMessage;
    const author = last?.author;
    const viewer = this.currentUserId();
    return !!author && viewer !== undefined && author.id === viewer && !last?.isDeleted;
  });

  /** Флаг непрочитанного сообщения — передаётся из фасада через родительский компонент */
  readonly isUnread = input<boolean>(false);
}
