/** @format */

import { ChangeDetectionStrategy, Component, computed, inject } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute } from "@angular/router";
import { map } from "rxjs";
import { ChatChannelComponent } from "./chat-channel.component";

@Component({
  selector: "app-chat-channel-route",
  imports: [ChatChannelComponent],
  template:
    "@for (channel of selectedChannel(); track channel.id) { <app-chat-channel [channelId]='channel.id' /> }",
  styles: ":host { display: flex; flex: 1; min-block-size: 0; min-inline-size: 0; }",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatChannelRouteComponent {
  private readonly channelId = toSignal(
    inject(ActivatedRoute).paramMap.pipe(map(params => Number(params.get("channelId")))),
    { requireSync: true },
  );
  protected readonly selectedChannel = computed(() => [{ id: this.channelId() }]);
}
