/** @format */

import { ComponentFixture, TestBed } from "@angular/core/testing";
import { ChatComponent } from "./chat.component";
import { provideRouter } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { signal } from "@angular/core";
import { ChatDraftService } from "@api/chat/facades/chat-draft.service";
import { GetMembersUseCase } from "@api/member/use-cases/get-members.use-case";
import { ProfileInfoService } from "@api/profile/facades/profile-info.service";
import { ChatInfoService } from "@api/chat/facades/chat-info.service";
import { ChatUIInfoService } from "@api/chat/facades/ui/chat-ui-info.service";
import { ProgramChannel, ProgramChannelService } from "@api/chat/program-channel.service";
import { CHAT_ROUTES } from "@ui/routes/chat/chat.routes";
import { ChatListItem } from "@domain/chat/chat-item.model";
import { ChatHttpAdapter } from "@infrastructure/adapters/chat/chat-http.adapter";
import { ChatSoundService } from "@api/chat/facades/chat-sound.service";
import { FileService } from "@core/lib/services/file/file.service";
import { ChatUnreadStateService } from "@api/chat/chat-unread-state.service";
import { EMPTY, Subject, of } from "rxjs";

describe("ChatComponent", () => {
  let component: ChatComponent;
  let fixture: ComponentFixture<ChatComponent>;
  const select = vi.fn();
  const chats = signal<ChatListItem[]>([]);
  const currentUserId = signal<number | undefined>(1);
  const channels = vi.fn(() => of<ProgramChannel[]>([]));
  const channelDetail = vi.fn();

  beforeEach(async () => {
    chats.set([]);
    channels.mockReset().mockReturnValue(of([]));
    channelDetail.mockReset();
    const chatInfoServiceSpy = {
      chats,
      currentUserId,
      listState: signal("loading"),
      initializationChats: vi.fn(),
      select,
    };

    const chatUIInfoServiceSpy = {
      chatsData: signal([]),
    };

    await TestBed.configureTestingModule({
      imports: [ChatComponent],
      providers: [
        { provide: GetMembersUseCase, useValue: { execute: () => EMPTY } },
        { provide: ProfileInfoService, useValue: { profile: signal(undefined) } },
        { provide: ChatDraftService, useValue: { hasDraft: () => undefined } },
        { provide: ChatHttpAdapter, useValue: {} },
        { provide: ChatSoundService, useValue: {} },
        { provide: FileService, useValue: {} },
        { provide: ChatUnreadStateService, useValue: {} },
        {
          provide: ProgramChannelService,
          useValue: {
            list: channels,
            detail: channelDetail,
            latest: () => of({ results: [], olderThan: null, newerThan: null }),
            changed: new Subject(),
            updates: EMPTY,
          },
        },
        provideRouter([
          {
            path: "office/chats",
            children: CHAT_ROUTES,
          },
        ]),
      ],
    })
      .overrideComponent(ChatComponent, {
        remove: { providers: [ChatInfoService, ChatUIInfoService] },
        add: {
          providers: [
            { provide: ChatInfoService, useValue: chatInfoServiceSpy },
            { provide: ChatUIInfoService, useValue: chatUIInfoServiceSpy },
          ],
        },
      })
      .compileComponents();
  });

  it("should create", () => {
    fixture = TestBed.createComponent(ChatComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    expect(component).toBeTruthy();
  });

  it("activates the project tab while the list is still loading", async () => {
    const harness = await RouterTestingHarness.create("/office/chats/directs");
    await harness.navigateByUrl("/office/chats/groups", ChatComponent);
    expect(select).toHaveBeenLastCalledWith("projects");
    const view = harness.routeNativeElement;
    expect(
      view?.querySelector('a[href="/office/chats/groups"]')?.getAttribute("aria-current"),
    ).toBe("page");
    expect(view?.querySelector('[role="status"]')?.textContent).toContain("Загрузка чатов");
  });

  it("uses the channel catalog and shows unread count and draft state", async () => {
    channels.mockReturnValue(
      of([
        {
          id: 4,
          name: "Школа проектов",
          imageAddress: null,
          unreadCount: 3,
          firstUnreadMessageId: 42,
          lastMessage: null,
          canPublish: true,
          hasDraft: true,
        },
      ]),
    );
    const harness = await RouterTestingHarness.create("/office/chats/channels");
    const view = harness.routeNativeElement!;
    expect(
      view.querySelector('a[href="/office/chats/channels"]')?.getAttribute("aria-current"),
    ).toBe("page");
    const row = view.querySelector('a[href="/office/chats/channels/4"]');
    expect(row?.textContent).toContain("Школа проектов");
    expect(row?.textContent).toContain("Черновик");
    expect(row?.querySelector('[aria-label="Непрочитанных: 3"]')).toBeTruthy();
  });

  it("opens channel detail in the workspace and reloads it when the channel ID changes", async () => {
    channelDetail.mockImplementation((id: number) =>
      of({
        id,
        name: "Программа " + id,
        imageAddress: null,
        canPublish: false,
        firstUnreadMessageId: null,
      }),
    );
    const harness = await RouterTestingHarness.create("/office/chats/channels/4");
    const view = harness.routeNativeElement!;
    expect(view.querySelector(".workspace--conversation app-chat-channel h2")?.textContent).toBe(
      "Программа 4",
    );
    await harness.navigateByUrl("/office/chats/channels/5", ChatComponent);
    expect(view.querySelector(".workspace--conversation app-chat-channel h2")?.textContent).toBe(
      "Программа 5",
    );
    expect(channelDetail.mock.calls).toEqual([[4], [5]]);
  });

  it("shows a sender prefix and sent/read check marks only for the viewer's messages", async () => {
    const row = (id: string, authorId: number, isRead: boolean): ChatListItem => ({
      id,
      name: id,
      imageAddress: "",
      lastMessage: {
        author: { id: authorId } as NonNullable<ChatListItem["lastMessage"]>["author"],
        text: "Последнее сообщение",
        createdAt: "2026-11-28T12:00:00Z",
        isRead,
        isDeleted: false,
        isEdited: false,
        replyTo: null,
      },
    });
    chats.set([row("1_2", 1, false), row("1_3", 1, true), row("1_4", 4, true)]);
    const harness = await RouterTestingHarness.create("/office/chats/directs");
    const [sent, read, incoming] = Array.from(
      harness.routeNativeElement!.querySelectorAll("app-chat-card"),
    );
    expect(sent.textContent).toContain("Вы:");
    expect(sent.querySelector('[aria-label="Отправлено"] svg')?.childElementCount).toBe(1);
    expect(read.textContent).toContain("Вы:");
    expect(read.querySelector('[aria-label="Прочитано"] svg')?.childElementCount).toBe(2);
    expect(incoming.textContent).not.toContain("Вы:");
    expect(incoming.querySelector("app-chat-receipt")).toBeNull();
  });
});
