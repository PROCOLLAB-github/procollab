/** @format */
import { TestBed } from "@angular/core/testing";
import { ActivatedRoute, convertToParamMap, provideRouter } from "@angular/router";
import { of } from "rxjs";
import { TokenService } from "@corelib";
import { EvaluationUseCase } from "@api/program/use-cases/evaluation.use-case";
import { ProgramOrganizersUseCase } from "@api/program/use-cases/program-organizers.use-case";
import { LoginUseCase } from "@api/auth/use-cases/login.use-case";
import { ProfileInfoService } from "@api/profile/facades/profile-info.service";
import { AccountSessionStateService } from "@api/auth/facades/account-session-state.service";
import { ExpertInvitationComponent } from "./expert-invitation.component";

const token = "organizer-invitation-token-0123456789";

function setup(accountExists = false) {
  let session: { access: string; refresh: string } | null = null;
  const invitation = {
    id: 1,
    email: "organizer@example.com",
    status: "pending",
    accountExists,
    matchesAccount: false,
    program: { id: 7, name: "Программа", draft: true },
  };
  const api = {
    invitation: vi.fn(() => of(invitation)),
    accept: vi.fn(() => of({ programId: 7, accepted: true, draft: true })),
    register: vi.fn(() => of({ access: "access", refresh: "refresh", programId: 7, draft: true })),
    resetPassword: vi.fn(() => of(undefined)),
  };
  const expertApi = { invitation: vi.fn(), accept: vi.fn(), register: vi.fn() };
  const accountSession = { clear: vi.fn() };
  const login = {
    execute: vi.fn(() =>
      of({ ok: true, value: { tokens: { access: "access", refresh: "refresh" } } }),
    ),
  };
  TestBed.configureTestingModule({
    imports: [ExpertInvitationComponent],
    providers: [
      provideRouter([]),
      {
        provide: ActivatedRoute,
        useValue: {
          paramMap: of(convertToParamMap({ token })),
          snapshot: { data: { invitationRole: "organizer" }, queryParamMap: convertToParamMap({}) },
        },
      },
      { provide: ProgramOrganizersUseCase, useValue: api },
      { provide: EvaluationUseCase, useValue: expertApi },
      {
        provide: TokenService,
        useValue: {
          getTokens: () => session,
          memTokens: (tokens: typeof session) => (session = tokens),
        },
      },
      { provide: AccountSessionStateService, useValue: accountSession },
      { provide: LoginUseCase, useValue: login },
      {
        provide: ProfileInfoService,
        useValue: { invalidateProfile: vi.fn(), ensureProfileLoaded: vi.fn() },
      },
    ],
  });
  const fixture = TestBed.createComponent(ExpertInvitationComponent);
  fixture.detectChanges();
  return {
    fixture,
    component: fixture.componentInstance,
    api,
    expertApi,
    invitation,
    login,
    accountSession,
  };
}
describe("Приглашение организатора", () => {
  it("загружает отдельное приглашение и не принимает его при открытии ссылки", () => {
    const { fixture, api, expertApi } = setup();
    expect(fixture.nativeElement.textContent).toContain("Приглашение организатора");
    expect(fixture.nativeElement.querySelector("h1")?.textContent).toBe("Программа");
    expect(fixture.nativeElement.querySelector("h2")?.textContent).toBe(
      "Присоединиться к программе",
    );
    expect(fixture.nativeElement.textContent).toContain(
      "Приглашение отправлено на organizer@example.com.",
    );
    expect(fixture.nativeElement.textContent).toContain("Создать аккаунт");
    expect(fixture.nativeElement.textContent).toContain("У меня уже есть аккаунт");
    expect(fixture.nativeElement.textContent).not.toContain("Приглашение эксперта");
    expect(api.invitation).toHaveBeenCalledOnce();
    expect(api.accept).not.toHaveBeenCalled();
    expect(expertApi.invitation).not.toHaveBeenCalled();
  });
  it("требует дату рождения и направляет регистрацию в API организаторов", () => {
    const { component, api, expertApi } = setup();
    component.registration.patchValue({
      firstName: "Анна",
      lastName: "Волкова",
      password: "SafeOrganizer234!",
      repeatPassword: "SafeOrganizer234!",
      acceptAge: true,
      acceptPolicy: true,
    });
    component.register();
    expect(api.register).not.toHaveBeenCalled();
    component.organizerBirthday.setValue("1990-01-01");
    component.register();
    expect(api.register).toHaveBeenCalledWith(
      token,
      expect.objectContaining({ birthday: "1990-01-01", firstName: "Анна" }),
    );
    expect(expertApi.register).not.toHaveBeenCalled();
    expect(component.mode()).toBe("joined");
  });
  it("входит в существующий аккаунт и принимает черновик только после подтверждения", () => {
    const { fixture, component, api, invitation, login, accountSession } = setup(true);
    expect(fixture.nativeElement.textContent).toContain("Войти и принять приглашение");
    component.changeMode("login");
    component.password.setValue("old-password");
    api.invitation.mockReturnValueOnce(of({ ...invitation, matchesAccount: true }));
    component.signIn();
    expect(login.execute).toHaveBeenCalledWith({
      email: "organizer@example.com",
      password: "old-password",
    });
    expect(api.accept).not.toHaveBeenCalled();
    expect(accountSession.clear).toHaveBeenCalledOnce();
    fixture.detectChanges();
    const accept = Array.from(
      fixture.nativeElement.querySelectorAll("button") as NodeListOf<HTMLButtonElement>,
    ).find(button => button.textContent?.trim() === "Принять приглашение")!;
    accept.click();
    fixture.detectChanges();
    expect(api.accept).toHaveBeenCalledWith(token);
    const links = Array.from(
      fixture.nativeElement.querySelectorAll(
        ".expert-invitation__card a",
      ) as NodeListOf<HTMLAnchorElement>,
      link => link.getAttribute("href"),
    );
    expect(links).toEqual([
      "/office/program/7/management/settings?tab=organizers",
      "/office/program/7/preview",
    ]);
  });
  it("отправляет восстановление пароля с токеном приглашения организатора", () => {
    const { component, api } = setup(true);
    component.changeMode("reset");
    component.resetPassword();
    expect(api.resetPassword).toHaveBeenCalledWith(token, "organizer@example.com");
    expect(component.mode()).toBe("sent");
  });
});
