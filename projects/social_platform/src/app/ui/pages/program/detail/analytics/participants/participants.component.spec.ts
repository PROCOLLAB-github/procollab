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
import { of } from "rxjs";
import { ApiService } from "@corelib";
import { ProgramManagementHeaderComponent } from "@ui/pages/program/management/management-header.component";
import { saveAs } from "file-saver";
import { ProgramManagementParticipantsComponent } from "./participants.component";

vi.mock("file-saver", () => ({ saveAs: vi.fn() }));

describe("Список участников программы", () => {
  const listUrl = "/api/programs/12/management/participants/";
  const answersUrl = `${listUrl}51/answers/`;
  const jobsUrl = `${listUrl}export-jobs/`;
  const selectionUrl = `${listUrl}export-selection-jobs/`;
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
    has_registration_answers: true,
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
            path: "office/program/:programId/management/participants",
            component: ProgramManagementParticipantsComponent,
          },
        ]),
      ],
    }).overrideComponent(ProgramManagementHeaderComponent, {
      add: {
        providers: [
          {
            provide: ApiService,
            useValue: { get: () => of({ seen: [] }), post: () => of({ seen: [] }) },
          },
        ],
      },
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
    return buttons.find(
      item => item.textContent?.trim() === label || item.getAttribute("aria-label") === label,
    )!;
  }

  function expectPage(offset: number, search: string | null = null, programId = 12) {
    const url = `/api/programs/${programId}/management/participants/`;
    const request = http.expectOne(req => req.method === "GET" && req.url === url);
    expect(request.request.params.get("limit")).toBe("20");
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

  async function renderOverlay(): Promise<void> {
    harness.detectChanges();
    await new Promise(resolve => setTimeout(resolve, 0));
    harness.detectChanges();
  }

  function answersDialog(): HTMLElement | null {
    return document.querySelector('[aria-labelledby="participant-answers-title"]');
  }

  function openAnswers(): void {
    button("Действия участника: Мария Котова").click();
    harness.detectChanges();
    const item = Array.from(document.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')).find(
      element => element.textContent?.trim() === "Посмотреть анкету",
    );
    item!.click();
    harness.detectChanges();
  }

  function removalDialog(): HTMLElement | null {
    return document.querySelector('[aria-labelledby="participant-removal-title"]');
  }

  function dialogButton(label: string): HTMLButtonElement {
    return Array.from(removalDialog()!.querySelectorAll("button")).find(
      item => item.textContent?.trim() === label,
    )!;
  }

  function selectRegistration(): void {
    harness
      .routeNativeElement!.querySelector<HTMLInputElement>(
        '.participants__rows input[type="checkbox"]',
      )!
      .click();
    harness.detectChanges();
  }

  async function openRemovalDialog() {
    const trigger = button("Удалить из программы");
    trigger.focus();
    trigger.click();
    await renderOverlay();
    return http.expectOne({ method: "POST", url: previewUrl });
  }

  const previewUrl = `${listUrl}removal/preview/`;
  const applyUrl = `${listUrl}removal/apply/`;
  const impact = {
    preview_token: "reviewed-token",
    participant_count: 1,
    participants: [{ id: 51, name: "Мария Котова" }],
    projects: [{ name: "Исключаемый проект", in_ranking: true, field_value_count: 4 }],
    team_changes: [{ name: "Общая команда", members_count: 1, invitations_count: 2 }],
    removed_assignments_count: 3,
    score_count: 6,
  };

  it("открывает профиль по ID пользователя, а удаление в меню проверяет только регистрацию строки", async () => {
    program.set({ ...Program.default(), id: 12, isUserManager: true });
    await open();
    expectLatestExport().flush({ job: null });
    expectPage(0).flush({
      ...emptyPage,
      count: 2,
      results: [
        { ...participant, id: 50, full_name: "Иван Орлов", has_registration_answers: false },
        { ...participant, user_id: 1051 },
      ],
    });
    harness.detectChanges();
    selectRegistration();
    button("Действия участника: Мария Котова").click();
    await renderOverlay();
    const menuItem = (label: string) =>
      document.querySelector<HTMLElement>(`[role="menuitem"][aria-label="${label}"]`);
    expect(menuItem("Открыть профиль")?.getAttribute("href")).toBe(AppRoutes.profile.detail(1051));
    menuItem("Удалить из программы")!.click();
    await renderOverlay();
    const preview = http.expectOne({ method: "POST", url: previewUrl });
    expect(preview.request.body).toEqual({ registration_ids: [51] });
    preview.flush(impact);
    harness.detectChanges();
    dialogButton("Отмена").click();
    await renderOverlay();
    http.expectNone(applyUrl);
    expect(
      harness.routeNativeElement!.querySelector<HTMLInputElement>(
        '.participants__rows input[type="checkbox"]',
      )?.checked,
    ).toBe(true);
    button("Действия участника: Иван Орлов").click();
    await renderOverlay();
    expect(menuItem("Посмотреть анкету")).toBeNull();
    expect(menuItem("Открыть профиль")).toBeNull();
  });

  it("подтверждает удаление по проверенному ID регистрации, очищает ответы и возвращается с последней страницы", async () => {
    program.set({ ...Program.default(), id: 12, isUserManager: true });
    await open();
    expectLatestExport().flush({ job: null });
    expectPage(0).flush({
      count: 21,
      next: "/next/",
      previous: null,
      results: [{ ...participant, id: 50 }],
    });
    harness.detectChanges();
    expect(button("Удалить из программы").disabled).toBe(true);
    selectRegistration();
    expect(button("Удалить из программы").disabled).toBe(false);

    button("Далее").click();
    harness.detectChanges();
    expectPage(20).flush({
      count: 21,
      next: null,
      previous: "/prev/",
      results: [{ ...participant, user_id: 1051 }],
    });
    harness.detectChanges();
    expect(button("Удалить из программы").disabled).toBe(false);
    button("Снять весь выбор").click();
    harness.detectChanges();
    selectRegistration();
    openAnswers();
    http.expectOne(answersUrl).flush({
      ...participant,
      answers: [{ key: "question", label: "Вопрос", text: "Удаляемый ответ" }],
    });
    await renderOverlay();
    expect(answersDialog()!.textContent).toContain("Удаляемый ответ");
    answersDialog()!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await renderOverlay();
    expect(answersDialog()).toBeNull();

    const preview = await openRemovalDialog();
    expect(preview.request.body).toEqual({ registration_ids: [51] });
    expect(removalDialog()?.getAttribute("aria-modal")).toBe("true");
    expect(dialogButton("Удалить из программы").disabled).toBe(true);
    preview.flush(impact);
    harness.detectChanges();
    expect(removalDialog()?.querySelector("details")?.open).toBe(true);
    const text = removalDialog()!.textContent!;
    for (const effect of [
      "ответы из их регистрационных анкет",
      "Аккаунты на платформе сохранятся",
      "Проекты и сохранённые оценки останутся",
      "Среди выбранных есть руководители проектов",
      "Участники будут удалены из команд проектов-заявок этой программы.",
      "Если заявка создана как копия, команда исходного проекта на платформе сохранится.",
      "Изменятся команды заявок",
      "Мария Котова",
      "Исключаемый проект",
      "исчезнет из рейтинга",
      "в этой программе — 4",
      "Общая команда",
      "Участников к удалению — 1",
      "Приглашений в заявку к отзыву: 2",
      "экспертов к удалению в этой программе — 3",
      "оценок в затронутых проектах — 6",
    ]) {
      expect(text).toContain(effect);
    }

    const confirm = dialogButton("Удалить из программы");
    confirm.click();
    confirm.click();
    harness.detectChanges();
    expect(dialogButton("Отмена").disabled).toBe(true);
    expect(document.activeElement?.id).toBe("participant-removal-description");
    const apply = http.expectOne({ method: "POST", url: applyUrl });
    expect(apply.request.body).toEqual({ registration_ids: [51], preview_token: "reviewed-token" });
    apply.flush({ removed: 1 });
    harness.detectChanges();
    expect(removalDialog()).toBeNull();
    expect(document.activeElement?.id).toBe("program-participants-title");
    expect(harness.routeNativeElement!.textContent).toContain("Удалено регистраций: 1");
    expect(answersDialog()).toBeNull();
    expectPage(0).flush({
      count: 20,
      next: null,
      previous: null,
      results: [{ ...participant, id: 50 }],
    });
    harness.detectChanges();
    expect(button("Удалить из программы").disabled).toBe(true);
  });

  it("после конфликта отправляет только новый явно проверенный токен и показывает причину блокировки", async () => {
    program.set({ ...Program.default(), id: 12, isUserManager: true });
    await open();
    expectLatestExport().flush({ job: null });
    expectPage(0).flush({ ...emptyPage, count: 1, results: [participant] });
    harness.detectChanges();
    selectRegistration();
    (await openRemovalDialog()).flush(impact);
    harness.detectChanges();
    dialogButton("Удалить из программы").click();
    http
      .expectOne(applyUrl)
      .flush(
        { detail: "Последствия удаления изменились." },
        { status: 409, statusText: "Conflict" },
      );
    harness.detectChanges();
    expect(removalDialog()!.querySelector('[role="alert"]')?.textContent).toContain(
      "Последствия удаления изменились.",
    );
    expect(dialogButton("Удалить из программы")).toBeUndefined();

    dialogButton("Проверить ещё раз").click();
    const blocked = "Команда проекта используется в другой программе.";
    http.expectOne(previewUrl).flush({ detail: blocked }, { status: 409, statusText: "Conflict" });
    harness.detectChanges();
    expect(removalDialog()!.querySelector('[role="alert"]')?.textContent).toContain(blocked);
    expect(dialogButton("Удалить из программы")).toBeUndefined();

    dialogButton("Проверить ещё раз").click();
    http.expectOne(previewUrl).flush({ ...impact, preview_token: "new-token" });
    harness.detectChanges();
    http.expectNone(applyUrl);
    dialogButton("Удалить из программы").click();
    const apply = http.expectOne(applyUrl);
    expect(apply.request.body).toEqual({ registration_ids: [51], preview_token: "new-token" });
    apply.flush({ removed: 1 });
    harness.detectChanges();
    expectPage(0).flush(emptyPage);
  });

  it("проверяет все 54 выбранные регистрации, сохраняет выбор при отмене и сбрасывает его при новом поиске", async () => {
    program.set({ ...Program.default(), id: 12, isUserManager: true });
    await open();
    expectLatestExport().flush({ job: null });
    const ids = Array.from({ length: 54 }, (_, index) => 51 + index);
    const results = ids.slice(0, 20).map(id => ({ ...participant, id }));
    expectPage(0).flush({ ...emptyPage, count: ids.length, results });
    harness.detectChanges();
    harness
      .routeNativeElement!.querySelector<HTMLInputElement>(
        '.participants__selection input[type="checkbox"]',
      )!
      .click();
    harness.detectChanges();
    expect(button("Удалить из программы").disabled).toBe(false);
    button("Удалить из программы").click();
    harness.detectChanges();
    const selection = http.expectOne(
      req => req.method === "GET" && req.url === listUrl + "selection/",
    );
    expect(selection.request.params.keys()).toEqual(["order"]);
    http.expectNone(previewUrl);
    selection.flush({ ids });
    await renderOverlay();
    const pending = http.expectOne(previewUrl);
    expect(pending.request.body).toEqual({ registration_ids: ids });
    removalDialog()!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    harness.detectChanges();
    expect(pending.cancelled).toBe(true);
    expect(removalDialog()).toBeNull();
    expect(document.activeElement).toBe(button("Удалить из программы"));
    expect(button("Удалить из программы").disabled).toBe(false);
    http.expectNone(applyUrl);

    enterSearch("Мария");
    submitSearch();
    expectPage(0, "Мария").flush({ ...emptyPage, count: 1, results: [participant] });
    harness.detectChanges();
    expect(button("Удалить из программы").disabled).toBe(true);
    selectRegistration();
    const oldProgramPreview = await openRemovalDialog();
    await open(13);
    expect(oldProgramPreview.cancelled).toBe(true);
    expect(removalDialog()).toBeNull();
    http.expectNone(applyUrl);
  });

  it("не открывает проверку удаления по несовпадающей или неподдерживаемой серверной выборке", async () => {
    program.set({ ...Program.default(), id: 12, isUserManager: true });
    await open();
    expectLatestExport().flush({ job: null });
    expectPage(0).flush({ ...emptyPage, count: 54, results: [participant] });
    harness.detectChanges();
    harness
      .routeNativeElement!.querySelector<HTMLInputElement>('thead input[type="checkbox"]')!
      .click();
    harness.detectChanges();

    button("Удалить из программы").click();
    harness.detectChanges();
    const match = (req: { url: string }) => req.url === listUrl + "selection/";
    http.expectOne(match).flush({ ids: [51, 52] });
    harness.detectChanges();
    expect(harness.routeNativeElement!.textContent).toContain("Состав выборки изменился.");
    expect(removalDialog()).toBeNull();
    http.expectNone(previewUrl);

    button("Удалить из программы").click();
    harness.detectChanges();
    http.expectOne(match).flush({}, { status: 404, statusText: "Not Found" });
    harness.detectChanges();
    expect(harness.routeNativeElement!.textContent).toContain(
      "Не удалось получить выбранные регистрации.",
    );
    http.expectNone(previewUrl);
    http.expectNone(applyUrl);
  });

  it("запрашивает страницы с фиксированным offset и сбрасывает его при поиске", async () => {
    program.set({ ...Program.default(), id: 12, isUserManager: true });
    await open();
    expectLatestExport().flush({ job: null });
    expectPage(0).flush({ count: 21, next: "/ignore/", previous: null, results: [participant] });
    harness.detectChanges();
    expect(harness.routeNativeElement!.textContent).toContain("Мария Котова");
    expect(harness.routeNativeElement!.textContent).toContain("Не указана");
    expect(
      harness
        .routeNativeElement!.querySelector("app-program-management-header nav a")
        ?.getAttribute("href"),
    ).toBe(AppRoutes.program.analytics(12));

    button("Далее").click();
    harness.detectChanges();
    expectPage(20).flush({ count: 21, next: null, previous: "/ignore/", results: [participant] });
    harness.detectChanges();
    expect(harness.routeNativeElement!.textContent).toContain("21–21 из 21");

    enterSearch("  Котова +@  ");
    http.expectNone(req => req.url === listUrl);
    submitSearch();
    expectPage(0, "Котова +@").flush({ count: 0, next: null, previous: null, results: [] });
    harness.detectChanges();
    expect(harness.routeNativeElement!.textContent).toContain("Ничего не найдено");

    button("Сбросить поиск и фильтры").click();
    harness.detectChanges();
    expectPage(0).flush({ count: 0, next: null, previous: null, results: [] });
    harness.detectChanges();
    expect(harness.routeNativeElement!.textContent).toContain("В программе пока нет участников");
  });

  it("показывает имена только в затронутой команде и состояние сдачи заявки", async () => {
    program.set({ ...Program.default(), id: 12, isUserManager: true });
    await open();
    expectLatestExport().flush({ job: null });
    expectPage(0).flush({ ...emptyPage, count: 1, results: [participant] });
    harness.detectChanges();
    selectRegistration();
    const preview = await openRemovalDialog();
    preview.flush({
      ...impact,
      team_changes: [
        { ...impact.team_changes[0], submitted: true, members: [{ id: 51, name: "Мария Котова" }] },
      ],
    });
    harness.detectChanges();
    const text = removalDialog()!.textContent!.replace(/\s+/g, " ");
    expect(text).toContain("Удаляем из команды: Мария Котова");
    expect(text).toContain("Заявка уже сдана. Сохраненные оценки не изменятся.");
    expect(text).not.toContain("Участников к удалению — 1");
    dialogButton("Отмена").click();
  });

  it("загружает анкету по ID регистрации при раскрытии и показывает ответы как текст", async () => {
    program.set({ ...Program.default(), id: 12, isUserManager: true });
    await open();
    expectLatestExport().flush({ job: null });
    expectPage(0).flush({ count: 1, next: null, previous: null, results: [participant] });
    harness.detectChanges();
    http.expectNone(answersUrl);

    openAnswers();
    const answerText = "<strong>Первая строка</strong>\nВторая строка";
    http.expectOne({ method: "GET", url: answersUrl }).flush({
      ...participant,
      answers: [
        { key: "legacy_key", label: null, text: answerText },
        { key: null, label: null, text: "Без вопроса" },
      ],
    });
    await renderOverlay();
    const answers = answersDialog()!.querySelector("dl")!;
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
    openAnswers();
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

  it("передаёт один и тот же фильтр в список и выгрузку и оставляет общий счётчик", async () => {
    program.set({ ...Program.default(), id: 12, isUserManager: true });
    await open();
    expectLatestExport().flush({ job: null });
    expectPage(0).flush({
      ...emptyPage,
      count: 2,
      total_count: 7,
      region_options: ["Москва"],
      results: [participant],
    });
    harness.detectChanges();
    expect(harness.routeNativeElement!.querySelector("h2")?.textContent).toContain("Участники · 7");
    button("Фильтры").click();
    await renderOverlay();
    const modal = document.querySelector('[aria-labelledby="participant-filters-title"]')!;
    const select = modal.querySelector<HTMLSelectElement>('[formcontrolname="region"]')!;
    select.value = "region:Москва";
    select.dispatchEvent(new Event("change"));
    modal
      .querySelector("form")!
      .dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    harness.detectChanges();
    const listing = expectPage(0);
    expect(listing.request.params.get("region_scope")).toBe("selected");
    expect(listing.request.params.get("region")).toBe("Москва");
    expect(listing.request.params.get("order")).toBe("activity_desc");
    listing.flush({
      ...emptyPage,
      count: 1,
      total_count: 7,
      region_options: ["Москва"],
      results: [participant],
    });
    harness.detectChanges();
    expect(harness.routeNativeElement!.textContent).toContain("Участники · 7");
    button("Выгрузить участников в Excel").click();
    const exportRequest = http.expectOne({ method: "POST", url: jobsUrl });
    expect(exportRequest.request.body).toEqual({
      query: { search: "", order: "activity_desc", region_scope: "selected", region: "Москва" },
    });
    exportRequest.flush({ ...readyJob, status: "failed" });
  });

  it("выбирает все записи по поиску и учитывает исключения на других страницах", async () => {
    program.set({ ...Program.default(), id: 12, isUserManager: true });
    await open();
    expectLatestExport().flush({ job: null });
    expectPage(0).flush(emptyPage);
    enterSearch("Котова");
    submitSearch();
    expectPage(0, "Котова").flush({ ...emptyPage, count: 21, results: [participant] });
    harness.detectChanges();
    const root = harness.routeNativeElement!;
    const mobile = root.querySelector(".participants__mobile-selection label")!;
    expect(mobile.textContent?.trim()).toBe("Все участники");
    expect(mobile.querySelector("input")?.getAttribute("aria-label")).toBe(
      "Выбрать всех участников по фильтрам",
    );
    const selectAll = () =>
      root.querySelector<HTMLInputElement>(
        'thead [aria-label="Выбрать всех участников по фильтрам"]',
      )!;
    const rowCheckbox = () =>
      root.querySelector<HTMLInputElement>('.participants__rows input[type="checkbox"]')!;

    selectAll().click();
    harness.detectChanges();
    expect(selectAll().checked).toBe(true);
    expect(root.textContent).toContain("Выбрано участников: 21");
    expect(button("Удалить из программы").disabled).toBe(false);

    button("Выгрузить выбранных участников в Excel").click();
    const entireFilter = http.expectOne({ method: "POST", url: jobsUrl });
    const query = { search: "Котова", order: "activity_desc" };
    expect(entireFilter.request.body).toEqual({ query });
    entireFilter.flush({ ...readyJob, status: "failed" });

    button("Далее").click();
    harness.detectChanges();
    expectPage(20, "Котова").flush({
      ...emptyPage,
      count: 21,
      results: [{ ...participant, id: 76, user_id: 1076 }],
    });
    harness.detectChanges();
    expect(rowCheckbox().checked).toBe(true);
    rowCheckbox().click();
    harness.detectChanges();
    expect(selectAll().indeterminate).toBe(true);
    expect(root.textContent).toContain("Выбрано участников: 20");

    button("Выгрузить выбранных участников в Excel").click();
    const withExclusion = http.expectOne({ method: "POST", url: selectionUrl });
    expect(withExclusion.request.body).toEqual({ query, excluded_participant_ids: [76] });
    withExclusion.flush({ ...readyJob, status: "failed" });

    enterSearch("Мария");
    submitSearch();
    expectPage(0, "Мария").flush({ ...emptyPage, count: 1, results: [participant] });
    harness.detectChanges();
    expect(rowCheckbox().checked).toBe(false);
    expect(selectAll().indeterminate).toBe(false);
    expect(root.querySelector(".participants__bulk")?.hasAttribute("hidden")).toBe(true);
  });

  it("выгружает явный выбор регистраций с разных страниц и скачивает подготовленный файл", async () => {
    program.set({ ...Program.default(), id: 12, isUserManager: true });
    await open();
    expectLatestExport().flush({ job: null });
    expectPage(0).flush({ ...emptyPage, count: 21, results: [participant] });
    harness.detectChanges();
    selectRegistration();

    button("Далее").click();
    harness.detectChanges();
    expectPage(20).flush({
      ...emptyPage,
      count: 21,
      results: [{ ...participant, id: 76, user_id: 1076 }],
    });
    harness.detectChanges();
    selectRegistration();
    expect(button("Удалить из программы").disabled).toBe(false);
    button("Выгрузить выбранных участников в Excel").click();
    const create = http.expectOne({ method: "POST", url: selectionUrl });
    expect(create.request.body).toEqual({
      query: { search: "", order: "activity_desc" },
      selected_participant_ids: [51, 76],
    });
    create.flush(readyJob, { status: 202, statusText: "Accepted" });
    const file = new Blob(["Excel"]);
    http.expectOne({ method: "GET", url: downloadUrl }).flush(file);
    expect(saveAs).toHaveBeenCalledExactlyOnceWith(file, "program-12-participants.xlsx");
  });

  it("выгружает применённый поиск без пагинации и скачивает новый готовый Excel", async () => {
    program.set({ ...Program.default(), id: 12, isUserManager: true });
    await open();
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    expectLatestExport().flush({ job: null });
    expectPage(0).flush(emptyPage);
    enterSearch("  Котова  ");
    submitSearch();
    expectPage(0, "Котова").flush({ ...emptyPage, count: 21, results: [participant] });
    harness.detectChanges();
    button("Далее").click();
    harness.detectChanges();
    expectPage(20, "Котова").flush({ ...emptyPage, count: 21, results: [participant] });
    enterSearch("Неприменённый поиск");

    button("Выгрузить участников в Excel").click();
    const create = http.expectOne({ method: "POST", url: jobsUrl });
    expect(create.request.body).toEqual({ query: { search: "Котова", order: "activity_desc" } });
    enterSearch("Котова");
    create.flush(queuedJob, { status: 202, statusText: "Accepted" });
    harness.detectChanges();
    expect(button("Выгрузить участников в Excel").disabled).toBe(true);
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
    expectPage(0).flush({ ...emptyPage, count: 1, results: [participant] });
    harness.detectChanges();
    button("Выгрузить участников в Excel").click();
    const create = http.expectOne({ method: "POST", url: jobsUrl });
    expect(create.request.body).toEqual({ query: { search: "", order: "activity_desc" } });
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
    expectPage(0).flush({ ...emptyPage, count: 1, results: [participant] });
    harness.detectChanges();
    button("Выгрузить участников в Excel").click();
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
    expectPage(0).flush({ ...emptyPage, count: 1, results: [participant] });
    harness.detectChanges();
    button("Выгрузить участников в Excel").click();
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
    const status = harness.routeNativeElement!.querySelector(".participants__export-status")!;
    expect(status.getAttribute("role")).toBe("status");
    expect(status.matches(":empty")).toBe(true);
    expect(button("Выгрузить участников в Excel").disabled).toBe(true);
    expect(button("Скачать Excel")).toBeUndefined();
  });
});
