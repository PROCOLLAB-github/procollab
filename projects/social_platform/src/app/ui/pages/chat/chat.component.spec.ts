/** @format */

import { ComponentFixture, TestBed } from "@angular/core/testing";
import { ChatComponent } from "./chat.component";
import { provideRouter } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { signal } from "@angular/core";
import { ChatInfoService } from "@api/chat/facades/chat-info.service";
import { ChatUIInfoService } from "@api/chat/facades/ui/chat-ui-info.service";
import { CHAT_ROUTES } from "@ui/routes/chat/chat.routes";
import { ChatListItem } from "@domain/chat/chat-item.model";

describe("ChatComponent", () => {
  let component: ChatComponent;
  let fixture: ComponentFixture<ChatComponent>;
  const select = vi.fn();
  const chats = signal<ChatListItem[]>([]);
  const currentUserId = signal<number | undefined>(1);

  beforeEach(async () => {
    chats.set([]);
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
