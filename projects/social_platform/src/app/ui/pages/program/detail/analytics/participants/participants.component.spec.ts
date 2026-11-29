/** @format */

import { HTTP_INTERCEPTORS, provideHttpClient, withInterceptorsFromDi } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { AppRoutes } from "@api/paths/app-routes";
import { ProgramDetailMainUIInfoService } from "@api/program/facades/detail/ui/program-detail-main-ui-info.service";
import { API_URL, CamelcaseInterceptor } from "@corelib";
import { Program } from "@domain/program/program.model";
import { ProgramManagementParticipantsComponent } from "./participants.component";

describe("Список участников программы", () => {
  const listUrl = "/api/programs/12/management/participants/";
  const answersUrl = `${listUrl}51/answers/`;
  const participant = {
    id: 51,
    user_id: null,
    full_name: "Мария Котова",
    email: null,
    registered_at: "2026-10-02T10:15:00Z",
  };
  let http: HttpTestingController;
  let program: ProgramDetailMainUIInfoService["program"];
  let harness: RouterTestingHarness;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptorsFromDi()),
        provideHttpClientTesting(),
        { provide: API_URL, useValue: "/api" },
        { provide: HTTP_INTERCEPTORS, useClass: CamelcaseInterceptor, multi: true },
        ProgramDetailMainUIInfoService,
        provideRouter([
          {
            path: "office/program/:programId",
            children: [
              { path: "analytics/participants", component: ProgramManagementParticipantsComponent },
            ],
          },
        ]),
      ],
    });
    http = TestBed.inject(HttpTestingController);
    program = TestBed.inject(ProgramDetailMainUIInfoService).program;
    harness = await RouterTestingHarness.create();
  });

  afterEach(() => http.verify());

  const open = (programId = 12) =>
    harness.navigateByUrl(
      AppRoutes.program.analyticsParticipants(programId),
      ProgramManagementParticipantsComponent,
    );

  function button(label: string): HTMLButtonElement {
    const buttons = Array.from(harness.routeNativeElement!.querySelectorAll("button"));
    return buttons.find(item => item.textContent?.trim() === label)!;
  }

  function expectPage(offset: number, search: string | null = null) {
    const request = http.expectOne(req => req.method === "GET" && req.url === listUrl);
    expect(request.request.params.get("limit")).toBe("25");
    expect(request.request.params.get("offset")).toBe(String(offset));
    expect(request.request.params.get("search")).toBe(search);
    return request;
  }

  it("запрашивает страницы с фиксированным offset и сбрасывает его при поиске", async () => {
    program.set({ ...Program.default(), id: 12, isUserManager: true });
    await open();
    expectPage(0).flush({ count: 26, next: "/ignore/", previous: null, results: [participant] });
    harness.detectChanges();
    expect(harness.routeNativeElement!.textContent).toContain("Мария Котова");
    expect(harness.routeNativeElement!.textContent).toContain("Почта не указана");
    expect(harness.routeNativeElement!.querySelector("a")?.getAttribute("href")).toBe(
      AppRoutes.program.analytics(12),
    );

    button("Далее").click();
    harness.detectChanges();
    expectPage(25).flush({ count: 26, next: null, previous: "/ignore/", results: [participant] });
    harness.detectChanges();
    expect(harness.routeNativeElement!.textContent).toContain("26–26 из 26");

    const input = harness.routeNativeElement!.querySelector("input")!;
    input.value = "  Котова +@  ";
    input.dispatchEvent(new Event("input"));
    harness.detectChanges();
    http.expectNone(req => req.url === listUrl);
    const form = harness.routeNativeElement!.querySelector("form")!;
    form.dispatchEvent(new Event("submit", { cancelable: true }));
    harness.detectChanges();
    expectPage(0, "Котова +@").flush({ count: 0, next: null, previous: null, results: [] });
    harness.detectChanges();
    expect(harness.routeNativeElement!.textContent).toContain("участники не найдены");

    button("Сбросить").click();
    harness.detectChanges();
    expectPage(0).flush({ count: 0, next: null, previous: null, results: [] });
    harness.detectChanges();
    expect(harness.routeNativeElement!.textContent).toContain("нет зарегистрированных участников");
  });

  it("загружает анкету по ID регистрации при раскрытии и показывает ответы как текст", async () => {
    program.set({ ...Program.default(), id: 12, isUserManager: true });
    await open();
    expectPage(0).flush({ count: 1, next: null, previous: null, results: [participant] });
    harness.detectChanges();
    http.expectNone(answersUrl);

    button("Ответы анкеты").click();
    harness.detectChanges();
    const answerText = "<strong>Первая строка</strong>\nВторая строка";
    http.expectOne({ method: "GET", url: answersUrl }).flush({
      ...participant,
      answers: [
        { key: "legacy_key", label: null, text: answerText },
        { key: null, label: null, text: "Без вопроса" },
      ],
    });
    harness.detectChanges();
    const answers = harness.routeNativeElement!.querySelector("dl")!;
    expect(Array.from(answers.querySelectorAll("dt"), node => node.textContent?.trim())).toEqual([
      "legacy_key",
      "Ответ анкеты",
    ]);
    expect(answers.querySelector("dd")?.textContent).toBe(answerText);
    expect(answers.querySelector("dd strong")).toBeNull();
  });

  it("не запрашивает данные без роли и отменяет открытую анкету при смене программы", async () => {
    program.set({ ...Program.default(), id: 12 });
    await open();
    http.expectNone(req => req.url.startsWith(listUrl));
    expect(harness.routeNativeElement!.textContent).toContain("только организаторам программы");

    program.update(value => ({ ...value!, isUserManager: true }));
    harness.detectChanges();
    expectPage(0).flush({ count: 1, next: null, previous: null, results: [participant] });
    harness.detectChanges();
    button("Ответы анкеты").click();
    harness.detectChanges();
    const request = http.expectOne(answersUrl);

    await open(13);
    expect(request.cancelled).toBe(true);
    http.expectNone(req => req.url.includes("/management/participants/"));
    expect(harness.routeNativeElement!.textContent).not.toContain("Мария Котова");

    program.set({ ...Program.default(), id: 13, isUserManager: true });
    harness.detectChanges();
    http
      .expectOne(req => req.url === "/api/programs/13/management/participants/")
      .flush({ count: 0, next: null, previous: null, results: [] });
    http.expectNone(req => req.url.endsWith("/answers/"));
  });
});
