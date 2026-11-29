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
  ChatSearchFilters,
  DirectContactSettings,
  DirectIncomingPolicy,
  DirectNotificationMode,
  DirectNotificationSettings,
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

  searchDirectMessages(
    chatId: string,
    filters: ChatSearchFilters,
    offset: number,
  ): Observable<ApiPagination<ChatMessage>> {
    let params = new HttpParams()
      .set("q", filters.query)
      .set("scope", filters.scope)
      .set("offset", offset)
      .set("limit", 20);
    if (filters.authorId !== null) params = params.set("author_id", filters.authorId);
    return this.apiService.get<ApiPagination<ChatMessage>>(
      `${this.chatsUrl}/directs/${chatId}/messages/`,
      params,
    );
  }

  loadDirectFiles(chatId: string): Observable<ChatFile[]> {
    return this.apiService.get<ChatFile[]>(`${this.chatsUrl}/directs/${chatId}/files/`);
  }

  getDirectNotifications(chatId: string): Observable<DirectNotificationSettings> {
    return this.apiService.get<DirectNotificationSettings>(
      `${this.chatsUrl}/directs/${chatId}/notification-settings/`,
    );
  }

  setDirectNotifications(
    chatId: string,
    mode: DirectNotificationMode,
  ): Observable<DirectNotificationSettings> {
    return this.apiService.put<DirectNotificationSettings>(
      `${this.chatsUrl}/directs/${chatId}/notification-settings/`,
      { mode },
    );
  }

  setDirectBlock(chatId: string, blocked: boolean): Observable<DirectContactSettings> {
    return this.apiService.put<DirectContactSettings>(`${this.chatsUrl}/directs/${chatId}/block/`, {
      blocked,
    });
  }

  getDirectPrivacy(): Observable<{ incoming: DirectIncomingPolicy }> {
    return this.apiService.get<{ incoming: DirectIncomingPolicy }>(
      `${this.chatsUrl}/direct-privacy/`,
    );
  }

  setDirectPrivacy(incoming: DirectIncomingPolicy): Observable<{ incoming: DirectIncomingPolicy }> {
    return this.apiService.put<{ incoming: DirectIncomingPolicy }>(
      `${this.chatsUrl}/direct-privacy/`,
      { incoming },
    );
  }

  getSoundSettings(): Observable<{ soundEnabled: boolean }> {
    return this.apiService.get<{ soundEnabled: boolean }>(`${this.chatsUrl}/sound-settings/`);
  }

  setSoundSettings(soundEnabled: boolean): Observable<{ soundEnabled: boolean }> {
    return this.apiService.put<{ soundEnabled: boolean }>(`${this.chatsUrl}/sound-settings/`, {
      soundEnabled,
    });
  }

  loadProjectFiles(projectId: number): Observable<ChatFile[]> {
    return this.apiService.get<ChatFile[]>(`${this.chatsUrl}/projects/${projectId}/files/`);
  }

  hasUnreads(): Observable<{ hasUnreads: boolean }> {
    return this.apiService.get<{ hasUnreads: boolean }>(`${this.chatsUrl}/has-unreads/`);
  }
}
