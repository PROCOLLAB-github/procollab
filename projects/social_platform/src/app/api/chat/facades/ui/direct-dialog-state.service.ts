/** @format */

import { Injectable, signal } from "@angular/core";
import { ChatItem } from "@domain/chat/chat-item.model";
import { ChatMessage } from "@domain/chat/chat-message.model";

@Injectable()
export class DirectDialogState {
  readonly chat = signal<ChatItem | undefined>(undefined);
  readonly messages = signal<ChatMessage[]>([]);
  readonly typing = signal(false);
  readonly fetching = signal(false);
  readonly historyError = signal(false);
  readonly hasOlder = signal(false);
  readonly hasNewer = signal(false);
  readonly firstUnread = signal<number | null>(null);
  readonly scrollRequest = signal<number | "bottom" | null>(null);
  readonly locatedMessage = signal<{ id: number } | null>(null);
  readonly blockPending = signal(false);

  merge(messages: ChatMessage[], preferExisting = false): void {
    const merged = new Map(this.messages().map(message => [message.id, message]));
    for (const message of messages) {
      if (message.isDeleted) {
        merged.delete(message.id);
        continue;
      }
      const existing = merged.get(message.id);
      const version = preferExisting && existing ? existing : message;
      merged.set(message.id, { ...version, isRead: version.isRead || !!existing?.isRead });
    }
    this.messages.set(
      [...merged.values()].sort(
        (a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt) || a.id - b.id,
      ),
    );
  }
}
