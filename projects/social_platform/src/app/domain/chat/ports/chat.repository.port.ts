/** @format */

import { Observable } from "rxjs";
import { ApiPagination } from "../../other/api-pagination.model";
import { ChatFile, ChatMessage } from "../chat-message.model";

/** Порт HTTP-операций чата (REST API) */
export type ChatContextDirection = "around" | "older" | "newer";
export type ChatSearchScope = "all" | "messages" | "files";

export interface ChatSearchFilters {
  query: string;
  scope: ChatSearchScope;
  authorId: number | null;
}

export type DirectNotificationMode = "all" | "muted" | "mute_8h";

export interface DirectNotificationSettings {
  mode: DirectNotificationMode;
  mutedUntil?: string | null;
}

export interface DirectContactSettings {
  blockedByMe: boolean;
  canSend: boolean;
}

export type DirectIncomingPolicy = "everyone" | "team_members";

export interface ChatMessageContext {
  results: ChatMessage[];
  olderThan: number | null;
  newerThan: number | null;
}

export interface ChatMessageChanges {
  results: (
    | { type: "delete"; messageId: number }
    | { type: "upsert"; messageId: number; message: ChatMessage }
  )[];
  nextCursor: number;
  hasMore: boolean;
}

export abstract class ChatRepositoryPort {
  abstract loadMessages(
    id: number | string,
    type: "directs" | "projects",
    offset?: number,
    limit?: number,
  ): Observable<ApiPagination<ChatMessage>>;

  abstract loadDirectContext(
    chatId: string,
    messageId: number,
    direction: ChatContextDirection,
  ): Observable<ChatMessageContext>;

  abstract loadDirectChanges(chatId: string, after: number): Observable<ChatMessageChanges>;

  abstract reportDirectSpam(chatId: string, messageId: number): Observable<void>;

  abstract searchDirectMessages(
    chatId: string,
    filters: ChatSearchFilters,
    offset: number,
  ): Observable<ApiPagination<ChatMessage>>;

  abstract loadDirectFiles(chatId: string): Observable<ChatFile[]>;

  abstract getDirectNotifications(chatId: string): Observable<DirectNotificationSettings>;

  abstract setDirectNotifications(
    chatId: string,
    mode: DirectNotificationMode,
  ): Observable<DirectNotificationSettings>;

  abstract setDirectBlock(chatId: string, blocked: boolean): Observable<DirectContactSettings>;

  abstract loadProjectFiles(projectId: number): Observable<ChatFile[]>;

  abstract hasUnreads(): Observable<boolean>;
}
