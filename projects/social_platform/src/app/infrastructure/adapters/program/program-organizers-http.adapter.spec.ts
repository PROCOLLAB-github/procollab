/** @format */
import { TestBed } from "@angular/core/testing";
import { HTTP_INTERCEPTORS, provideHttpClient, withInterceptorsFromDi } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { CamelcaseInterceptor } from "@core/lib/interceptors/camelcase.interceptor";
import { API_URL } from "@core/lib/providers";
import { ProgramOrganizersHttpAdapter } from "./program-organizers-http.adapter";

describe("HTTP-контракт организаторов программы", () => {
  const base = "https://local.test";
  const token = "organizer-invitation-token-0123456789";
  let adapter: ProgramOrganizersHttpAdapter;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptorsFromDi()),
        provideHttpClientTesting(),
        { provide: API_URL, useValue: base },
        { provide: HTTP_INTERCEPTORS, useClass: CamelcaseInterceptor, multi: true },
      ],
    });
    adapter = TestBed.inject(ProgramOrganizersHttpAdapter);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it("получает состав и отправляет все изменения с ревизией состава", () => {
    const root = `${base}/programs/8/management`;
    const check = (path: string, payload: object) => {
      const request = http.expectOne({ method: "POST", url: root + path });
      expect(request.request.body).toEqual(payload);
      return request;
    };
    adapter.list(8).subscribe();
    http.expectOne({ method: "GET", url: root + "/organizers/" }).flush({ organizers: [] });
    adapter.invite(8, "new@example.test", "r1").subscribe();
    check("/organizers/", { email: "new@example.test", revision: "r1" }).flush({});
    adapter.invitationAction(8, 3, "resend", "r2").subscribe();
    check("/organizer-invitations/3/resend/", { revision: "r2" }).flush({});
    adapter.invitationAction(8, 3, "revoke", "r3").subscribe();
    check("/organizer-invitations/3/revoke/", { revision: "r3" }).flush({});
    const removed = vi.fn();
    adapter.remove(8, 5, "r4").subscribe(removed);
    check("/organizers/5/remove/", { revision: "r4" }).flush({
      access_removed: true,
      program_id: 8,
    });
    expect(removed).toHaveBeenCalledWith({ accessRemoved: true, programId: 8 });
  });

  it("использует гостевые маршруты, дату рождения и контекст восстановления", () => {
    const path = `${base}/programs/organizer-invitations/${token}/`;
    adapter.invitation(token).subscribe();
    http
      .expectOne({ method: "GET", url: path })
      .flush({ account_exists: false, program: { id: 8, draft: true } });
    adapter.accept(token).subscribe();
    const accept = http.expectOne({ method: "POST", url: path + "accept/" });
    expect(accept.request.body).toEqual({});
    accept.flush({ accepted: true, program_id: 8, draft: true });

    adapter
      .register(token, {
        firstName: "Анна",
        lastName: "Волкова",
        birthday: "1990-01-02",
        password: "ExamplePassword123!",
        repeatPassword: "ExamplePassword123!",
        acceptAge: true,
        acceptPolicy: true,
      })
      .subscribe();
    const register = http.expectOne({ method: "POST", url: path + "register/" });
    expect(register.request.body).toEqual({
      first_name: "Анна",
      last_name: "Волкова",
      birthday: "1990-01-02",
      password: "ExamplePassword123!",
      repeat_password: "ExamplePassword123!",
      accept_age: true,
      accept_policy: true,
    });
    register.flush({ program_id: 8, draft: true });

    adapter.resetPassword(token, "new@example.test").subscribe();
    const reset = http.expectOne({ method: "POST", url: base + "/auth/reset_password/" });
    expect(reset.request.body).toEqual({
      email: "new@example.test",
      organizer_invitation_token: token,
    });
    reset.flush(null);
  });
});
