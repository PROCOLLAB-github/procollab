/** @format */

import { inject, Injectable } from "@angular/core";
import { ChatFile, ChatMessage } from "@domain/chat/chat-message.model";
import {
  ChatContextDirection,
  ChatRepositoryPort,
  ChatSearchFilters,
  DirectNotificationMode,
} from "@domain/chat/ports/chat.repository.port";
import { ChatHttpAdapter } from "../../adapters/chat/chat-http.adapter";
import { plainToInstance } from "class-transformer";
import { map } from "rxjs";
import { userFromRaw } from "@utils/userRaw";

/** Репозиторий чата (REST): история, файлы, флаг непрочитанных; `plainToInstance`. */
@Injectable({ providedIn: "root" })
export class ChatRepository implements ChatRepositoryPort {
  private readonly chatHttpAdapter = inject(ChatHttpAdapter);

  loadMessages(id: number | string, type: "directs" | "projects", offset?: number, limit?: number) {
    return this.chatHttpAdapter.loadMessages(id, type, offset, limit).pipe(
      map(page => ({
        ...page,
        results: page.results
          .map(mapChatMessage)
          .filter((message): message is ChatMessage => message !== null),
      })),
    );
  }

  loadDirectContext(chatId: string, messageId: number, direction: ChatContextDirection) {
    return this.chatHttpAdapter.loadDirectContext(chatId, messageId, direction).pipe(
      map(page => ({
        ...page,
        results: page.results.map(message => mapChatMessage(message)!),
      })),
    );
  }

  loadDirectChanges(chatId: string, after: number) {
    return this.chatHttpAdapter.loadDirectChanges(chatId, after).pipe(
      map(page => ({
        ...page,
        results: page.results.map(change =>
          change.type === "delete"
            ? change
            : {
                ...change,
                message: mapChatMessage(change.message)!,
              },
        ),
      })),
    );
  }

  reportDirectSpam(chatId: string, messageId: number) {
    return this.chatHttpAdapter.reportDirectSpam(chatId, messageId);
  }

  searchDirectMessages(chatId: string, filters: ChatSearchFilters, offset: number) {
    return this.chatHttpAdapter.searchDirectMessages(chatId, filters, offset).pipe(
      map(page => ({
        ...page,
        results: page.results.map(message => mapChatMessage(message)!),
      })),
    );
  }

  loadDirectFiles(chatId: string) {
    return this.chatHttpAdapter.loadDirectFiles(chatId);
  }

  getDirectNotifications(chatId: string) {
    return this.chatHttpAdapter.getDirectNotifications(chatId);
  }

  setDirectNotifications(chatId: string, mode: DirectNotificationMode) {
    return this.chatHttpAdapter.setDirectNotifications(chatId, mode);
  }

  setDirectBlock(chatId: string, blocked: boolean) {
    return this.chatHttpAdapter.setDirectBlock(chatId, blocked);
  }

  loadProjectFiles(projectId: number) {
    return this.chatHttpAdapter
      .loadProjectFiles(projectId)
      .pipe(map(files => plainToInstance(ChatFile, files)));
  }

  hasUnreads() {
    return this.chatHttpAdapter.hasUnreads().pipe(map(response => response.hasUnreads));
  }
}

export function mapChatMessage(message: ChatMessage | null | undefined): ChatMessage | null {
  if (!message) return null;
  return {
    ...message,
    files: message.files ?? [],
    author: message.author ? userFromRaw(message.author) : message.author,
    replyTo: message.replyTo ? mapChatMessage(message.replyTo) : message.replyTo,
  };
}
