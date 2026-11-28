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
  viewChild,
  viewChildren,
} from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { RouterLink } from "@angular/router";
import { DirectDialogService } from "@api/chat/facades/direct-dialog.service";
import { DirectDialogState } from "@api/chat/facades/ui/direct-dialog-state.service";
import { AppRoutes } from "@api/paths/app-routes";
import { FileService } from "@core/lib/services/file/file.service";
import { ChatFile, ChatMessage } from "@domain/chat/chat-message.model";
import { SnackbarService } from "@domain/shared/snackbar.service";
import { AvatarComponent } from "@ui/primitives/avatar/avatar.component";
import { FileItemComponent } from "@ui/primitives/file-item/file-item.component";
import { IconComponent } from "@ui/primitives";
import { ModalComponent } from "@ui/primitives/modal/modal.component";
import { ModalService } from "@ui/primitives/modal/modal.service";
import { DayjsPipe } from "@corelib";
import { MessageInputComponent } from "@ui/widgets/message-input/message-input.component";
import { MessageHoldDirective } from "@ui/widgets/chat-window/message-hold.directive";
import {
  BackComponent,
  ButtonDirective,
  DialogBodyDirective,
  DialogFooterDirective,
  DialogHeaderComponent,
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
    ChatReceiptComponent,
    ModalComponent,
    DialogBodyDirective,
    DialogFooterDirective,
    DialogHeaderComponent,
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

  private readonly history = viewChild<ElementRef<HTMLElement>>("history");
  private readonly composer = viewChild(MessageInputComponent);
  private readonly composerElement = viewChild(MessageInputComponent, {
    read: ElementRef<HTMLElement>,
  });
  private readonly rows = viewChildren<ElementRef<HTMLElement>>("messageRow");
  private observer?: IntersectionObserver;
  private chatId?: string;
  private lastScroll: number | "bottom" | null = null;
  private prependAnchor?: { row: HTMLElement; top: number };

  constructor() {
    afterRenderEffect(() => {
      const chatId = this.direct.chat()?.id;
      if (chatId !== this.chatId) {
        this.chatId = chatId;
        this.lastScroll = null;
        this.prependAnchor = undefined;
        this.closeGallery();
        this.report.set(null);
        this.clearComposer();
      }
    });

    afterRenderEffect(() => {
      const history = this.history()?.nativeElement;
      const target = this.direct.scrollRequest();
      const rows = this.rows();
      const fetching = this.direct.fetching();
      if (!history) return;
      if (target !== null && target !== this.lastScroll) {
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
  }

  ngOnInit(): void {
    this.direct.initializationChatDirect();
  }

  ngOnDestroy(): void {
    this.observer?.disconnect();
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

  protected isMine(message: ChatMessage): boolean {
    return this.direct.currentUserId() === message.author.id;
  }

  protected scrollToBottom(): void {
    const root = this.history()?.nativeElement;
    if (root) root.scrollTop = root.scrollHeight;
  }

  protected changeComposer(value: { text: string; filesUrl: string[] }): void {
    if (value.text !== this.composerValue().text) this.direct.onType();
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
    this.direct.onSubmitMessage({
      text,
      fileUrls: filesUrl,
      fileNames: this.composer()?.fileNames ?? [],
      replyTo: this.replying()?.id ?? null,
    });
    this.clearComposer();
    if (!this.direct.hasNewer()) requestAnimationFrame(() => this.scrollToBottom());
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
