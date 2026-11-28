/** @format */

import { computed, DestroyRef, inject, Injectable } from "@angular/core";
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
import { SendMessageUseCase } from "../use-cases/send-message.use-case";
import { EditMessageUseCase } from "../use-cases/edit-message.use-case";
import { DeleteMessageUseCase } from "../use-cases/delete-message.use-case";
import { StartTypingUseCase } from "../use-cases/start-typing.use-case";
import { ProfileInfoService } from "@api/profile/facades/profile-info.service";

const MESSAGES_PER_PAGE = 20;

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
  private readonly sendMessage = inject(SendMessageUseCase);
  private readonly editMessage = inject(EditMessageUseCase);
  private readonly deleteMessage = inject(DeleteMessageUseCase);
  private readonly startTyping = inject(StartTypingUseCase);

  private readonly pageRequests = new Subject<void>();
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
          if (!project || !chatId) return EMPTY;

          return merge(
            this.loadProjectFiles.execute(project.id).pipe(
              tap(result => {
                if (result.ok) this.state.chatFiles.set(result.value);
              }),
            ),
            this.pageRequests.pipe(
              startWith(undefined),
              exhaustMap(() => this.fetchMessages(chatId)),
            ),
            this.observeMessages.execute().pipe(
              filter(event => String(event?.chatId) === chatId && !event.isReplay),
              tap(event => this.state.applyMessageEvent(event)),
            ),
            this.observeEdits.execute().pipe(
              filter(event => String(event?.chatId) === chatId),
              tap(event => this.state.editMessagesEvent(event)),
            ),
            this.observeDeletes.execute().pipe(
              filter(event => event?.chatType === "project" && String(event.chatId) === chatId),
              tap(event => this.state.deleteMessagesEvent(event)),
            ),
            this.observeReads.execute().pipe(
              filter(event => event?.chatType === "project" && String(event.chatId) === chatId),
              tap(event => this.state.readMessagesEvent(event)),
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

    this.profileInfoService.ensureProfileLoaded();
    this.destroyRef.onDestroy(() => this.state.clearTypingTimeouts());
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

  onSubmitMessage(message: Pick<SendChatMessageDto, "text" | "fileUrls" | "replyTo">): void {
    const chatId = this.state.currentChatId();
    if (!chatId) return;

    this.sendMessage.execute({ ...message, chatType: "project", chatId });

    const author = this.profile();
    // WebSocket присылает только подтверждение отправки без тела сообщения.
    if (author && message.text) {
      const optimistic: ChatMessage = {
        id: -Date.now(),
        author,
        text: message.text,
        replyTo: this.state.messages().find(item => item.id === message.replyTo) ?? null,
        files: [],
        isEdited: false,
        isRead: false,
        isDeleted: false,
        createdAt: new Date().toISOString(),
      };
      this.state.applyMessageEvent({ chatId, message: optimistic });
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
          if (result.ok) this.state.applyInitMessagesEvent(result.value);
          else this.state.historyError.set(true);
        }),
        finalize(() => this.state.fetching.set(false)),
      );
  }
}
