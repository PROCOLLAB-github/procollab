/** @format */

import { HttpErrorResponse } from "@angular/common/http";
import { computed, DestroyRef, inject, Injectable, signal } from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { ActivatedRoute } from "@angular/router";
import { ProfileInfoService } from "@api/profile/facades/profile-info.service";
import { WebsocketService } from "@core/lib/services/websockets/websocket.service";
import { ChatItem } from "@domain/chat/chat-item.model";
import { ChatMessage } from "@domain/chat/chat-message.model";
import {
  ChatRepositoryPort,
  ChatSearchFilters,
  DirectNotificationMode,
} from "@domain/chat/ports/chat.repository.port";
import {
  catchError,
  filter,
  finalize,
  forkJoin,
  map,
  Observable,
  of,
  Subject,
  switchMap,
  takeUntil,
  tap,
  timer,
} from "rxjs";
import { DirectMessageOutbox, DirectPendingMessage } from "../direct-message-outbox.service";
import { DeleteMessageUseCase } from "../use-cases/delete-message.use-case";
import { EditMessageUseCase } from "../use-cases/edit-message.use-case";
import { ObserveDeleteMessageUseCase } from "../use-cases/observe-delete-message.use-case";
import { ObserveEditMessageUseCase } from "../use-cases/observe-edit-message.use-case";
import { ObserveMessagesUseCase } from "../use-cases/observe-messages.use-case";
import { ObserveReadMessageUseCase } from "../use-cases/observe-read-message.use-case";
import { ObserveTypingUseCase } from "../use-cases/observe-typing.use-case";
import { ReadMessageUseCase } from "../use-cases/read-message.use-case";
import { SendMessageUseCase } from "../use-cases/send-message.use-case";
import { StartTypingUseCase } from "../use-cases/start-typing.use-case";
import { DirectDialogState } from "./ui/direct-dialog-state.service";

export interface DirectMessageInput {
  text: string;
  fileUrls: string[];
  fileNames: string[];
  replyTo: number | null;
}

const PAGE_SIZE = 20;
const ACK_TIMEOUT = 12_000;

@Injectable()
export class DirectDialogService {
  private readonly route = inject(ActivatedRoute);
  private readonly state = inject(DirectDialogState);
  private readonly profileInfo = inject(ProfileInfoService);
  private readonly repository = inject(ChatRepositoryPort);
  private readonly socket = inject(WebsocketService);
  private readonly outbox = inject(DirectMessageOutbox);
  private readonly destroyRef = inject(DestroyRef);
  private readonly sendMessage = inject(SendMessageUseCase);
  private readonly editMessage = inject(EditMessageUseCase);
  private readonly deleteMessage = inject(DeleteMessageUseCase);
  private readonly startTyping = inject(StartTypingUseCase);
  private readonly readMessage = inject(ReadMessageUseCase);
  private readonly messagesEvent = inject(ObserveMessagesUseCase);
  private readonly typingEvent = inject(ObserveTypingUseCase);
  private readonly editEvent = inject(ObserveEditMessageUseCase);
  private readonly deleteEvent = inject(ObserveDeleteMessageUseCase);
  private readonly readEvent = inject(ObserveReadMessageUseCase);

  readonly chat = this.state.chat.asReadonly();
  readonly messages = this.state.messages.asReadonly();
  readonly typing = this.state.typing.asReadonly();
  readonly fetching = this.state.fetching.asReadonly();
  readonly historyError = this.state.historyError.asReadonly();
  readonly hasOlder = this.state.hasOlder.asReadonly();
  readonly hasNewer = this.state.hasNewer.asReadonly();
  readonly firstUnread = this.state.firstUnread.asReadonly();
  readonly scrollRequest = this.state.scrollRequest.asReadonly();
  readonly locatedMessage = this.state.locatedMessage.asReadonly();
  readonly blockPending = this.state.blockPending.asReadonly();

  readonly currentUserId = computed(() => this.profileInfo.profile()?.id);
  readonly pending = computed(() => this.outbox.forChat(this.currentUserId(), this.chat()?.id));
  readonly supportsDelivery = computed(() => this.chat()?.firstUnreadMessageId !== undefined);
  readonly connected = signal(false);
  readonly canSend = computed(() => {
    const chat = this.chat();
    return (
      !!this.currentUserId() &&
      !!chat &&
      chat.canSend !== false &&
      !chat.blockedByMe &&
      !this.blockPending()
    );
  });

  private readonly chatChanged = new Subject<void>();
  private readonly deferred = new Map<number, ChatMessage>();
  private readonly deleted = new Set<number>();
  private readonly readSent = new Set<number>();
  private readonly readsPending = new Set<number>();
  private readonly readConfirmed = new Set<number>();
  private older: number | null = null;
  private newer: number | null = null;
  private offset = 0;
  private cursor: number | undefined;
  private syncing = false;
  private lastTypingAt = 0;
  private typingTimeout?: ReturnType<typeof setTimeout>;

  initializationChatDirect(): void {
    this.observeRealtime();
    this.route.data
      .pipe(
        map(data => data["data"] as ChatItem),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(chat => this.open(chat));

    let everConnected = false;
    this.socket.connectionStatus$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(status => {
      const connected = status === "connected";
      this.connected.set(connected);
      if (!connected) {
        this.readSent.clear();
        return;
      }
      if (everConnected) {
        this.sync();
        this.flush(true);
      }
      everConnected = true;
      this.flush();
      this.readsPending.forEach(id => this.onReadMessage(id));
    });

    timer(0, 1000)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        for (const entry of this.pending()) {
          if (entry.status === "sending" && (entry.deadline ?? 0) <= Date.now()) {
            this.outbox.update(entry.payload.clientMessageId, { status: "failed" });
          }
        }
        this.flush();
      });
    this.profileInfo.ensureProfileLoaded();
  }

  destroy(): void {
    clearTimeout(this.typingTimeout);
  }

  private open(chat: ChatItem): void {
    this.chatChanged.next();
    clearTimeout(this.typingTimeout);
    this.deferred.clear();
    this.deleted.clear();
    this.readSent.clear();
    this.readsPending.clear();
    this.readConfirmed.clear();
    this.older = this.newer = null;
    this.cursor = undefined;
    this.offset = 0;
    this.lastTypingAt = 0;
    this.state.chat.set(chat);
    this.state.messages.set([]);
    this.state.typing.set(false);
    this.state.firstUnread.set(null);
    this.state.scrollRequest.set(null);
    this.state.locatedMessage.set(null);
    this.state.hasNewer.set(false);
    this.state.hasOlder.set(false);
    this.loadInitial(chat.firstUnreadMessageId ?? null);
  }

  private loadInitial(anchor: number | null): void {
    const chatId = this.chat()!.id;
    const history = this.repository.loadMessages(chatId, "directs", 0, PAGE_SIZE);
    const context =
      anchor === null
        ? of(null)
        : this.repository
            .loadDirectContext(chatId, anchor, "around")
            .pipe(catchError(() => of(null)));

    this.state.fetching.set(true);
    this.state.historyError.set(false);
    forkJoin({ history, context })
      .pipe(
        takeUntil(this.chatChanged),
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.state.fetching.set(false)),
      )
      .subscribe({
        next: ({ history, context }) => {
          this.cursor = history.syncCursor;
          this.offset = history.results.length;
          this.older = context?.olderThan ?? null;
          this.newer = context?.newerThan ?? null;
          this.state.hasOlder.set(context ? this.older !== null : !!history.next);
          this.state.hasNewer.set(this.newer !== null);
          // History at the end also acknowledges sends beyond the first-unread window.
          for (const message of history.results) this.outbox.acknowledge(chatId, message);
          this.merge(context?.results ?? history.results, true);
          if (!context && this.supportsDelivery() && this.hasOlder()) {
            this.older = this.messages()[0]?.id ?? null;
          }
          const unread = this.messages().find(message => message.id === anchor)?.id ?? null;
          this.state.firstUnread.set(unread);
          this.state.scrollRequest.set(unread ?? "bottom");
        },
        error: () => this.state.historyError.set(true),
      });
  }

  reloadHistory(): void {
    if (!this.fetching()) this.loadInitial(this.chat()?.firstUnreadMessageId ?? null);
  }

  loadMore(direction: "older" | "newer"): void {
    const chatId = this.chat()?.id;
    const anchor = direction === "older" ? this.older : this.newer;
    if (!chatId || this.fetching() || !(direction === "older" ? this.hasOlder() : this.hasNewer()))
      return;
    this.state.fetching.set(true);
    this.state.historyError.set(false);

    const page =
      anchor !== null
        ? this.repository.loadDirectContext(chatId, anchor, direction)
        : this.repository.loadMessages(chatId, "directs", this.offset, PAGE_SIZE).pipe(
            map(page => {
              this.offset += page.results.length;
              return { results: page.results, olderThan: page.next ? -1 : null, newerThan: null };
            }),
          );
    page
      .pipe(
        takeUntil(this.chatChanged),
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.state.fetching.set(false)),
      )
      .subscribe({
        next: page => {
          this.merge(page.results, true);
          if (direction === "older") {
            this.older = page.olderThan === -1 ? null : page.olderThan;
            this.state.hasOlder.set(page.olderThan !== null);
          } else {
            this.newer = page.newerThan;
            this.state.hasNewer.set(this.newer !== null);
            if (this.newer === null) {
              this.merge([...this.deferred.values()], true);
              this.deferred.clear();
            }
          }
        },
        error: () => this.state.historyError.set(true),
      });
  }

  searchMessages(filters: ChatSearchFilters, offset: number) {
    return this.repository
      .searchDirectMessages(this.chat()!.id, filters, offset)
      .pipe(takeUntil(this.chatChanged));
  }

  loadFiles() {
    return this.repository.loadDirectFiles(this.chat()!.id).pipe(takeUntil(this.chatChanged));
  }

  locateMessage(id: number): Observable<unknown> {
    if (this.messages().some(message => message.id === id)) {
      this.state.locatedMessage.set({ id });
      return of(undefined);
    }
    return this.repository.loadDirectContext(this.chat()!.id, id, "around").pipe(
      takeUntil(this.chatChanged),
      tap(page => {
        this.older = page.olderThan;
        this.newer = page.newerThan;
        this.state.hasOlder.set(this.older !== null);
        this.state.hasNewer.set(this.newer !== null);
        const contextIds = new Set(page.results.map(message => message.id));
        this.state.messages.update(messages =>
          messages.filter(message => contextIds.has(message.id)),
        );
        this.state.historyError.set(false);
        this.merge(page.results, true);
        if (this.newer === null) {
          this.merge([...this.deferred.values()], true);
          this.deferred.clear();
        }
        this.state.locatedMessage.set({ id });
      }),
    );
  }

  getNotifications() {
    return this.repository
      .getDirectNotifications(this.chat()!.id)
      .pipe(takeUntil(this.chatChanged));
  }

  setNotifications(mode: DirectNotificationMode) {
    return this.repository
      .setDirectNotifications(this.chat()!.id, mode)
      .pipe(takeUntil(this.chatChanged));
  }

  setBlock(blocked: boolean): Observable<unknown> {
    const chat = this.chat();
    if (!chat || this.blockPending()) return of(undefined);
    this.state.blockPending.set(true);
    return this.repository.setDirectBlock(chat.id, blocked).pipe(
      takeUntil(this.chatChanged),
      tap(contact => {
        this.state.chat.update(current =>
          current?.id === chat.id ? { ...current, ...contact } : current,
        );
        if (contact.blockedByMe) this.state.typing.set(false);
      }),
      finalize(() => this.state.blockPending.set(false)),
    );
  }

  onSubmitMessage(input: DirectMessageInput, onDelivered?: () => void): boolean {
    const chatId = this.chat()?.id;
    const authorId = this.currentUserId();
    if (!chatId || !authorId || !this.canSend()) return false;
    this.outbox.add({
      authorId,
      payload: {
        chatType: "direct",
        chatId,
        text: input.text,
        fileUrls: [...input.fileUrls],
        replyTo: input.replyTo,
        clientMessageId: crypto.randomUUID(),
      },
      reply: this.messages().find(message => message.id === input.replyTo),
      fileNames: [...input.fileNames],
      status: "queued",
      attempted: false,
      onDelivered,
    });
    if (!this.hasNewer()) this.state.scrollRequest.set("bottom");
    this.flush();
    return true;
  }

  retry(entry: DirectPendingMessage): void {
    if (entry.attempted && !this.supportsDelivery()) return;
    this.outbox.update(entry.payload.clientMessageId, { status: "queued" });
    this.flush();
  }

  dismiss(entry: DirectPendingMessage): void {
    this.outbox.remove(entry.payload.clientMessageId);
  }

  private flush(reconnect = false): void {
    if (!this.socket.isConnected || !this.canSend()) return;
    for (const entry of this.pending()) {
      const replay = reconnect && this.supportsDelivery() && entry.status === "sending";
      if (entry.status !== "queued" && !replay) continue;
      const id = entry.payload.clientMessageId;
      this.outbox.update(id, {
        status: "sending",
        attempted: true,
        deadline: Date.now() + ACK_TIMEOUT,
      });
      try {
        this.sendMessage.execute(entry.payload);
      } catch {
        this.outbox.update(id, { status: "failed" });
      }
    }
  }

  onEditMessage(message: ChatMessage, text: string): void {
    if (this.canSend() && this.socket.isConnected)
      this.editMessage.execute({
        chatId: this.chat()!.id,
        chatType: "direct",
        messageId: message.id,
        text,
      });
  }

  onDeleteMessage(messageId: number): void {
    if (this.socket.isConnected)
      this.deleteMessage.execute({
        chatId: this.chat()!.id,
        chatType: "direct",
        messageId,
      });
  }

  onType(): void {
    if (this.canSend() && this.socket.isConnected && Date.now() - this.lastTypingAt >= 2000) {
      this.lastTypingAt = Date.now();
      this.startTyping.execute({ chatId: this.chat()!.id, chatType: "direct" });
    }
  }

  onReadMessage(messageId: number): void {
    const message = this.messages().find(item => item.id === messageId);
    const viewer = this.currentUserId();
    if (!message || !viewer || message.author.id === viewer || message.isRead) return;
    this.readsPending.add(messageId);
    if (this.readSent.has(messageId) || !this.socket.isConnected) return;
    this.readSent.add(messageId);
    this.readMessage.execute({ chatId: this.chat()!.id, chatType: "direct", messageId });
  }

  reportSpam(message: ChatMessage): Observable<void> {
    return this.repository.reportDirectSpam(this.chat()!.id, message.id);
  }

  private observeRealtime(): void {
    this.messagesEvent
      .execute()
      .pipe(
        filter(event => String(event.chatId) === this.chat()?.id),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(event => {
        const message = event.message;
        const chatId = String(event.chatId);
        const known =
          this.messages().some(item => item.id === message.id) || this.deferred.has(message.id);
        this.outbox.acknowledge(chatId, message, !known && !this.supportsDelivery());
        if (this.hasNewer() && !known) this.deferred.set(message.id, message);
        else this.merge([message]);
        if (!known && !this.supportsDelivery()) this.offset++;
      });

    this.editEvent
      .execute()
      .pipe(
        filter(event => String(event.chatId) === this.chat()?.id),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ message }) => {
        if (this.deferred.has(message.id)) this.deferred.set(message.id, message);
        if (this.messages().some(item => item.id === message.id)) this.merge([message]);
      });

    this.deleteEvent
      .execute()
      .pipe(
        filter(event => String(event.chatId) === this.chat()?.id),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(event => this.applyDelete(event.messageId));

    this.readEvent
      .execute()
      .pipe(
        filter(event => String(event.chatId) === this.chat()?.id),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ messageId }) => {
        this.readConfirmed.add(messageId);
        this.readsPending.delete(messageId);
        this.readSent.delete(messageId);
        this.state.messages.update(messages =>
          messages.map(message =>
            message.id === messageId ? { ...message, isRead: true } : message,
          ),
        );
      });

    this.typingEvent
      .execute()
      .pipe(
        filter(event => String(event.chatId) === this.chat()?.id),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => {
        this.state.typing.set(true);
        clearTimeout(this.typingTimeout);
        this.typingTimeout = setTimeout(() => this.state.typing.set(false), 2000);
      });
  }

  private merge(messages: ChatMessage[], preferExisting = false): void {
    const chatId = this.chat()!.id;
    for (const message of messages) this.outbox.acknowledge(chatId, message);
    this.state.merge(
      messages
        .filter(message => !this.deleted.has(message.id))
        .map(message =>
          this.readConfirmed.has(message.id) ? { ...message, isRead: true } : message,
        ),
      preferExisting,
    );
  }

  private applyDelete(id: number): void {
    if (this.messages().some(message => message.id === id) && !this.supportsDelivery()) {
      this.offset = Math.max(0, this.offset - 1);
    }
    this.deleted.add(id);
    this.deferred.delete(id);
    this.readSent.delete(id);
    this.readsPending.delete(id);
    this.state.messages.update(messages => messages.filter(message => message.id !== id));
  }

  private sync(): void {
    const chatId = this.chat()?.id;
    if (!chatId || this.syncing || this.fetching()) return;
    this.syncing = true;
    const latest = this.repository.loadMessages(chatId, "directs", 0, PAGE_SIZE);
    const changes: Observable<number | null> =
      this.cursor === undefined ? of(null) : this.loadChanges(chatId, this.cursor);
    changes
      .pipe(
        switchMap(() => latest),
        takeUntil(this.chatChanged),
        takeUntilDestroyed(this.destroyRef),
        finalize(() => (this.syncing = false)),
      )
      .subscribe({
        next: page => {
          if (this.cursor === undefined) this.cursor = page.syncCursor;
          for (const message of page.results) this.outbox.acknowledge(chatId, message);
          const loaded = new Set(this.messages().map(message => message.id));
          const updates = this.hasNewer()
            ? page.results.filter(message => loaded.has(message.id))
            : page.results;
          this.merge(updates, true);
          if (!this.supportsDelivery()) this.offset = this.messages().length;
        },
        error: (error: HttpErrorResponse) => {
          if (error.status === 409 && this.chat()) this.open(this.chat()!);
        },
      });
  }

  private loadChanges(chatId: string, cursor: number): Observable<number> {
    return this.repository.loadDirectChanges(chatId, cursor).pipe(
      switchMap(page => {
        const loaded = new Set(this.messages().map(message => message.id));
        const last = this.messages().at(-1)?.id ?? 0;
        for (const change of page.results) {
          if (change.type === "delete") this.applyDelete(change.messageId);
          else if (loaded.has(change.messageId) || (!this.hasNewer() && change.messageId > last)) {
            this.merge([change.message]);
          } else if (this.hasNewer() && change.messageId > last) {
            this.deferred.set(change.messageId, change.message);
          }
        }
        this.cursor = page.nextCursor;
        return page.hasMore ? this.loadChanges(chatId, page.nextCursor) : of(page.nextCursor);
      }),
    );
  }
}
