/** @format */

import { Injectable, signal } from "@angular/core";
import { ChatMessage } from "@domain/chat/chat-message.model";
import { SendChatMessageDto } from "@domain/chat/chat.model";

export type DirectMessageStatus = "queued" | "sending" | "failed";

export interface DirectPendingMessage {
  authorId: number;
  payload: SendChatMessageDto & { clientMessageId: string };
  reply: ChatMessage | undefined;
  fileNames: string[];
  status: DirectMessageStatus;
  attempted: boolean;
  deadline?: number;
}

/** Keeps unconfirmed messages while navigating between dialogs in the current session. */
@Injectable({ providedIn: "root" })
export class DirectMessageOutbox {
  private readonly entries = signal<DirectPendingMessage[]>([]);

  forChat(authorId: number | undefined, chatId: string | undefined): DirectPendingMessage[] {
    return this.entries().filter(
      entry => entry.authorId === authorId && entry.payload.chatId === chatId,
    );
  }

  add(entry: DirectPendingMessage): void {
    this.entries.update(entries => [...entries, entry]);
  }

  update(id: string, patch: Partial<DirectPendingMessage>): void {
    this.entries.update(entries =>
      entries.map(entry => (entry.payload.clientMessageId === id ? { ...entry, ...patch } : entry)),
    );
  }

  acknowledge(chatId: string, message: ChatMessage, legacy = false): void {
    const entry = this.forChat(message.author.id, chatId).find(candidate => {
      const payload = candidate.payload;
      if (message.clientMessageId) return payload.clientMessageId === message.clientMessageId;
      return (
        legacy &&
        candidate.attempted &&
        payload.text === message.text &&
        payload.replyTo === (message.replyTo?.id ?? null) &&
        payload.fileUrls.length === message.files.length &&
        payload.fileUrls.every(url => message.files.some(file => file.link === url))
      );
    });
    if (entry) this.remove(entry.payload.clientMessageId);
  }

  remove(id: string): void {
    this.entries.update(entries => entries.filter(entry => entry.payload.clientMessageId !== id));
  }
}
