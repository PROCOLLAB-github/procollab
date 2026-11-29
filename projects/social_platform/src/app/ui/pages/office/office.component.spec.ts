/** @format */

import { ComponentFixture, TestBed } from "@angular/core/testing";
import { HttpClientTestingModule } from "@angular/common/http/testing";
import { provideRouter } from "@angular/router";
import { signal } from "@angular/core";
import { of } from "rxjs";
import { OfficeComponent } from "./office.component";
import { AuthRepositoryPort } from "@domain/auth/ports/auth.repository.port";
import { OfficeInfoService } from "@api/office/facades/office-info.service";
import { OfficeUIInfoService } from "@api/office/facades/ui/office-ui-info.service";
import { AuthUIInfoService } from "@api/auth/facades/ui/auth-ui-info.service";
import { AuthRegisterService } from "@api/auth/facades/auth-register.service";
import { ChatSoundService } from "@api/chat/facades/chat-sound.service";
import { ChatUnreadStateService } from "@api/chat/chat-unread-state.service";
import { ProgramShellInfoService } from "@api/program/facades/program-shell-info.service";
import { ProfileInfoService } from "@api/profile/facades/profile-info.service";
import { NotificationService } from "@ui/services/notification/notification.service";
import { SolutionInvitationInboxService } from "@api/solution/facades/solution-invitation-inbox.service";

describe("OfficeComponent", () => {
  let component: OfficeComponent;
  let fixture: ComponentFixture<OfficeComponent>;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        {
          provide: NotificationService,
          useValue: {
            start: vi.fn(),
            stop: vi.fn(),
            hasNotifications: of(0),
            notifications: of([]),
            failed: signal(false),
          },
        },
      ],
    });
    const authPortSpy = {
      login: of({} as any),
      logout: of(undefined),
      fetchProfile: of({} as any),
      fetchUserRoles: of([]),
      fetchChangeableRoles: of([]),
      fetchLeaderProjects: of({} as any),
    };

    const officeInfoServiceSpy = {
      initializationOffice: vi.fn(),
      destroy: vi.fn(),
      onAcknowledgeVerificationNotice: vi.fn(),
      onRejectInvite: vi.fn(),
      onAcceptInvite: vi.fn(),
      onLogout: vi.fn(),
      invites: signal([]),
      verificationNoticeError: signal(false),
      waitVerificationModal: signal(false),
    };

    const officeUIInfoServiceSpy = {
      verificationAcknowledgementPending: signal(false),
      inviteErrorModal: signal(false),
      navItems: signal([]),
    };

    const authUIInfoServiceSpy = {};

    const authRegisterServiceSpy = {
      downloadPolicy: vi.fn(),
    };

    const chatUnreadStateSpy = {
      hasUnreads: signal(false),
      ensureLoaded: vi.fn(),
      markRead: vi.fn(),
    };

    const programShellInfoServiceSpy = {
      actualPrograms: signal([]),
      ensureProgramsLoaded: vi
        .fn()
        .mockReturnValue(of({ ok: true, value: { results: [], count: 0 } })),
      invalidatePrograms: vi.fn(),
    };

    const profileInfoServiceSpy = {
      profile: signal(null),
    };

    await TestBed.configureTestingModule({
      imports: [HttpClientTestingModule, OfficeComponent],
      providers: [{ provide: AuthRepositoryPort, useValue: authPortSpy }, provideRouter([])],
    })
      .overrideComponent(OfficeComponent, {
        remove: {
          providers: [
            OfficeInfoService,
            OfficeUIInfoService,
            AuthUIInfoService,
            AuthRegisterService,
            SolutionInvitationInboxService,
          ],
        },
        add: {
          providers: [
            {
              provide: SolutionInvitationInboxService,
              useValue: {
                bindUser: vi.fn(),
                count: signal(0),
                loading: signal(false),
                error: signal(""),
                items: signal([]),
                pendingId: signal(null),
              },
            },
            { provide: OfficeInfoService, useValue: officeInfoServiceSpy },
            { provide: OfficeUIInfoService, useValue: officeUIInfoServiceSpy },
            { provide: AuthUIInfoService, useValue: authUIInfoServiceSpy },
            { provide: AuthRegisterService, useValue: authRegisterServiceSpy },
            { provide: ChatSoundService, useValue: {} },
            { provide: ChatUnreadStateService, useValue: chatUnreadStateSpy },
            { provide: ProgramShellInfoService, useValue: programShellInfoServiceSpy },
            { provide: ProfileInfoService, useValue: profileInfoServiceSpy },
          ],
        },
      })
      .compileComponents();
  });

  beforeEach(() => {
    fixture = TestBed.createComponent(OfficeComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it("should create", () => {
    expect(component).toBeTruthy();
  });

  it("подтверждает уведомление о верификации через backend", () => {
    const officeInfoService = fixture.debugElement.injector.get(OfficeInfoService);

    component.onAcceptWaitVerification();

    expect(officeInfoService.onAcknowledgeVerificationNotice).toHaveBeenCalledOnce();
  });

  it("не содержит дублирующее приветствие программы", () => {
    expect(fixture.nativeElement.textContent).not.toContain("Привет! Рады знакомству");
  });

  it("размещает оценивание после программ только при наличии доступа", () => {
    const navigation = fixture.debugElement.injector.get(OfficeUIInfoService).navItems;
    const profile = fixture.debugElement.injector.get(ProfileInfoService).profile as any;
    navigation.set([
      { name: "новости", icon: "feed", link: "feed" },
      { name: "программы", icon: "program", link: "program/all" },
      { name: "вакансии", icon: "search-sidebar", link: "vacancies" },
    ]);
    profile.set({ id: 28, relations: { hasEvaluationAccess: true } });

    expect(component["navItems"]().map(item => item.link)).toEqual([
      "feed",
      "program/all",
      "evaluation",
      "vacancies",
    ]);

    profile.set({ id: 28, relations: { hasEvaluationAccess: false } });
    expect(component["navItems"]().map(item => item.link)).toEqual([
      "feed",
      "program/all",
      "vacancies",
    ]);
  });

  it("не показывает оценивание первым, пока меню еще загружается", () => {
    const profile = fixture.debugElement.injector.get(ProfileInfoService).profile as any;
    profile.set({ id: 28, relations: { hasEvaluationAccess: true } });

    expect(component["navItems"]()).toEqual([]);
  });
});
