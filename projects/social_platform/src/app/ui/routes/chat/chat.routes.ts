/** @format */

import { Routes } from "@angular/router";
import { ChatComponent } from "@ui/pages/chat/chat.component";
import { ProjectChatComponent } from "@ui/pages/projects/detail/chat/chat.component";
import { ProjectChatResolver } from "@ui/pages/projects/detail/chat/chat.resolver";

/** Маршруты для модуля чатов. */
export const CHAT_ROUTES: Routes = [
  {
    path: "",
    component: ChatComponent,
    children: [
      { path: "", pathMatch: "full", redirectTo: "directs" },
      { path: "directs", pathMatch: "full", data: { chatKind: "direct" }, children: [] },
      { path: "groups", pathMatch: "full", data: { chatKind: "projects" }, children: [] },
      { path: "channels", pathMatch: "full", data: { chatKind: "channels" }, children: [] },
      {
        path: "channels/:channelId",
        loadComponent: () =>
          import("@ui/pages/chat/chat-channel/chat-channel-route.component").then(
            component => component.ChatChannelRouteComponent,
          ),
        data: { chatKind: "channels", hasConversation: true },
      },
      {
        path: "groups/:projectId",
        component: ProjectChatComponent,
        resolve: { data: ProjectChatResolver },
        data: { chatKind: "projects", embeddedChat: true, hasConversation: true },
      },
      {
        path: ":chatId",
        data: { chatKind: "direct", hasConversation: true },
        loadChildren: () => import("./chat-direct.routes").then(c => c.CHAT_DIRECT_ROUTES),
      },
    ],
  },
];
