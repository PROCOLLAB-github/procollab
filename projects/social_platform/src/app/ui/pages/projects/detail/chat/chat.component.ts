/** @format */

import { ChangeDetectionStrategy, Component, inject, OnInit } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute, RouterLink } from "@angular/router";
import { NavService } from "@api/shared/nav.service";
import { ChatDirectInfoService } from "@api/chat/facades/chat-direct-info.service";
import { ChatDirectUIInfoService } from "@api/chat/facades/ui/chat-direct-ui-info.service";
import { AppRoutes } from "@api/paths/app-routes";
import { Project } from "@domain/project/project.model";
import { FileItemComponent } from "@ui/primitives/file-item/file-item.component";
import { IconComponent } from "@ui/primitives";
import { AvatarComponent } from "@ui/primitives/avatar/avatar.component";
import { ChatWindowComponent } from "@ui/widgets/chat-window/chat-window.component";
import { BackComponent, ButtonDirective } from "@uilib";
import { map } from "rxjs";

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
    FileItemComponent,
  ],
  providers: [ChatDirectInfoService, ChatDirectUIInfoService],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProjectChatComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly navService = inject(NavService);
  protected readonly chat = inject(ChatDirectInfoService);
  protected readonly state = inject(ChatDirectUIInfoService);

  protected readonly AppRoutes = AppRoutes;
  protected readonly embedded = this.route.snapshot.data["embeddedChat"] === true;
  protected readonly project = toSignal(
    this.route.data.pipe(map(data => data["data"] as Project | undefined)),
  );

  ngOnInit(): void {
    if (!this.embedded) this.navService.setNavTitle("Чат проекта");
    this.chat.initializeProjectChat();
  }
}
