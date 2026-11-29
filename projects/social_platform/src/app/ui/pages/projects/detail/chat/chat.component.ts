/** @format */

import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from "@angular/cdk/menu";
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  OnInit,
  signal,
  untracked,
  viewChild,
} from "@angular/core";
import { takeUntilDestroyed, toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute, RouterLink } from "@angular/router";
import { NavService } from "@api/shared/nav.service";
import { ChatDirectInfoService } from "@api/chat/facades/chat-direct-info.service";
import { ChatDraftService, ChatDraftSession } from "@api/chat/facades/chat-draft.service";
import { ChatDirectUIInfoService } from "@api/chat/facades/ui/chat-direct-ui-info.service";
import { AppRoutes } from "@api/paths/app-routes";
import { Project } from "@domain/project/project.model";
import {
  ProjectChatActionsService,
  ProjectNotificationMode,
} from "@api/chat/facades/project-chat-actions.service";
import { ChatMessage } from "@domain/chat/chat-message.model";
import { ChatSearchFilters } from "@domain/chat/ports/chat.repository.port";
import { DayjsPipe } from "@corelib";
import { ModalComponent } from "@ui/primitives/modal/modal.component";
import { ChatAttachmentComponent } from "@ui/widgets/chat-window/chat-attachment.component";
import { IconComponent } from "@ui/primitives";
import { AvatarComponent } from "@ui/primitives/avatar/avatar.component";
import { ChatWindowComponent } from "@ui/widgets/chat-window/chat-window.component";
import {
  BackComponent,
  ButtonDirective,
  DialogBodyDirective,
  DialogHeaderComponent,
  FieldDirective,
} from "@uilib";
import { distinctUntilChanged, finalize, map, skip, Subject, takeUntil } from "rxjs";

/** Чат проекта с сообщениями, файлами и участниками. */
@Component({
  selector: "app-chat",
  templateUrl: "./chat.component.html",
  styleUrl: "./chat.component.scss",
  host: { "[class.embedded-chat]": "embedded" },
  imports: [
    AvatarComponent,
    BackComponent,
    ButtonDirective,
    IconComponent,
    ChatWindowComponent,
    RouterLink,
    CdkMenu,
    CdkMenuItem,
    CdkMenuTrigger,
    ChatAttachmentComponent,
    DayjsPipe,
    DialogBodyDirective,
    DialogHeaderComponent,
    FieldDirective,
    ModalComponent,
  ],
  providers: [ChatDirectInfoService, ChatDirectUIInfoService],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProjectChatComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly navService = inject(NavService);
  private readonly actions = inject(ProjectChatActionsService);
  private readonly drafts = inject(ChatDraftService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly closeRequests = new Subject<void>();
  private readonly contextTarget = viewChild<ElementRef<HTMLElement>>("contextTarget");
  private searchFilters: ChatSearchFilters | null = null;
  private searchOffset = 0;
  private searchResultTarget?: HTMLElement;

  protected readonly chat = inject(ChatDirectInfoService);
  protected readonly state = inject(ChatDirectUIInfoService);

  protected readonly AppRoutes = AppRoutes;
  protected readonly embedded = this.route.snapshot.data["embeddedChat"] === true;
  protected readonly project = toSignal(
    this.route.data.pipe(map(data => data["data"] as Project | undefined)),
  );
  protected readonly authors = computed(() => {
    const project = this.project();
    if (!project) return [];
    const authors = (project.collaborators ?? []).map(member => ({
      id: member.userId,
      firstName: member.firstName,
      lastName: member.lastName,
    }));
    if (
      project.leader &&
      project.leaderInfo &&
      !authors.some(author => author.id === project.leader)
    ) {
      authors.unshift({ id: project.leader, ...project.leaderInfo });
    }
    return authors;
  });
  protected readonly mentionRecipients = computed(() =>
    this.authors().filter(author => author.id !== this.chat.currentUserId()),
  );

  protected readonly action = signal<"search" | "notifications" | null>(null);
  protected readonly actionPending = signal(false);
  protected readonly actionError = signal("");
  protected readonly notificationMode = signal<ProjectNotificationMode | null>(null);
  protected readonly notificationModes: { id: ProjectNotificationMode; label: string }[] = [
    { id: "all", label: "Все сообщения" },
    { id: "mentions", label: "Только упоминания" },
    { id: "mute_8h", label: "Без звука на 8 часов" },
    { id: "muted", label: "Отключить уведомления" },
  ];
  protected readonly searchResults = signal<ChatMessage[]>([]);
  protected readonly searchStarted = signal(false);
  protected readonly searchHasMore = signal(false);
  protected readonly searchContext = signal<{ target: number; messages: ChatMessage[] } | null>(
    null,
  );
  protected readonly draft = signal<{
    projectId: number;
    userId: number;
    session: ChatDraftSession;
  } | null>(null);

  constructor() {
    effect(onCleanup => {
      const projectId = this.project()?.id;
      const userId = this.chat.currentUserId();
      if (
        !projectId ||
        !userId ||
        this.state.currentChatId() !== String(projectId) ||
        !this.state.historyLoaded()
      ) {
        this.draft.set(null);
        return;
      }
      const session = untracked(() => this.drafts.open("projects", projectId, userId));
      this.draft.set({ projectId, userId, session });
      onCleanup(() => session.flush());
    });
  }

  ngOnInit(): void {
    if (!this.embedded) this.navService.setNavTitle("Чат проекта");
    this.chat.initializeProjectChat();
    this.route.data
      .pipe(
        map(data => (data["data"] as Project | undefined)?.id),
        distinctUntilChanged(),
        skip(1),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => this.closeAction());
  }

  protected openSearch(): void {
    this.closeAction();
    this.action.set("search");
  }

  protected openNotifications(): void {
    this.closeAction();
    this.action.set("notifications");
    this.loadNotifications();
  }

  protected closeAction(): void {
    this.closeRequests.next();
    this.action.set(null);
    this.actionError.set("");
    this.notificationMode.set(null);
    this.searchFilters = null;
    this.searchOffset = 0;
    this.searchStarted.set(false);
    this.searchResults.set([]);
    this.searchHasMore.set(false);
    this.searchContext.set(null);
    this.searchResultTarget = undefined;
  }

  protected loadNotifications(): void {
    const projectId = this.project()?.id;
    if (!projectId || this.actionPending()) return;
    this.actionPending.set(true);
    this.actionError.set("");
    this.actions
      .notifications(projectId)
      .pipe(
        takeUntil(this.closeRequests),
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.actionPending.set(false)),
      )
      .subscribe({
        next: settings => this.notificationMode.set(settings.mode),
        error: () => this.actionError.set("Не удалось загрузить настройки уведомлений."),
      });
  }

  protected setNotifications(mode: ProjectNotificationMode): void {
    const projectId = this.project()?.id;
    if (!projectId || this.actionPending() || this.notificationMode() === mode) return;
    this.actionPending.set(true);
    this.actionError.set("");
    this.actions
      .setNotifications(projectId, mode)
      .pipe(
        takeUntil(this.closeRequests),
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.actionPending.set(false)),
      )
      .subscribe({
        next: settings => this.notificationMode.set(settings.mode),
        error: () =>
          this.actionError.set("Не удалось сохранить настройки уведомлений. Попробуйте еще раз."),
      });
  }

  protected submitSearch(event: Event, query: string, scope: string, author: string): void {
    event.preventDefault();
    if (this.actionPending()) return;
    const text = query.trim();
    const authorId = Number(author) || null;
    if (!text && !authorId && scope !== "files") {
      this.actionError.set("Введите запрос или выберите автора, чтобы найти сообщения.");
      return;
    }
    this.searchFilters = {
      query: text,
      authorId,
      scope: scope === "files" || scope === "messages" ? scope : "all",
    };
    this.searchOffset = 0;
    this.searchResults.set([]);
    this.searchHasMore.set(false);
    this.searchStarted.set(true);
    this.loadSearchResults();
  }

  protected loadSearchResults(): void {
    const projectId = this.project()?.id;
    if (!projectId || !this.searchFilters || this.actionPending()) return;
    this.actionPending.set(true);
    this.actionError.set("");
    this.actions
      .search(projectId, this.searchFilters, this.searchOffset)
      .pipe(
        takeUntil(this.closeRequests),
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.actionPending.set(false)),
      )
      .subscribe({
        next: page => {
          this.searchOffset += page.results.length;
          this.searchResults.update(messages => {
            const known = new Set(messages.map(message => message.id));
            return [...messages, ...page.results.filter(message => !known.has(message.id))];
          });
          this.searchHasMore.set(!!page.next);
        },
        error: () => this.actionError.set("Не удалось найти сообщения. Попробуйте еще раз."),
      });
  }

  protected openContext(messageId: number, trigger: HTMLElement): void {
    const projectId = this.project()?.id;
    if (!projectId || this.actionPending()) return;
    this.actionPending.set(true);
    this.actionError.set("");
    this.actions
      .context(projectId, messageId)
      .pipe(
        takeUntil(this.closeRequests),
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.actionPending.set(false)),
      )
      .subscribe({
        next: context => {
          this.searchResultTarget = trigger;
          this.searchContext.set({ target: messageId, messages: context.results });
          afterNextRender(() => this.contextTarget()?.nativeElement.focus(), {
            injector: this.injector,
          });
        },
        error: () => this.actionError.set("Не удалось открыть сообщение. Возможно, его удалили."),
      });
  }

  protected backToSearch(): void {
    this.searchContext.set(null);
    afterNextRender(() => this.searchResultTarget?.focus(), { injector: this.injector });
  }
}
