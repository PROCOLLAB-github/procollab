/** @format */

import { Injectable, signal } from "@angular/core";
import { ApiPagination } from "@domain/other/api-pagination.model";
import { ChatFile, ChatMessage } from "@domain/chat/chat-message.model";
import {
  OnChatMessageDto,
  OnDeleteChatMessageDto,
  OnEditChatMessageDto,
  OnReadChatMessageDto,
} from "@domain/chat/chat.model";

interface TypingPerson {
  firstName: string;
  lastName: string;
  userId: number;
}

/** Сообщения, файлы и состояние интерфейса чата проекта. */
@Injectable()
export class ChatDirectUIInfoService {
  readonly typingPersons = signal<TypingPerson[]>([]);
  private readonly typingTimeouts = new Map<number, ReturnType<typeof setTimeout>>();

  readonly messages = signal<ChatMessage[]>([]);
  readonly chatFiles = signal<ChatFile[]>([]);
  readonly currentChatId = signal<string | undefined>(undefined);
  readonly fetching = signal(false);
  readonly historyLoaded = signal(false);
  readonly historyError = signal(false);
  readonly detailsShown = signal(false);
  readonly messagesTotalCount = signal(0);

  reset(chatId?: string): void {
    this.clearTypingTimeouts();
    this.currentChatId.set(chatId);
    this.messages.set([]);
    this.chatFiles.set([]);
    this.fetching.set(false);
    this.historyLoaded.set(false);
    this.historyError.set(false);
    this.detailsShown.set(false);
    this.messagesTotalCount.set(0);
  }

  readMessagesEvent(result: OnReadChatMessageDto): void {
    this.messages.update(list =>
      list.map(message =>
        message.id === result.messageId ? { ...message, isRead: true } : message,
      ),
    );
  }

  deleteMessagesEvent(result: OnDeleteChatMessageDto): void {
    this.messages.update(list => list.filter(message => message.id !== result.messageId));
  }

  editMessagesEvent(result: OnEditChatMessageDto): void {
    if (!result.message) return;
    this.messages.update(list =>
      list.map(message => (message.id === result.message.id ? result.message : message)),
    );
  }

  applyTypingEvent({ firstName, lastName, userId }: TypingPerson): void {
    const previousTimeout = this.typingTimeouts.get(userId);
    if (previousTimeout !== undefined) {
      clearTimeout(previousTimeout);
    } else {
      this.typingPersons.update(list => [...list, { firstName, lastName, userId }]);
    }

    const timeout = setTimeout(() => {
      this.typingPersons.update(list => list.filter(person => person.userId !== userId));
      this.typingTimeouts.delete(userId);
    }, 2000);
    this.typingTimeouts.set(userId, timeout);
  }

  applyMessageEvent(result: OnChatMessageDto): void {
    if (!result.message || String(result.chatId) !== this.currentChatId()) return;
    this.messages.update(list =>
      list.some(message => message.id === result.message.id) ? list : [...list, result.message],
    );
  }

  applyInitMessagesEvent(page: ApiPagination<ChatMessage>): void {
    this.messages.update(list => {
      const existingIds = new Set(list.map(message => message.id));
      const older = page.results.filter(message => !existingIds.has(message.id)).reverse();
      return [...older, ...list];
    });
    this.messagesTotalCount.set(page.count);
    this.historyLoaded.set(true);
  }

  clearTypingTimeouts(): void {
    this.typingTimeouts.forEach(timeout => clearTimeout(timeout));
    this.typingTimeouts.clear();
    this.typingPersons.set([]);
  }

  toggleDetails(): void {
    this.detailsShown.update(shown => !shown);
  }
}
