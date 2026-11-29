/** @format */

import { computed, DestroyRef, inject, Injectable, signal } from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { ActivatedRoute } from "@angular/router";
import { ChatMessage } from "@domain/chat/chat-message.model";
import { SendChatMessageDto } from "@domain/chat/chat.model";
import { Project } from "@domain/project/project.model";
import {
  distinctUntilChanged,
  EMPTY,
  exhaustMap,
  filter,
  finalize,
  map,
  merge,
  startWith,
  Subject,
  switchMap,
  tap,
} from "rxjs";
import { ChatDirectUIInfoService } from "./ui/chat-direct-ui-info.service";
import { LoadProjectFilesUseCase } from "../use-cases/load-project-files.use-case";
import { LoadMessagesUseCase } from "../use-cases/load-messages.use-case";
import { ObserveMessagesUseCase } from "../use-cases/observe-messages.use-case";
import { ObserveTypingUseCase } from "../use-cases/observe-typing.use-case";
import { ObserveEditMessageUseCase } from "../use-cases/observe-edit-message.use-case";
import { ObserveDeleteMessageUseCase } from "../use-cases/observe-delete-message.use-case";
import { ObserveReadMessageUseCase } from "../use-cases/observe-read-message.use-case";
import { ReadMessageUseCase } from "../use-cases/read-message.use-case";
import { SendMessageUseCase } from "../use-cases/send-message.use-case";
import { EditMessageUseCase } from "../use-cases/edit-message.use-case";
import { DeleteMessageUseCase } from "../use-cases/delete-message.use-case";
import { StartTypingUseCase } from "../use-cases/start-typing.use-case";
import { ProfileInfoService } from "@api/profile/facades/profile-info.service";

const MESSAGES_PER_PAGE = 20;
const SEND_TIMEOUT = 8000;

type ProjectSendInput = Pick<SendChatMessageDto, "text" | "fileUrls" | "replyTo"> & {
  mentionedUserIds: number[];
};

interface PendingProjectMessage {
  command: SendChatMessageDto & { mentionedUserIds: number[] };
  optimistic: ChatMessage;
  clearDraft?: () => void;
  timer?: ReturnType<typeof setTimeout>;
}

/** История, файлы и realtime-события выбранного чата проекта. */
@Injectable()
export class ChatDirectInfoService {
  private readonly route = inject(ActivatedRoute);
  private readonly state = inject(ChatDirectUIInfoService);
  private readonly profileInfoService = inject(ProfileInfoService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly loadProjectFiles = inject(LoadProjectFilesUseCase);
  private readonly loadMessages = inject(LoadMessagesUseCase);
  private readonly observeMessages = inject(ObserveMessagesUseCase);
  private readonly observeTyping = inject(ObserveTypingUseCase);
  private readonly observeEdits = inject(ObserveEditMessageUseCase);
  private readonly observeDeletes = inject(ObserveDeleteMessageUseCase);
  private readonly observeReads = inject(ObserveReadMessageUseCase);
  private readonly readMessage = inject(ReadMessageUseCase);
  private readonly sendMessage = inject(SendMessageUseCase);
  private readonly editMessage = inject(EditMessageUseCase);
  private readonly deleteMessage = inject(DeleteMessageUseCase);
  private readonly startTyping = inject(StartTypingUseCase);

  private readonly pageRequests = new Subject<void>();
  private readonly fileRequests = new Subject<void>();
  private readonly pendingReads = new Set<number>();
  private readonly pending = new Map<number, PendingProjectMessage>();
  private readonly timedOut = signal(new Set<number>());
  readonly timedOutMessages = this.timedOut.asReadonly();
  private lastPendingMessageId = 0;
  private readonly profile = this.profileInfoService.profile;
  readonly currentUserId = computed(() => this.profile()?.id);

  initializeProjectChat(): void {
    this.route.data
      .pipe(
        map(data => data["data"] as Project | undefined),
        distinctUntilChanged((previous, next) => previous?.id === next?.id),
        switchMap(project => {
          const chatId = project?.id ? String(project.id) : undefined;
          this.state.reset(chatId);
          this.pendingReads.clear();
          if (!project || !chatId) return EMPTY;

          this.pending.forEach(({ command, optimistic }) => {
            if (command.chatId === chatId && optimistic.author.id === this.currentUserId())
              this.state.applyMessageEvent({ chatId, message: optimistic });
          });
          return merge(
            this.fileRequests.pipe(
              startWith(undefined),
              switchMap(() => this.fetchFiles(project.id)),
            ),
            this.pageRequests.pipe(
              startWith(undefined),
              exhaustMap(() => this.fetchMessages(chatId)),
            ),
            this.observeEdits.execute().pipe(
              filter(event => String(event?.chatId) === chatId),
              tap(event => this.state.editMessagesEvent(event)),
            ),
            this.observeDeletes.execute().pipe(
              filter(event => event?.chatType === "project" && String(event.chatId) === chatId),
              tap(event => {
                this.state.deleteMessagesEvent(event);
                this.reloadFiles();
              }),
            ),
            this.observeReads.execute().pipe(
              filter(event => event?.chatType === "project" && String(event.chatId) === chatId),
              tap(event => {
                if (event.userId === this.currentUserId())
                  this.pendingReads.delete(event.messageId);
                this.state.readMessagesEvent(event);
              }),
            ),
            this.observeTyping.execute().pipe(
              filter(event => event?.chatType === "project" && String(event.chatId) === chatId),
              tap(event => {
                if (event.userId === this.currentUserId()) return;
                const member = project.collaborators?.find(item => item.userId === event.userId);
                if (member) this.state.applyTypingEvent(member);
              }),
            ),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe();

    this.observeMessages
      .execute()
      .pipe(
        filter(event => event?.chatType !== "direct" && !!event?.message),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(event => {
        const chatId = String(event.chatId);
        this.confirmSend(chatId, event.message);
        if (this.state.currentChatId() !== chatId) return;
        this.state.applyMessageEvent(event);
        if (event.message.files?.length) this.reloadFiles();
      });

    this.profileInfoService.ensureProfileLoaded();
    this.destroyRef.onDestroy(() => {
      this.state.clearTypingTimeouts();
      this.pending.forEach(item => clearTimeout(item.timer));
    });
  }

  onFetchMessages(): void {
    if (
      !this.state.historyLoaded() ||
      this.state.messages().filter(message => message.id > 0).length <
        this.state.messagesTotalCount()
    ) {
      this.pageRequests.next();
    }
  }

  reloadFiles(): void {
    if (this.state.currentChatId()) this.fileRequests.next();
  }

  onReadMessage(messageId: number): void {
    const chatId = this.state.currentChatId();
    const currentUserId = this.currentUserId();
    if (!chatId || !currentUserId || this.pendingReads.has(messageId)) return;
    const message = this.state.messages().find(item => item.id === messageId);
    if (!message || messageId <= 0 || message.isRead || message.author.id === currentUserId) return;

    this.pendingReads.add(messageId);
    this.readMessage.execute({ chatId, chatType: "project", messageId });
  }

  onSubmitMessage({
    clearDraft,
    ...message
  }: ProjectSendInput & { clearDraft?: () => void }): void {
    const chatId = this.state.currentChatId();
    if (!chatId || !this.state.historyLoaded()) return;

    const clientMessageId = crypto.randomUUID();
    const command = { ...message, chatType: "project" as const, chatId, clientMessageId };
    const author = this.profile();
    if (author) {
      const optimistic: ChatMessage = {
        id: --this.lastPendingMessageId,
        clientMessageId,
        author,
        text: message.text || "Вложение",
        replyTo: this.state.messages().find(item => item.id === message.replyTo) ?? null,
        files: [],
        isEdited: false,
        isRead: false,
        isDeleted: false,
        createdAt: new Date().toISOString(),
      };
      const pending = { command, optimistic, clearDraft };
      this.pending.set(optimistic.id, pending);
      this.state.applyMessageEvent({ chatId, message: optimistic });
      this.sendPending(pending);
    } else {
      this.sendMessage.execute(command);
    }
  }

  retrySend(messageId: number): void {
    const pending = this.pending.get(messageId);
    if (
      !pending ||
      pending.command.chatId !== this.state.currentChatId() ||
      pending.optimistic.author.id !== this.currentUserId() ||
      !this.timedOut().has(messageId)
    )
      return;
    this.sendPending(pending);
  }

  private sendPending(pending: PendingProjectMessage): void {
    const id = pending.optimistic.id;
    this.timedOut.update(ids => {
      const remaining = new Set(ids);
      remaining.delete(id);
      return remaining;
    });
    pending.timer = setTimeout(
      () => this.timedOut.update(ids => new Set(ids).add(id)),
      SEND_TIMEOUT,
    );
    this.sendMessage.execute(pending.command);
  }

  private confirmSend(chatId: string, message: ChatMessage): void {
    if (!message.clientMessageId || message.id <= 0) return;
    for (const [id, pending] of this.pending) {
      if (
        pending.command.chatId !== chatId ||
        pending.command.clientMessageId !== message.clientMessageId ||
        pending.optimistic.author.id !== message.author.id
      )
        continue;
      this.pending.delete(id);
      clearTimeout(pending.timer);
      this.timedOut.update(ids => {
        const remaining = new Set(ids);
        remaining.delete(id);
        return remaining;
      });
      pending.clearDraft?.();
      return;
    }
  }
  onEditMessage(message: Pick<ChatMessage, "text" | "id">): void {
    const chatId = this.state.currentChatId();
    if (!chatId) return;

    this.editMessage.execute({
      text: message.text,
      messageId: message.id,
      chatType: "project",
      chatId,
    });

    // WebSocket присылает только подтверждение редактирования без тела сообщения.
    this.state.messages.update(list =>
      list.map(item =>
        item.id === message.id ? { ...item, text: message.text, isEdited: true } : item,
      ),
    );
  }

  onDeleteMessage(messageId: number): void {
    const chatId = this.state.currentChatId();
    if (chatId) this.deleteMessage.execute({ chatId, chatType: "project", messageId });
  }

  onType(): void {
    const chatId = this.state.currentChatId();
    if (chatId) this.startTyping.execute({ chatType: "project", chatId });
  }

  private fetchFiles(projectId: number) {
    this.state.filesLoading.set(true);
    this.state.filesError.set(false);
    return this.loadProjectFiles.execute(projectId).pipe(
      tap(result => {
        if (result.ok) this.state.chatFiles.set(result.value);
        else this.state.filesError.set(true);
      }),
      finalize(() => this.state.filesLoading.set(false)),
    );
  }

  private fetchMessages(chatId: string) {
    this.state.fetching.set(true);
    this.state.historyError.set(false);
    return this.loadMessages
      .execute(
        chatId,
        "projects",
        this.state.messages().filter(message => message.id > 0).length,
        MESSAGES_PER_PAGE,
      )
      .pipe(
        tap(result => {
          if (result.ok) {
            for (const message of result.value.results) {
              this.confirmSend(chatId, message);
            }
            this.state.applyInitMessagesEvent(result.value);
          } else {
            this.state.historyError.set(true);
          }
        }),
        finalize(() => this.state.fetching.set(false)),
      );
  }
}
