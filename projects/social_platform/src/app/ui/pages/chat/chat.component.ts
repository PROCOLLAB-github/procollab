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
import { ChatInfoService, ChatKind } from "@api/chat/facades/chat-info.service";
import { ChatUIInfoService } from "@api/chat/facades/ui/chat-ui-info.service";
import { AppRoutes } from "@api/paths/app-routes";
import { IconComponent } from "@ui/primitives";
import { ButtonDirective } from "@uilib";
import { filter } from "rxjs";
import { ChatCardComponent } from "./chat-card/chat-card.component";

@Component({
  selector: "app-chat",
  templateUrl: "./chat.component.html",
  styleUrl: "./chat.component.scss",
  imports: [ChatCardComponent, ButtonDirective, IconComponent, RouterLink, RouterOutlet],
  providers: [ChatInfoService, ChatUIInfoService],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatComponent implements OnInit {
  private readonly chatInfo = inject(ChatInfoService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly listState = this.chatInfo.listState;
  protected readonly currentUserId = this.chatInfo.currentUserId;
  protected readonly kind = signal<ChatKind>("direct");
  protected readonly selectedId = signal<string | null>(null);
  protected readonly query = signal("");
  protected readonly chats = computed(() => {
    const query = this.query().trim().toLowerCase();
    return this.chatInfo.chats().filter(chat => chat.name.toLowerCase().includes(query));
  });

  ngOnInit(): void {
    this.chatInfo.initializationChats();
    this.updateRoute();
    this.router.events
      .pipe(
        filter(event => event instanceof NavigationEnd),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => this.updateRoute());
  }

  protected chatLink(id: string): string {
    return this.kind() === "direct" ? AppRoutes.chats.detail(id) : `/office/chats/groups/${id}`;
  }

  protected reload(): void {
    this.chatInfo.select(this.kind(), true);
  }

  private updateRoute(): void {
    const child = this.route.firstChild?.snapshot;
    const kind = child?.data["chatKind"] === "projects" ? "projects" : "direct";
    if (this.kind() !== kind) this.query.set("");
    this.kind.set(kind);
    this.selectedId.set(child?.paramMap.get("chatId") ?? child?.paramMap.get("projectId") ?? null);
    this.chatInfo.select(kind);
  }
}
