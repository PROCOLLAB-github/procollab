/** @format */

import { ComponentFixture, TestBed } from "@angular/core/testing";
import { ChatDirectComponent } from "./chat-direct.component";
import { provideRouter } from "@angular/router";
import { signal } from "@angular/core";
import { of } from "rxjs";
import { HttpClientTestingModule } from "@angular/common/http/testing";
import { DirectDialogService } from "@api/chat/facades/direct-dialog.service";
import { DirectDialogState } from "@api/chat/facades/ui/direct-dialog-state.service";
import { AuthRepositoryPort } from "@domain/auth/ports/auth.repository.port";
import { API_URL } from "@corelib";
import { ProjectSubscriptionRepositoryPort } from "@domain/project/ports/project-subscription.repository.port";
import { provideNgxMask } from "ngx-mask";

describe("ChatDirectComponent", () => {
  let component: ChatDirectComponent;
  let fixture: ComponentFixture<ChatDirectComponent>;

  beforeEach(async () => {
    const chatDirectInfoServiceSpy = {
      currentUserId: signal(undefined),
      scrollRequest: signal(null),
      fetching: signal(false),
      chat: signal(undefined),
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
});
