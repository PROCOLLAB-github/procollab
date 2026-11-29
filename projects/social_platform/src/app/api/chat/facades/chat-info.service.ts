/** @format */

import { computed, DestroyRef, inject, Injectable, signal } from "@angular/core";
import { NavService } from "@api/shared/nav.service";
import { ChatListItem } from "@domain/chat/chat-item.model";
import { ChatGroupsRepositoryPort } from "@domain/chat/ports/chat-groups.port";
import { auditTime, catchError, map, of, Subject, switchMap } from "rxjs";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { ChatUIInfoService } from "./ui/chat-ui-info.service";
import { ChatUnreadStateService } from "../chat-unread-state.service";
import { ObserveMessagesUseCase } from "../use-cases/observe-messages.use-case";
import { ObserveReadMessageUseCase } from "../use-cases/observe-read-message.use-case";
import { ProfileInfoService } from "@api/profile/facades/profile-info.service";

export type ChatKind = "direct" | "projects";

/** Управляет списком личных/групповых чатов и глобальным индикатором непрочитанных. */
@Injectable()
export class ChatInfoService {
  private readonly navService = inject(NavService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly repository = inject(ChatGroupsRepositoryPort);

  private readonly chatUnreadState = inject(ChatUnreadStateService);
  private readonly chatUIInfoService = inject(ChatUIInfoService);
  private readonly profileInfoService = inject(ProfileInfoService);

  private readonly observeMessagesUseCase = inject(ObserveMessagesUseCase);
  private readonly observeRead = inject(ObserveReadMessageUseCase);

  private readonly chatsData = this.chatUIInfoService.chatsData;
  private readonly profile = this.profileInfoService.profile;
  private readonly load = new Subject<ChatKind>();
  private readonly refresh = new Subject<ChatKind>();
  private readonly cached = new Map<ChatKind, ChatListItem[]>();
  private currentKind?: ChatKind;

  readonly listState = signal<"loading" | "ready" | "error">("loading");
  readonly currentUserId = computed(() => this.profile()?.id);

  readonly chats = computed(() =>
    this.chatsData()
      .map(chat => ({
        ...chat,
        isUnread:
          chat.unreadCount !== undefined
            ? chat.unreadCount > 0
            : !!chat.lastMessage?.author &&
              this.profile()?.id !== chat.lastMessage.author.id &&
              !chat.lastMessage.isRead,
      }))
      .sort((a, b) => Number(b.isUnread) - Number(a.isUnread)),
  );

  initializationChats(): void {
    this.navService.setNavTitle("Чаты");
    this.chatUnreadState.ensureLoaded();
    this.profileInfoService.ensureProfileLoaded();

    this.initializationChatMessage();
    this.refresh.pipe(auditTime(150), takeUntilDestroyed(this.destroyRef)).subscribe(kind => {
      if (this.currentKind === kind) this.load.next(kind);
    });
    this.observeRead
      .execute()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(event => {
        const viewer = this.currentUserId();
        if (viewer === undefined) return;
        if (event.userId === viewer) {
          const kind = event.chatType === "project" ? "projects" : "direct";
          if (this.currentKind === kind) this.refresh.next(kind);
          return;
        }
        if (event.chatType !== "direct") return;
        const direct = this.cached.get("direct");
        if (!direct) return;
        const updated = direct.map(chat => {
          const last = chat.lastMessage;
          return String(chat.id) === String(event.chatId) &&
            last?.id === event.messageId &&
            last.author?.id === viewer
            ? { ...chat, lastMessage: { ...last, isRead: true } }
            : chat;
        });
        this.cached.set("direct", updated);
        if (this.currentKind === "direct") this.chatsData.set(updated);
      });

    this.load
      .pipe(
        switchMap(kind =>
          this.repository.getChats(kind).pipe(
            map(items => ({ kind, items })),
            catchError(() => of({ kind, items: null })),
          ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ kind, items }) => {
        if (items) {
          this.cached.set(kind, items);
          this.chatsData.set(items);
        }
        this.listState.set(items ? "ready" : "error");
      });
  }

  select(kind: ChatKind, reload = false): void {
    if (kind === this.currentKind && !reload) return;
    this.currentKind = kind;
    const cached = this.cached.get(kind);
    this.chatsData.set(cached ?? []);
    this.listState.set(cached && !reload ? "ready" : "loading");
    this.load.next(kind);
  }

  private initializationChatMessage(): void {
    this.observeMessagesUseCase
      .execute()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(result => {
        if (result.isReplay) return;
        const kind =
          result.chatType === "project" ||
          (result.chatType === undefined && !String(result.chatId).includes("_"))
            ? "projects"
            : "direct";
        if (kind !== this.currentKind) return;
        this.chatUIInfoService.applyInitializationMessages(result);
        if (this.cached.has(kind)) this.cached.set(kind, this.chatsData());
        this.refresh.next(kind);
      });
  }
}
