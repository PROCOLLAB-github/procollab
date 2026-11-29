/** @format */

import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { ActivatedRoute } from "@angular/router";
import { ProfileInfoService } from "@api/profile/facades/profile-info.service";
import { WebsocketService } from "@core/lib/services/websockets/websocket.service";
import { User } from "@domain/auth/user.model";
import { ChatMessage } from "@domain/chat/chat-message.model";
import { OnChatMessageDto, OnReadChatMessageDto } from "@domain/chat/chat.model";
import { ChatRealtimePort } from "@domain/chat/ports/chat-realtime.port";
import { ChatRepositoryPort } from "@domain/chat/ports/chat.repository.port";
import { BehaviorSubject, NEVER, of, Subject } from "rxjs";
import { DirectDialogService } from "./direct-dialog.service";
import { DirectDialogState } from "./ui/direct-dialog-state.service";

describe("DirectDialogService", () => {
  const me = { id: 1 } as User;
  const other = { id: 2 } as User;
  const message = (id: number, author: User): ChatMessage => ({
    id,
    author,
    text: "Сообщение",
    createdAt: "2026-11-13T12:00:00Z",
    files: [],
    isEdited: false,
    isRead: false,
    isDeleted: false,
    replyTo: null,
  });

  function setup(firstUnreadMessageId: number | null | undefined, history: ChatMessage[] = []) {
    const messageEvents = new Subject<OnChatMessageDto>();
    const readEvents = new Subject<OnReadChatMessageDto>();
    const socket = {
      connectionStatus$: new BehaviorSubject<"idle" | "connected">("connected"),
      isConnected: true,
    };
    const realtime = {
      sendMessage: vi.fn(),
      readMessage: vi.fn(),
      onMessage: () => messageEvents,
      onReadMessage: () => readEvents,
      onTyping: () => NEVER,
      onEditMessage: () => NEVER,
      onDeleteMessage: () => NEVER,
    };
    const repository = {
      loadMessages: vi.fn(() =>
        of({ results: history, next: null, previous: null, count: history.length }),
      ),
      loadDirectContext: vi.fn(() =>
        of({ results: [message(17, other)], olderThan: null, newerThan: null }),
      ),
      setDirectBlock: vi.fn(),
    };
    const route = {
      data: new BehaviorSubject({ data: { id: "1_2", opponent: other, firstUnreadMessageId } }),
    };
    TestBed.configureTestingModule({
      providers: [
        DirectDialogService,
        DirectDialogState,
        { provide: ActivatedRoute, useValue: route },
        {
          provide: ProfileInfoService,
          useValue: { profile: signal(me), ensureProfileLoaded: vi.fn() },
        },
        { provide: WebsocketService, useValue: socket },
        { provide: ChatRealtimePort, useValue: realtime },
        { provide: ChatRepositoryPort, useValue: repository },
      ],
    });
    const service = TestBed.inject(DirectDialogService);
    service.initializationChatDirect();
    return { service, socket, repository, realtime, messageEvents, readEvents, route };
  }

  it("opens string chat ID around the first unread and only reads incoming messages", () => {
    const { service, repository, realtime, messageEvents, readEvents } = setup(17);
    expect(repository.loadMessages).toHaveBeenCalledWith("1_2", "directs", 0, 20);
    expect(repository.loadDirectContext).toHaveBeenCalledWith("1_2", 17, "around");
    expect(service.firstUnread()).toBe(17);
    expect(service.scrollRequest()).toBe(17);

    messageEvents.next({ chatId: "1_2", message: message(18, me) });
    service.onReadMessage(18);
    expect(realtime.readMessage).not.toHaveBeenCalled();

    service.onReadMessage(17);
    service.onReadMessage(17);
    expect(realtime.readMessage).toHaveBeenCalledExactlyOnceWith({
      chatId: "1_2",
      chatType: "direct",
      messageId: 17,
    });
    readEvents.next({ chatId: "1_2", chatType: "direct", messageId: 18, userId: 2 });
    expect(service.messages().find(item => item.id === 18)?.isRead).toBe(true);
  });

  it("reuses the original UUID and payload for a reply with files after reconnect", () => {
    const incoming = message(17, other);
    const { service, socket, realtime, messageEvents } = setup(null, [incoming]);
    const delivered = vi.fn();
    service.onSubmitMessage(
      {
        text: "",
        replyTo: 17,
        fileUrls: ["one", "two"],
        fileNames: ["one.png", "two.png"],
      },
      delivered,
    );
    const firstFrame = realtime.sendMessage.mock.calls[0][0];
    expect(firstFrame.clientMessageId).toMatch(/^[a-f0-9-]{36}$/);
    expect(service.pending()[0].fileNames).toEqual(["one.png", "two.png"]);
    expect(service.pending()[0].reply?.id).toBe(17);

    socket.isConnected = false;
    socket.connectionStatus$.next("idle");
    socket.isConnected = true;
    socket.connectionStatus$.next("connected");
    expect(realtime.sendMessage.mock.calls).toEqual([[firstFrame], [firstFrame]]);
    expect(delivered).not.toHaveBeenCalled();

    const confirmed = { ...message(30, me), clientMessageId: firstFrame.clientMessageId };
    messageEvents.next({ chatId: "1_2", message: confirmed, isReplay: true });
    messageEvents.next({ chatId: "1_2", message: confirmed });
    expect(service.pending()).toEqual([]);
    expect(delivered).toHaveBeenCalledTimes(1);
    expect(service.messages().filter(item => item.id === 30)).toHaveLength(1);
  });

  it("does not automatically replay an ambiguous old server send", () => {
    const { service, socket, realtime } = setup(undefined);
    expect(service.supportsDelivery()).toBe(false);
    service.onSubmitMessage({ text: "Текст", replyTo: null, fileUrls: [], fileNames: [] });
    socket.isConnected = false;
    socket.connectionStatus$.next("idle");
    socket.isConnected = true;
    socket.connectionStatus$.next("connected");
    expect(realtime.sendMessage).toHaveBeenCalledTimes(1);
  });

  it("acknowledges queued text for its original conversation after opening a different one", () => {
    const { service, realtime, messageEvents, route } = setup(null);
    const delivered = vi.fn();
    service.onSubmitMessage(
      { text: "Текст", replyTo: null, fileUrls: [], fileNames: [] },
      delivered,
    );
    const { clientMessageId } = realtime.sendMessage.mock.calls[0][0];
    route.data.next({
      data: { id: "1_3", opponent: { id: 3 } as User, firstUnreadMessageId: null },
    });
    messageEvents.next({ chatId: "1_2", message: { ...message(32, me), clientMessageId } });
    expect(delivered).toHaveBeenCalledTimes(1);
    expect(service.messages()).toEqual([]);
  });

  it("uses the server contact state after blocking and unblocking", () => {
    const { service, repository, realtime } = setup(null);
    repository.setDirectBlock.mockReturnValueOnce(of({ blockedByMe: true, canSend: false }));
    service.setBlock(true).subscribe();
    expect(repository.setDirectBlock).toHaveBeenCalledExactlyOnceWith("1_2", true);
    expect(service.chat()?.blockedByMe).toBe(true);
    expect(service.canSend()).toBe(false);

    repository.setDirectBlock.mockReturnValueOnce(of({ blockedByMe: false, canSend: false }));
    service.setBlock(false).subscribe();
    expect(service.chat()?.blockedByMe).toBe(false);
    expect(service.canSend()).toBe(false);
    service.onSubmitMessage({ text: "Текст", replyTo: null, fileUrls: [], fileNames: [] });
    expect(realtime.sendMessage).not.toHaveBeenCalled();
  });

  it("loads a fresh chronological window for a search hit outside the current history", () => {
    const { service, repository } = setup(null, [message(100, other)]);
    service.locateMessage(17).subscribe();
    expect(repository.loadDirectContext).toHaveBeenCalledExactlyOnceWith("1_2", 17, "around");
    expect(service.messages().map(item => item.id)).toEqual([17]);
    expect(service.locatedMessage()).toEqual({ id: 17 });
    service.locateMessage(17).subscribe();
    expect(repository.loadDirectContext).toHaveBeenCalledTimes(1);
  });
});
