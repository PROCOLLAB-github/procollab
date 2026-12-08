/** @format */
import { TestBed } from "@angular/core/testing";
import { HTTP_INTERCEPTORS, provideHttpClient, withInterceptorsFromDi } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { CamelcaseInterceptor } from "@core/lib/interceptors/camelcase.interceptor";
import { LoggerService } from "@core/lib/services/logger/logger.service";
import { API_URL } from "@core/lib/providers";
import { ProgramLaunchHttpAdapter } from "./program-launch-http.adapter";

describe("Создание и первая публикация программы: HTTP contract", () => {
  let adapter: ProgramLaunchHttpAdapter;
  let http: HttpTestingController;
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        ProgramLaunchHttpAdapter,
        provideHttpClient(withInterceptorsFromDi()),
        provideHttpClientTesting(),
        { provide: API_URL, useValue: "https://local.test" },
        { provide: LoggerService, useValue: { warn: vi.fn() } },
        { provide: HTTP_INTERCEPTORS, useClass: CamelcaseInterceptor, multi: true },
      ],
    });
    adapter = TestBed.inject(ProgramLaunchHttpAdapter);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());
  it("uses the explicit capability, not a global user role", () => {
    adapter.capabilities().subscribe(data => expect(data.canCreateProgram).toBe(false));
    http
      .expectOne("https://local.test/programs/capabilities/")
      .flush({ can_create_program: false });
  });
  it("preserves the idempotency key and does not submit invented dates or permissions", () => {
    const key = "12345678-1234-4234-8234-123456789012";
    adapter.create({ name: "Хакатон", format: "hackathon", idempotencyKey: key }).subscribe();
    const request = http.expectOne("https://local.test/programs/drafts/");
    expect(request.request.method).toBe("POST");
    expect(request.request.body).toEqual({
      name: "Хакатон",
      format: "hackathon",
      idempotency_key: key,
    });
    request.flush({ id: 7, draft: true, datetime_started: null });
  });
  it("keeps organizer scope and pagination separate from participation filtering", () => {
    adapter.managed({ search: "Город", limit: 10, offset: 20 }).subscribe();
    const request = http.expectOne(r => r.url === "https://local.test/programs/managed-launch/");
    expect(request.request.params.get("offset")).toBe("20");
    expect(request.request.params.get("search")).toBe("Город");
    expect(request.request.params.has("participating")).toBe(false);
    request.flush({ count: 0, results: [], next: null, previous: null });
  });
  it("publishes the program atomically through the launch endpoint with the server revision", () => {
    const revision = "b".repeat(64);
    adapter.publish(7, revision).subscribe();
    const request = http.expectOne("https://local.test/programs/7/management/publish/");
    expect(request.request.method).toBe("POST");
    expect(request.request.body).toEqual({ revision });
    request.flush({ program: { id: 7, draft: false } });
  });
  it("preview is read-only and never calls enrollment or view endpoints", () => {
    adapter.preview(7).subscribe(data => expect(data.preview).toBe(true));
    const request = http.expectOne("https://local.test/programs/7/management/preview/");
    expect(request.request.method).toBe("GET");
    request.flush({ id: 7, preview: true });
  });

  it("writes external registration using the basic settings revision", () => {
    adapter
      .updateSettings(7, "basic", {
        registrationLink: "https://events.test/register",
        expectedUpdatedAt: "saved-version",
      })
      .subscribe();
    const request = http.expectOne("https://local.test/programs/7/management/settings/basic/");
    expect(request.request.method).toBe("PATCH");
    expect(request.request.body).toEqual({
      registration_link: "https://events.test/register",
      expected_updated_at: "saved-version",
    });
    request.flush({ id: 7, draft: true });
  });
  it("читает и изменяет дополнительные поля только в настройках выбранной программы", () => {
    const url = "https://local.test/programs/7/management/settings/project-fields/";
    const body = {
      label: "Категория",
      fieldType: "radio" as const,
      isRequired: true,
      helpText: "",
      options: ["Наука", "Технологии"],
    };
    const field = {
      id: 42,
      name: "category",
      label: body.label,
      field_type: "radio",
      is_required: true,
      help_text: "",
      options: body.options,
      answers_count: 2,
    };

    adapter
      .projectFields(7)
      .subscribe(({ fields }) =>
        expect(fields).toEqual([{ ...body, id: 42, name: "category", answersCount: 2 }]),
      );
    http.expectOne({ url, method: "GET" }).flush({ fields: [field] });
    adapter.createProjectField(7, body).subscribe();
    const create = http.expectOne({ url, method: "POST" });
    expect(create.request.body).toEqual({
      label: "Категория",
      field_type: "radio",
      is_required: true,
      help_text: "",
      options: ["Наука", "Технологии"],
    });
    create.flush({ fields: [field] });
    adapter.updateProjectField(7, 42, { isRequired: false }).subscribe();
    const update = http.expectOne({ url: url + "42/", method: "PATCH" });
    expect(update.request.body).toEqual({ is_required: false });
    update.flush({ fields: [{ ...field, is_required: false }] });
    adapter.deleteProjectField(7, 42).subscribe(result => expect(result).toEqual({ fields: [] }));
    http.expectOne({ url: url + "42/", method: "DELETE" }).flush({ fields: [] });
  });

  it("saves legacy case names and returns a program to draft with their saved revisions", () => {
    adapter.updateCases(7, ["Новый кейс"], "case-version").subscribe();
    const cases = http.expectOne("https://local.test/programs/7/management/settings/cases/");
    expect(cases.request.method).toBe("PATCH");
    expect(cases.request.body).toEqual({
      options: ["Новый кейс"],
      expected_updated_at: "case-version",
    });
    cases.flush({ options: ["Новый кейс"], updated_at: "fresh-version" });
    adapter.returnToDraft(7, "fresh-version").subscribe();
    const change = http.expectOne("https://local.test/programs/7/management/return-to-draft/");
    expect(change.request.method).toBe("POST");
    expect(change.request.body).toEqual({ expected_updated_at: "fresh-version" });
    change.flush({ id: 7, draft: true });
  });
});
