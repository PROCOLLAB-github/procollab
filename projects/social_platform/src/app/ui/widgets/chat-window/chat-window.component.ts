/** @format */

import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  effect,
  inject,
  Input,
  input,
  OnDestroy,
  OnInit,
  output,
  signal,
  untracked,
  viewChild,
} from "@angular/core";
import {
  CdkFixedSizeVirtualScroll,
  CdkVirtualForOf,
  CdkVirtualScrollViewport,
} from "@angular/cdk/scrolling";
import { ChatMessage } from "@domain/chat/chat-message.model";
import { MessageInputComponent } from "@ui/widgets/message-input/message-input.component";
import { filter, fromEvent, Subject, throttleTime } from "rxjs";
import { ModalService } from "@ui/primitives/modal/modal.service";
import { PluralizePipe } from "@corelib";
import { ChatMessageComponent } from "./chat-message/chat-message.component";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { ProfileInfoService } from "@api/profile/facades/profile-info.service";
import { ChatDraftSession } from "@api/chat/facades/chat-draft.service";
import { ButtonDirective, FormLayoutDirective } from "@uilib";

/** Окно чата: список сообщений с виртуальной прокруткой и поле ввода. */
@Component({
  selector: "app-chat-window",
  templateUrl: "./chat-window.component.html",
  styleUrl: "./chat-window.component.scss",
  imports: [
    FormLayoutDirective,
    ButtonDirective,
    CdkVirtualScrollViewport,
    CdkFixedSizeVirtualScroll,
    CdkVirtualForOf,
    ChatMessageComponent,
    MessageInputComponent,
    PluralizePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatWindowComponent implements OnInit, AfterViewInit, OnDestroy {
  readonly compact = input(false);
  readonly projectId = input<number>();
  readonly pauseRead = input(false);
  readonly mentionRecipients = input<{ id: number; firstName: string; lastName: string }[]>([]);
  readonly draft = input<ChatDraftSession>();
  readonly timedOutMessages = input<ReadonlySet<number>>(new Set<number>());
  protected readonly mentionIds = signal<number[]>([]);
  protected readonly pickingMentions = signal(false);
  protected readonly composer = signal({ text: "", filesUrl: [] as string[] });
  private readonly typing = new Subject<void>();
  private activeDraft?: ChatDraftSession;
  private beforeEdit = "";
  private observeTimer?: ReturnType<typeof setTimeout>;
  private scrollTimer?: ReturnType<typeof setTimeout>;

  private readonly destroyRef = inject(DestroyRef);
  private readonly modalService = inject(ModalService);
  private readonly profileInfoService = inject(ProfileInfoService);

  constructor() {
    effect(() => {
      this.pauseRead();
      this.profile();
      this.observeRenderedMessages();
    });
    effect(() => {
      const draft = this.draft();
      const text = draft?.text();
      untracked(() => {
        const current = this.composer().text;
        const previous = this.activeDraft;
        this.activeDraft = draft;
        if (!draft || text === undefined || this.editingMessage) return;
        if (!previous && current && current !== text) {
          draft.update(current);
        } else if (current !== text) {
          this.composer.update(value => ({ ...value, text }));
        }
      });
    });
  }

  private _messages: ChatMessage[] = [];

  @Input({ required: true }) set messages(value: ChatMessage[]) {
    const previous = this._messages;
    const lastMessage = value.at(-1);
    this._messages = value;

    if (value.length && !previous.length) {
      const userId = this.profile()?.id;
      const unreadIndex = userId
        ? value.findIndex(item => item.id > 0 && !item.isRead && item.author.id !== userId)
        : -1;
      if (unreadIndex >= 0) {
        this.scrollTimer = setTimeout(() => this.viewport()?.scrollToIndex(unreadIndex), 50);
      } else {
        this.scrollToBottom();
      }
    } else if (lastMessage && lastMessage.id !== previous.at(-1)?.id && lastMessage.id < 0) {
      this.scrollToBottom();
    }

    this.observeRenderedMessages();
  }

  get messages(): ChatMessage[] {
    return this._messages;
  }

  @Input()
  typingPersons: { firstName: string; lastName: string; userId: number }[] = [];

  readonly submit = output<{
    replyTo: number | null;
    text: string;
    fileUrls: string[];
    mentionedUserIds: number[];
    clearDraft?: () => void;
  }>();
  readonly edit = output<Pick<ChatMessage, "id" | "text">>();
  readonly delete = output<number>();
  readonly retry = output<number>();
  readonly type = output<void>();
  readonly fetch = output<void>();
  readonly read = output<number>();

  ngOnInit(): void {
    // Инициализация отслеживания печатания
    this.typing
      .pipe(throttleTime(2000), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.type.emit());
  }

  ngAfterViewInit(): void {
    if (this.viewport()) {
      // Подписка на события прокрутки для загрузки истории
      fromEvent(this.viewport()!.elementRef.nativeElement, "scroll")
        .pipe(
          filter(() => {
            const offsetTop = this.viewport()?.measureScrollOffset("top");
            return offsetTop !== undefined && offsetTop <= 200; // Загрузка при приближении к верху
          }),
          takeUntilDestroyed(this.destroyRef),
        )
        .subscribe(() => {
          this.fetch.emit(); // Запрос дополнительных сообщений
        });

      if (typeof IntersectionObserver !== "undefined") {
        this.observer = new IntersectionObserver(entries => this.onReadMessage(entries), {
          root: this.viewport()!.elementRef.nativeElement,
        });
        this.viewport()!
          .renderedRangeStream.pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe(() => this.observeRenderedMessages());
        fromEvent(document, "visibilitychange")
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe(() => this.observeRenderedMessages());
        this.observeRenderedMessages();
      }
    }
  }

  ngOnDestroy(): void {
    clearTimeout(this.observeTimer);
    clearTimeout(this.scrollTimer);
    this.observer?.disconnect();
  }

  protected observer?: IntersectionObserver;
  protected readonly profile = this.profileInfoService.profile;

  editingMessage?: ChatMessage;
  replyMessage?: ChatMessage;

  readonly viewport = viewChild(CdkVirtualScrollViewport);
  private readonly messageInput = viewChild(MessageInputComponent);
  private readonly messageInputElement = viewChild(MessageInputComponent, { read: ElementRef });

  /** Прокручивает список после обновления виртуальных строк. */
  scrollToBottom(): void {
    clearTimeout(this.scrollTimer);
    this.scrollTimer = setTimeout(() => {
      this.viewport()?.scrollTo({ bottom: 0 });
    }, 50);
  }

  onInputResize(): void {
    if (this.viewport() && this.viewport()!.measureScrollOffset("bottom") < 50)
      this.scrollToBottom();
  }

  private focusOnInput(): void {
    setTimeout(() => {
      this.messageInputElement()?.nativeElement.querySelector("textarea")?.focus();
    });
  }

  onEditMessage(messageId: number): void {
    const message = this.messages.find(item => item.id === messageId);
    if (!message) return;
    if (!this.editingMessage) this.beforeEdit = this.composer().text;
    this.replyMessage = undefined;
    this.editingMessage = message;
    this.composer.update(value => ({ ...value, text: message.text }));

    this.focusOnInput();
  }

  onReplyMessage(messageId: number): void {
    this.onCancelInput();
    this.replyMessage = this.messages.find(message => message.id === messageId);

    this.focusOnInput();
  }

  onCancelInput(): void {
    this.replyMessage = undefined;
    if (this.editingMessage) {
      const text = this.draft()?.text() ?? this.beforeEdit;
      this.composer.update(value => ({ ...value, text }));
    }
    this.editingMessage = undefined;
  }

  protected onComposerChange(value: { text: string; filesUrl: string[] }): void {
    const textChanged = value.text !== this.composer().text;
    this.composer.set(value);
    if (!textChanged) return;
    if (!this.editingMessage) this.draft()?.update(value.text, true);
    this.typing.next();
  }

  onSubmitMessage(): void {
    const { text, filesUrl } = this.composer();
    if (
      this.messageInput()?.uploadsIncomplete ||
      (!text.trim() && (this.editingMessage || !filesUrl.length))
    )
      return;
    if (this.editingMessage) {
      // Редактирование существующего сообщения
      this.edit.emit({
        text,
        id: this.editingMessage.id,
      });

      this.onCancelInput();
      return;
    }

    const draft = this.draft();
    draft?.update(text);
    this.submit.emit({
      replyTo: this.replyMessage?.id ?? null,
      text,
      fileUrls: filesUrl,
      mentionedUserIds: this.mentionIds(),
      clearDraft: draft?.clearAfterSend(),
    });
    this.replyMessage = undefined;
    this.mentionIds.set([]);
    this.pickingMentions.set(false);
    this.composer.set({ text: "", filesUrl: [] });
    this.messageInput()?.clearAttachments();
  }

  /** Удаляет сообщение с модалкой подтверждения. */
  onDeleteMessage(messageId: number): void {
    const deletedMessage = this.messages.find(message => message.id === messageId);

    this.modalService
      .confirmDelete("Вы уверены что хотите удалить сообщение?", `"${deletedMessage?.text}"`)
      .pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.delete.emit(messageId);
      });
  }

  protected toggleMentions(): void {
    this.pickingMentions.update(open => !open);
  }

  protected toggleMention(id: number, checked: boolean): void {
    this.mentionIds.update(ids =>
      checked ? [...ids, id] : ids.filter(existing => existing !== id),
    );
  }

  private observeRenderedMessages(): void {
    clearTimeout(this.observeTimer);
    this.observeTimer = setTimeout(() => {
      this.observer?.disconnect();
      if (!this.observer || this.pauseRead() || document.hidden || !this.profile()?.id) return;
      const viewport = this.viewport()?.elementRef.nativeElement as HTMLElement | undefined;
      viewport?.querySelectorAll(".chat__message").forEach(el => this.observer?.observe(el));
    });
  }

  onReadMessage(entries: IntersectionObserverEntry[]): void {
    const currentUserId = this.profile()?.id;
    if (this.pauseRead() || document.hidden || !currentUserId) return;
    entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      const messageId = Number((entry.target as HTMLElement).dataset["messageId"]);
      const message = this.messages.find(item => item.id === messageId);
      if (message && messageId > 0 && !message.isRead && message.author.id !== currentUserId) {
        this.read.emit(messageId);
      }
    });
  }
}
