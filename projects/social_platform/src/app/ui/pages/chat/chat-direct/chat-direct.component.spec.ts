/** @format */

import { ComponentFixture, TestBed } from "@angular/core/testing";
import { ChatDirectComponent } from "./chat-direct.component";
import { provideRouter } from "@angular/router";
import { signal } from "@angular/core";
import { of } from "rxjs";
import { HttpClientTestingModule } from "@angular/common/http/testing";
import { ChatDraftService } from "@api/chat/facades/chat-draft.service";
import { DirectDialogService } from "@api/chat/facades/direct-dialog.service";
import { DirectDialogState } from "@api/chat/facades/ui/direct-dialog-state.service";
import { User } from "@domain/auth/user.model";
import { AuthRepositoryPort } from "@domain/auth/ports/auth.repository.port";
import { ChatItem } from "@domain/chat/chat-item.model";
import { API_URL } from "@corelib";
import { ProjectSubscriptionRepositoryPort } from "@domain/project/ports/project-subscription.repository.port";
import { provideNgxMask } from "ngx-mask";

describe("ChatDirectComponent", () => {
  let component: ChatDirectComponent;
  let fixture: ComponentFixture<ChatDirectComponent>;
  const currentUserId = signal<number | undefined>(undefined);
  const chat = signal<ChatItem | undefined>(undefined);
  const firstText = signal("");
  const secondText = signal("");
  const flush = vi.fn();
  const update = vi.fn();
  const openDraft = vi.fn((_kind: string, chatId: string) => ({
    text: chatId === "1_2" ? firstText : secondText,
    state: () => ({ status: "ready" }),
    flush,
    update,
  }));

  beforeEach(async () => {
    chat.set(undefined);
    currentUserId.set(undefined);
    firstText.set("");
    secondText.set("");
    openDraft.mockClear();
    flush.mockClear();
    update.mockClear();
    const chatDirectInfoServiceSpy = {
      currentUserId,
      scrollRequest: signal(null),
      locatedMessage: signal(null),
      blockPending: signal(false),
      fetching: signal(false),
      chat,
      pending: signal([]),
      connected: signal(true),
      hasOlder: signal(false),
      hasNewer: signal(false),
      historyError: signal(false),
      typing: signal(false),
      canSend: signal(true),
      messages: signal([]),
      initializationChatDirect: vi.fn(),
      destroy: vi.fn(),
      onSubmitMessage: vi.fn(),
      onEditMessage: vi.fn(),
      onDeleteMessage: vi.fn(),
      onFetchMessages: vi.fn(),
      onType: vi.fn(),
      onReadMessage: vi.fn(),
    };

    const chatDirectUIInfoServiceSpy = {
      currentUserId: signal(undefined),
      fetching: signal(false),
    };

    await TestBed.configureTestingModule({
      imports: [HttpClientTestingModule, ChatDirectComponent],
      providers: [
        provideRouter([]),
        provideNgxMask(),
        { provide: ChatDraftService, useValue: { open: openDraft } },
        {
          provide: AuthRepositoryPort,
          useValue: {
            fetchProfile: of({}),
            fetchUserRoles: of([]),
            fetchChangeableRoles: of([]),
            fetchLeaderProjects: of({}),
          },
        },
        { provide: API_URL, useValue: "" },
        {
          provide: ProjectSubscriptionRepositoryPort,
          useValue: { getSubscriptions: of({ results: [], count: 0 }) },
        },
      ],
    })
      .overrideComponent(ChatDirectComponent, {
        remove: {
          providers: [DirectDialogService, DirectDialogState],
        },
        add: {
          providers: [
            { provide: DirectDialogService, useValue: chatDirectInfoServiceSpy },
            { provide: DirectDialogState, useValue: chatDirectUIInfoServiceSpy },
          ],
        },
      })
      .compileComponents();
  });

  beforeEach(() => {
    fixture = TestBed.createComponent(ChatDirectComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it("should create", () => {
    expect(component).toBeTruthy();
  });

  it("switches stored drafts with the dialog and ignores subsequent text from the prior dialog", async () => {
    const open = (id: string) =>
      chat.set({ id, name: "Собеседник", imageAddress: "", opponent: { id: 2 } as User });
    currentUserId.set(1);
    firstText.set("Первый черновик");
    secondText.set("Второй черновик");
    open("1_2");
    const textarea = () => fixture.nativeElement.querySelector("textarea") as HTMLTextAreaElement;
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(textarea()?.value).toBe("Первый черновик");
    });
    open("1_3");
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(textarea()?.value).toBe("Второй черновик");
    });
    expect(openDraft.mock.calls).toEqual([
      ["directs", "1_2", 1],
      ["directs", "1_3", 1],
    ]);
    expect(flush).toHaveBeenCalledTimes(1);

    firstText.set("Чужой для этого диалога текст");
    fixture.detectChanges();
    expect(textarea().value).toBe("Второй черновик");

    textarea().value = "Новое сообщение";
    textarea().dispatchEvent(new Event("input"));
    expect(update).toHaveBeenCalledExactlyOnceWith("Новое сообщение", true);
  });
});
