/** @format */

import { HttpParams } from "@angular/common/http";
import { inject, Injectable } from "@angular/core";
import { ApiService } from "@corelib";
import { ChatMessage } from "@domain/chat/chat-message.model";
import { ChatMessageContext, ChatSearchFilters } from "@domain/chat/ports/chat.repository.port";
import { ApiPagination } from "@domain/other/api-pagination.model";
import { Observable } from "rxjs";

export type ProjectNotificationMode = "all" | "mentions" | "mute_8h" | "muted";

interface ProjectNotificationSettings {
  mode: ProjectNotificationMode;
  mutedUntil: string | null;
}

@Injectable({ providedIn: "root" })
export class ProjectChatActionsService {
  private readonly api = inject(ApiService);

  search(
    projectId: number,
    filters: ChatSearchFilters,
    offset: number,
  ): Observable<ApiPagination<ChatMessage>> {
    let params = new HttpParams()
      .set("q", filters.query)
      .set("scope", filters.scope)
      .set("offset", offset)
      .set("limit", 20);
    if (filters.authorId !== null) params = params.set("author_id", filters.authorId);
    return this.api.get(this.chatPath(projectId) + "messages/", params);
  }

  context(projectId: number, messageId: number): Observable<ChatMessageContext> {
    return this.api.get(
      this.chatPath(projectId) + "messages/" + messageId + "/context/",
      new HttpParams().set("limit", 8),
    );
  }

  notifications(projectId: number): Observable<ProjectNotificationSettings> {
    return this.api.get(this.chatPath(projectId) + "notification-settings/");
  }

  setNotifications(
    projectId: number,
    mode: ProjectNotificationMode,
  ): Observable<ProjectNotificationSettings> {
    return this.api.put(this.chatPath(projectId) + "notification-settings/", { mode });
  }

  private chatPath(projectId: number): string {
    return "/chats/projects/" + projectId + "/";
  }
}
