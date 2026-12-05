/** @format */

import { ComponentFixture, TestBed } from "@angular/core/testing";

import { SetPasswordComponent } from "./set-password.component";
import { ReactiveFormsModule } from "@angular/forms";
import { AuthRepository } from "@infrastructure/repository/auth/auth.repository";
import { of } from "rxjs";
import { provideNgxMask } from "ngx-mask";
import { Router, provideRouter, convertToParamMap, ActivatedRoute } from "@angular/router";
import { AuthRepositoryPort } from "@domain/auth/ports/auth.repository.port";
import { AuthUIInfoService } from "@api/auth/facades/ui/auth-ui-info.service";

describe("SetPasswordComponent", () => {
  let component: SetPasswordComponent;
  let fixture: ComponentFixture<SetPasswordComponent>;
  const token = "organizer-invitation-token-0123456789";
  const query = { organizer_invitation: token, token: "password-reset-token" };
  let route: { query: Record<string, string>; parentPath: string };

  beforeEach(async () => {
    route = { query, parentPath: "organizer-password-reset" };
    const authSpy = { setPassword: vi.fn().mockReturnValue(of({})) };
    const authPortSpy = {
      login: of({} as any),
      logout: of(undefined),
      fetchProfile: of({} as any),
      fetchUserRoles: of([]),
      fetchChangeableRoles: of([]),
      fetchLeaderProjects: of({} as any),
      resetPassword: of(undefined),
      setPassword: vi.fn(() => of(undefined)),
    };

    await TestBed.configureTestingModule({
      imports: [ReactiveFormsModule, SetPasswordComponent],
      providers: [
        { provide: AuthRepository, useValue: authSpy },
        { provide: AuthRepositoryPort, useValue: authPortSpy },
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            get snapshot() {
              return { queryParamMap: convertToParamMap(route.query) };
            },
            parent: {
              get snapshot() {
                return { routeConfig: { path: route.parentPath } };
              },
            },
            queryParams: of(query),
          },
        },
        provideNgxMask(),
      ],
    }).compileComponents();
  });

  beforeEach(() => {
    fixture = TestBed.createComponent(SetPasswordComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it("should create", () => {
    expect(component).toBeTruthy();
  });

  it("после смены пароля возвращает к приглашению без токена сброса пароля", () => {
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, "navigate").mockResolvedValue(true);
    const auth = TestBed.inject(AuthRepositoryPort);
    const password = "Da7!mQ3vPex4";
    fixture.debugElement.injector.get(AuthUIInfoService).passwordForm.setValue({
      password,
      passwordRepeated: password,
    });
    component.onSubmit();
    expect(auth.setPassword).toHaveBeenCalledWith(password, "password-reset-token");
    expect(navigate).toHaveBeenCalledWith([`/organizer-invitation/${token}`], {
      queryParams: { mode: "login" },
      replaceUrl: true,
    });
  });

  it("обычный сброс пароля сохраняет переход на стандартный вход", () => {
    route.parentPath = "";
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, "navigateByUrl").mockResolvedValue(true);
    const password = "Da7!mQ3vPex4";
    fixture.debugElement.injector.get(AuthUIInfoService).passwordForm.setValue({
      password,
      passwordRepeated: password,
    });
    component.onSubmit();
    expect(navigate).toHaveBeenCalledWith("/auth/login");
  });

  it("uses independent accessible new-password controls for both fields", () => {
    const inputs = fixture.nativeElement.querySelectorAll(
      'input[autocomplete="new-password"]',
    ) as NodeListOf<HTMLInputElement>;
    const toggles = fixture.nativeElement.querySelectorAll(
      ".auth__password-toggle",
    ) as NodeListOf<HTMLButtonElement>;

    expect(inputs).toHaveLength(2);
    expect(inputs[0].name).toBe("new-password");
    expect(inputs[1].name).toBe("new-password-confirmation");
    expect(inputs[0].type).toBe("password");
    expect(inputs[1].type).toBe("password");
    expect(toggles).toHaveLength(2);
    expect(toggles[0].type).toBe("button");
    expect(toggles[0].getAttribute("aria-label")).toBe("Показать пароль");
    expect(toggles[1].getAttribute("aria-label")).toBe("Показать повторный пароль");

    toggles[0].click();
    fixture.detectChanges();
    expect(inputs[0].type).toBe("text");
    expect(inputs[1].type).toBe("password");
    expect(toggles[0].getAttribute("aria-pressed")).toBe("true");

    toggles[1].click();
    fixture.detectChanges();
    expect(inputs[0].type).toBe("text");
    expect(inputs[1].type).toBe("text");
    expect(toggles[1].getAttribute("aria-pressed")).toBe("true");
  });
});
