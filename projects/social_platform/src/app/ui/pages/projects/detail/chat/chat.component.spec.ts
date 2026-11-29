/** @format */

import { HttpClientTestingModule, HttpTestingController } from "@angular/common/http/testing";
import { OverlayContainer } from "@angular/cdk/overlay";
import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { ActivatedRoute, Data, provideRouter } from "@angular/router";
import { ChatDirectInfoService } from "@api/chat/facades/chat-direct-info.service";
import { ChatDirectUIInfoService } from "@api/chat/facades/ui/chat-direct-ui-info.service";
import { ProfileInfoService } from "@api/profile/facades/profile-info.service";
import { API_URL } from "@corelib";
import { TokenService } from "@core/lib/services/tokens/token.service";
import { User } from "@domain/auth/user.model";
import { ChatFile, ChatMessage } from "@domain/chat/chat-message.model";
import {
  OnChatMessageDto,
  OnReadChatMessageDto,
  TypingInChatEventDto,
} from "@domain/chat/chat.model";
import { ChatRealtimePort } from "@domain/chat/ports/chat-realtime.port";
import { ChatRepositoryPort } from "@domain/chat/ports/chat.repository.port";
import { ApiPagination } from "@domain/other/api-pagination.model";
import { provideNgxMask } from "ngx-mask";
import { BehaviorSubject, EMPTY, of, Subject } from "rxjs";
import { ProjectChatComponent } from "./chat.component";

describe("ProjectChatComponent", () => {
  it("reuses the embedded route without showing the previous project's history, files, typing or draft", async () => {
    const member = { userId: 5, firstName: "Иван", lastName: "Петров" };
    const first = { id: 1, name: "Первый проект", collaborators: [member] };
    const second = { id: 2, name: "Второй проект", collaborators: [] };
    const routeData = new BehaviorSubject<Data>({ data: first, embeddedChat: true });
    const previousFiles = new Subject<ChatFile[]>();
    const previousPage = new Subject<ApiPagination<ChatMessage>>();
    const typing = new Subject<TypingInChatEventDto>();
    const incoming = new Subject<OnChatMessageDto>();
    const receipts = new Subject<OnReadChatMessageDto>();
    const sendMessage = vi.fn();
    const readMessage = vi.fn();
    const author = (id: number) =>
      ({
        id,
        firstName: "Иван",
        lastName: "Петров",
        relations: { isOnline: false },
        personal: { avatar: "" },
      }) as User;
    const message = (id: number, text: string) =>
      ({
        id,
        text,
        author: author(member.userId),
        files: [],
        createdAt: new Date().toISOString(),
      }) as ChatMessage;
    const page = (count: number, ...results: ChatMessage[]): ApiPagination<ChatMessage> => ({
      count,
      results,
      next: "",
      previous: "",
    });

    const loadMessages = vi.fn((id: string, _type: string, offset: number) =>
      id === "1"
        ? offset === 0
          ? of(page(2, message(10, "Сообщение первого проекта")))
          : previousPage
        : of(page(1, message(20, "Сообщение второго проекта"))),
    );

    await TestBed.configureTestingModule({
      imports: [HttpClientTestingModule, ProjectChatComponent],
      providers: [
        provideRouter([]),
        provideNgxMask(),
        { provide: API_URL, useValue: "" },
        {
          provide: TokenService,
          useValue: { getTokens: () => ({ access: "header.eyJ1c2VyX2lkIjo5fQ.signature" }) },
        },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { data: routeData.value }, data: routeData },
        },
        {
          provide: ProfileInfoService,
          useValue: { profile: signal(author(9)), ensureProfileLoaded: vi.fn() },
        },
        {
          provide: ChatRepositoryPort,
          useValue: {
            loadMessages,
            loadProjectFiles: vi.fn((id: number) =>
              id === 1 ? previousFiles : of([{ name: "файл второго проекта" } as ChatFile]),
            ),
          },
        },
        {
          provide: ChatRealtimePort,
          useValue: {
            onMessage: () => incoming,
            onEditMessage: () => EMPTY,
            onDeleteMessage: () => EMPTY,
            onReadMessage: () => receipts,
            onTyping: () => typing,
            startTyping: vi.fn(),
            sendMessage,
            readMessage,
          },
        },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(ProjectChatComponent);
    const http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
    http.expectOne("/chats/projects/1/draft/").flush({ text: "", revision: 0 });
    fixture.detectChanges();
    const container: HTMLElement = fixture.nativeElement;
    const firstWindow = container.querySelector("app-chat-window");
    const firstComposer = container.querySelector("textarea")!;
    const tab = new KeyboardEvent("keydown", { key: "Tab", cancelable: true });
    firstComposer.dispatchEvent(tab);
    expect(tab.defaultPrevented).toBe(false);
    firstComposer.value = "Черновик первого проекта";
    firstComposer.dispatchEvent(new Event("input"));
    typing.next({ chatId: "1", chatType: "project", userId: member.userId, endTime: Date.now() });
    fixture.detectChanges();
    expect(container.querySelector(".chat__typing")?.textContent).toContain("Иван Петров");

    const detailsButton = container.querySelector<HTMLButtonElement>("[aria-controls]")!;
    detailsButton.click();
    fixture.detectChanges();
    expect(detailsButton.getAttribute("aria-expanded")).toBe("true");
    expect(container.querySelector(".chat-page__main")?.hasAttribute("inert")).toBe(true);

    const facade = fixture.debugElement.injector.get(ChatDirectInfoService);
    facade.onReadMessage(10);
    facade.onReadMessage(10);
    expect(readMessage).toHaveBeenCalledExactlyOnceWith({
      chatId: "1",
      chatType: "project",
      messageId: 10,
    });
    receipts.next({ chatId: "1", chatType: "project", userId: 9, messageId: 10, readCount: 1 });
    facade.onFetchMessages();
    expect(loadMessages).toHaveBeenCalledWith("1", "projects", 1, 20);

    routeData.next({ data: second, embeddedChat: true });
    previousPage.next(page(2, message(9, "Позднее сообщение первого проекта")));
    previousFiles.next([{ name: "поздний файл первого проекта" } as ChatFile]);
    typing.next({ chatId: "1", chatType: "project", userId: member.userId, endTime: Date.now() });
    fixture.detectChanges();
    const previousDraft = http.expectOne("/chats/projects/1/draft/");
    expect(previousDraft.request.body).toEqual({ text: "Черновик первого проекта", revision: 0 });
    previousDraft.flush({ text: "Черновик первого проекта", revision: 1 });
    http.expectOne("/chats/projects/2/draft/").flush({ text: "", revision: 0 });
    fixture.detectChanges();

    const state = fixture.debugElement.injector.get(ChatDirectUIInfoService);
    expect(container.querySelector("h1")?.textContent?.trim()).toBe("Второй проект");
    expect(container.querySelector("app-chat-window")).not.toBe(firstWindow);
    expect(container.querySelector("textarea")?.value).toBe("");
    expect(detailsButton.getAttribute("aria-expanded")).toBe("false");
    expect(container.querySelector(".chat-page__main")?.hasAttribute("inert")).toBe(false);
    expect(state.messages().map(item => item.id)).toEqual([20]);
    expect(state.chatFiles().map(item => item.name)).toEqual(["файл второго проекта"]);
    expect(state.typingPersons()).toEqual([]);
    expect(loadMessages).toHaveBeenCalledWith("2", "projects", 0, 20);

    const clearDraft = vi.fn();
    facade.onSubmitMessage({
      text: "Отправка",
      fileUrls: [],
      replyTo: null,
      mentionedUserIds: [],
      clearDraft,
    });
    const payload = sendMessage.mock.calls[0][0];
    expect(payload).toEqual(
      expect.objectContaining({
        chatId: "2",
        clientMessageId: expect.any(String),
        text: "Отправка",
      }),
    );
    expect(payload).not.toHaveProperty("clearDraft");
    expect(state.messages().at(-1)?.id).toBeLessThan(0);
    expect(clearDraft).not.toHaveBeenCalled();
    incoming.next({
      chatId: "2",
      message: {
        ...message(21, payload.text),
        author: author(9),
        clientMessageId: payload.clientMessageId,
      },
    });
    expect(state.messages().map(item => item.id)).toEqual([20, 21]);
    expect(clearDraft).toHaveBeenCalledOnce();

    const overlay = TestBed.inject(OverlayContainer).getContainerElement();
    const openAction = async (label: string) => {
      container
        .querySelector<HTMLButtonElement>('button[aria-label="Действия чата проекта"]')!
        .click();
      fixture.detectChanges();
      Array.from(overlay.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'))
        .find(button => button.textContent?.trim() === label)!
        .click();
      fixture.detectChanges();
      await new Promise(resolve => setTimeout(resolve, 0));
      fixture.detectChanges();
    };

    await openAction("Уведомления");
    const settingsUrl = "/chats/projects/2/notification-settings/";
    http.expectOne({ url: settingsUrl, method: "GET" }).flush({ mode: "all", mutedUntil: null });
    fixture.detectChanges();
    const mentions = Array.from(overlay.querySelectorAll<HTMLButtonElement>("button")).find(
      button => button.textContent?.trim() === "Только упоминания",
    )!;
    mentions.click();
    const settings = http.expectOne({ url: settingsUrl, method: "PUT" });
    expect(settings.request.body).toEqual({ mode: "mentions" });
    settings.flush({ mode: "mentions", mutedUntil: null });
    fixture.detectChanges();
    expect(mentions.getAttribute("aria-pressed")).toBe("true");
    overlay
      .querySelector<HTMLElement>('[role="dialog"]')!
      .dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    fixture.detectChanges();
    await new Promise(resolve => setTimeout(resolve, 0));

    await openAction("Поиск по чату");
    overlay.querySelector<HTMLInputElement>('input[type="search"]')!.value = "Отправка";
    overlay.querySelector("form")!.dispatchEvent(new Event("submit", { cancelable: true }));
    http
      .expectOne(
        request =>
          request.url === "/chats/projects/2/messages/" &&
          request.params.get("q") === "Отправка" &&
          request.params.get("offset") === "0",
      )
      .flush(page(1, message(21, "Отправка")));
    fixture.detectChanges();
    overlay.querySelector<HTMLButtonElement>(".search-result")!.click();
    http
      .expectOne(request => request.url === "/chats/projects/2/messages/21/context/")
      .flush({
        results: [message(20, "Контекст"), message(21, "Отправка")],
        olderThan: null,
        newerThan: null,
      });
    fixture.detectChanges();
    expect(overlay.querySelector(".search-message--target")?.textContent).toContain("Отправка");
    expect(overlay.querySelector(".search-messages")?.textContent).toContain("Отправка");

    http.verify();
  });
});
