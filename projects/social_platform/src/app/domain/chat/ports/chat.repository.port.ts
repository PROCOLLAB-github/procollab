/** @format */

import { Observable } from "rxjs";
import { ApiPagination } from "../../other/api-pagination.model";
import { ChatFile, ChatMessage } from "../chat-message.model";

/** Порт HTTP-операций чата (REST API) */
export type ChatContextDirection = "around" | "older" | "newer";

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

  abstract loadProjectFiles(projectId: number): Observable<ChatFile[]>;

  abstract hasUnreads(): Observable<boolean>;
}
