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
import { saveAs } from "file-saver";
import { ProgramManagementParticipantsComponent } from "./participants.component";

vi.mock("file-saver", () => ({ saveAs: vi.fn() }));

describe("Список участников программы", () => {
  const listUrl = "/api/programs/12/management/participants/";
  const answersUrl = `${listUrl}51/answers/`;
  const jobsUrl = `${listUrl}export-jobs/`;
  const jobId = "62c51964-64dd-415a-a5a2-3f45ef493bb4";
  const jobUrl = `${jobsUrl}${jobId}/`;
  const downloadUrl = `${jobUrl}download/`;
  const queuedJob = { id: jobId, status: "queued", detail: "" };
  const readyJob = { ...queuedJob, status: "ready" };
  const emptyPage = { count: 0, next: null, previous: null, results: [] };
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
    vi.mocked(saveAs).mockClear();
  });

  afterEach(() => {
    vi.useRealTimers();
    http.verify();
  });

  const open = (programId = 12) =>
    harness.navigateByUrl(
      AppRoutes.program.analyticsParticipants(programId),
      ProgramManagementParticipantsComponent,
    );

  function button(label: string): HTMLButtonElement {
    const buttons = Array.from(harness.routeNativeElement!.querySelectorAll("button"));
    return buttons.find(item => item.textContent?.trim() === label)!;
  }

  function expectPage(offset: number, search: string | null = null, programId = 12) {
    const url = `/api/programs/${programId}/management/participants/`;
    const request = http.expectOne(req => req.method === "GET" && req.url === url);
    expect(request.request.params.get("limit")).toBe("25");
    expect(request.request.params.get("offset")).toBe(String(offset));
    expect(request.request.params.get("search")).toBe(search);
    return request;
  }

  function expectLatestExport(programId = 12) {
    return http.expectOne({
      method: "GET",
      url: `/api/programs/${programId}/management/participants/export-jobs/`,
    });
  }

  function enterSearch(search: string): void {
    const input = harness.routeNativeElement!.querySelector("input")!;
    input.value = search;
    input.dispatchEvent(new Event("input"));
    harness.detectChanges();
  }

  function submitSearch(): void {
    harness
      .routeNativeElement!.querySelector("form")!
      .dispatchEvent(new Event("submit", { cancelable: true }));
    harness.detectChanges();
  }

  it("запрашивает страницы с фиксированным offset и сбрасывает его при поиске", async () => {
    program.set({ ...Program.default(), id: 12, isUserManager: true });
    await open();
    expectLatestExport().flush({ job: null });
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

    enterSearch("  Котова +@  ");
    http.expectNone(req => req.url === listUrl);
    submitSearch();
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
    expectLatestExport().flush({ job: null });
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
    expectLatestExport().flush({ job: null });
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
    expectLatestExport(13).flush({ job: null });
    http
      .expectOne(req => req.url === "/api/programs/13/management/participants/")
      .flush({ count: 0, next: null, previous: null, results: [] });
    http.expectNone(req => req.url.endsWith("/answers/"));
  });

  it("выгружает применённый поиск без пагинации и скачивает новый готовый Excel", async () => {
    program.set({ ...Program.default(), id: 12, isUserManager: true });
    await open();
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    expectLatestExport().flush({ job: null });
    expectPage(0).flush(emptyPage);
    enterSearch("  Котова  ");
    submitSearch();
    expectPage(0, "Котова").flush({ ...emptyPage, count: 26, results: [participant] });
    harness.detectChanges();
    button("Далее").click();
    harness.detectChanges();
    expectPage(25, "Котова").flush({ ...emptyPage, count: 26, results: [participant] });
    enterSearch("Неприменённый поиск");

    button("Выгрузить в Excel").click();
    const create = http.expectOne({ method: "POST", url: jobsUrl });
    expect(create.request.body).toEqual({ query: { search: "Котова" } });
    create.flush(queuedJob, { status: 202, statusText: "Accepted" });
    harness.detectChanges();
    expect(button("Выгрузить в Excel").disabled).toBe(true);
    expect(harness.routeNativeElement!.querySelector("[role=status]")?.textContent).toContain(
      "Готовим Excel с участниками",
    );
    vi.advanceTimersByTime(2999);
    http.expectNone(jobUrl);
    vi.advanceTimersByTime(1);
    http.expectOne({ method: "GET", url: jobUrl }).flush(queuedJob);
    vi.advanceTimersByTime(3000);
    http.expectOne({ method: "GET", url: jobUrl }).flush(readyJob);
    const download = http.expectOne({ method: "GET", url: downloadUrl });
    expect(download.request.responseType).toBe("blob");
    const file = new Blob(["Excel"]);
    download.flush(file);
    harness.detectChanges();
    expect(saveAs).toHaveBeenCalledExactlyOnceWith(file, "program-12-participants.xlsx");
    expect(button("Скачать Excel").disabled).toBe(false);
    vi.advanceTimersByTime(3000);
    http.expectNone(jobUrl);
  });

  it("после открытия страницы оставляет готовый файл доступным для ручного скачивания", async () => {
    program.set({ ...Program.default(), id: 12, isUserManager: true });
    await open();
    expectLatestExport().flush({ job: readyJob });
    expectPage(0).flush(emptyPage);
    harness.detectChanges();
    http.expectNone(downloadUrl);

    button("Скачать Excel").click();
    const file = new Blob(["Excel"]);
    http.expectOne({ method: "GET", url: downloadUrl }).flush(file);
    expect(saveAs).toHaveBeenCalledExactlyOnceWith(file, "program-12-participants.xlsx");
    harness.detectChanges();

    button("Скачать Excel").click();
    http.expectOne(downloadUrl).flush(new Blob(), { status: 410, statusText: "Gone" });
    harness.detectChanges();
    expect(saveAs).toHaveBeenCalledTimes(1);
    expect(button("Скачать Excel")).toBeUndefined();
    expect(harness.routeNativeElement!.textContent).toContain("Срок хранения Excel истёк");
  });

  it("отслеживает уже запущенную выгрузку после 409 и не скачивает её автоматически", async () => {
    program.set({ ...Program.default(), id: 12, isUserManager: true });
    await open();
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    expectLatestExport().flush({ job: null });
    expectPage(0).flush(emptyPage);
    harness.detectChanges();
    button("Выгрузить в Excel").click();
    const create = http.expectOne({ method: "POST", url: jobsUrl });
    expect(create.request.body).toEqual({ query: { search: "" } });
    create.flush(null, { status: 409, statusText: "Conflict" });
    expectLatestExport().flush({ job: queuedJob });
    harness.detectChanges();
    expect(harness.routeNativeElement!.textContent).toContain("выполняется другая выгрузка");

    vi.advanceTimersByTime(3000);
    http.expectOne({ method: "GET", url: jobUrl }).flush(readyJob);
    harness.detectChanges();
    http.expectNone(downloadUrl);
    expect(button("Скачать Excel").disabled).toBe(false);
  });

  it("после смены применённого поиска оставляет новый Excel для ручного скачивания", async () => {
    program.set({ ...Program.default(), id: 12, isUserManager: true });
    await open();
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    expectLatestExport().flush({ job: null });
    expectPage(0).flush(emptyPage);
    harness.detectChanges();
    button("Выгрузить в Excel").click();
    http.expectOne({ method: "POST", url: jobsUrl }).flush(queuedJob);

    enterSearch("Котова");
    submitSearch();
    expectPage(0, "Котова").flush(emptyPage);
    vi.advanceTimersByTime(3000);
    http.expectOne(jobUrl).flush(readyJob);
    harness.detectChanges();
    http.expectNone(downloadUrl);
    expect(button("Скачать Excel").disabled).toBe(false);
  });

  it("отменяет уже начатое автоматическое скачивание при смене применённого поиска", async () => {
    program.set({ ...Program.default(), id: 12, isUserManager: true });
    await open();
    expectLatestExport().flush({ job: null });
    expectPage(0).flush(emptyPage);
    harness.detectChanges();
    button("Выгрузить в Excel").click();
    http
      .expectOne({ method: "POST", url: jobsUrl })
      .flush(readyJob, { status: 202, statusText: "Accepted" });
    const automaticDownload = http.expectOne(downloadUrl);

    enterSearch("Котова");
    submitSearch();
    expectPage(0, "Котова").flush(emptyPage);
    harness.detectChanges();
    expect(automaticDownload.cancelled).toBe(true);
    expect(saveAs).not.toHaveBeenCalled();
    expect(button("Скачать Excel").disabled).toBe(false);
  });

  it("отменяет проверку статуса при переходе к другой программе", async () => {
    program.set({ ...Program.default(), id: 12, isUserManager: true });
    await open();
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    expectLatestExport().flush({ job: queuedJob });
    expectPage(0).flush(emptyPage);
    vi.advanceTimersByTime(3000);
    const previousStatus = http.expectOne(jobUrl);

    await open(13);
    expect(previousStatus.cancelled).toBe(true);
    http.expectNone(req => req.url.includes("/management/participants/"));
    program.set({ ...Program.default(), id: 13, isUserManager: true });
    harness.detectChanges();
    expectLatestExport(13).flush({ job: null });
    expectPage(0, null, 13).flush(emptyPage);
    harness.detectChanges();
    expect(button("Выгрузить в Excel").disabled).toBe(false);
    expect(button("Скачать Excel")).toBeUndefined();
  });
});
