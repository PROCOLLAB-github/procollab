/** @format */

import { HttpParams } from "@angular/common/http";
import { inject, Injectable } from "@angular/core";
import { ApiService } from "@corelib";
import { ChatFile, ChatMessage } from "@domain/chat/chat-message.model";
import { ApiPagination } from "@domain/other/api-pagination.model";
import { Observable } from "rxjs";

import {
  ChatContextDirection,
  ChatMessageChanges,
  ChatMessageContext,
} from "@domain/chat/ports/chat.repository.port";

/** HTTP-адаптер чата (REST): история сообщений, файлы, флаг непрочитанных. */
@Injectable({ providedIn: "root" })
export class ChatHttpAdapter {
  private readonly apiService = inject(ApiService);
  private readonly chatsUrl = "/chats";

  loadMessages(
    id: number | string,
    type: "directs" | "projects",
    offset?: number,
    limit?: number,
  ): Observable<ApiPagination<ChatMessage>> {
    let queries = new HttpParams();
    if (offset !== undefined) queries = queries.set("offset", offset);
    if (limit !== undefined) queries = queries.set("limit", limit);

    return this.apiService.get<ApiPagination<ChatMessage>>(
      `${this.chatsUrl}/${type}/${id}/messages/`,
      queries,
    );
  }

  loadDirectContext(
    chatId: string,
    messageId: number,
    direction: ChatContextDirection,
  ): Observable<ChatMessageContext> {
    return this.apiService.get<ChatMessageContext>(
      this.chatsUrl + "/directs/" + chatId + "/messages/" + messageId + "/context/",
      new HttpParams().set("direction", direction),
    );
  }

  loadDirectChanges(chatId: string, after: number): Observable<ChatMessageChanges> {
    return this.apiService.get<ChatMessageChanges>(
      this.chatsUrl + "/directs/" + chatId + "/messages/changes/",
      new HttpParams().set("after", after),
    );
  }

  reportDirectSpam(chatId: string, messageId: number): Observable<void> {
    return this.apiService.post<void>(this.chatsUrl + "/directs/" + chatId + "/report-spam/", {
      messageId,
    });
  }

  loadProjectFiles(projectId: number): Observable<ChatFile[]> {
    return this.apiService.get<ChatFile[]>(`${this.chatsUrl}/projects/${projectId}/files/`);
  }

  hasUnreads(): Observable<{ hasUnreads: boolean }> {
    return this.apiService.get<{ hasUnreads: boolean }>(`${this.chatsUrl}/has-unreads/`);
  }
}
