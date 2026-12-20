/** @format */
import { TestBed } from "@angular/core/testing";
import { HTTP_INTERCEPTORS, provideHttpClient, withInterceptorsFromDi } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { CamelcaseInterceptor } from "@core/lib/interceptors/camelcase.interceptor";
import { LoggerService } from "@core/lib/services/logger/logger.service";
import { API_URL } from "@core/lib/providers";
import { ProgramRegistrationHttpAdapter } from "./program-registration-http.adapter";
describe("Контракт регистрации программы", () => {
  let adapter: ProgramRegistrationHttpAdapter, http: HttpTestingController;
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        ProgramRegistrationHttpAdapter,
        provideHttpClient(withInterceptorsFromDi()),
        provideHttpClientTesting(),
        { provide: API_URL, useValue: "https://local.test" },
        { provide: LoggerService, useValue: { warn: vi.fn() } },
        { provide: HTTP_INTERCEPTORS, useClass: CamelcaseInterceptor, multi: true },
      ],
    });
    adapter = TestBed.inject(ProgramRegistrationHttpAdapter);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());
  it("не меняет динамические идентификаторы ответов при snake/camel преобразовании", () => {
    const key = "f0123456789abcdef0123456789abcdef";
    adapter
      .submit(4, { version: 7, firstName: "Анна", answers: { [key]: "Вуз" } }, true)
      .subscribe();
    const request = http.expectOne("https://local.test/programs/4/registration/signup/");
    expect(request.request.body).toEqual({
      version: 7,
      first_name: "Анна",
      answers: { [key]: "Вуз" },
    });
    request.flush({ receipt: "opaque", email_pending: true });
  });
  it("публикует явную ревизию и не использует endpoint проекта", () => {
    adapter
      .save(4, 2, { mode: "native", fields: [] }, true)
      .subscribe(result => expect(result.publishedVersion).toBe(3));
    const request = http.expectOne(
      "https://local.test/programs/4/management/registration/publish/",
    );
    expect(request.request.method).toBe("POST");
    expect(request.request.body.revision).toBe(2);
    request.flush({ published_version: 3 });
  });
  it("сохраняет черновик отдельным PUT без подтверждения архивации по умолчанию", () => {
    const draft = { mode: "external" as const, fields: [] };
    adapter.save(4, 2, draft, false).subscribe();
    const request = http.expectOne({
      method: "PUT",
      url: "https://local.test/programs/4/management/registration/",
    });
    expect(request.request.body).toEqual({ revision: 2, draft });
    request.flush({ revision: 3, published_version: 0 });
  });
  it("передаёт явное подтверждение архивации в snake_case", () => {
    const draft = { mode: "native" as const, fields: [] };
    adapter.save(4, 3, draft, true, true).subscribe();
    const request = http.expectOne({
      method: "POST",
      url: "https://local.test/programs/4/management/registration/publish/",
    });
    expect(request.request.body).toEqual({ revision: 3, draft, confirm_archive: true });
    request.flush({ published_version: 3 });
  });
  it("отправляет заявку отдельно от черновика и сохранённой внешней ссылки", () => {
    const body = {
      url: "https://event.test/site",
      comment: "Нужна интеграция с формой.",
      contact: "organizer@example.test",
    };
    adapter.requestConnection(4, body).subscribe(result => {
      expect(result.connection).toEqual({
        id: 8,
        status: "requested",
        websiteUrl: body.url,
        comment: body.comment,
        contact: body.contact,
        createdAt: "2026-12-07T10:00:00Z",
        reviewedAt: null,
      });
      expect(result.externalUrl).toBe("https://event.test/register");
    });
    const request = http.expectOne({
      method: "POST",
      url: "https://local.test/programs/4/management/registration/connection/",
    });
    expect(request.request.body).toEqual(body);
    request.flush({
      external_url: "https://event.test/register",
      connection: {
        id: 8,
        status: "requested",
        website_url: body.url,
        comment: body.comment,
        contact: body.contact,
        created_at: "2026-12-07T10:00:00Z",
        reviewed_at: null,
      },
    });
  });
  it("отправляет ответы вошедшего участника в публичный endpoint формы", () => {
    const answers = { f0123456789abcdef0123456789abcdef: "Ответ" };
    adapter.submit(4, { version: 7, answers }, false).subscribe();
    const request = http.expectOne({
      method: "POST",
      url: "https://local.test/programs/4/registration/",
    });
    expect(request.request.body).toEqual({ version: 7, answers });
    request.flush({ enrolled: true });
  });
  it("передает идентификатор программы при восстановлении пароля", () => {
    adapter.resetPassword(4, "participant@example.test").subscribe();
    const request = http.expectOne({
      method: "POST",
      url: "https://local.test/auth/reset_password/",
    });
    expect(request.request.body).toEqual({
      email: "participant@example.test",
      registration_program_id: 4,
    });
    request.flush({ status: "OK" });
  });
  it("импорт передает бинарный файл без JSON преобразования", () => {
    const file = new File(["Вуз"], "universities.csv");
    adapter.importOptions(4, file).subscribe();
    const request = http.expectOne("https://local.test/programs/4/management/registration/import/");
    expect(request.request.body).toBeInstanceOf(FormData);
    expect(request.request.body.get("file")).toBe(file);
    request.flush({ options: ["Вуз"], duplicates: 0, blanks: 0 });
  });
  it("подтверждает почту POST-запросом, не передает токены входа в URL", () => {
    adapter.tokenAction(4, "confirm", "email-proof").subscribe();
    const request = http.expectOne("https://local.test/programs/4/registration/confirm/");
    expect(request.request.method).toBe("POST");
    expect(request.request.body).toEqual({ token: "email-proof" });
    request.flush({ enrolled: true });
  });
  it("передаёт доказательство браузера только в теле запроса при открытии ссылки", () => {
    adapter
      .tokenAction(4, "confirm", "email-proof", {
        linkOpened: true,
        browserProof: "browser-proof",
      })
      .subscribe(result => expect(result.confirmationRequired).toBe(true));
    const request = http.expectOne("https://local.test/programs/4/registration/confirm/");
    expect(request.request.method).toBe("POST");
    expect(request.request.body).toEqual({
      token: "email-proof",
      link_opened: true,
      browser_proof: "browser-proof",
    });
    request.flush({ confirmation_required: true });
  });
});
