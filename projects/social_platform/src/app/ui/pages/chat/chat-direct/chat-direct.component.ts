/** @format */

import { CdkContextMenuTrigger, CdkMenu, CdkMenuItem, CdkMenuTrigger } from "@angular/cdk/menu";
import { HttpErrorResponse } from "@angular/common/http";
import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  HostListener,
  inject,
  OnDestroy,
  OnInit,
  signal,
  untracked,
  viewChild,
  viewChildren,
} from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { RouterLink } from "@angular/router";
import { ChatDraftService, ChatDraftSession } from "@api/chat/facades/chat-draft.service";
import { DirectDialogService } from "@api/chat/facades/direct-dialog.service";
import { DirectDialogState } from "@api/chat/facades/ui/direct-dialog-state.service";
import { AppRoutes } from "@api/paths/app-routes";
import { FileService } from "@core/lib/services/file/file.service";
import { ChatFile, ChatMessage } from "@domain/chat/chat-message.model";
import {
  ChatSearchFilters,
  ChatSearchScope,
  DirectNotificationMode,
} from "@domain/chat/ports/chat.repository.port";
import { SnackbarService } from "@domain/shared/snackbar.service";
import { AvatarComponent } from "@ui/primitives/avatar/avatar.component";
import { FileItemComponent } from "@ui/primitives/file-item/file-item.component";
import { IconComponent } from "@ui/primitives";
import { ModalComponent } from "@ui/primitives/modal/modal.component";
import { ModalService } from "@ui/primitives/modal/modal.service";
import { DayjsPipe } from "@corelib";
import { ChatAttachmentComponent } from "@ui/widgets/chat-window/chat-attachment.component";
import { MessageInputComponent } from "@ui/widgets/message-input/message-input.component";
import { MessageHoldDirective } from "@ui/widgets/chat-window/message-hold.directive";
import {
  BackComponent,
  ButtonDirective,
  DialogBodyDirective,
  DialogFooterDirective,
  DialogHeaderComponent,
  FieldDirective,
} from "@uilib";
import { saveAs } from "file-saver";
import { filter, finalize } from "rxjs";
import {
  attachmentName,
  ChatDirectImageComponent,
  imageMime,
  publicAttachmentUrl,
} from "./chat-direct-image.component";

import { ChatReceiptComponent } from "../chat-receipt.component";

@Component({
  selector: "app-chat-direct",
  templateUrl: "./chat-direct.component.html",
  styleUrl: "./chat-direct.component.scss",
  imports: [
    RouterLink,
    AvatarComponent,
    BackComponent,
    ButtonDirective,
    IconComponent,
    DayjsPipe,
    MessageInputComponent,
    MessageHoldDirective,
    FileItemComponent,
    ChatDirectImageComponent,
    ChatAttachmentComponent,
    ChatReceiptComponent,
    ModalComponent,
    DialogBodyDirective,
    DialogFooterDirective,
    DialogHeaderComponent,
    FieldDirective,
    CdkMenu,
    CdkMenuItem,
    CdkMenuTrigger,
    CdkContextMenuTrigger,
  ],
  providers: [DirectDialogService, DirectDialogState],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatDirectComponent implements OnInit, OnDestroy {
  protected readonly direct = inject(DirectDialogService);
  private readonly drafts = inject(ChatDraftService);
  private readonly files = inject(FileService);
  private readonly snackbar = inject(SnackbarService);
  private readonly modal = inject(ModalService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly AppRoutes = AppRoutes;
  protected readonly isImage = imageMime;
  protected readonly attachmentName = attachmentName;
  protected readonly publicAttachmentUrl = publicAttachmentUrl;
  protected readonly composerValue = signal<{ text: string; filesUrl: string[] }>({
    text: "",
    filesUrl: [],
  });
  protected readonly replying = signal<ChatMessage | undefined>(undefined);
  protected readonly editing = signal<ChatMessage | undefined>(undefined);
  protected readonly report = signal<ChatMessage | null>(null);
  protected readonly reportSending = signal(false);
  protected readonly reportError = signal("");
  protected readonly gallery = signal<ChatFile[]>([]);
  protected readonly galleryIndex = signal(0);
  protected readonly image = computed(() => this.gallery().at(this.galleryIndex()));
  protected readonly downloading = signal(false);
  protected readonly panel = signal<"search" | "files" | null>(null);
  protected readonly query = signal("");
  protected readonly searchScope = signal<ChatSearchScope>("all");
  protected readonly searchAuthor = signal<number | null>(null);
  protected readonly searchPage = signal<{ messages: ChatMessage[]; more: boolean } | null>(null);
  protected readonly searching = signal(false);
  protected readonly searchError = signal("");
  protected readonly locating = signal(false);
  protected readonly attachments = signal<ChatFile[] | null>(null);
  protected readonly loadingAttachments = signal(false);
  protected readonly attachmentsError = signal(false);
  protected readonly notificationsOpen = signal(false);
  protected readonly notificationMode = signal<DirectNotificationMode | null>(null);
  protected readonly savedNotificationMode = signal<DirectNotificationMode | null>(null);
  protected readonly notificationLoading = signal(false);
  protected readonly notificationSaving = signal(false);
  protected readonly notificationError = signal("");
  protected readonly confirmingBlock = signal(false);
  protected readonly blockError = signal("");
  protected readonly draftSession = signal<ChatDraftSession | null>(null);

  private readonly history = viewChild<ElementRef<HTMLElement>>("history");
  private readonly searchInput = viewChild<ElementRef<HTMLInputElement>>("searchInput");
  private readonly panelElement = viewChild<ElementRef<HTMLElement>>("panelElement");
  private readonly actionsButton = viewChild<ElementRef<HTMLButtonElement>>("dialogActionsButton");
  private readonly composer = viewChild(MessageInputComponent);
  private readonly composerElement = viewChild(MessageInputComponent, {
    read: ElementRef<HTMLElement>,
  });
  private readonly rows = viewChildren<ElementRef<HTMLElement>>("messageRow");
  private observer?: IntersectionObserver;
  private chatId?: string;
  private draftKey?: string;
  private lastScroll: number | "bottom" | null = null;
  private prependAnchor?: { row: HTMLElement; top: number };
  private previousLocated?: { id: number };
  private activeSearch?: ChatSearchFilters;
  private searchOffset = 0;

  constructor() {
    afterRenderEffect(() => {
      const chatId = this.direct.chat()?.id;
      if (chatId !== this.chatId) {
        this.chatId = chatId;
        this.lastScroll = null;
        this.prependAnchor = undefined;
        this.closeGallery();
        this.report.set(null);
        this.panel.set(null);
        this.query.set("");
        this.searchScope.set("all");
        this.searchAuthor.set(null);
        this.searchPage.set(null);
        this.searchError.set("");
        this.activeSearch = undefined;
        this.attachments.set(null);
        this.attachmentsError.set(false);
        this.notificationsOpen.set(false);
        this.confirmingBlock.set(false);
        this.clearComposer();
      }
    });

    afterRenderEffect(() => {
      const chatId = this.direct.chat()?.id;
      const userId = this.direct.currentUserId();
      const key = chatId && userId ? `${userId}:${chatId}` : undefined;
      if (key === this.draftKey) return;
      this.draftKey = key;
      untracked(() => this.draftSession()?.flush());
      this.draftSession.set(chatId && userId ? this.drafts.open("directs", chatId, userId) : null);
    });

    afterRenderEffect(() => {
      const text = this.draftSession()?.text();
      if (text === undefined) return;
      untracked(() => {
        if (this.editing()) {
          this.draftBeforeEdit = text;
        } else if (
          !this.direct.pending().some(entry => entry.onDelivered && entry.payload.text === text)
        ) {
          this.composerValue.update(value => ({ ...value, text }));
        }
      });
    });

    afterRenderEffect(() => {
      const history = this.history()?.nativeElement;
      const target = this.direct.scrollRequest();
      const rows = this.rows();
      const fetching = this.direct.fetching();
      const located = this.direct.locatedMessage();
      if (!history) return;
      if (located && located !== this.previousLocated) {
        this.previousLocated = located;
        const row = rows.find(
          item => item.nativeElement.dataset["messageId"] === String(located.id),
        );
        if (row) {
          const message = row.nativeElement;
          history.scrollTop +=
            message.getBoundingClientRect().top -
            history.getBoundingClientRect().top -
            (history.clientHeight - message.offsetHeight) / 2;
          message.focus({ preventScroll: true });
        }
      } else if (target !== null && target !== this.lastScroll) {
        this.lastScroll = target;
        if (target === "bottom") this.scrollToBottom();
        else {
          const unread = history.querySelector("#direct-unread-boundary");
          if (unread)
            history.scrollTop +=
              unread.getBoundingClientRect().top - history.getBoundingClientRect().top;
        }
      } else if (!fetching && this.prependAnchor?.row.isConnected) {
        history.scrollTop +=
          this.prependAnchor.row.getBoundingClientRect().top - this.prependAnchor.top;
        this.prependAnchor = undefined;
      }
      void rows;
    });

    afterRenderEffect(() => {
      this.direct.currentUserId();
      this.direct.fetching();
      this.observeRows();
    });

    afterRenderEffect(() => {
      const panel = this.panel();
      if (panel === "search") this.searchInput()?.nativeElement.focus();
      if (panel === "files")
        this.panelElement()
          ?.nativeElement.querySelector<HTMLButtonElement>("app-dialog-header button")
          ?.focus();
    });
  }

  ngOnInit(): void {
    this.direct.initializationChatDirect();
  }

  ngOnDestroy(): void {
    this.observer?.disconnect();
    this.draftSession()?.flush();
    this.direct.destroy();
  }

  @HostListener("document:visibilitychange")
  protected observeRows(): void {
    this.observer?.disconnect();
    const root = this.history()?.nativeElement;
    if (
      !root ||
      !this.direct.currentUserId() ||
      this.direct.fetching() ||
      typeof IntersectionObserver === "undefined"
    )
      return;
    this.observer = new IntersectionObserver(
      entries => {
        if (document.visibilityState === "hidden") return;
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRect.height > 0) {
            this.direct.onReadMessage(Number((entry.target as HTMLElement).dataset["messageId"]));
          }
        }
      },
      { root },
    );
    for (const row of this.rows()) this.observer.observe(row.nativeElement);
  }

  protected loadOlder(): void {
    const root = this.history()?.nativeElement;
    const firstVisible = this.rows().find(
      row =>
        root && row.nativeElement.getBoundingClientRect().bottom > root.getBoundingClientRect().top,
    );
    if (firstVisible) {
      const row = firstVisible.nativeElement;
      this.prependAnchor = { row, top: row.getBoundingClientRect().top };
    }
    this.direct.loadMore("older");
  }

  protected openPanel(panel: "search" | "files"): void {
    this.panel.set(panel);
    if (panel === "files") this.loadAttachments();
  }

  protected closePanel(restoreFocus = true): void {
    this.panel.set(null);
    if (restoreFocus) this.actionsButton()?.nativeElement.focus();
  }

  protected setScope(event: Event): void {
    this.searchScope.set((event.target as HTMLSelectElement).value as ChatSearchScope);
  }

  protected setAuthor(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    this.searchAuthor.set(value ? Number(value) : null);
  }

  protected searchMessages(event: Event): void {
    event.preventDefault();
    if (this.searching()) return;
    const query = this.query().trim();
    if (!query && this.searchAuthor() === null && this.searchScope() !== "files") {
      this.searchError.set("Введите запрос или выберите автора.");
      return;
    }
    this.activeSearch = { query, scope: this.searchScope(), authorId: this.searchAuthor() };
    this.searchOffset = 0;
    this.searchPage.set(null);
    this.loadSearchPage();
  }

  protected loadSearchPage(): void {
    if (this.searching() || !this.activeSearch) return;
    this.searchError.set("");
    this.searching.set(true);
    this.direct
      .searchMessages(this.activeSearch, this.searchOffset)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.searching.set(false)),
      )
      .subscribe({
        next: page => {
          const messages = new Map(
            this.searchPage()?.messages.map(message => [message.id, message]),
          );
          for (const message of page.results) messages.set(message.id, message);
          this.searchPage.set({ messages: [...messages.values()], more: !!page.next });
          this.searchOffset += page.results.length;
        },
        error: () => this.searchError.set("Не удалось выполнить поиск. Попробуйте еще раз."),
      });
  }

  protected locateMessage(message: ChatMessage): void {
    if (this.locating() || this.direct.fetching()) return;
    this.searchError.set("");
    this.locating.set(true);
    this.direct
      .locateMessage(message.id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.locating.set(false)),
      )
      .subscribe({
        next: () => this.closePanel(false),
        error: (error: HttpErrorResponse) =>
          this.searchError.set(
            error.status === 404
              ? "Сообщение больше недоступно."
              : "Не удалось открыть сообщение. Попробуйте еще раз.",
          ),
      });
  }

  protected loadAttachments(): void {
    if (this.loadingAttachments()) return;
    this.attachmentsError.set(false);
    this.loadingAttachments.set(true);
    this.direct
      .loadFiles()
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loadingAttachments.set(false)),
      )
      .subscribe({
        next: files => this.attachments.set([...files].reverse()),
        error: () => this.attachmentsError.set(true),
      });
  }

  protected openNotifications(): void {
    this.notificationsOpen.set(true);
    this.loadNotifications();
  }

  protected loadNotifications(): void {
    if (this.notificationLoading()) return;
    this.notificationMode.set(null);
    this.savedNotificationMode.set(null);
    this.notificationError.set("");
    this.notificationLoading.set(true);
    this.direct
      .getNotifications()
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.notificationLoading.set(false)),
      )
      .subscribe({
        next: settings => {
          this.notificationMode.set(settings.mode);
          this.savedNotificationMode.set(settings.mode);
        },
        error: () => this.notificationError.set("Не удалось загрузить настройку звука."),
      });
  }

  protected setNotificationMode(event: Event): void {
    const mode = (event.target as HTMLSelectElement).value;
    if (mode === "all" || mode === "muted" || mode === "mute_8h") this.notificationMode.set(mode);
  }

  protected closeNotifications(): void {
    if (!this.notificationSaving()) this.notificationsOpen.set(false);
  }

  protected saveNotifications(): void {
    const mode = this.notificationMode();
    if (!mode || mode === this.savedNotificationMode() || this.notificationSaving()) return;
    this.notificationError.set("");
    this.notificationSaving.set(true);
    this.direct
      .setNotifications(mode)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.notificationSaving.set(false)),
      )
      .subscribe({
        next: () => {
          this.notificationsOpen.set(false);
          this.snackbar.success("Настройка звука сохранена");
        },
        error: () =>
          this.notificationError.set("Не удалось сохранить настройку звука. Попробуйте еще раз."),
      });
  }

  protected openBlock(): void {
    this.blockError.set("");
    this.confirmingBlock.set(true);
  }

  protected closeBlock(): void {
    if (!this.direct.blockPending()) this.confirmingBlock.set(false);
  }

  protected saveBlock(): void {
    if (this.direct.blockPending()) return;
    const blocked = !this.direct.chat()?.blockedByMe;
    this.blockError.set("");
    this.direct
      .setBlock(blocked)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.confirmingBlock.set(false);
          this.snackbar.success(
            blocked ? "Пользователь заблокирован" : "Пользователь разблокирован",
          );
        },
        error: () => this.blockError.set("Не удалось изменить блокировку. Попробуйте еще раз."),
      });
  }

  protected isMine(message: ChatMessage): boolean {
    return this.direct.currentUserId() === message.author.id;
  }

  protected scrollToBottom(): void {
    const root = this.history()?.nativeElement;
    if (root) root.scrollTop = root.scrollHeight;
  }

  protected changeComposer(value: { text: string; filesUrl: string[] }): void {
    if (value.text !== this.composerValue().text) {
      this.direct.onType();
      if (!this.editing()) this.draftSession()?.update(value.text, true);
    }
    this.composerValue.set(value);
  }

  protected onSubmitMessage(): void {
    const { text, filesUrl } = this.composerValue();
    const editing = this.editing();
    if (
      !this.direct.canSend() ||
      this.composer()?.uploadsIncomplete ||
      (!text.trim() && !filesUrl.length)
    )
      return;
    if (editing) {
      if (!text.trim() || !this.direct.connected()) return;
      this.direct.onEditMessage(editing, text);
      this.cancelMode();
      return;
    }
    const draft = this.draftSession();
    const queued = this.direct.onSubmitMessage(
      {
        text,
        fileUrls: filesUrl,
        fileNames: this.composer()?.fileNames ?? [],
        replyTo: this.replying()?.id ?? null,
      },
      text.trim() && draft?.text() === text ? draft.clearAfterSend() : undefined,
    );
    if (queued) {
      this.clearComposer();
      if (!this.direct.hasNewer()) requestAnimationFrame(() => this.scrollToBottom());
    }
  }

  private draftBeforeEdit = "";

  protected editMessage(message: ChatMessage): void {
    if (!this.direct.connected() || !this.direct.canSend()) return;
    if (!this.editing()) this.draftBeforeEdit = this.composerValue().text;
    this.replying.set(undefined);
    this.editing.set(message);
    this.composerValue.update(value => ({ ...value, text: message.text }));
    this.focusComposer();
  }

  protected replyTo(message: ChatMessage): void {
    if (!this.direct.canSend()) return;
    this.cancelMode();
    this.replying.set(message);
    this.focusComposer();
  }

  protected cancelMode(): void {
    if (this.editing())
      this.composerValue.update(value => ({ ...value, text: this.draftBeforeEdit }));
    this.editing.set(undefined);
    this.replying.set(undefined);
  }

  private clearComposer(): void {
    this.editing.set(undefined);
    this.replying.set(undefined);
    this.composerValue.set({ text: "", filesUrl: [] });
    this.composer()?.clearAttachments();
  }

  private focusComposer(): void {
    this.composerElement()?.nativeElement.querySelector("textarea")?.focus();
  }

  protected deleteMessage(message: ChatMessage): void {
    if (!this.direct.connected()) return;
    this.modal
      .confirmDelete("Удалить сообщение?", message.text || "Вложение")
      .pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.direct.onDeleteMessage(message.id));
  }

  protected copyMessage(message: ChatMessage): void {
    navigator.clipboard.writeText(message.text).then(
      () => this.snackbar.success("Сообщение скопировано"),
      () => this.snackbar.error("Не удалось скопировать сообщение"),
    );
  }

  protected prepareReport(message: ChatMessage): void {
    if (this.isMine(message) || !this.direct.supportsDelivery()) return;
    this.reportError.set("");
    this.report.set(message);
  }

  protected closeReport(): void {
    if (!this.reportSending()) this.report.set(null);
  }

  protected submitReport(): void {
    const message = this.report();
    if (!message || this.reportSending() || this.isMine(message)) return;
    this.reportError.set("");
    this.reportSending.set(true);
    this.direct
      .reportSpam(message)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.reportSending.set(false)),
      )
      .subscribe({
        next: () => {
          this.report.set(null);
          this.snackbar.success("Жалоба отправлена");
        },
        error: (error: HttpErrorResponse) =>
          this.reportError.set(
            error.status === 404
              ? "Сообщение недоступно для жалобы."
              : "Не удалось отправить жалобу. Попробуйте еще раз.",
          ),
      });
  }

  protected openImage(message: ChatMessage, file: ChatFile): void {
    const images = message.files.filter(imageMime);
    this.gallery.set(images);
    this.galleryIndex.set(images.indexOf(file));
  }

  protected closeGallery(): void {
    this.gallery.set([]);
  }

  protected moveGallery(step: number): void {
    const next = this.galleryIndex() + step;
    if (next >= 0 && next < this.gallery().length) this.galleryIndex.set(next);
  }

  protected downloadImage(file: ChatFile): void {
    if (!this.files.isChatAttachmentLink(file.link) || this.downloading()) return;
    this.downloading.set(true);
    this.files
      .downloadChatAttachment(file.link)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.downloading.set(false)),
      )
      .subscribe({
        next: blob => saveAs(blob, attachmentName(file)),
        error: () => this.snackbar.error("Не удалось скачать файл. Попробуйте еще раз."),
      });
  }

  protected useProtectedDownload(file: ChatFile): boolean {
    return this.files.isChatAttachmentLink(file.link);
  }
}
