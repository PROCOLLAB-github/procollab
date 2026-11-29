/** @format */

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  OnInit,
  signal,
} from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { ActivatedRoute, NavigationEnd, Router, RouterLink, RouterOutlet } from "@angular/router";
import { ChatDraftService } from "@api/chat/facades/chat-draft.service";
import { ChatInfoService, ChatKind } from "@api/chat/facades/chat-info.service";
import { ChatUIInfoService } from "@api/chat/facades/ui/chat-ui-info.service";
import {
  ChannelComposerCache,
  ProgramChannel,
  ProgramChannelService,
} from "@api/chat/program-channel.service";
import { AppRoutes } from "@api/paths/app-routes";
import { IconComponent } from "@ui/primitives";
import { ButtonDirective } from "@uilib";
import { Subject, catchError, filter, map, merge, of, switchMap, timer } from "rxjs";
import { ChatCardComponent } from "./chat-card/chat-card.component";
import { ChatNewDialogComponent } from "./chat-new-dialog.component";
import { ChatSettingsComponent } from "./chat-settings/chat-settings.component";

@Component({
  selector: "app-chat",
  templateUrl: "./chat.component.html",
  styleUrl: "./chat.component.scss",
  imports: [
    ChatSettingsComponent,
    ChatNewDialogComponent,
    ChatCardComponent,
    ButtonDirective,
    IconComponent,
    RouterLink,
    RouterOutlet,
  ],
  providers: [ChatInfoService, ChatUIInfoService, ChannelComposerCache],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatComponent implements OnInit {
  private readonly drafts = inject(ChatDraftService);
  private readonly chatInfo = inject(ChatInfoService);
  private readonly channelApi = inject(ProgramChannelService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  private readonly channelState = signal<"loading" | "ready" | "error">("loading");
  private readonly channels = signal<ProgramChannel[]>([]);
  private readonly refreshChannels = new Subject<boolean>();

  protected readonly listState = computed(() =>
    this.kind() === "channels" ? this.channelState() : this.chatInfo.listState(),
  );
  protected readonly currentUserId = this.chatInfo.currentUserId;
  protected readonly kind = signal<ChatKind | "channels">("direct");
  protected readonly selectedId = signal<string | null>(null);
  protected readonly query = signal("");
  protected readonly chats = computed(() => {
    const query = this.query().trim().toLowerCase();
    const kind = this.kind();
    const userId = this.currentUserId();
    const rows =
      kind === "channels"
        ? this.channels()
            .map(channel => ({
              id: String(channel.id),
              name: channel.name,
              imageAddress: channel.imageAddress ?? "",
              isUnread: channel.unreadCount > 0,
              unreadCount: channel.unreadCount,
              hasDraft: channel.hasDraft,
              lastMessage: channel.lastMessage
                ? { ...channel.lastMessage, isRead: false, isDeleted: false, replyTo: null }
                : null,
            }))
            .sort((a, b) => Number(b.isUnread) - Number(a.isUnread))
        : this.chatInfo.chats().map(chat => ({
            ...chat,
            hasDraft: userId
              ? (this.drafts.hasDraft(
                  kind === "direct" ? "directs" : "projects",
                  chat.id,
                  userId,
                ) ?? chat.hasDraft)
              : chat.hasDraft,
          }));
    return rows.filter(chat => chat.name.toLowerCase().includes(query));
  });

  ngOnInit(): void {
    this.chatInfo.initializationChats();
    merge(
      this.refreshChannels,
      this.channelApi.changed.pipe(map(() => false)),
      this.channelApi.updates.pipe(map(() => false)),
      timer(25000, 25000).pipe(map(() => false)),
    )
      .pipe(
        filter(() => this.kind() === "channels"),
        switchMap(interactive => {
          if (interactive) this.channelState.set("loading");
          return this.channelApi.list().pipe(catchError(() => of(null)));
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(channels => {
        if (channels) {
          this.channels.set(channels);
          this.channelState.set("ready");
        } else if (this.channelState() === "loading") {
          this.channelState.set("error");
        }
      });
    this.updateRoute();
    this.router.events
      .pipe(
        filter(event => event instanceof NavigationEnd),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => this.updateRoute());
  }

  protected chatLink(id: string): string {
    if (this.kind() === "direct") return AppRoutes.chats.detail(id);
    return `/office/chats/${this.kind() === "channels" ? "channels" : "groups"}/${id}`;
  }

  protected reload(): void {
    const kind = this.kind();
    if (kind === "channels") this.refreshChannels.next(true);
    else this.chatInfo.select(kind, true);
  }

  private updateRoute(): void {
    const child = this.route.firstChild?.snapshot;
    const routeKind = child?.data["chatKind"];
    const kind = routeKind === "projects" || routeKind === "channels" ? routeKind : "direct";
    const changed = this.kind() !== kind;
    if (changed) this.query.set("");
    this.kind.set(kind);
    this.selectedId.set(
      child?.paramMap.get("chatId") ??
        child?.paramMap.get("projectId") ??
        child?.paramMap.get("channelId") ??
        null,
    );
    if (kind === "channels") {
      if (changed) this.refreshChannels.next(this.channelState() !== "ready");
    } else {
      this.chatInfo.select(kind);
    }
  }
}
