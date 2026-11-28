/** @format */

import { ComponentFixture, TestBed } from "@angular/core/testing";
import { ChatComponent } from "./chat.component";
import { provideRouter } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { signal } from "@angular/core";
import { ChatInfoService } from "@api/chat/facades/chat-info.service";
import { ChatUIInfoService } from "@api/chat/facades/ui/chat-ui-info.service";
import { CHAT_ROUTES } from "@ui/routes/chat/chat.routes";

describe("ChatComponent", () => {
  let component: ChatComponent;
  let fixture: ComponentFixture<ChatComponent>;
  const select = vi.fn();

  beforeEach(async () => {
    const chatInfoServiceSpy = {
      chats: signal([]),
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
});
