/** @format */

import { Injectable, signal } from "@angular/core";
import { ChatListItem } from "@domain/chat/chat-item.model";
import { OnChatMessageDto } from "@domain/chat/chat.model";

/** UI-проекция списка чатов: сигнал `chatsData` для шаблона. */
@Injectable()
export class ChatUIInfoService {
  readonly chatsData = signal<ChatListItem[]>([]);

  applyInitializationMessages(result: OnChatMessageDto): void {
    this.chatsData.update(list => {
      const idx = list.findIndex(c => String(c.id) === String(result.chatId));
      if (idx === -1) return list;

      const existing = list[idx];
      if (result.isReplay || existing.lastMessage?.id === result.message.id) {
        return list;
      }

      return list.map((chat, i) =>
        i === idx ? { ...chat, lastMessage: result.message, unreadCount: undefined } : chat,
      );
    });
  }
}
