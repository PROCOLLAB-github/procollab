/** @format */

import { inject, Injectable } from "@angular/core";
import { ChatItem, ChatListItem } from "@domain/chat/chat-item.model";
import { ChatGroupsRepositoryPort } from "@domain/chat/ports/chat-groups.port";
import { ChatGroupsHttpAdaper } from "@infrastructure/adapters/chat/chat-groups-http.adapter";
import { map, Observable } from "rxjs";
import { userFromRaw } from "@utils/userRaw";

/** Репозиторий групповых чатов: список проектных групп через адаптер. */
@Injectable({ providedIn: "root" })
export class ChatGroupsRepository implements ChatGroupsRepositoryPort {
  private readonly chatGroupsHttpAdapter = inject(ChatGroupsHttpAdaper);

  getChats(type: "direct" | "projects"): Observable<ChatListItem[]> {
    return this.chatGroupsHttpAdapter.getChats(type).pipe(
      map(chats =>
        chats.map(chat => ({
          ...chat,
          opponent: chat.opponent && userFromRaw(chat.opponent),
          lastMessage: chat.lastMessage?.author
            ? {
                ...chat.lastMessage,
                author: userFromRaw(chat.lastMessage.author),
              }
            : null,
        })),
      ),
    );
  }

  getChat(chatId: string): Observable<ChatItem> {
    return this.chatGroupsHttpAdapter.getDirect(chatId);
  }
}
