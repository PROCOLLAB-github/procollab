/** @format */

import { HttpClientTestingModule } from "@angular/common/http/testing";
import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { ActivatedRoute, Data, provideRouter } from "@angular/router";
import { ChatDirectInfoService } from "@api/chat/facades/chat-direct-info.service";
import { ChatDirectUIInfoService } from "@api/chat/facades/ui/chat-direct-ui-info.service";
import { ProfileInfoService } from "@api/profile/facades/profile-info.service";
import { API_URL } from "@corelib";
import { User } from "@domain/auth/user.model";
import { ChatFile, ChatMessage } from "@domain/chat/chat-message.model";
import { TypingInChatEventDto } from "@domain/chat/chat.model";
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
    const message = (id: number, text: string) =>
      ({
        id,
        text,
        author: { id: member.userId },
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
          provide: ActivatedRoute,
          useValue: { snapshot: { data: routeData.value }, data: routeData },
        },
        {
          provide: ProfileInfoService,
          useValue: { profile: signal({ id: 9 } as User), ensureProfileLoaded: vi.fn() },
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
            onMessage: () => EMPTY,
            onEditMessage: () => EMPTY,
            onDeleteMessage: () => EMPTY,
            onReadMessage: () => EMPTY,
            onTyping: () => typing,
            startTyping: vi.fn(),
          },
        },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(ProjectChatComponent);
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
    facade.onFetchMessages();
    expect(loadMessages).toHaveBeenCalledWith("1", "projects", 1, 20);

    routeData.next({ data: second, embeddedChat: true });
    previousPage.next(page(2, message(9, "Позднее сообщение первого проекта")));
    previousFiles.next([{ name: "поздний файл первого проекта" } as ChatFile]);
    typing.next({ chatId: "1", chatType: "project", userId: member.userId, endTime: Date.now() });
    fixture.detectChanges();

    const state = fixture.debugElement.injector.get(ChatDirectUIInfoService);
    expect(container.querySelector("h1")?.textContent).toBe("Второй проект");
    expect(container.querySelector("app-chat-window")).not.toBe(firstWindow);
    expect(container.querySelector("textarea")?.value).toBe("");
    expect(detailsButton.getAttribute("aria-expanded")).toBe("false");
    expect(container.querySelector(".chat-page__main")?.hasAttribute("inert")).toBe(false);
    expect(state.messages().map(item => item.id)).toEqual([20]);
    expect(state.chatFiles().map(item => item.name)).toEqual(["файл второго проекта"]);
    expect(state.typingPersons()).toEqual([]);
    expect(loadMessages).toHaveBeenCalledWith("2", "projects", 0, 20);
  });
});
