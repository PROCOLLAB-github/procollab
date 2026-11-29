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
  readonly filesLoading = signal(false);
  readonly filesError = signal(false);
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
    this.filesLoading.set(false);
    this.filesError.set(false);
    this.fetching.set(false);
    this.historyLoaded.set(false);
    this.historyError.set(false);
    this.detailsShown.set(false);
    this.messagesTotalCount.set(0);
  }

  readMessagesEvent(result: OnReadChatMessageDto): void {
    this.messages.update(list =>
      list.map(message =>
        message.id === result.messageId
          ? {
              ...message,
              isRead: true,
              readCount:
                result.readCount === undefined
                  ? message.readCount
                  : Math.max(message.readCount ?? 0, result.readCount),
            }
          : message,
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
    const incoming = result.message;
    this.messages.update(list => {
      if (list.some(message => message.id === incoming.id)) return list;

      const pending =
        incoming.id > 0 && incoming.clientMessageId
          ? list.find(
              message =>
                message.id < 0 &&
                message.clientMessageId === incoming.clientMessageId &&
                message.author.id === incoming.author.id,
            )
          : undefined;
      return pending
        ? list.map(message => (message.id === pending.id ? incoming : message))
        : [...list, incoming];
    });
  }

  applyInitMessagesEvent(page: ApiPagination<ChatMessage>): void {
    this.messages.update(list => {
      const existingIds = new Set(list.map(message => message.id));
      const older = page.results.filter(message => !existingIds.has(message.id)).reverse();
      const savedClientIds = new Set(
        page.results
          .filter(message => message.clientMessageId)
          .map(message => message.author.id + ":" + message.clientMessageId),
      );
      return [
        ...older,
        ...list.filter(
          message =>
            message.id > 0 ||
            !savedClientIds.has(message.author.id + ":" + message.clientMessageId),
        ),
      ];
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
