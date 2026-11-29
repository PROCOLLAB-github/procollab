/** @format */

import { HttpParams } from "@angular/common/http";
import { Injectable, inject } from "@angular/core";
import { ApiService } from "@core/public-api";
import { WebsocketService } from "@core/lib/services/websockets/websocket.service";
import { User } from "@domain/auth/user.model";
import { ChatFile } from "@domain/chat/chat-message.model";
import { Observable, Subject, expand, map, reduce } from "rxjs";

export interface ChannelPublication {
  id: number;
  author: User | null;
  text: string;
  createdAt: string;
  isEdited: boolean;
  clientMessageId: string | null;
  files: ChatFile[];
}

export interface ProgramChannel {
  id: number;
  name: string;
  imageAddress: string | null;
  unreadCount: number;
  firstUnreadMessageId: number | null;
  canPublish: boolean;
  hasDraft: boolean;
  lastMessage: ChannelPublication | null;
}

export interface ChannelPublicationInput {
  text: string;
  fileUrls: string[];
  clientMessageId: string;
  mentionedUserIds?: number[];
}

export interface ChannelDraft {
  text: string;
  revision: number;
}

export interface ChannelUpload {
  file: File;
  state: "uploading" | "failed" | "ready";
  url?: string;
}

export interface ChannelComposer {
  text: string;
  draft: ChannelDraft;
  conflict: boolean;
  uploads: ChannelUpload[];
  mentionedUserIds: number[];
  attempt?: ChannelPublicationInput;
}

@Injectable()
export class ChannelComposerCache {
  readonly entries = new Map<number, ChannelComposer>();
}

export interface ChannelHistory {
  results: ChannelPublication[];
  olderThan: number | null;
  newerThan: number | null;
  syncCursor?: number;
}

export type ChannelChange =
  | { type: "delete"; messageId: number }
  | { type: "upsert"; messageId: number; message: ChannelPublication };

export interface ChannelChanges {
  results: ChannelChange[];
  nextCursor: number;
  hasMore: boolean;
}

export const CHANNEL_ATTACHMENT_LIMIT = 20;
export const CHANNEL_TEXT_LIMIT = 8192;
export const CHANNEL_MENTION_LIMIT = 20;

export interface ChannelPage<T> {
  results: T[];
  next: string | null;
  syncCursor?: number;
}

export type ChannelNotificationMode = "all" | "mentions" | "mute_8h" | "muted";

export interface ChannelNotificationSettings {
  mode: ChannelNotificationMode;
  mutedUntil: string | null;
}

export interface ChannelSearch {
  query: string;
  scope: "all" | "messages" | "files";
  authorId: string;
}

@Injectable({ providedIn: "root" })
export class ProgramChannelService {
  private readonly api = inject(ApiService);
  private readonly path = "/chats/channels";
  readonly changed = new Subject<void>();
  readonly updates = inject(WebsocketService).on<{ channelId: number }>("program_channel_changed");

  list(): Observable<ProgramChannel[]> {
    const limit = 50;
    const page = (offset: number) =>
      this.api.get<ChannelPage<ProgramChannel>>(
        this.path + "/",
        new HttpParams().set("limit", limit).set("offset", offset),
      );

    return page(0).pipe(
      expand((response, index) => (response.next ? page((index + 1) * limit) : [])),
      reduce((channels, response) => [...channels, ...response.results], [] as ProgramChannel[]),
    );
  }

  detail(id: number): Observable<ProgramChannel> {
    return this.api.get(this.path + "/" + id + "/");
  }

  latest(id: number): Observable<ChannelHistory> {
    return this.api.get<ChannelPage<ChannelPublication>>(this.messagePath(id)).pipe(
      map(page => ({
        results: [...page.results].reverse(),
        olderThan: page.next ? (page.results.at(-1)?.id ?? null) : null,
        newerThan: null,
        syncCursor: page.syncCursor,
      })),
    );
  }

  context(
    id: number,
    publicationId: number,
    direction: "around" | "older" | "newer",
  ): Observable<ChannelHistory> {
    return this.api.get(
      this.messagePath(id) + publicationId + "/context/",
      new HttpParams().set("direction", direction),
    );
  }

  changes(id: number, after: number): Observable<ChannelChanges> {
    const page = (cursor: number) =>
      this.api.get<ChannelChanges>(
        this.messagePath(id) + "changes/",
        new HttpParams().set("after", cursor),
      );
    return page(after).pipe(
      expand(response => (response.hasMore ? page(response.nextCursor) : [])),
      reduce((previous, current) => ({
        ...current,
        results: [...previous.results, ...current.results],
      })),
    );
  }

  publish(id: number, input: ChannelPublicationInput): Observable<ChannelPublication> {
    return this.api.post(this.messagePath(id), input);
  }

  edit(id: number, messageId: number, text: string): Observable<ChannelPublication> {
    return this.api.patch(this.messagePath(id) + messageId + "/", { text });
  }

  delete(id: number, messageId: number): Observable<void> {
    return this.api.delete(this.messagePath(id) + messageId + "/");
  }

  search(
    id: number,
    filters: ChannelSearch,
    offset: number,
  ): Observable<ChannelPage<ChannelPublication>> {
    let params = new HttpParams()
      .set("offset", offset)
      .set("q", filters.query)
      .set("scope", filters.scope);
    if (filters.authorId) params = params.set("author_id", filters.authorId);
    return this.api.get(this.messagePath(id), params);
  }

  files(id: number, offset: number): Observable<ChannelPage<ChatFile>> {
    return this.api
      .get<
        ChatFile[] | ChannelPage<ChatFile>
      >(this.path + "/" + id + "/files/", new HttpParams().set("offset", offset))
      .pipe(
        map(response => (Array.isArray(response) ? { results: response, next: null } : response)),
      );
  }

  recipients(id: number, offset: number): Observable<ChannelPage<User>> {
    return this.api.get(
      this.path + "/" + id + "/mention-recipients/",
      new HttpParams().set("offset", offset),
    );
  }

  notifications(id: number): Observable<ChannelNotificationSettings> {
    return this.api.get(this.path + "/" + id + "/notification-settings/");
  }

  setNotifications(
    id: number,
    mode: ChannelNotificationMode,
  ): Observable<ChannelNotificationSettings> {
    return this.api.put(this.path + "/" + id + "/notification-settings/", { mode });
  }

  read(id: number, messageId: number): Observable<{ lastMessageId: number }> {
    return this.api.post(this.path + "/" + id + "/read/", { messageId });
  }

  draft(id: number): Observable<ChannelDraft> {
    return this.api.get(this.path + "/" + id + "/draft/");
  }

  saveDraft(id: number, draft: ChannelDraft): Observable<ChannelDraft> {
    return this.api.put(this.path + "/" + id + "/draft/", draft);
  }

  private messagePath(id: number): string {
    return this.path + "/" + id + "/messages/";
  }
}
