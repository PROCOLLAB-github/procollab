/** @format */

import { HTTP_INTERCEPTORS, provideHttpClient, withInterceptorsFromDi } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { ProgramProjectAssignmentSelection } from "@api/program/facades/detail/program-project-assignment-selection.service";
import { AppRoutes } from "@api/paths/app-routes";
import { ProgramDetailMainUIInfoService } from "@api/program/facades/detail/ui/program-detail-main-ui-info.service";
import { API_URL, CamelcaseInterceptor } from "@corelib";
import { Program } from "@domain/program/program.model";
import { of } from "rxjs";
import { ApiService } from "@corelib";
import { ProgramManagementHeaderComponent } from "@ui/pages/program/management/management-header.component";
import { PROGRAM_GUIDES } from "@ui/pages/program/management/program-guide-content";
import { saveAs } from "file-saver";
import { PROGRAM_PROVIDERS } from "@infrastructure/di/program/program.providers";
import { PROJECT_PROGRAM_PROVIDERS } from "@infrastructure/di/project/project-program.providers";
import { caseExportFilename } from "@utils/program-case-analytics";
import { ProgramManagementProjectEvaluationComponent } from "./project-evaluation.component";
import { ProgramManagementProjectsComponent } from "./projects.component";

vi.mock("file-saver", () => ({ saveAs: vi.fn() }));

describe("Список проектов программы", () => {
  const caseName = "Кейс & А";
  const filters = [
    { name: "track", label: "Кейс", options: ["Чужой фильтр"] },
    { name: "case", label: "Кейс программы", options: [caseName] },
  ];
  const row = {
    program_project_id: 901,
    project: {
      id: 73,
      name: "Умный город",
      region: "Москва",
      presentation_address: "https://example.org/deck.pdf",
    },
    case: { kind: "selected", name: caseName },
    leader: { user_id: 14, full_name: "Анна Иванова" },
    team_size: 3,
    linked_at: "2026-09-01T10:00:00Z",
    submitted: true,
    draft: true,
    evaluation_status: "awaiting_evaluation",
    submitted_at: "2026-09-20T11:00:00Z",
  };
  const allProjects = {
    count: 1,
    next: null,
    previous: null,
    results: [row],
    selection: { scope: "all", case_name: null },
    cases_configured: true,
    submission_applicable: true,
    case_metrics: null,
  };
  const caseMetrics = {
    projects_total: 1,
    participants_total: 3,
    submitted: 1,
    not_submitted: 0,
  };
  const snapshot = {
    program_id: 12,
    project_id: 73,
    program_link_id: 901,
    submitted: false,
    fields: [
      {
        id: 5,
        name: "note",
        label: "Ответ программы",
        value: "<b>Первая строка</b>\nВторая строка",
      },
      { id: 6, name: "empty", label: "Пустое поле", value: null },
    ],
  };
  let http: HttpTestingController;
  let program: ProgramDetailMainUIInfoService["program"];
  let harness: RouterTestingHarness;

  beforeEach(async () => {
    vi.mocked(saveAs).mockClear();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptorsFromDi()),
        provideHttpClientTesting(),
        { provide: API_URL, useValue: "/api" },
        { provide: HTTP_INTERCEPTORS, useClass: CamelcaseInterceptor, multi: true },
        ...PROGRAM_PROVIDERS,
        ...PROJECT_PROGRAM_PROVIDERS,
        ProgramDetailMainUIInfoService,
        provideRouter([
          {
            path: "office/program/:programId/management/projects/:linkId/evaluation",
            component: ProgramManagementProjectEvaluationComponent,
          },
          {
            path: "office/program/:programId/management/projects",
            component: ProgramManagementProjectsComponent,
          },
          {
            path: "office/program/:programId",
            children: [
              { path: "analytics/projects", component: ProgramManagementProjectsComponent },
            ],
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
  });

  afterEach(() => http.verify());

  const open = (id = 12) =>
    harness.navigateByUrl(
      `/office/program/${id}/management/projects`,
      ProgramManagementProjectsComponent,
    );

  const host = () => harness.routeNativeElement!;
  const listUrl = (id: number) => `/api/programs/${id}/projects/`;
  const exportUrl = (id: number) => `/api/programs/${id}/export-projects/`;
  const fieldsUrl = (id: number) => `/api/programs/partner-program-projects/${id}/fields/`;

  function setProgram(id: number, isUserManager = true): void {
    program.set({ ...Program.default(), id, isUserManager });
  }

  function button(label: string): HTMLButtonElement {
    return Array.from(host().querySelectorAll("button")).find(
      item => item.textContent?.trim() === label || item.getAttribute("aria-label") === label,
    )!;
  }

  function expectProjects(params: Record<string, string> = {}, id = 12, limit = "20") {
    const request = http.expectOne(req => req.method === "GET" && req.url === listUrl(id));
    const query = request.request.params;
    expect(Object.fromEntries(query.keys().map(key => [key, query.get(key)]))).toEqual({
      view: "case_analytics",
      case_scope: "all",
      offset: "0",
      limit,
      evaluation: "all",
      ...params,
    });
    return request;
  }

  function expectExport(id = 12) {
    return http.expectOne(req => req.method === "GET" && req.url === exportUrl(id));
  }

  function expectFilters(id = 12) {
    return http.expectOne({ method: "GET", url: `/api/programs/${id}/filters/` });
  }

  async function openFilters() {
    host().querySelector<HTMLButtonElement>('[data-program-guide="projects-filters"]')!.click();
    harness.detectChanges();
    await new Promise(resolve => setTimeout(resolve, 0));
    harness.detectChanges();
    return document.querySelector<HTMLFormElement>("form.program-projects__filter-dialog")!;
  }

  async function changeSelect(index: number, value: string): Promise<void> {
    const form = await openFilters();
    const select = form.querySelectorAll("select")[index];
    select.value = value;
    select.dispatchEvent(new Event("change"));
    harness.detectChanges();
    form.dispatchEvent(new Event("submit", { cancelable: true }));
    await settleNavigation();
  }

  function openProgramFields(): void {
    host().querySelector<HTMLButtonElement>(".program-projects__fields")!.click();
    harness.detectChanges();
  }

  function rowAction(label: string): void {
    host().querySelector<HTMLButtonElement>("app-row-actions button")!.click();
    harness.detectChanges();
    const action = Array.from(
      document.querySelectorAll<HTMLElement>('[role="menu"] [role="menuitem"]'),
    ).find(item => item.textContent?.trim() === label);
    expect(action).toBeDefined();
    action!.click();
    harness.detectChanges();
  }

  async function settleNavigation(): Promise<void> {
    await harness.fixture.whenStable();
    harness.detectChanges();
  }

  async function search(name: string): Promise<void> {
    const input = host().querySelector("input")!;
    input.value = name;
    input.dispatchEvent(new Event("input"));
    host()
      .querySelector("form")!
      .dispatchEvent(new Event("submit", { cancelable: true }));
    await settleNavigation();
  }

  it("выбирает связи из всего фильтра, сохраняет выбор между страницами и сбрасывает при новом поиске", async () => {
    setProgram(12);
    await open();
    expectFilters().flush(filters);
    expectProjects().flush({ ...allProjects, count: 21, next: "/next/" });
    harness.detectChanges();

    const mobile = host().querySelector(".program-projects__bulk-mobile")!;
    expect(mobile.textContent?.trim()).toBe("Все проекты");
    expect(mobile.querySelector("input")?.getAttribute("aria-label")).toBe(
      "Выбрать все проекты по фильтрам",
    );
    const header = () =>
      host().querySelector<HTMLInputElement>(
        'thead input[aria-label="Выбрать все проекты по фильтрам"]',
      )!;
    const rowChoice = () => host().querySelector<HTMLInputElement>('tbody input[type="checkbox"]')!;
    expect(rowChoice().getAttribute("aria-label")).toBe("Выбрать проект: Умный город");
    expect(host().querySelector("caption")?.textContent?.trim()).toBe("Проекты программы.");
    rowChoice().click();
    harness.detectChanges();
    expect(header().indeterminate).toBe(true);
    expect(host().textContent).toContain("Выбрано проектов: 1");
    header().click();
    harness.detectChanges();
    const selection = http.expectOne(
      req => req.method === "GET" && req.url === "/api/programs/12/management/projects/selection/",
    );
    expect(selection.request.params.get("view")).toBe("case_analytics");
    expect(selection.request.params.get("case_scope")).toBe("all");
    expect(selection.request.params.has("offset")).toBe(false);
    const ids = Array.from({ length: 21 }, (_, index) => 901 + index);
    selection.flush({
      ids,
      total_count: 21,
      projects: ids.map(id => ({ id, case_name: caseName, submitted: true, draft: false })),
    });
    harness.detectChanges();
    expect(host().textContent).toContain("Выбрано проектов: 21");
    expect(header().checked).toBe(true);
    button("Далее").click();
    await settleNavigation();
    expectProjects({ offset: "20" }).flush({
      ...allProjects,
      count: 21,
      results: [{ ...row, program_project_id: 921 }],
    });
    harness.detectChanges();
    expect(rowChoice().checked).toBe(true);
    rowChoice().click();
    harness.detectChanges();
    expect(host().textContent).toContain("Выбрано проектов: 20");
    expect(header().indeterminate).toBe(true);
    await search("Другой");
    expectProjects({ search: "Другой" }).flush(allProjects);
    harness.detectChanges();
    expect(host().textContent).not.toContain("Выбрано проектов");
  });

  it("передаёт в массовую сдачу ID связи и применяет только подтверждённый предпросмотр", async () => {
    setProgram(12);
    await open();
    expectFilters().flush(filters);
    expectProjects().flush({
      ...allProjects,
      results: [{ ...row, draft: false, submitted: false }],
    });
    harness.detectChanges();
    host().querySelector<HTMLInputElement>('tbody input[type="checkbox"]')!.click();
    harness.detectChanges();
    expect(button("Назначить экспертов").disabled).toBe(true);
    expect(host().querySelector("#project-bulk-assignment-reason")?.textContent?.trim()).toBe(
      "Назначение экспертов: В выборе есть проекты без сданного решения.",
    );
    button("Сдать проекты").click();
    harness.detectChanges();
    const root = "/api/programs/12/management/projects/bulk/";
    const preview = http.expectOne({ method: "POST", url: root + "preview/" });
    expect(preview.request.body).toEqual({ action: "submit", ids: [901] });
    http.expectNone(root + "apply/");
    preview.flush({
      items: [{ id: 901, name: row.project.name, errors: [] }],
      ready_count: 1,
      already_submitted_count: 0,
      after_deadline: true,
      can_apply: true,
      preview_token: "bulk-proof",
    });
    await new Promise(resolve => setTimeout(resolve, 0));
    harness.detectChanges();
    const dialog = () => document.querySelector<HTMLElement>(".project-submit-dialog")!;
    expect(dialog().textContent).toContain("Сдать решение за участника");
    expect(dialog().textContent).toContain("Срок сдачи прошёл");
    Array.from(dialog().querySelectorAll<HTMLButtonElement>("button"))
      .find(item => item.textContent?.trim() === "Сдать решения")!
      .click();
    harness.detectChanges();
    const apply = http.expectOne({ method: "POST", url: root + "apply/" });
    expect(apply.request.body).toEqual({
      action: "submit",
      ids: [901],
      preview_token: "bulk-proof",
    });
    apply.flush({ changed_count: 1, already_submitted_count: 0 });
    harness.detectChanges();
    expectProjects().flush(allProjects);
    harness.detectChanges();
    expect(host().textContent).not.toContain("Выбрано проектов");
  });

  it("после ошибки массовой сдачи требует повторную проверку и показывает первые 100 проблем", async () => {
    setProgram(12);
    await open();
    expectFilters().flush(filters);
    expectProjects().flush({
      ...allProjects,
      count: 101,
      next: "/next/",
      results: [{ ...row, draft: false, submitted: false }],
    });
    harness.detectChanges();
    host().querySelector<HTMLInputElement>('thead input[type="checkbox"]')!.click();
    harness.detectChanges();
    const ids = Array.from({ length: 101 }, (_, index) => 901 + index);
    http
      .expectOne(
        req =>
          req.method === "GET" && req.url === "/api/programs/12/management/projects/selection/",
      )
      .flush({
        ids,
        total_count: 101,
        projects: ids.map(id => ({ id, case_name: caseName, submitted: false, draft: false })),
      });
    harness.detectChanges();
    expect(host().textContent).toContain("Выбрано проектов: 101");
    button("Сдать проекты").click();
    harness.detectChanges();
    const root = "/api/programs/12/management/projects/bulk/";
    http
      .expectOne({ method: "POST", url: root + "preview/" })
      .flush({}, { status: 409, statusText: "Conflict" });
    await new Promise(resolve => setTimeout(resolve, 0));
    harness.detectChanges();
    const dialog = document.querySelector<HTMLElement>(".project-submit-dialog")!;
    const action = (label: string) =>
      Array.from(dialog.querySelectorAll("button")).find(
        item => item.textContent?.trim() === label,
      )!;
    expect(action("Сдать решения").disabled).toBe(true);
    action("Проверить повторно").click();
    harness.detectChanges();
    http.expectOne({ method: "POST", url: root + "preview/" }).flush({
      items: Array.from({ length: 101 }, (_, index) => ({
        id: 901 + index,
        name: "Проект " + index,
        errors: ["Заполните заявку."],
      })),
      ready_count: 0,
      already_submitted_count: 0,
      can_apply: false,
      preview_token: null,
    });
    harness.detectChanges();
    expect(dialog.querySelectorAll(".project-action__errors strong")).toHaveLength(100);
    expect(dialog.textContent).toContain("Показаны первые 100 заявок с ошибками из 101.");
    expect(action("Сдать решения").disabled).toBe(true);
    http.expectNone(root + "apply/");
    action("Отмена").click();
    harness.detectChanges();
    expect(host().textContent).toContain("Выбрано проектов: 101");
  });

  it("передаёт в распределение ID одного проекта и сохраняет ID связи для совместимости", async () => {
    setProgram(12);
    await open();
    expectFilters().flush(filters);
    expectProjects().flush({ ...allProjects, results: [{ ...row, draft: false }] });
    harness.detectChanges();
    host().querySelector<HTMLInputElement>('tbody input[type="checkbox"]')!.click();
    harness.detectChanges();

    const navigate = vi.spyOn(TestBed.inject(Router), "navigate").mockResolvedValue(true);
    button("Назначить экспертов").click();
    expect(navigate).toHaveBeenCalledWith(["/office/program/12/management/projects"], {
      queryParams: { tab: "allocation" },
    });
    expect(TestBed.inject(ProgramProjectAssignmentSelection).take(12)).toEqual([
      expect.objectContaining({ id: 901, projectId: row.project.id }),
    ]);
    http.expectNone("/api/programs/12/management/projects/bulk/experts/");
  });

  it("передаёт в распределение все проекты, выбранные по фильтрам", async () => {
    setProgram(12);
    await open();
    expectFilters().flush(filters);
    expectProjects().flush({ ...allProjects, count: 2 });
    harness.detectChanges();
    host().querySelector<HTMLInputElement>('thead input[type="checkbox"]')!.click();
    harness.detectChanges();
    http
      .expectOne(req => req.url === "/api/programs/12/management/projects/selection/")
      .flush({
        ids: [901, 902],
        total_count: 2,
        projects: [
          { id: 901, project_id: 73, case_name: caseName, submitted: true, draft: false },
          { id: 902, project_id: 74, case_name: caseName, submitted: true, draft: false },
        ],
      });
    harness.detectChanges();
    const navigate = vi.spyOn(TestBed.inject(Router), "navigate").mockResolvedValue(true);
    button("Назначить экспертов").click();

    expect(navigate).toHaveBeenCalledWith(["/office/program/12/management/projects"], {
      queryParams: { tab: "allocation" },
    });
    expect(TestBed.inject(ProgramProjectAssignmentSelection).take(12)).toEqual([
      expect.objectContaining({ id: 901, projectId: 73 }),
      expect.objectContaining({ id: 902, projectId: 74 }),
    ]);
    http.expectNone(req => req.url.includes("/bulk/"));
  });

  it.each([
    {
      choice: "черновика заявки",
      secondProject: { case_name: caseName, draft: true },
      reason: "В выборе есть черновики заявок. Команде нужно завершить оформление заявки.",
    },
    {
      choice: "проектов разных кейсов",
      secondProject: { case_name: "Другой кейс", draft: false },
      reason: "Для ручного назначения выберите проекты одного кейса.",
    },
  ])("объясняет недоступность назначения при выборе $choice", async ({ secondProject, reason }) => {
    setProgram(12);
    await open();
    expectFilters().flush(filters);
    expectProjects().flush({ ...allProjects, count: 2 });
    harness.detectChanges();
    host().querySelector<HTMLInputElement>('thead input[type="checkbox"]')!.click();
    harness.detectChanges();
    http
      .expectOne(req => req.url === "/api/programs/12/management/projects/selection/")
      .flush({
        ids: [901, 902],
        total_count: 2,
        projects: [
          { id: 901, project_id: 73, case_name: caseName, submitted: true, draft: false },
          { id: 902, project_id: 74, submitted: true, ...secondProject },
        ],
      });
    harness.detectChanges();

    const assign = button("Назначить экспертов");
    expect(assign.disabled).toBe(true);
    const hint = host().querySelector(`#${assign.getAttribute("aria-describedby")}`);
    expect(hint?.textContent?.trim()).toBe(`Назначение экспертов: ${reason}`);
    http.expectNone(req => req.url.includes("/bulk/"));
  });

  it("использует актуальные варианты кейса, серверные фильтры и страницы по 20 строк", async () => {
    setProgram(12);
    await open();
    expectFilters().flush(filters);
    expectProjects().flush({ ...allProjects, count: 21, next: "/ignore/" });
    harness.detectChanges();

    const filter = await openFilters();
    expect(filter.querySelector("select")?.textContent).toContain(caseName);
    expect(filter.textContent).not.toContain("Чужой фильтр");
    filter.querySelector<HTMLButtonElement>("app-dialog-header button")!.click();
    harness.detectChanges();
    button("Далее").click();
    await settleNavigation();
    expectProjects({ offset: "20" }).flush({ ...allProjects, count: 21, previous: "/ignore/" });
    harness.detectChanges();
    expect(host().textContent).toContain("21–21 из 21");

    await search("  Умный город  ");
    expectProjects({ search: "Умный город" }).flush(allProjects);
    harness.detectChanges();

    await changeSelect(0, "selected:" + caseName);
    const selection = { scope: "selected", case_name: caseName };
    const selected = { ...allProjects, selection, case_metrics: caseMetrics };
    const params = { search: "Умный город", case_scope: "selected", case_name: caseName };
    expectProjects(params).flush(selected);
    harness.detectChanges();

    await changeSelect(1, "submitted");
    const submittedParams = { ...params, submission: "submitted" };
    expectProjects(submittedParams).flush({ ...selected, count: 21, next: "/ignore/" });
    harness.detectChanges();

    expect(host().textContent).toContain("Сдача решения");
    expect(host().textContent).toContain("Оценивание");
    expect(host().textContent).toContain("Не оценено");

    button("Далее").click();
    await settleNavigation();
    const previousPage = expectProjects({ ...submittedParams, offset: "20" });

    await changeSelect(2, "evaluated");
    expect(previousPage.cancelled).toBe(true);
    expectProjects({ ...submittedParams, evaluation: "evaluated" }).flush(selected);
    harness.detectChanges();

    await changeSelect(2, "not_evaluated");
    expectProjects({ ...submittedParams, evaluation: "not_evaluated" }).flush(selected);
    harness.detectChanges();

    await changeSelect(0, "without_case");
    expectProjects({
      search: "Умный город",
      case_scope: "without_case",
      submission: "submitted",
      evaluation: "not_evaluated",
    }).flush({
      ...allProjects,
      count: 0,
      results: [],
      selection: { scope: "without_case", case_name: null },
      case_metrics: caseMetrics,
    });
    harness.detectChanges();
    expect(host().textContent).toContain("Ничего не найдено");
  });

  it("ищет по вводу без кнопки «Найти» и очищает поиск в пустой выдаче", async () => {
    setProgram(12);
    await open();
    expectFilters().flush(filters);
    expectProjects().flush(allProjects);
    harness.detectChanges();

    const input = host().querySelector<HTMLInputElement>('input[type="search"]')!;
    expect(input.placeholder).toBe("Название проекта");
    expect(button("Найти")).toBeUndefined();
    input.value = "Другой";
    input.dispatchEvent(new Event("input"));
    harness.detectChanges();
    await new Promise(resolve => setTimeout(resolve, 350));
    harness.detectChanges();
    expectProjects({ search: "Другой" }).flush({ ...allProjects, count: 0, results: [] });
    harness.detectChanges();

    expect(host().textContent).toContain("Ничего не найдено");
    button("Сбросить поиск и фильтры").click();
    await settleNavigation();
    expectProjects().flush(allProjects);
    harness.detectChanges();
    expect(input.value).toBe("");
  });

  it("восстанавливает поиск, фильтры и страницу из ссылки и удаляет устаревший выбор", async () => {
    setProgram(12);
    const router = TestBed.inject(Router);
    const path = "/office/program/12/management/projects";
    const queryParams = {
      search: "Город",
      case_scope: "selected",
      case_name: caseName,
      submission: "submitted",
      evaluation: "not_evaluated",
      offset: "20",
      selected: "12345",
      tab: "projects",
    };
    await harness.navigateByUrl(
      router.createUrlTree([path], { queryParams }),
      ProgramManagementProjectsComponent,
    );
    expectFilters().flush(filters);
    const response = {
      ...allProjects,
      count: 40,
      selection: { scope: "selected", case_name: caseName },
      case_metrics: caseMetrics,
    };
    const { selected, tab, ...requestParams } = queryParams;
    expectProjects(requestParams).flush(response);
    harness.detectChanges();
    await settleNavigation();

    expect(router.parseUrl(router.url).queryParams["selected"]).toBeUndefined();
    expect(router.parseUrl(router.url).queryParams).toMatchObject({ ...requestParams, tab });
    expect(host().querySelector<HTMLInputElement>('input[type="search"]')?.value).toBe("Город");
    expect(host().textContent).toContain("Фильтры · 3");
    expect(host().textContent).toContain("21–21 из 40");

    const selects = (await openFilters()).querySelectorAll("select");
    expect(Array.from(selects, select => select.value)).toEqual([
      "selected:" + caseName,
      "submitted",
      "not_evaluated",
    ]);
    document.querySelector<HTMLButtonElement>('button[aria-label="Закрыть фильтры"]')!.click();
    harness.detectChanges();
    button("Назад").click();
    await settleNavigation();
    expectProjects({ ...requestParams, offset: "0" }).flush(response);
    expect(router.parseUrl(router.url).queryParams["offset"]).toBe("0");
  });

  it("скрывает конкурсные фильтры в неконкурсной программе и показывает пустой список", async () => {
    setProgram(12);
    await open();
    expectFilters().flush(filters.slice(0, 1));
    expectProjects().flush({
      ...allProjects,
      count: 0,
      results: [],
      cases_configured: false,
      submission_applicable: false,
    });
    harness.detectChanges();
    expect((await openFilters()).querySelectorAll("select")).toHaveLength(1);
    expect(button("Выгрузить проекты в Excel").disabled).toBe(true);
    expect(host().textContent).toContain("В программе пока нет проектов");
  });

  it("выгружает Excel по активным фильтрам без пагинации и блокирует повторный запуск", async () => {
    setProgram(12);
    await open();
    expectFilters().flush(filters);
    expectProjects().flush(allProjects);
    harness.detectChanges();

    await search("город");
    expectProjects({ search: "город" }).flush(allProjects);
    harness.detectChanges();
    await changeSelect(0, "selected:" + caseName);
    const selection = { scope: "selected", case_name: caseName };
    const selected = { ...allProjects, selection, case_metrics: caseMetrics };
    const selectedParams = { search: "город", case_scope: "selected", case_name: caseName };
    expectProjects(selectedParams).flush(selected);
    harness.detectChanges();
    await changeSelect(1, "submitted");
    const submittedParams = { ...selectedParams, submission: "submitted" };
    expectProjects(submittedParams).flush(selected);
    harness.detectChanges();
    await changeSelect(2, "evaluated");
    const params = { ...submittedParams, evaluation: "evaluated" };
    expectProjects(params).flush({ ...selected, count: 21, next: "/ignore/" });
    harness.detectChanges();
    button("Далее").click();
    await settleNavigation();
    expectProjects({ ...params, offset: "20" }).flush(selected);
    harness.detectChanges();

    const exportButton = button("Выгрузить проекты в Excel");
    exportButton.click();
    exportButton.click();
    harness.detectChanges();
    expect(exportButton.disabled).toBe(true);
    expectProjects(params, 12, "1").flush(selected);
    const file = expectExport();
    expect(file.request.responseType).toBe("blob");
    const query = file.request.params;
    expect(Object.fromEntries(query.keys().map(key => [key, query.get(key)]))).toEqual({
      ...params,
      view: "case_analytics",
    });
    const blob = new Blob(["xlsx"]);
    file.flush(blob);
    harness.detectChanges();

    expect(saveAs).toHaveBeenCalledExactlyOnceWith(
      blob,
      caseExportFilename("", { scope: "selected", caseName }),
    );
    expect(button("Выгрузить проекты в Excel").disabled).toBe(false);
  });

  it("показывает ошибку выгрузки и разрешает повторить запрос", async () => {
    setProgram(12);
    await open();
    expectFilters().flush([]);
    expectProjects().flush(allProjects);
    harness.detectChanges();

    button("Выгрузить проекты в Excel").click();
    harness.detectChanges();
    expectProjects({}, 12, "1").flush(allProjects);
    expectExport().flush(new Blob(), { status: 403, statusText: "Forbidden" });
    harness.detectChanges();
    expect(host().querySelector('[role="alert"]')?.textContent).toContain(
      "Не удалось выгрузить Excel. Попробуйте ещё раз.",
    );
    expect(saveAs).not.toHaveBeenCalled();

    expect(button("Выгрузить проекты в Excel").disabled).toBe(false);
    button("Выгрузить проекты в Excel").click();
    harness.detectChanges();
    expect(host().querySelector('[role="alert"]')).toBeNull();
    expectProjects({}, 12, "1").flush(allProjects);
    const file = expectExport();
    expect(file.request.params.get("evaluation")).toBe("all");
    file.flush(new Blob(["xlsx"]));
    expect(saveAs).toHaveBeenCalledTimes(1);
  });

  it("отменяет загрузку файла и сбрасывает фильтр оценивания при смене программы", async () => {
    setProgram(12);
    await open();
    expectFilters().flush([]);
    expectProjects().flush(allProjects);
    harness.detectChanges();

    await changeSelect(2, "not_evaluated");
    expectProjects({ evaluation: "not_evaluated" }).flush(allProjects);
    harness.detectChanges();
    button("Выгрузить проекты в Excel").click();
    harness.detectChanges();
    expectProjects({ evaluation: "not_evaluated" }, 12, "1").flush(allProjects);
    const oldExport = expectExport();

    await open(13);
    expect(oldExport.cancelled).toBe(true);
    expect(saveAs).not.toHaveBeenCalled();
    http.expectNone(listUrl(13));

    setProgram(13);
    harness.detectChanges();
    expectFilters(13).flush([]);
    expectProjects({}, 13).flush({ ...allProjects, submission_applicable: false });
    harness.detectChanges();
    expect(host().querySelectorAll("select")).toHaveLength(0);
    button("Выгрузить проекты в Excel").click();
    harness.detectChanges();
    expectProjects({}, 13, "1").flush({ ...allProjects, submission_applicable: false });
    const file = expectExport(13);
    expect(file.request.params.keys().sort()).toEqual(["case_scope", "evaluation", "view"]);
    file.flush(new Blob(["xlsx"]));
    expect(saveAs).toHaveBeenCalledTimes(1);
  });

  it("показывает ошибку списка и повторяет запрос без смены фильтров", async () => {
    setProgram(12);
    await open();
    expectFilters().flush([]);
    expectProjects().flush({}, { status: 403, statusText: "Forbidden" });
    harness.detectChanges();

    expect(host().textContent).toContain("У вас нет доступа к этим данным программы.");
    button("Повторить").click();
    harness.detectChanges();
    expectProjects().flush(allProjects);
    harness.detectChanges();
    expect(host().textContent).toContain("Умный город");
  });

  it("открывает оценку по связи и возвращает к отфильтрованному проекту", async () => {
    setProgram(12);
    await open();
    expectFilters().flush(filters);
    expectProjects().flush(allProjects);
    harness.detectChanges();
    await search("город");
    expectProjects({ search: "город" }).flush(allProjects);
    harness.detectChanges();

    const trigger = host().querySelector<HTMLButtonElement>("app-row-actions button")!;
    trigger.click();
    harness.detectChanges();
    const presentation = document.querySelector<HTMLAnchorElement>(
      '[role="menu"] a[aria-label="Открыть презентацию"]',
    );
    expect(presentation?.href).toBe("https://example.org/deck.pdf");
    expect(presentation?.target).toBe("_blank");
    expect(presentation?.rel).toBe("noopener noreferrer");
    trigger.click();
    harness.detectChanges();
    rowAction("Перейти к оценке");
    await settleNavigation();
    const router = TestBed.inject(Router);
    expect(router.parseUrl(router.url).queryParams["case_scope"]).toBeUndefined();
    expect(router.parseUrl(router.url).queryParams).toMatchObject({
      search: "город",
      selected: "901",
    });
    const evaluationUrl = "/api/programs/12/management/projects/901/evaluation/";
    const detail = {
      program_id: 12,
      project_id: 73,
      program_link_id: 901,
      name: "Умный город",
      submitted: true,
      criteria: [],
      result: { id: 901, project_id: 73, name: "Умный город", experts: [], averages: {} },
    };
    http.expectOne({ method: "GET", url: evaluationUrl }).flush({ ...detail, program_id: 13 });
    harness.detectChanges();
    expect(host().textContent).toContain("Не удалось загрузить детали оценки.");
    button("Повторить").click();
    harness.detectChanges();
    http.expectOne({ method: "GET", url: evaluationUrl }).flush(detail);
    harness.detectChanges();
    expect(host().textContent).toContain("Оценка проекта");
    expect(host().textContent).toContain("Умный город");
    expect(host().textContent).toContain("Оценок пока нет.");
    expect(
      host().querySelector('app-program-management-header [aria-current="page"]')?.textContent,
    ).toContain("Оценивание");
    const navigation = host().querySelector('[aria-label="Разделы оценивания"]')!;
    expect(
      Array.from(navigation.querySelectorAll("a"), link => [
        link.textContent?.trim(),
        link.getAttribute("href"),
        link.getAttribute("aria-current"),
      ]),
    ).toEqual([
      ["Критерии", "/office/program/12/management/settings?tab=criteria", null],
      ["Эксперты", "/office/program/12/management/experts", null],
      ["Распределение", "/office/program/12/management/projects?tab=allocation", null],
      ["Результаты", "/office/program/12/management/results", "page"],
    ]);
    const back = host().querySelector<HTMLAnchorElement>(
      '.project-evaluation a[href*="selected=901"]',
    )!;
    expect(back.getAttribute("href")).toContain("search=");
    back.click();
    await harness.fixture.whenStable();
    harness.detectChanges();
    expectFilters().flush(filters);
    expectProjects({ search: "город" }).flush(allProjects);
    harness.detectChanges();
    expect(host().querySelector<HTMLInputElement>('input[type="search"]')?.value).toBe("город");
    expect(document.activeElement).toBe(host().querySelector("#project-row-901 a"));
  });

  it("ограничивает прямую ссылку на оценку организаторами выбранной программы", async () => {
    setProgram(13);
    await harness.navigateByUrl(
      "/office/program/12/management/projects/901/evaluation",
      ProgramManagementProjectEvaluationComponent,
    );
    const evaluationUrl = "/api/programs/12/management/projects/901/evaluation/";
    const navigation = '[aria-label="Разделы оценивания"]';
    expect(host().querySelector(navigation)).toBeNull();
    http.expectNone(evaluationUrl);

    setProgram(12);
    harness.detectChanges();
    const request = http.expectOne(evaluationUrl);
    expect(host().querySelector(navigation)).toBeTruthy();

    setProgram(12, false);
    harness.detectChanges();
    expect(request.cancelled).toBe(true);
    expect(host().querySelector(navigation)).toBeNull();
    expect(host().textContent).toContain("Детали оценки доступны только организаторам программы.");
    http.expectNone(evaluationUrl);
  });

  it("загружает команду по связи, проверяет ответ и повторяет запрос", async () => {
    setProgram(12);
    await open();
    expectFilters().flush(filters);
    expectProjects().flush(allProjects);
    harness.detectChanges();

    const teamUrl = "/api/programs/12/management/projects/901/team/";
    const steps = PROGRAM_GUIDES.find(guide => guide.id === "projects-v1")!.steps;
    host().querySelector<HTMLButtonElement>(steps[4].target)!.click();
    harness.detectChanges();
    const teamAction = document.querySelector<HTMLElement>(steps[5].target)!;
    expect(teamAction.textContent).toContain("Посмотреть команду");
    teamAction.click();
    harness.detectChanges();
    const panel = host().querySelector<HTMLElement>('[aria-labelledby="project-team-title"]')!;
    expect(panel.querySelector(steps[6].target)).toBeTruthy();
    expect(panel.textContent).toContain("Загружаем состав команды");
    expect(host().textContent).toContain("Черновик заявки");
    http.expectOne({ method: "GET", url: teamUrl }).flush({
      project_id: 73,
      program_link_id: 999,
      members: [],
    });
    harness.detectChanges();
    expect(panel.textContent).toContain("Не удалось загрузить состав команды");
    button("Повторить").click();
    harness.detectChanges();
    http.expectOne({ method: "GET", url: teamUrl }).flush({
      project_id: 73,
      program_link_id: 901,
      members: [
        {
          id: 14,
          name: "Анна Иванова",
          role: "Руководитель",
          email: "leader@example.test",
          avatar: null,
        },
      ],
    });
    harness.detectChanges();
    expect(panel.textContent).toContain("Участников: 1");
    expect(panel.textContent).toContain("leader@example.test");
    expect(panel.querySelector("a")?.getAttribute("href")).toBe(AppRoutes.profile.detail(14));
    button("Закрыть состав команды").click();
    harness.detectChanges();
    expect(host().querySelector('[aria-labelledby="project-team-title"]')).toBeNull();
    const trigger = host().querySelector<HTMLButtonElement>("app-row-actions button")!;
    expect(document.activeElement).toBe(trigger);
    trigger.click();
    harness.detectChanges();
    expect(document.querySelector('[role="menu"]')).not.toBeNull();
    expect(host().querySelector('[aria-labelledby="project-team-title"]')).toBeNull();
    http.expectNone(teamUrl);
  });

  it("закрывает команду по Escape, когда фокус вне панели, и восстанавливает фокус", async () => {
    setProgram(12);
    await open();
    expectFilters().flush(filters);
    expectProjects().flush(allProjects);
    harness.detectChanges();

    rowAction("Посмотреть команду");
    const request = http.expectOne("/api/programs/12/management/projects/901/team/");
    const searchField = host().querySelector<HTMLInputElement>('input[type="search"]')!;
    searchField.focus();
    searchField.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    harness.detectChanges();
    expect(host().querySelector('[aria-labelledby="project-team-title"]')).toBeNull();
    expect(request.cancelled).toBe(true);
    expect(document.activeElement).toBe(host().querySelector("app-row-actions button"));
  });

  it("показывает недоступную сдачу решения для уже сданного проекта", async () => {
    setProgram(12);
    await open();
    expectFilters().flush(filters);
    expectProjects().flush(allProjects);
    harness.detectChanges();

    host().querySelector<HTMLButtonElement>("app-row-actions button")!.click();
    harness.detectChanges();
    const submit = Array.from(
      document.querySelectorAll<HTMLButtonElement>('[role="menu"] button'),
    ).find(item => item.textContent?.includes("Сдать решение"))!;
    expect(submit.getAttribute("aria-disabled")).toBe("true");
    expect(submit.textContent).toContain("Решение уже сдано");
    submit.click();
    http.expectNone("/api/programs/12/management/projects/901/submit/preview/");
  });

  it("объясняет недоступные действия для программы без кейсов и сдачи решений", async () => {
    setProgram(12);
    await open();
    expectFilters().flush([]);
    expectProjects().flush({
      ...allProjects,
      cases_configured: false,
      submission_applicable: false,
      results: [{ ...row, submitted: false }],
    });
    harness.detectChanges();
    host().querySelector<HTMLButtonElement>("app-row-actions button")!.click();
    harness.detectChanges();
    const menu = document.querySelector('[role="menu"]')!;
    const actions = [
      ["Перейти к оценке", "В программе нет оценивания"],
      ["Сменить кейс", "В программе не настроены кейсы"],
      ["Сдать решение", "В программе нет сдачи решений"],
    ];
    for (const [label, reason] of actions) {
      const action = menu.querySelector(`[aria-label="${label}"]`);
      expect(action?.getAttribute("aria-disabled")).toBe("true");
      expect(action?.textContent).toContain(reason);
    }
    expect(
      Array.from(menu.querySelectorAll('[role="menuitem"]'), item =>
        item.getAttribute("aria-label"),
      ),
    ).toEqual([
      "Посмотреть команду",
      "Перейти к оценке",
      "Открыть презентацию",
      "Сменить кейс",
      "Сдать решение",
      "Открепить от программы",
    ]);
    expect(button("Поля в программе: " + row.project.name).getAttribute("aria-expanded")).toBe(
      "false",
    );
  });

  it("раскрывает метаданные связи и сохраняет формат текста полей", async () => {
    setProgram(12);
    await open();
    expectFilters().flush(filters);
    expectProjects().flush(allProjects);
    harness.detectChanges();
    http.expectNone(fieldsUrl(901));

    openProgramFields();
    harness.detectChanges();
    const fields = http.expectOne({ method: "GET", url: fieldsUrl(901) });
    expect(host().querySelector("#program-project-901 a")?.getAttribute("href")).toBe(
      AppRoutes.projects.detail(73),
    );
    expect(host().textContent).toContain("Анна Иванова");
    expect(host().querySelector('time[datetime="2026-09-20T11:00:00Z"]')).not.toBeNull();
    fields.flush(snapshot);
    harness.detectChanges();
    expect(host().textContent).toContain(snapshot.fields[0].value);
    expect(host().textContent).toContain("Не заполнено");
    expect(host().querySelector("#program-project-901 dd b")).toBeNull();
    expect(host().querySelector(".program-projects__submission")?.textContent).toContain("Сдано");
    const collapse = button("Свернуть поля в программе: " + row.project.name);
    expect(collapse.getAttribute("aria-expanded")).toBe("true");
    expect(collapse.getAttribute("aria-controls")).toBe("program-project-901");
    collapse.click();
    harness.detectChanges();
    expect(host().querySelector("#program-project-901")).toBeNull();
  });

  it("проверяет смену кейса по идентификатору связи и обновляет список и раскрытые детали", async () => {
    const caseUrl = "/api/programs/12/management/projects/901/case/";
    const newCase = "Новый кейс";
    const previewData = {
      current_case: caseName,
      case_name: newCase,
      score_count: 7,
      kept_assignments_count: 4,
      removed_assignments_count: 1,
      removed_experts: ["Алексей Петров"],
      preview_token: "first-preview",
    };
    const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]')!;
    const dialogButton = (label: string) =>
      Array.from(dialog().querySelectorAll("button")).find(
        item => item.textContent?.trim() === label,
      )!;

    setProgram(12);
    await open();
    expectFilters().flush(filters);
    expectProjects().flush(allProjects);
    harness.detectChanges();
    openProgramFields();
    harness.detectChanges();
    http.expectOne(fieldsUrl(901)).flush(snapshot);
    harness.detectChanges();

    async function openDialog() {
      rowAction("Сменить кейс");
      harness.detectChanges();
      http.expectOne({ method: "GET", url: caseUrl }).flush({
        current_case: caseName,
        case_options: [caseName, newCase],
      });
      await new Promise(resolve => setTimeout(resolve, 0));
      harness.detectChanges();
      expect(dialog().textContent).toContain(caseName);
      const select = dialog().querySelector("select")!;
      expect(Array.from(select.options, option => option.value)).toEqual(["", caseName, newCase]);
      expect(select.options[1].disabled).toBe(true);
      expect(select.options[1].textContent).toContain("(текущий)");
      expect(select.value).toBe("");
      expect(select.selectedOptions[0].textContent).toContain("Выберите кейс");
      http.expectNone({ method: "POST", url: caseUrl + "preview/" });
      select.value = newCase;
      select.dispatchEvent(new Event("change"));
      harness.detectChanges();
    }

    function preview(token: string): void {
      expect(dialogButton("Сменить кейс").disabled).toBe(true);
      http.expectNone({ method: "POST", url: caseUrl + "apply/" });
      const request = http.expectOne({ method: "POST", url: caseUrl + "preview/" });
      expect(request.request.body).toEqual({ case_name: newCase });
      request.flush({ ...previewData, preview_token: token });
      harness.detectChanges();
    }

    await openDialog();
    preview("cancelled-preview");
    const text = dialog().textContent;
    expect(text).toContain("Сохранятся оценки — 7");
    expect(text).toContain("Сохранятся назначения экспертов — 4");
    expect(text).toContain("Будет снято назначений экспертов без оценки: 1");
    expect(text).toContain("Алексей Петров");
    dialogButton("Отмена").click();
    harness.detectChanges();
    expect(dialog()).toBeNull();
    http.expectNone({ method: "POST", url: caseUrl + "apply/" });

    await openDialog();
    preview("stale-preview");
    dialogButton("Сменить кейс").click();
    harness.detectChanges();
    const stale = http.expectOne({ method: "POST", url: caseUrl + "apply/" });
    expect(stale.request.body).toEqual({ case_name: newCase, preview_token: "stale-preview" });
    stale.flush({}, { status: 409, statusText: "Conflict" });
    harness.detectChanges();
    expect(dialog().querySelector('[role="alert"]')?.textContent).toContain(
      "Проверьте последствия ещё раз",
    );
    expect(dialogButton("Сменить кейс").disabled).toBe(true);

    dialogButton("Проверить повторно").click();
    harness.detectChanges();
    preview("fresh-preview");
    dialogButton("Сменить кейс").click();
    harness.detectChanges();
    const apply = http.expectOne({ method: "POST", url: caseUrl + "apply/" });
    expect(apply.request.body).toEqual({ case_name: newCase, preview_token: "fresh-preview" });
    apply.flush({ case_name: newCase });
    harness.detectChanges();
    expect(dialog()).toBeNull();
    expectProjects().flush({
      ...allProjects,
      results: [{ ...row, case: { kind: "selected", name: newCase } }],
    });
    harness.detectChanges();
    http.expectOne(fieldsUrl(901)).flush({
      ...snapshot,
      fields: [{ ...snapshot.fields[0], value: "Актуальные данные" }],
    });
    harness.detectChanges();
    expect(host().querySelector('[data-label="Кейс"]')?.textContent).toContain(newCase);
    expect(host().querySelector("#program-project-901")?.textContent).toContain(
      "Актуальные данные",
    );
  });

  const submitUrl = "/api/programs/12/management/projects/901/submit/";
  const unsubmitted = {
    ...allProjects,
    results: [{ ...row, submitted: false, submitted_at: null }],
  };
  const submitPreview = {
    project_name: row.project.name,
    submitted: false,
    submitted_at: null,
    deadline: "2026-09-10T11:00:00Z",
    after_deadline: true,
    team_size: 3,
    team_eligible: true,
    required_fields: [{ label: "Презентация", ready: true }],
    errors: [],
    can_submit: true,
    preview_token: "stale-token",
  };

  function submitDialog() {
    return document.querySelector<HTMLElement>('[aria-labelledby="project-submit-title"]');
  }

  function submitDialogButton(label: string) {
    return Array.from(submitDialog()!.querySelectorAll("button")).find(
      item => item.textContent?.trim() === label,
    )!;
  }

  async function openSubmitDialog() {
    openProgramFields();
    harness.detectChanges();
    http.expectOne(fieldsUrl(901)).flush(snapshot);
    harness.detectChanges();
    rowAction("Сдать решение");
    harness.detectChanges();
    await new Promise(resolve => setTimeout(resolve, 0));
    harness.detectChanges();
    return http.expectOne({ method: "GET", url: submitUrl + "preview/" });
  }

  it("подтверждает позднюю сдачу по связи, проверяет проект заново при конфликте и обновляет детали", async () => {
    setProgram(12);
    await open();
    expectFilters().flush([]);
    expectProjects().flush(unsubmitted);
    harness.detectChanges();
    expect(button("Сдать решение")).toBeUndefined();

    const preview = await openSubmitDialog();
    preview.flush(submitPreview);
    harness.detectChanges();
    expect(submitDialog()?.querySelector('[aria-label="Закрыть действие"]')).toBeTruthy();
    expect(submitDialog()?.textContent).toContain("Проект готов к сдаче.");
    expect(submitDialog()?.textContent).toContain("Срок сдачи прошёл");
    expect(submitDialog()?.textContent).toContain("делаете исключение для этого проекта");
    expect(submitDialog()?.textContent).toContain("Участников в команде — 3");
    expect(submitDialog()?.textContent).toContain("Презентация — заполнено");

    const confirm = submitDialogButton("Сдать решения");
    confirm.click();
    confirm.click();
    harness.detectChanges();
    const stale = http.expectOne({ method: "POST", url: submitUrl + "apply/" });
    expect(stale.request.body).toEqual({ preview_token: "stale-token" });
    stale.flush({}, { status: 409, statusText: "Conflict" });
    harness.detectChanges();
    expect(submitDialog()?.querySelector('[role="alert"]')?.textContent).toContain(
      "Проверьте готовность проекта ещё раз",
    );
    expect(submitDialogButton("Сдать решения").disabled).toBe(true);

    submitDialogButton("Проверить повторно").click();
    harness.detectChanges();
    http.expectOne({ method: "GET", url: submitUrl + "preview/" }).flush({
      ...submitPreview,
      preview_token: "fresh-token",
    });
    harness.detectChanges();
    submitDialogButton("Сдать решения").click();
    harness.detectChanges();
    const apply = http.expectOne({ method: "POST", url: submitUrl + "apply/" });
    expect(apply.request.body).toEqual({ preview_token: "fresh-token" });
    apply.flush({ submitted: true, submitted_at: row.submitted_at, already_submitted: false });
    harness.detectChanges();
    expect(submitDialog()).toBeNull();

    expectProjects().flush(allProjects);
    harness.detectChanges();
    http.expectOne(fieldsUrl(901)).flush({ ...snapshot, submitted: true });
    harness.detectChanges();
    expect(host().querySelector(".program-projects__submission")?.textContent).toContain("Сдано");
    expect(host().querySelector("#program-project-901")?.textContent).toContain("Ответ программы");
    expect(button("Сдать решение")).toBeUndefined();
  });

  it("показывает статус команды, незаполненные поля и причины блокировки без возможности сдачи", async () => {
    setProgram(12);
    await open();
    expectFilters().flush([]);
    expectProjects().flush(unsubmitted);
    harness.detectChanges();

    const preview = await openSubmitDialog();
    preview.flush({
      ...submitPreview,
      after_deadline: false,
      team_eligible: false,
      required_fields: [{ label: "Презентация", ready: false }],
      errors: ["Зарегистрируйте команду."],
      can_submit: false,
      preview_token: null,
    });
    harness.detectChanges();
    expect(submitDialog()?.textContent).not.toContain("Срок сдачи прошёл");
    expect(submitDialog()?.textContent).toContain("Проект пока не готов к сдаче.");
    expect(submitDialog()?.textContent).toContain("Команда не соответствует требованиям");
    expect(submitDialog()?.textContent).toContain("Презентация — не заполнено");
    expect(submitDialog()?.textContent).toContain("Зарегистрируйте команду.");
    expect(submitDialogButton("Сдать решения").disabled).toBe(true);
    submitDialogButton("Отмена").click();
    harness.detectChanges();
    expect(submitDialog()).toBeNull();
    http.expectNone({ method: "POST", url: submitUrl + "apply/" });
  });

  it("скрывает ручную сдачу в неконкурсной программе", async () => {
    setProgram(12);
    await open();
    expectFilters().flush([]);
    expectProjects().flush({ ...unsubmitted, submission_applicable: false });
    harness.detectChanges();
    openProgramFields();
    harness.detectChanges();
    http.expectOne(fieldsUrl(901)).flush(snapshot);
    harness.detectChanges();

    expect(button("Сдать решение")).toBeUndefined();
    http.expectNone(submitUrl + "preview/");
  });
  const detachUrl = "/api/programs/12/management/projects/901/detach/";
  const detachPreview = {
    project_name: row.project.name,
    removed_assignments_count: 2,
    removed_experts: ["Алексей Петров", "Мария Соколова"],
    score_count: 3,
    in_ranking: true,
    field_value_count: 4,
    preview_token: "stale-token",
  };

  function detachDialog() {
    return document.querySelector<HTMLElement>('[aria-labelledby="project-detach-title"]');
  }

  function detachDialogButton(label: string) {
    return Array.from(detachDialog()!.querySelectorAll("button")).find(
      item => item.textContent?.trim() === label,
    )!;
  }

  async function openDetachDialog() {
    openProgramFields();
    harness.detectChanges();
    http.expectOne(fieldsUrl(901)).flush(snapshot);
    harness.detectChanges();
    rowAction("Открепить от программы");
    harness.detectChanges();
    await new Promise(resolve => setTimeout(resolve, 0));
    harness.detectChanges();
    return http.expectOne({ method: "GET", url: detachUrl + "preview/" });
  }

  it("отвязывает проект по идентификатору связи после актуальной проверки последствий", async () => {
    setProgram(12);
    await open();
    expectFilters().flush([]);
    expectProjects().flush(allProjects);
    harness.detectChanges();
    expect(button("Открепить от программы")).toBeUndefined();

    const preview = await openDetachDialog();
    expect(detachDialog()?.querySelector('[role="status"]:not([appAlert])')?.textContent).toContain(
      "Проверяем проекты",
    );
    expect(detachDialogButton("Открепить проект").disabled).toBe(true);
    preview.flush(detachPreview);
    harness.detectChanges();

    const consequences = detachDialog()?.textContent;
    expect(consequences).toContain("Проект исчезнет из результатов программы");
    expect(consequences).toContain("команда и аккаунты участников сохранятся");
    expect(consequences).toContain("Сохранённые оценки останутся");
    expect(consequences).toContain("Количество оценок — 3");
    expect(consequences).toContain("назначения экспертов этой программы — 2");
    expect(consequences).toContain("Алексей Петров");
    expect(consequences).toContain("Мария Соколова");
    expect(consequences).toContain("ответы в полях проекта этой программы — 4");

    const confirm = detachDialogButton("Открепить проект");
    confirm.click();
    confirm.click();
    harness.detectChanges();
    expect(detachDialogButton("Отмена").disabled).toBe(true);
    expect(detachDialog()?.querySelector('[role="status"]:not([appAlert])')?.textContent).toContain(
      "Открепляем проект",
    );
    const stale = http.expectOne({ method: "POST", url: detachUrl + "apply/" });
    expect(stale.request.body).toEqual({ preview_token: "stale-token" });
    stale.flush({}, { status: 409, statusText: "Conflict" });
    harness.detectChanges();
    expect(detachDialog()?.querySelector('[role="alert"]')?.textContent).toContain(
      "Проверьте последствия ещё раз",
    );
    expect(detachDialogButton("Открепить проект").disabled).toBe(true);

    detachDialogButton("Проверить повторно").click();
    harness.detectChanges();
    http.expectOne({ method: "GET", url: detachUrl + "preview/" }).flush({
      ...detachPreview,
      preview_token: "fresh-token",
    });
    harness.detectChanges();
    detachDialogButton("Открепить проект").click();
    harness.detectChanges();
    const apply = http.expectOne({ method: "POST", url: detachUrl + "apply/" });
    expect(apply.request.body).toEqual({ preview_token: "fresh-token" });
    apply.flush({ detached: true });
    harness.detectChanges();
    expect(detachDialog()).toBeNull();
    expect(host().querySelector("#program-project-901")).toBeNull();
    http.expectNone(fieldsUrl(901));

    expectProjects().flush({ ...allProjects, count: 0, results: [] });
    harness.detectChanges();
    expect(host().textContent).toContain("В программе пока нет проектов");
  });

  it("показывает ошибку проверки, отсутствие в результатах и разрешает отмену", async () => {
    setProgram(12);
    await open();
    expectFilters().flush([]);
    expectProjects().flush({
      ...allProjects,
      cases_configured: false,
      submission_applicable: false,
    });
    harness.detectChanges();

    const initialPreview = await openDetachDialog();
    initialPreview.flush({}, { status: 403, statusText: "Forbidden" });
    harness.detectChanges();
    expect(detachDialog()?.querySelector('[role="alert"]')?.textContent).toContain(
      "У вас нет доступа к откреплению проекта",
    );
    expect(detachDialogButton("Открепить проект").disabled).toBe(true);

    detachDialogButton("Проверить повторно").click();
    harness.detectChanges();
    http.expectOne({ method: "GET", url: detachUrl + "preview/" }).flush({
      ...detachPreview,
      removed_assignments_count: 0,
      removed_experts: [],
      score_count: 0,
      in_ranking: false,
      field_value_count: 0,
    });
    harness.detectChanges();
    expect(detachDialog()?.textContent).toContain("Проекта нет в результатах программы");
    expect(detachDialog()?.textContent).toContain("нет назначений экспертов этой программы");
    expect(detachDialog()?.textContent).not.toContain("Будут удалены ответы");
    detachDialogButton("Отмена").click();
    harness.detectChanges();
    expect(detachDialog()).toBeNull();
    http.expectNone({ method: "POST", url: detachUrl + "apply/" });
  });

  it.each(["program_id", "project_id", "program_link_id"] as const)(
    "отклоняет ответ с несовпадающим %s",
    async key => {
      setProgram(12);
      await open();
      expectFilters().flush(filters);
      expectProjects().flush(allProjects);
      harness.detectChanges();
      openProgramFields();
      harness.detectChanges();
      http.expectOne(fieldsUrl(901)).flush({ ...snapshot, [key]: 999 });
      harness.detectChanges();

      expect(host().textContent).toContain("Получены данные другой записи.");
      expect(host().textContent).not.toContain("Ответ программы");
      button("Повторить").click();
      harness.detectChanges();
      http.expectOne(fieldsUrl(901)).flush(snapshot);
      harness.detectChanges();
      expect(host().textContent).toContain("Ответ программы");
    },
  );

  it("сбрасывает фильтры и отменяет открытые детали при смене программы", async () => {
    setProgram(12);
    await open();
    expectFilters().flush(filters);
    expectProjects().flush(allProjects);
    harness.detectChanges();
    await search("город");
    expectProjects({ search: "город" }).flush(allProjects);
    harness.detectChanges();
    openProgramFields();
    harness.detectChanges();
    const oldDetail = http.expectOne(fieldsUrl(901));

    await open(13);
    expect(oldDetail.cancelled).toBe(true);
    expect(host().textContent).not.toContain("Умный город");
    http.expectNone(listUrl(13));

    setProgram(13);
    harness.detectChanges();
    expectFilters(13).flush([]);
    expectProjects({}, 13).flush({
      ...allProjects,
      cases_configured: false,
      submission_applicable: false,
      results: [{ ...row, program_project_id: 902, case: { kind: "without_case", name: null } }],
    });
    harness.detectChanges();
    expect(host().querySelector("input")?.value).toBe("");
    expect(host().querySelector(".program-projects__submission")?.textContent).toContain(
      "Не применяется",
    );
    expect(host().querySelector("#program-project-901")).toBeNull();
    openProgramFields();
    harness.detectChanges();
    http.expectOne(fieldsUrl(902)).flush({
      ...snapshot,
      program_id: 13,
      program_link_id: 902,
      fields: [],
    });
    harness.detectChanges();
    expect(host().textContent).toContain("В программе нет дополнительных полей проекта.");
  });

  it("ограничивает прямой вход и отменяет запросы, когда отозвана роль организатора", async () => {
    setProgram(12, false);
    await open();
    expect(host().textContent).toContain("доступен только организаторам");
    expect(button("Выгрузить проекты в Excel")).toBeUndefined();
    http.expectNone(req => req.url.startsWith("/api/programs/"));

    setProgram(12);
    harness.detectChanges();
    expectFilters().flush(filters);
    expectProjects().flush(allProjects);
    harness.detectChanges();
    openProgramFields();
    harness.detectChanges();
    const detail = http.expectOne(fieldsUrl(901));

    setProgram(12, false);
    harness.detectChanges();
    expect(detail.cancelled).toBe(true);
    expect(host().textContent).toContain("доступен только организаторам");
    expect(host().textContent).not.toContain("Умный город");
    http.expectNone(req => req.url.startsWith("/api/programs/"));
  });
});
