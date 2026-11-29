/** @format */

import { HttpErrorResponse } from "@angular/common/http";
import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from "@angular/cdk/menu";
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  OnInit,
  afterNextRender,
  computed,
  inject,
  input,
  signal,
  viewChild,
  viewChildren,
} from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import {
  CHANNEL_ATTACHMENT_LIMIT,
  CHANNEL_MENTION_LIMIT,
  CHANNEL_TEXT_LIMIT,
  ChannelComposerCache,
  ChannelChanges,
  ChannelDraft,
  ChannelHistory,
  ChannelPublication,
  ChannelPublicationInput,
  ChannelUpload,
  ProgramChannel,
  ProgramChannelService,
} from "@api/chat/program-channel.service";
import { ChatUnreadStateService } from "@api/chat/chat-unread-state.service";
import { ProfileInfoService } from "@api/profile/facades/profile-info.service";
import { FileService } from "@core/lib/services/file/file.service";
import { DayjsPipe } from "@corelib";
import { User } from "@domain/auth/user.model";
import { BackComponent, ButtonDirective } from "@uilib";
import { AvatarComponent } from "@ui/primitives/avatar/avatar.component";
import { ChatAttachmentComponent } from "@ui/widgets/chat-window/chat-attachment.component";
import { IconComponent } from "@ui/primitives";
import { ChannelPanel, ChannelToolsComponent } from "./channel-tools.component";
import {
  Observable,
  Subject,
  catchError,
  debounceTime,
  exhaustMap,
  filter,
  finalize,
  from,
  map,
  merge,
  mergeMap,
  of,
  switchMap,
  timer,
} from "rxjs";

@Component({
  selector: "app-chat-channel",
  imports: [
    AvatarComponent,
    BackComponent,
    ButtonDirective,
    DayjsPipe,
    ChatAttachmentComponent,
    ChannelToolsComponent,
    CdkMenu,
    CdkMenuItem,
    CdkMenuTrigger,
    IconComponent,
  ],
  templateUrl: "./chat-channel.component.html",
  styleUrl: "./chat-channel.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatChannelComponent implements OnInit {
  private readonly api = inject(ProgramChannelService);
  private readonly files = inject(FileService);
  private readonly composerCache = inject(ChannelComposerCache);
  private readonly unreadState = inject(ChatUnreadStateService);
  private readonly profileInfo = inject(ProfileInfoService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly history = viewChild<ElementRef<HTMLElement>>("history");
  private readonly rows = viewChildren<ElementRef<HTMLElement>>("publication");
  private readonly toolsTrigger = viewChild<ElementRef<HTMLElement>>("toolsTrigger");
  private readonly channelTools = viewChild(ChannelToolsComponent);
  private readonly editedText = viewChild<ElementRef<HTMLTextAreaElement>>("editedText");
  private readonly saveRequest = new Subject<void>();

  readonly channelId = input.required<number>();

  protected readonly channel = signal<ProgramChannel | null>(null);
  protected readonly publications = signal<ChannelPublication[]>([]);
  protected readonly firstUnread = signal<number | null>(null);
  protected readonly olderThan = signal<number | null>(null);
  protected readonly newerThan = signal<number | null>(null);
  protected readonly loading = signal(true);
  protected readonly loadingPage = signal(false);
  protected readonly loadError = signal("");
  protected readonly pageError = signal("");
  protected readonly readError = signal(false);
  protected readonly text = signal("");
  protected readonly uploads = signal<ChannelUpload[]>([]);
  protected readonly publishing = signal(false);
  protected readonly publishError = signal("");
  protected readonly draftError = signal("");
  protected readonly draftLoading = signal(false);
  protected readonly draftReady = signal(false);
  protected readonly savingDraft = signal(false);
  protected readonly draftConflict = signal<ChannelDraft | null>(null);
  protected readonly textLimit = CHANNEL_TEXT_LIMIT;
  protected readonly mentionLimit = CHANNEL_MENTION_LIMIT;
  protected readonly mentionIds = signal<number[]>([]);
  protected readonly mentionOpen = signal(false);
  protected readonly mentionReady = signal(false);
  protected readonly mentionPending = signal(false);
  protected readonly mentionMore = signal(false);
  protected readonly mentionError = signal(false);
  protected readonly recipients = signal<User[]>([]);
  protected readonly panel = signal<ChannelPanel | null>(null);
  protected readonly panels = computed(() => {
    const type = this.panel();
    return type ? [{ type }] : [];
  });
  protected readonly panelError = signal("");
  protected readonly showingSearchContext = signal(false);
  protected readonly contextTarget = signal<number | null>(null);
  protected readonly action = signal<{ id: number; kind: "edit" | "delete"; text: string } | null>(
    null,
  );
  protected readonly actionPending = signal(false);
  protected readonly actionError = signal("");
  protected readonly searchAuthors = computed(() => {
    const authors = new Map<number, { id: number; name: string }>();
    for (const publication of this.publications()) {
      const author = publication.author;
      if (!author) continue;
      authors.set(author.id, {
        id: author.id,
        name: [author.firstName, author.lastName].filter(Boolean).join(" "),
      });
    }
    return [...authors.values()];
  });
  protected readonly canSubmit = computed(
    () =>
      !!this.channel()?.canPublish &&
      !this.loading() &&
      this.draftReady() &&
      !this.publishing() &&
      !this.savingDraft() &&
      !this.draftConflict() &&
      !this.uploads().some(upload => upload.state !== "ready") &&
      (!!this.text().trim() || this.uploads().length > 0),
  );

  private readThrough = 0;
  private reading = false;
  private attemptedPublication: ChannelPublicationInput | undefined;
  private savedDraft: ChannelDraft | undefined;
  private syncCursor: number | undefined;

  ngOnInit(): void {
    this.destroyRef.onDestroy(() => this.cacheComposer());
    this.reload();
    this.saveRequest
      .pipe(debounceTime(500), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.saveDraft());

    merge(
      timer(25000, 25000),
      this.api.updates.pipe(filter(event => event.channelId === this.channelId())),
    )
      .pipe(
        exhaustMap(() => this.refreshHistory()),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe();
  }

  protected reload(): void {
    this.loading.set(true);
    this.loadError.set("");
    this.api
      .detail(this.channelId())
      .pipe(
        switchMap(channel => {
          this.channel.set(channel);
          this.firstUnread.set(channel.firstUnreadMessageId);
          const anchor = channel.firstUnreadMessageId;
          return this.api.latest(channel.id).pipe(
            switchMap(latest => {
              if (!anchor || latest.results.some(publication => publication.id === anchor))
                return of(latest);
              return this.api.context(channel.id, anchor, "around").pipe(
                map(page => ({ ...page, syncCursor: latest.syncCursor })),
                catchError((error: unknown) => {
                  if (!(error instanceof HttpErrorResponse) || error.status !== 404) throw error;
                  this.firstUnread.set(null);
                  return of(latest);
                }),
              );
            }),
            map(page => ({ channel, page })),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: ({ channel, page }) => {
          this.syncCursor = page.syncCursor;
          this.publications.set(page.results);
          this.olderThan.set(page.olderThan);
          this.newerThan.set(page.newerThan);
          if (channel.canPublish && !this.draftReady()) this.loadDraft();
          this.afterRender(() => {
            const viewport = this.history()?.nativeElement;
            const unread = this.rows().find(
              row => Number(row.nativeElement.dataset["publicationId"]) === this.firstUnread(),
            );
            if (viewport && unread) viewport.scrollTop = unread.nativeElement.offsetTop - 40;
            else if (viewport) viewport.scrollTop = viewport.scrollHeight;
            this.markVisibleRead();
          });
        },
        error: (error: unknown) => {
          this.channel.set(null);
          this.loadError.set(
            error instanceof HttpErrorResponse && [403, 404].includes(error.status)
              ? "Канал недоступен."
              : "Не удалось загрузить канал.",
          );
        },
      });
  }

  protected loadPage(direction: "older" | "newer"): void {
    const cursor = direction === "older" ? this.olderThan() : this.newerThan();
    if (!cursor || this.loadingPage()) return;
    const viewport = this.history()?.nativeElement;
    const top = viewport?.scrollTop ?? 0;
    const height = viewport?.scrollHeight ?? 0;
    this.loadingPage.set(true);
    this.pageError.set("");
    this.api
      .context(this.channelId(), cursor, direction)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loadingPage.set(false)),
      )
      .subscribe({
        next: page => {
          this.mergePage(page, direction);
          this.afterRender(() => {
            if (viewport && direction === "older")
              viewport.scrollTop = top + viewport.scrollHeight - height;
            this.markVisibleRead();
          });
        },
        error: () => this.pageError.set("Не удалось загрузить публикации. Попробуйте еще раз."),
      });
  }

  protected markVisibleRead(): void {
    const firstUnread = this.firstUnread();
    const viewport = this.history()?.nativeElement;
    if (!viewport || firstUnread === null || this.reading || document.hidden) return;
    const bounds = viewport.getBoundingClientRect();
    const lastVisible = [...this.rows()].reverse().find(row => {
      const id = Number(row.nativeElement.dataset["publicationId"]);
      if (id < firstUnread || id <= this.readThrough) return false;
      const rowBounds = row.nativeElement.getBoundingClientRect();
      const visible =
        Math.min(bounds.bottom, rowBounds.bottom) - Math.max(bounds.top, rowBounds.top);
      return visible > 0 && visible >= Math.min(48, rowBounds.height);
    });
    if (!lastVisible) return;
    const id = Number(lastVisible.nativeElement.dataset["publicationId"]);
    this.reading = true;
    this.readError.set(false);
    this.api
      .read(this.channelId(), id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.reading = false;
        }),
      )
      .subscribe({
        next: receipt => {
          this.readThrough = receipt.lastMessageId;
          this.api.changed.next();
          this.unreadState.refresh();
          this.afterRender(() => this.markVisibleRead());
        },
        error: () => this.readError.set(true),
      });
  }

  protected setText(text: string): void {
    this.text.set(text);
    this.saveRequest.next();
  }

  protected openPanel(panel: ChannelPanel): void {
    this.panelError.set("");
    this.showingSearchContext.set(false);
    this.panel.set(panel);
    this.afterRender(() => this.channelTools()?.focus());
  }

  protected closePanel(): void {
    this.panel.set(null);
    this.panelError.set("");
    this.showingSearchContext.set(false);
    this.afterRender(() => this.toolsTrigger()?.nativeElement.focus());
  }

  protected openPublication(messageId: number): void {
    if (this.loadingPage()) return;
    this.loadingPage.set(true);
    this.panelError.set("");
    this.api
      .context(this.channelId(), messageId, "around")
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loadingPage.set(false)),
      )
      .subscribe({
        next: page => {
          this.publications.set(page.results);
          this.olderThan.set(page.olderThan);
          this.newerThan.set(page.newerThan);
          this.contextTarget.set(messageId);
          this.showingSearchContext.set(true);
          this.afterRender(() => {
            const row = this.rows().find(
              item => Number(item.nativeElement.dataset["publicationId"]) === messageId,
            )?.nativeElement;
            row?.scrollIntoView?.({ block: "center" });
            row?.focus({ preventScroll: true });
          });
        },
        error: () => this.panelError.set("Не удалось открыть публикацию."),
      });
  }

  protected toggleMentions(): void {
    this.mentionOpen.update(open => !open);
    if (this.mentionOpen() && !this.mentionReady()) this.loadRecipients();
  }

  protected loadRecipients(): void {
    if (this.mentionPending() || !this.channel()?.canPublish) return;
    this.mentionPending.set(true);
    this.mentionError.set(false);
    this.api
      .recipients(this.channelId(), this.recipients().length)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.mentionPending.set(false)),
      )
      .subscribe({
        next: page => {
          this.recipients.update(recipients => [...recipients, ...page.results]);
          this.mentionMore.set(!!page.next);
          this.mentionReady.set(true);
        },
        error: () => this.mentionError.set(true),
      });
  }

  protected toggleRecipient(id: number, checked: boolean): void {
    this.mentionIds.update(ids =>
      checked && ids.length < this.mentionLimit ? [...ids, id] : ids.filter(item => item !== id),
    );
  }

  protected canChange(publication: ChannelPublication): boolean {
    const viewer = this.profileInfo.profile()?.id;
    return (
      !!this.channel()?.canPublish && viewer !== undefined && publication.author?.id === viewer
    );
  }

  protected startAction(publication: ChannelPublication, kind: "edit" | "delete"): void {
    if (!this.canChange(publication) || this.actionPending()) return;
    this.actionError.set("");
    this.action.set({ id: publication.id, kind, text: publication.text });
    if (kind === "edit") this.afterRender(() => this.editedText()?.nativeElement.focus());
  }

  protected setActionText(text: string): void {
    this.action.update(current => (current ? { ...current, text } : null));
  }

  protected cancelAction(): void {
    if (!this.actionPending()) this.action.set(null);
  }

  protected submitAction(publication: ChannelPublication): void {
    const action = this.action();
    if (
      !action ||
      action.id !== publication.id ||
      !this.canChange(publication) ||
      this.actionPending()
    )
      return;
    if (action.kind === "edit" && !action.text.trim() && !publication.files.length) return;
    this.actionPending.set(true);
    this.actionError.set("");
    const request: Observable<ChannelPublication | void> =
      action.kind === "edit"
        ? this.api.edit(this.channelId(), publication.id, action.text)
        : this.api.delete(this.channelId(), publication.id);
    request
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.actionPending.set(false)),
      )
      .subscribe({
        next: updated => {
          this.publications.update(posts =>
            updated
              ? posts.map(post => (post.id === publication.id ? updated : post))
              : posts.filter(post => post.id !== publication.id),
          );
          this.action.set(null);
          this.api.changed.next();
        },
        error: () =>
          this.actionError.set(
            action.kind === "edit"
              ? "Не удалось сохранить изменения."
              : "Не удалось удалить публикацию.",
          ),
      });
  }

  protected selectFiles(inputElement: HTMLInputElement): void {
    const selected = Array.from(inputElement.files ?? []);
    inputElement.value = "";
    if (!this.channel()?.canPublish || this.publishing()) return;
    const remaining = CHANNEL_ATTACHMENT_LIMIT - this.uploads().length;
    this.publishError.set(
      selected.length > remaining ? "К публикации можно прикрепить до 20 файлов." : "",
    );
    const uploads = selected
      .slice(0, remaining)
      .map(file => ({ file, state: "uploading" as const }));
    this.uploads.update(current => [...current, ...uploads]);
    from(uploads)
      .pipe(
        mergeMap(upload => this.upload(upload.file), 3),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe();
  }

  protected retryUpload(file: File): void {
    this.updateUpload(file, { state: "uploading" });
    this.upload(file).pipe(takeUntilDestroyed(this.destroyRef)).subscribe();
  }

  protected removeFile(file: File): void {
    this.uploads.update(uploads => uploads.filter(upload => upload.file !== file));
  }

  protected publish(): void {
    if (!this.canSubmit()) return;
    const text = this.text();
    const mentionedUserIds = [...this.mentionIds()].sort((a, b) => a - b);
    const fileUrls = this.uploads().flatMap(upload => (upload.url ? [upload.url] : []));
    const previous = this.attemptedPublication;
    const input =
      previous &&
      previous.text === text &&
      previous.fileUrls.length === fileUrls.length &&
      previous.fileUrls.every((url, index) => url === fileUrls[index]) &&
      (previous.mentionedUserIds ?? []).join(",") === mentionedUserIds.join(",")
        ? previous
        : {
            text,
            fileUrls,
            clientMessageId: crypto.randomUUID(),
            ...(mentionedUserIds.length ? { mentionedUserIds } : {}),
          };
    this.attemptedPublication = input;
    this.publishing.set(true);
    this.publishError.set("");
    this.api
      .publish(this.channelId(), input)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.publishing.set(false)),
      )
      .subscribe({
        next: publication => {
          this.attemptedPublication = undefined;
          this.text.set("");
          this.uploads.set([]);
          this.mentionIds.set([]);
          this.mentionOpen.set(false);
          this.saveDraft(true);
          this.api.changed.next();
          // Fetch the latest slice if the view was anchored in older unread results.
          if (this.newerThan()) {
            this.loadLatestAfterPublish();
            return;
          }
          this.publications.update(messages => this.mergePublications(messages, [publication]));
          this.afterRender(() => this.scrollToLatest());
        },
        error: (error: unknown) => {
          this.publishError.set(
            error instanceof HttpErrorResponse && error.status === 403
              ? "Публикации доступны организаторам программы."
              : "Не удалось опубликовать. Попробуйте еще раз.",
          );
        },
      });
  }

  protected loadDraft(): void {
    if (this.draftLoading()) return;
    this.draftLoading.set(true);
    this.draftError.set("");
    this.api
      .draft(this.channelId())
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.draftLoading.set(false)),
      )
      .subscribe({
        next: draft => {
          this.savedDraft = draft;
          this.draftReady.set(true);
          const cached = this.composerCache.entries.get(this.channelId());
          this.composerCache.entries.delete(this.channelId());
          if (!cached) {
            this.text.set(draft.text);
            return;
          }
          this.text.set(cached.text);
          this.uploads.set(cached.uploads);
          this.mentionIds.set(cached.mentionedUserIds);
          this.attemptedPublication = cached.attempt;
          if (
            cached.conflict ||
            (cached.draft.revision !== draft.revision && cached.text !== draft.text)
          ) {
            this.draftConflict.set(draft);
          } else {
            this.saveRequest.next();
          }
        },
        error: () => this.draftError.set("Не удалось загрузить черновик."),
      });
  }

  protected retryDraft(): void {
    if (this.savedDraft) this.saveDraft();
    else this.loadDraft();
  }

  protected resolveDraftConflict(useSaved: boolean): void {
    const draft = this.draftConflict();
    if (!draft) return;
    this.savedDraft = draft;
    this.draftConflict.set(null);
    if (useSaved) {
      this.text.set(draft.text);
      this.draftError.set("");
    } else {
      this.saveDraft();
    }
  }

  protected saveDraft(afterPublish = false): void {
    const previous = this.savedDraft;
    if (
      !this.channel()?.canPublish ||
      !previous ||
      this.savingDraft() ||
      this.draftConflict() ||
      (!afterPublish && this.publishing())
    )
      return;
    const text = this.text().trim() ? this.text() : "";
    if (previous.text === text) return;
    this.draftError.set("");
    this.savingDraft.set(true);
    this.api
      .saveDraft(this.channelId(), { text, revision: previous.revision })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.savingDraft.set(false)),
      )
      .subscribe({
        next: draft => {
          this.savedDraft = draft;
          this.api.changed.next();
          this.saveRequest.next();
        },
        error: (error: unknown) => {
          if (error instanceof HttpErrorResponse && error.status === 409) {
            this.draftConflict.set(error.error as ChannelDraft);
            return;
          }
          this.draftError.set("Не удалось сохранить черновик.");
        },
      });
  }

  private upload(file: File): Observable<unknown> {
    return this.files.uploadChatFile(file).pipe(
      map(({ url }) => this.updateUpload(file, { state: "ready", url })),
      catchError(() => {
        this.updateUpload(file, { state: "failed" });
        return of(undefined);
      }),
    );
  }

  private updateUpload(file: File, patch: Partial<ChannelUpload>): void {
    this.uploads.update(uploads =>
      uploads.map(upload => (upload.file === file ? { ...upload, ...patch } : upload)),
    );
  }

  private cacheComposer(): void {
    const id = this.channelId();
    const draft = this.savedDraft;
    if (!this.channel()?.canPublish || !draft) return;
    if (
      this.text() === draft.text &&
      !this.uploads().length &&
      !this.mentionIds().length &&
      !this.attemptedPublication
    )
      return;
    this.composerCache.entries.set(id, {
      draft,
      conflict: this.draftConflict() !== null,
      text: this.text(),
      mentionedUserIds: this.mentionIds(),
      uploads: this.uploads().map(upload =>
        upload.state === "uploading" ? { ...upload, state: "failed" } : upload,
      ),
      attempt: this.attemptedPublication,
    });
  }

  private refreshHistory(): Observable<unknown> {
    const channel = this.channel();
    if (!channel || this.loading() || this.loadingPage() || document.hidden) return of(undefined);
    return this.api.detail(channel.id).pipe(
      switchMap(updated => {
        this.channel.set(updated);
        if (!channel.canPublish && updated.canPublish) this.loadDraft();
        if (!updated.canPublish) this.composerCache.entries.delete(channel.id);
        const firstUnread = this.firstUnread();
        if (
          updated.firstUnreadMessageId &&
          (firstUnread === null || this.readThrough >= firstUnread)
        ) {
          this.firstUnread.set(updated.firstUnreadMessageId);
        }
        const cursor = this.syncCursor;
        return cursor === undefined ? of(undefined) : this.api.changes(channel.id, cursor);
      }),
      map(changes => {
        if (changes) this.applyChanges(changes);
      }),
      catchError((error: unknown) => {
        if (error instanceof HttpErrorResponse && [403, 404].includes(error.status)) {
          this.channel.set(null);
          this.publications.set([]);
          this.composerCache.entries.delete(channel.id);
          this.loadError.set("Канал недоступен.");
        } else if (error instanceof HttpErrorResponse && error.status === 409) {
          this.reload();
        }
        return of(undefined);
      }),
    );
  }

  private applyChanges(changes: ChannelChanges): void {
    if (this.syncCursor !== undefined && changes.nextCursor < this.syncCursor) return;
    this.syncCursor = changes.nextCursor;
    if (!changes.results.length) return;
    const viewport = this.history()?.nativeElement;
    const wasAtEnd =
      !!viewport && viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight < 48;
    const publications = this.publications();
    const first = publications[0]?.id;
    const last = publications.at(-1)?.id;
    const visible = new Map(publications.map(publication => [publication.id, publication]));
    for (const change of changes.results) {
      if (change.type === "delete") visible.delete(change.messageId);
      else if (
        (first === undefined || change.messageId >= first) &&
        (last === undefined || change.messageId <= last || !this.newerThan())
      ) {
        visible.set(change.messageId, change.message);
      }
    }
    this.publications.set(this.mergePublications([], [...visible.values()]));
    this.afterRender(() => {
      if (wasAtEnd && !this.newerThan()) this.scrollToLatest();
      this.markVisibleRead();
    });
  }

  private loadLatestAfterPublish(): void {
    this.api
      .latest(this.channelId())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: page => {
          this.syncCursor = page.syncCursor;
          this.publications.set(page.results);
          this.olderThan.set(page.olderThan);
          this.newerThan.set(null);
          this.afterRender(() => this.scrollToLatest());
        },
        error: () => this.pageError.set("Не удалось обновить ленту. Новая публикация сохранена."),
      });
  }

  private mergePage(page: ChannelHistory, direction: "older" | "newer"): void {
    this.publications.update(messages => this.mergePublications(messages, page.results));
    if (direction === "older") this.olderThan.set(page.olderThan);
    else this.newerThan.set(page.newerThan);
  }

  private mergePublications(
    current: ChannelPublication[],
    incoming: ChannelPublication[],
  ): ChannelPublication[] {
    const messages = new Map(
      [...current, ...incoming].map(publication => [publication.id, publication]),
    );
    return [...messages.values()].sort(
      (a, b) => a.createdAt.localeCompare(b.createdAt) || a.id - b.id,
    );
  }

  private scrollToLatest(): void {
    const viewport = this.history()?.nativeElement;
    if (viewport) viewport.scrollTop = viewport.scrollHeight;
  }

  private afterRender(callback: () => void): void {
    afterNextRender(callback, { injector: this.injector });
  }
}
