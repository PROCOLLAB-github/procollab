/** @format */

import { SnackbarService } from "@domain/shared/snackbar.service";
import { ProgramRepositoryPort } from "@domain/program/ports/program.repository.port";

import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { By } from "@angular/platform-browser";
import { TooltipComponent } from "@ui/primitives/tooltip/tooltip.component";
import { ExportFileInfoService } from "@api/export-file/facades/export-file-info.service";
import { ProgramDetailMainUIInfoService } from "@api/program/facades/detail/ui/program-detail-main-ui-info.service";
import { Program } from "@domain/program/program.model";
import { ApiService } from "@corelib";
import { ProgramAnalyticsInfoService } from "@api/program/facades/detail/program-analytics-info.service";
import { ProgramAnalyticsOverview } from "@domain/program/program-analytics.model";
import { initial } from "@domain/shared/async-state";
import { ProgramAnalyticsComponent } from "./analytics.component";
import { exportRegions } from "@utils/export-regions";
import { GetProgramManagerAssignmentsUseCase } from "@api/program/use-cases/get-program-manager-assignments.use-case";
import { GetProgramManagerAssignmentScoresUseCase } from "@api/program/use-cases/get-program-manager-assignment-scores.use-case";
import { GetProgramManagerParticipantsWithoutTeamUseCase } from "@api/program/use-cases/get-program-manager-participants-without-team.use-case";
import { GetProgramManagerProjectsAwaitingEvaluationUseCase } from "@api/program/use-cases/get-program-manager-projects-awaiting-evaluation.use-case";
import { GetProgramManagerProjectsNotSubmittedUseCase } from "@api/program/use-cases/get-program-manager-projects-not-submitted.use-case";
import { provideRouter } from "@angular/router";
import { of } from "rxjs";
import { ok } from "@domain/shared/result.type";
import { delayedExpert, scoreDetail } from "@domain/program/program-analytics-assignment.fixture";
import { AnalyticsDrilldownComponent } from "./drilldown/analytics-drilldown.component";
import { ProgramScheduleDates } from "@utils/program-deadlines";

const { writeCases, saveCases } = vi.hoisted(() => ({ writeCases: vi.fn(), saveCases: vi.fn() }));
vi.mock("write-excel-file/browser", () => ({ default: writeCases }));
vi.mock("@utils/export-regions", () => ({ exportRegions: vi.fn().mockResolvedValue(undefined) }));

vi.mock("chart.js", async importOriginal => {
  const actual = await importOriginal<typeof import("chart.js")>();
  return {
    ...actual,
    Chart: Object.assign(
      vi.fn(function (_canvas, config) {
        return {
          data: config.data,
          options: config.options,
          update: vi.fn(),
          destroy: vi.fn(),
          resize: vi.fn(),
          setActiveElements: vi.fn(),
          draw: vi.fn(),
        };
      }),
      { register: vi.fn() },
    ),
  };
});

function activity(count = 30, allZero = false): ProgramAnalyticsOverview["activity"] {
  return Array.from({ length: count }, (_, index) => ({
    date: `2026-08-${String(index + 1).padStart(2, "0")}`,
    registrations: allZero ? 0 : index % 4,
    submittedSolutions: allZero ? 0 : index % 3,
  }));
}

function overview(overrides: Partial<ProgramAnalyticsOverview> = {}): ProgramAnalyticsOverview {
  return {
    summary: {
      participants: { total: 18 },
      projects: { total: 7 },
      experts: { total: 4 },
      regions: {
        total: 2,
        items: [
          { name: "Москва", count: 5 },
          { name: "Казань", count: 2 },
        ],
      },
      participantRegions: {
        total: 2,
        items: [
          { name: "Москва", count: 12 },
          { name: "Набережные Челны", count: 2 },
        ],
      },
    },
    participantFunnel: {
      registrations: 20,
      uniqueParticipants: 18,
      visitedParticipants: 16,
      withTeam: 12,
      projectCreators: 7,
      submittedProjectCreators: 2,
    },
    solutionFunnel: { created: 7, notSubmitted: 1, submitted: 6, evaluated: 4 },
    evaluationStatus: {
      mode: "open",
      maxEvaluationsPerProject: 3,
      assignments: { total: 8, pending: 3, evaluated: 5 },
      projects: {
        submitted: 6,
        awaitingEvaluation: 2,
        partiallyEvaluated: 0,
        evaluated: 4,
      },
    },
    attention: {
      participantsWithoutTeam: 6,
      projectsAwaitingEvaluation: 2,
      projectsNotSubmitted: { applicable: false, total: 0 },
      delayedExperts: { total: 0, items: [] },
    },
    activity: activity(),
    cases: {
      configured: true,
      submissionApplicable: true,
      items: [
        { name: "Case A", participantsTotal: 7, projectsTotal: 3, notSubmitted: 1, submitted: 2 },
        { name: "Case B", participantsTotal: 4, projectsTotal: 1, notSubmitted: 0, submitted: 1 },
        { name: "Case C", participantsTotal: 0, projectsTotal: 0, notSubmitted: 0, submitted: 0 },
      ],
      withoutCase: { participantsTotal: 3, projectsTotal: 2, notSubmitted: 2, submitted: 0 },
    },
    ...overrides,
  };
}

describe("ProgramAnalyticsComponent", () => {
  const program = signal<Program | undefined>(undefined);
  const data = signal<ProgramAnalyticsOverview | null>(overview());
  const pending = signal(false);
  const failed = signal(false);
  const error = signal<any>(null);
  const analytics = {
    programId: signal<number | null>(12),
    programName: signal("Тестовая программа"),
    scheduleDates: signal<ProgramScheduleDates | null>(null),
    data,
    pending,
    failed,
    error,
    initialize: vi.fn(),
    retry: vi.fn(),
  };
  const exports = {
    loadingExports$: signal(initial()),
    downloadProgram: vi.fn(),
    downloadProjects: vi.fn(),
    downloadSubmittedProjects: vi.fn(),
    downloadRates: vi.fn(),
  };

  beforeEach(() => {
    saveCases.mockReset().mockResolvedValue(undefined);
    writeCases.mockReset().mockReturnValue({ toFile: saveCases });
    vi.mocked(exportRegions).mockReset().mockResolvedValue(undefined);
    vi.stubGlobal("matchMedia", () => ({
      matches: true,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    program.set({ ...Program.default(), id: 12, name: "Тестовая программа", isUserManager: true });
    data.set(overview());
    analytics.programId.set(12);
    analytics.scheduleDates.set(null);
    pending.set(false);
    failed.set(false);
    error.set(null);
    analytics.initialize.mockClear();
    analytics.retry.mockClear();
    exports.downloadProjects.mockClear();
    exports.downloadProgram.mockClear();
    exports.downloadSubmittedProjects.mockClear();
    exports.downloadRates.mockClear();

    TestBed.configureTestingModule({
      imports: [ProgramAnalyticsComponent],
      providers: [
        {
          provide: ProgramRepositoryPort,
          useValue: { getCaseProjects: () => of({}), exportCaseProjects: vi.fn() },
        },
        provideRouter([]),
        { provide: ProgramDetailMainUIInfoService, useValue: { program } },
        { provide: ApiService, useValue: { get: () => of({ seen: [] }) } },
        { provide: GetProgramManagerProjectsNotSubmittedUseCase, useValue: { execute: vi.fn() } },
        {
          provide: GetProgramManagerParticipantsWithoutTeamUseCase,
          useValue: { execute: vi.fn() },
        },
        {
          provide: GetProgramManagerProjectsAwaitingEvaluationUseCase,
          useValue: { execute: vi.fn() },
        },
        {
          provide: GetProgramManagerAssignmentsUseCase,
          useValue: { execute: vi.fn().mockReturnValue(of(ok([]))) },
        },
        {
          provide: GetProgramManagerAssignmentScoresUseCase,
          useValue: { execute: vi.fn().mockReturnValue(of(ok(scoreDetail()))) },
        },
      ],
    })
      .overrideComponent(ProgramAnalyticsComponent, {
        set: {
          providers: [
            {
              provide: ProgramRepositoryPort,
              useValue: { getCaseProjects: () => of({}), exportCaseProjects: vi.fn() },
            },
            { provide: ProgramAnalyticsInfoService, useValue: analytics },
            { provide: ExportFileInfoService, useValue: exports },
          ],
        },
      })
      .compileComponents();
  });

  it.each([true, false])(
    "выгружает все кейсы по данным обзора, включая свёрнутые, со сдачей %s",
    async applicable => {
      const cases = overview().cases;
      cases.items = Array.from({ length: 10 }, (_, i) => ({
        ...cases.items[0],
        name: i === 9 ? "=A1" : "Кейс " + i,
      }));
      cases.submissionApplicable = applicable;
      data.set(overview({ cases }));
      const fixture = TestBed.createComponent(ProgramAnalyticsComponent);
      fixture.detectChanges();
      const host = fixture.nativeElement as HTMLElement;
      expect(host.querySelectorAll(".cases-card__list li").length).toBe(8);
      const trigger = host.querySelector<HTMLButtonElement>(
        '[aria-label="Скачать сводку по кейсам в Excel"]',
      )!;
      trigger.click();
      trigger.click();
      await vi.waitFor(() => expect(saveCases).toHaveBeenCalledWith("program-12-cases.xlsx"));
      expect(writeCases).toHaveBeenCalledTimes(1);
      const [sheet, options] = writeCases.mock.calls[0];
      const values = sheet.map((row: { value: string | number }[]) => row.map(cell => cell.value));
      expect(options.sheet).toBe("Кейсы");
      expect(values).toHaveLength(12);
      expect(values[0]).toEqual(
        applicable ? ["Кейс", "Проекты", "Сдано", "Участники"] : ["Кейс", "Проекты", "Участники"],
      );
      expect(values[10]).toEqual(applicable ? ["=A1", 3, 2, 7] : ["=A1", 3, 7]);
      expect(sheet[10][0].type).toBe(String);
      expect(values[11]).toEqual(
        applicable ? ["Без выбранного кейса", 2, 0, 3] : ["Без выбранного кейса", 2, 3],
      );
    },
  );

  it("повторяет выгрузку после ошибки и не выгружает пустой список", async () => {
    const error = vi.spyOn(TestBed.inject(SnackbarService), "error");
    saveCases.mockRejectedValueOnce(new Error("details"));
    const fixture = TestBed.createComponent(ProgramAnalyticsComponent);
    fixture.detectChanges();
    const trigger = fixture.nativeElement.querySelector(
      '[aria-label="Скачать сводку по кейсам в Excel"]',
    ) as HTMLButtonElement;
    trigger.click();
    await vi.waitFor(() =>
      expect(error).toHaveBeenCalledWith("Не удалось выгрузить кейсы. Повторите попытку."),
    );
    fixture.detectChanges();
    expect(trigger.disabled).toBe(false);
    trigger.click();
    await vi.waitFor(() => expect(saveCases).toHaveBeenCalledTimes(2));
    const cases = overview().cases;
    data.set(
      overview({
        cases: { ...cases, items: [], withoutCase: { ...cases.withoutCase, projectsTotal: 0 } },
      }),
    );
    fixture.detectChanges();
    expect(trigger.disabled).toBe(true);
    error.mockRestore();
  });

  it("открывает подсказку показателя с клавиатуры и закрывает по Escape", () => {
    const fixture = TestBed.createComponent(ProgramAnalyticsComponent);
    fixture.detectChanges();
    const hint = fixture.nativeElement.querySelector(
      '.summary-card app-tooltip [role="button"]',
    ) as HTMLElement;
    expect(hint.tabIndex).toBe(0);
    for (const key of ["Enter", " "]) {
      hint.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
      fixture.detectChanges();
      expect(hint.getAttribute("aria-expanded")).toBe("true");
      hint.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      fixture.detectChanges();
      expect(hint.getAttribute("aria-expanded")).toBe("false");
    }
  });

  it("показывает ссылки на списки только в контексте программы организатора", () => {
    const fixture = TestBed.createComponent(ProgramAnalyticsComponent);
    const host = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    const heading = host.querySelector("app-program-management-header")!;
    const destinations = Array.from(heading.querySelectorAll("nav a")).map(link =>
      link.getAttribute("href"),
    );
    expect(destinations).toEqual([
      "/office/program/12/management/analytics",
      "/office/program/12/management/participants",
      "/office/program/12/management/projects",
      "/office/program/12/management/settings?tab=criteria",
      "/office/program/12/management/settings",
    ]);
    expect(heading.querySelector('[aria-current="page"]')?.textContent?.trim()).toBe("Обзор");

    program.set({ ...Program.default(), id: 12, isUserMember: true, isUserExpert: true });
    fixture.detectChanges();
    expect(host.querySelector("app-program-management-header")).toBeNull();
  });

  describe("cases from manager overview", () => {
    it("не показывает общую выгрузку и не запрашивает проекты до открытия кейса", () => {
      const fixture = TestBed.createComponent(ProgramAnalyticsComponent);
      const repo = fixture.debugElement.injector.get(ProgramRepositoryPort);
      const list = vi.spyOn(repo, "getCaseProjects");
      fixture.detectChanges();

      const card = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(
        '[data-testid="cases-card"]',
      )!;
      expect(card.textContent).not.toContain("Выгрузить все проекты");
      expect(card.textContent).not.toContain("Проверяем доступность выгрузки");
      expect(list).not.toHaveBeenCalled();
    });

    it.each([0, 2, 3])("клик строки %s передаёт точный scope, включая нулевой кейс", index => {
      const { fixture, rows } = renderCases();
      const drilldown = fixture.debugElement.query(
        By.directive(AnalyticsDrilldownComponent),
      ).componentInstance;
      const open = vi.spyOn(drilldown, "openCase").mockImplementation(() => {});
      rows[index].click();
      expect(open).toHaveBeenCalledWith(
        index === 3
          ? { scope: "without_case" }
          : { scope: "selected", caseName: index === 0 ? "Case A" : "Case C" },
        expect.objectContaining({ projectsTotal: index === 0 ? 3 : index === 2 ? 0 : 2 }),
        true,
        rows[index],
      );
    });
    function renderCases() {
      const fixture = TestBed.createComponent(ProgramAnalyticsComponent);
      fixture.detectChanges();
      const card = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(
        '[data-testid="cases-card"]',
      )!;
      return { fixture, card, rows: [...card.querySelectorAll<HTMLElement>(".case-row")] };
    }

    it("places cases before activity in the lower grid", () => {
      const { card } = renderCases();
      const grid = card.parentElement!;
      expect(grid.classList.contains("analytics-bottom")).toBe(true);
      expect([...grid.children].indexOf(card)).toBe(0);
      expect(card.classList.contains("analytics-card")).toBe(true);
      expect(card.classList.contains("cases-card")).toBe(true);
      expect(card.nextElementSibling?.matches(".activity")).toBe(true);
    });

    it("preserves backend counts/order/zero rows and appends withoutCase without mutations", () => {
      const before = JSON.stringify(data());
      const { fixture, card, rows } = renderCases();
      expect(rows.map(row => row.querySelector(".case-row__name")?.textContent)).toEqual([
        "Case A",
        "Case B",
        "Case C",
        "Без выбранного кейса",
      ]);
      expect(rows.map(row => row.querySelector(".case-row__projects strong")?.textContent)).toEqual(
        ["3", "1", "0", "2"],
      );
      expect(
        rows.map(
          row => row.querySelector(".case-row__projects .case-row__mobile-label")?.textContent,
        ),
      ).toEqual(["проекта", "проект", "проектов", "проекта"]);
      expect(
        [...rows[0].querySelectorAll(".case-row__metric strong")].map(el => el.textContent),
      ).toEqual(["2", "7"]);
      expect(rows[0].getAttribute("aria-label")).toBe(
        "Case A: 3 проекта, сдано 2, участников 7. Открыть проекты кейса",
      );
      expect(rows[3].classList.contains("case-row--without-case")).toBe(true);
      expect(
        rows.every(
          row => row.tagName === "BUTTON" && row.getAttribute("aria-haspopup") === "dialog",
        ),
      ).toBe(true);
      expect(JSON.stringify(data())).toBe(before);
      expect(analytics.initialize).toHaveBeenCalledOnce();
      const tooltip = fixture.debugElement.query(By.css(".cases-card app-tooltip"))
        .componentInstance as TooltipComponent;
      expect(tooltip.text()).toBe(
        "Распределение проектов и участников по кейсам программы. Один участник может учитываться в нескольких кейсах.",
      );
    });

    it("normalizes bar widths by total projects, independently of submission share", () => {
      const { rows } = renderCases();
      const width = (index: number) =>
        parseFloat(rows[index].querySelector<HTMLElement>(".case-row__volume")!.style.width);
      expect(width(0)).toBe(100);
      expect(width(1)).toBeCloseTo(100 / 3);
      expect(width(2)).toBe(0);
      expect(width(3)).toBeCloseTo(200 / 3);
      expect(width(3)).toBeGreaterThan(width(1));
    });

    it("includes the visible without-case bucket in the common scale", () => {
      const model = overview();
      model.cases.withoutCase.projectsTotal = 6;
      data.set(model);
      const { rows } = renderCases();
      expect(rows[0].querySelector<HTMLElement>(".case-row__volume")!.style.width).toBe("50%");
      expect(rows[3].querySelector<HTMLElement>(".case-row__volume")!.style.width).toBe("100%");
    });

    it("hides an empty withoutCase bucket", () => {
      const model = overview();
      model.cases.withoutCase.projectsTotal = 0;
      data.set(model);
      const { card, rows } = renderCases();
      expect(rows).toHaveLength(3);
      expect(card.textContent).not.toContain("Без выбранного кейса");
    });

    it.each([
      [false, "Кейсы не настроены для этой программы"],
      [true, "Для программы пока не настроены варианты кейсов"],
    ])("renders controlled empty state when configured=%s", (configured, message) => {
      const model = overview();
      model.cases.configured = configured;
      model.cases.items = [];
      data.set(model);
      const { card, rows } = renderCases();
      expect(rows).toHaveLength(1);
      expect(card.querySelector(".analytics-empty-state.text-body-10")?.textContent).toBe(message);
      expect(card.textContent).toContain("Без выбранного кейса");
      expect(rows[0].tagName).toBe("BUTTON");
    });

    it("keeps all configured zero options, without an empty state or fake bar values", () => {
      const model = overview();
      const zero = { participantsTotal: 0, projectsTotal: 0, notSubmitted: 0, submitted: 0 };
      model.cases.items = model.cases.items.map(item => ({ ...item, ...zero }));
      model.cases.withoutCase = zero;
      data.set(model);
      const { card, rows } = renderCases();
      expect(rows).toHaveLength(3);
      expect(card.querySelector(".analytics-empty-state")).toBeNull();
      expect(
        [...card.querySelectorAll<HTMLElement>(".case-row__bar span")].every(
          part => part.style.width === "0%",
        ),
      ).toBe(true);
    });

    it("hides only case submission split for noncompetitive programs, retaining raw metrics", () => {
      const model = overview();
      model.cases.submissionApplicable = false;
      data.set(model);
      const { fixture, card, rows } = renderCases();
      expect(rows).toHaveLength(4);
      expect(card.textContent).toContain("Case A");
      expect(rows[0].querySelector(".case-row__metric strong")?.textContent).toBe("7");
      expect(card.textContent).not.toMatch(/Сдано|Не сдано/);
      expect(rows[0].querySelector<HTMLElement>(".case-row__volume")!.style.width).toBe("100%");
      expect(rows[0].getAttribute("aria-label")).toBe(
        "Case A: 3 проекта, участников 7. Открыть проекты кейса",
      );
      expect(model.cases.items[0].submitted).toBe(2);
      expect(
        fixture.nativeElement.querySelector('[data-testid="solution-funnel"]').textContent,
      ).toContain("Сдано");
    });

    it("shows eight readable cases and reveals all remaining cases on demand", () => {
      const model = overview();
      const longName =
        "Разработка цифрового ассистента для персонализированного образовательного маршрута";
      model.cases.items = Array.from({ length: 20 }, (_, index) => ({
        ...model.cases.items[0],
        name: `${longName} ${index + 1}`,
      }));
      model.cases.withoutCase.projectsTotal = 0;
      data.set(model);
      const { fixture, card, rows } = renderCases();
      expect(rows).toHaveLength(8);
      expect(rows[0].querySelector(".case-row__name")?.textContent).toBe(`${longName} 1`);
      const expand = card.querySelector<HTMLButtonElement>(".cases-card__expand")!;
      expect(expand.getAttribute("aria-expanded")).toBe("false");
      expect(expand.getAttribute("aria-controls")).toBe(card.querySelector("ul")?.id);
      expand.click();
      fixture.detectChanges();
      expect(card.querySelectorAll(".case-row")).toHaveLength(20);
      expect(expand.getAttribute("aria-expanded")).toBe("true");
      expand.click();
      fixture.detectChanges();
      expect(card.querySelectorAll(".case-row")).toHaveLength(8);
    });
  });

  it("показывает authoritative summary и реальный разрез регионов", () => {
    const fixture = TestBed.createComponent(ProgramAnalyticsComponent);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;

    expect(analytics.initialize).toHaveBeenCalledOnce();
    expect(root.textContent).not.toContain(
      "Сводка пути участников от регистрации до экспертной оценки.",
    );
    expect(root.textContent?.toLowerCase()).not.toContain("обезличенная");
    expect(root.querySelector('[data-testid="summary-participants"]')?.textContent).toContain("18");
    expect(root.querySelector('[data-testid="summary-projects"]')?.textContent).toContain("7");
    expect(root.querySelector('[data-testid="summary-submitted-projects"]')?.textContent).toContain(
      "Сдано",
    );
    expect(root.querySelector('[data-testid="summary-submitted-projects"]')?.textContent).toContain(
      "6",
    );
    expect(
      root.querySelector('[data-testid="summary-participants-per-project"]')?.textContent,
    ).toContain("Команда");
    expect(root.textContent).not.toContain("Участников на проект");
    expect(
      root.querySelector('[data-testid="summary-participants-per-project"]')?.textContent,
    ).toContain("2,6");
    expect(root.querySelector('[data-testid="summary-team"]')).toBeNull();
    expect(root.querySelector('[data-testid="summary-regions"]')).toBeNull();
    expect(root.querySelector('[data-testid="project-regions"]')?.textContent).toContain("Москва");
    expect(root.querySelector('[data-testid="project-regions"]')?.textContent).toContain("Казань");
    expect(root.querySelectorAll('[data-testid="metric-tooltip"]').length).toBe(4);
    const tooltip = fixture.debugElement.query(
      By.css('[data-testid="summary-participants-per-project"] app-tooltip'),
    ).componentInstance as TooltipComponent;
    expect(tooltip.text()).toBe(
      "Среднее количество зарегистрированных участников программы на один проект.",
    );
  });

  it("puts actionable controls before funnels and geographical context in reading order", () => {
    const fixture = TestBed.createComponent(ProgramAnalyticsComponent);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    expect(
      [...root.querySelectorAll("main article[data-testid]")].map(el =>
        el.getAttribute("data-testid"),
      ),
    ).toEqual([
      "summary-participants",
      "summary-projects",
      "summary-submitted-projects",
      "summary-participants-per-project",
      "attention-block",
      "program-deadlines",
      "participant-funnel",
      "solution-funnel",
      "evaluation-statuses",
      "cases-card",
      "activity-dynamics",
      "project-regions",
      "participant-regions",
    ]);
  });

  describe("program deadlines", () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it("shows actual dates and the effective submission fallback beside attention", () => {
      analytics.scheduleDates.set({
        datetimeRegistrationEnds: "2026-10-17T18:00:00+03:00",
        datetimeProjectSubmissionEnds: null,
        datetimeEvaluationEnds: "invalid",
      });
      const fixture = TestBed.createComponent(ProgramAnalyticsComponent);
      fixture.detectChanges();
      const root = fixture.nativeElement as HTMLElement;
      const card = root.querySelector<HTMLElement>('[data-testid="program-deadlines"]')!;
      expect(card.querySelectorAll("time")).toHaveLength(2);
      expect(card.querySelector('[data-deadline="submission"]')?.textContent).toContain(
        "По сроку регистрации",
      );
      expect(card.textContent).not.toContain("Конец оценивания");
      expect(card.previousElementSibling?.getAttribute("data-testid")).toBe("attention-block");
    });

    it("does not show a submission deadline in a noncompetitive program", () => {
      const base = overview();
      data.set({ ...base, cases: { ...base.cases, submissionApplicable: false } });
      analytics.scheduleDates.set({
        datetimeRegistrationEnds: "2026-10-17T18:00:00Z",
        datetimeProjectSubmissionEnds: "2026-10-18T18:00:00Z",
        datetimeEvaluationEnds: "2026-10-20T18:00:00Z",
      });
      const fixture = TestBed.createComponent(ProgramAnalyticsComponent);
      fixture.detectChanges();
      const card = fixture.nativeElement.querySelector(
        '[data-testid="program-deadlines"]',
      ) as HTMLElement;
      expect(card.querySelectorAll("time")).toHaveLength(2);
      expect(card.querySelector('[data-deadline="submission"]')).toBeNull();
    });

    it("shows an empty state when no valid dates are available", () => {
      const fixture = TestBed.createComponent(ProgramAnalyticsComponent);
      fixture.detectChanges();
      const card = fixture.nativeElement.querySelector(
        '[data-testid="program-deadlines"]',
      ) as HTMLElement;
      expect(card.textContent).toContain("Сроки программы пока не заданы");
      expect(card.querySelector("time")).toBeNull();
    });

    it("updates an expired deadline while the page stays open and releases the clock on destroy", () => {
      vi.useFakeTimers();
      const now = new Date(2026, 9, 14, 12);
      vi.setSystemTime(now);
      analytics.scheduleDates.set({ datetimeRegistrationEnds: now.toISOString() });
      const fixture = TestBed.createComponent(ProgramAnalyticsComponent);
      fixture.detectChanges();
      const row = fixture.nativeElement.querySelector(
        '[data-deadline="registration"]',
      ) as HTMLElement;
      expect(row.textContent).toContain("Сегодня");
      vi.advanceTimersByTime(60_000);
      fixture.detectChanges();
      expect(row.textContent).toContain("Этап завершен");
      fixture.destroy();
      vi.runOnlyPendingTimers();
      expect(vi.getTimerCount()).toBe(0);
    });
  });

  it.each([
    ["[data-testid=open-all-assignments]", "all"],
    [".evaluation__assignment-action:nth-child(1)", "completed"],
    [".evaluation__assignment-action:nth-child(2)", "pending"],
  ] as const)("метрика %s открывает scope %s с конкретной кнопки", (index, scope) => {
    const fixture = TestBed.createComponent(ProgramAnalyticsComponent);
    fixture.detectChanges();
    const drilldown = fixture.debugElement.query(By.directive(AnalyticsDrilldownComponent))
      .componentInstance as AnalyticsDrilldownComponent;
    const open = vi.spyOn(drilldown, "openAssignments").mockImplementation(() => {});
    const trigger = fixture.nativeElement.querySelector(index) as HTMLButtonElement;
    trigger.click();
    expect(open).toHaveBeenCalledExactlyOnceWith(scope, trigger);
  });

  it("не скрывает назначения несданных проектов, но отключает нулевые метрики", () => {
    const base = overview();
    data.set({
      ...base,
      evaluationStatus: {
        ...base.evaluationStatus,
        assignments: { total: 2, pending: 2, evaluated: 0 },
        projects: { submitted: 0, awaitingEvaluation: 0, partiallyEvaluated: 0, evaluated: 0 },
      },
    });
    const fixture = TestBed.createComponent(ProgramAnalyticsComponent);
    fixture.detectChanges();
    const buttons = fixture.nativeElement.querySelectorAll(
      ".evaluation__assignment-action",
    ) as NodeListOf<HTMLButtonElement>;
    expect(buttons).toHaveLength(2);
    expect(buttons[0].disabled).toBe(true);
    expect(buttons[1].disabled).toBe(false);
    expect(fixture.nativeElement.querySelector("[data-testid=open-all-assignments]").disabled).toBe(
      false,
    );
  });

  it("does not duplicate awaiting work with a delayed experts attention row", () => {
    const base = overview();
    data.set({
      ...base,
      attention: {
        participantsWithoutTeam: 0,
        projectsAwaitingEvaluation: 0,
        projectsNotSubmitted: { applicable: false, total: 0 },
        delayedExperts: { total: 1, items: [delayedExpert()] },
      },
    });
    const fixture = TestBed.createComponent(ProgramAnalyticsComponent);
    fixture.detectChanges();
    const attention = fixture.nativeElement.querySelector('[data-testid="attention-block"]');
    expect(attention.textContent).not.toContain("Эксперты задерживают оценивание");
    expect(attention.querySelector(".attention__empty")?.textContent).toContain(
      "Ничего не требует внимания",
    );
  });

  it.each([
    ["Участники без команды", "participants-without-team", "participantsWithoutTeam"],
    ["Работы без первой оценки", "projects-awaiting-evaluation", "projectsAwaitingEvaluation"],
  ] as const)("%s: button, zero disabled, tooltip отдельно", (label, view, key) => {
    const fixture = TestBed.createComponent(ProgramAnalyticsComponent);
    fixture.detectChanges();
    const drilldown = fixture.debugElement.query(By.directive(AnalyticsDrilldownComponent))
      .componentInstance as AnalyticsDrilldownComponent;
    const open = vi.spyOn(drilldown, "openAttention").mockImplementation(() => {});
    const trigger = Array.from(
      fixture.nativeElement.querySelectorAll(".attention__action") as NodeListOf<HTMLButtonElement>,
    ).find(button => button.textContent?.includes(label))!;
    expect(trigger.disabled).toBe(false);
    expect(trigger.querySelector("app-tooltip")).toBeNull();
    trigger.parentElement!.querySelector<HTMLElement>("app-tooltip")!.click();
    expect(open).not.toHaveBeenCalled();
    trigger.click();
    expect(open).toHaveBeenCalledExactlyOnceWith(view, trigger);
    const current = data()!;
    data.set({ ...current, attention: { ...current.attention, [key]: 0 } });
    fixture.detectChanges();
    expect(trigger.disabled).toBe(true);
    trigger.click();
    expect(open).toHaveBeenCalledTimes(1);
  });

  it("visit attention uses the API count, opens its list, and disables zero", () => {
    const base = overview();
    data.set({
      ...base,
      attention: { ...base.attention, participantsWithoutVisit: 7 },
    });
    const fixture = TestBed.createComponent(ProgramAnalyticsComponent);
    fixture.detectChanges();
    const drilldown = fixture.debugElement.query(By.directive(AnalyticsDrilldownComponent))
      .componentInstance as AnalyticsDrilldownComponent;
    const open = vi.spyOn(drilldown, "openAttention").mockImplementation(() => {});
    const trigger = Array.from(
      fixture.nativeElement.querySelectorAll(".attention__action") as NodeListOf<HTMLButtonElement>,
    ).find(button => button.textContent?.includes("Участники еще не заходили на платформу"))!;
    expect(trigger.querySelector("strong")?.textContent).toBe("7");
    expect(trigger.disabled).toBe(false);
    trigger.click();
    expect(open).toHaveBeenCalledExactlyOnceWith("participants-without-visit", trigger);
    data.set({ ...base, attention: { ...base.attention, participantsWithoutVisit: 0 } });
    fixture.detectChanges();
    expect(trigger.disabled).toBe(true);
    trigger.click();
    expect(open).toHaveBeenCalledTimes(1);
  });

  it("does not invent a visit attention count when the API field is absent", () => {
    const model = overview();
    Object.assign(model.attention, { participantsWithoutOnboarding: 7 });
    data.set(model);
    const fixture = TestBed.createComponent(ProgramAnalyticsComponent);
    fixture.detectChanges();
    expect(
      fixture.nativeElement.querySelector('[data-testid="attention-block"]').textContent,
    ).not.toContain("Участники еще не заходили на платформу");
  });

  it("participants without a visit alone prevent the all-clear attention state", () => {
    const base = overview();
    data.set({
      ...base,
      attention: {
        participantsWithoutVisit: 1,
        participantsWithoutTeam: 0,
        projectsAwaitingEvaluation: 0,
        projectsNotSubmitted: { applicable: false, total: 0 },
        delayedExperts: { total: 0, items: [] },
      },
    });
    const fixture = TestBed.createComponent(ProgramAnalyticsComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector(".attention__empty")).toBeNull();
    data.update(current => ({
      ...current!,
      attention: { ...current!.attention, participantsWithoutVisit: 0 },
    }));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector(".attention__empty")?.textContent).toContain(
      "Ничего не требует внимания",
    );
  });

  it("не дублирует счётчик несданных проектов в блоке внимания", () => {
    const base = overview();
    data.set({
      ...base,
      attention: { ...base.attention, projectsNotSubmitted: { applicable: true, total: 4 } },
    });
    const fixture = TestBed.createComponent(ProgramAnalyticsComponent);
    fixture.detectChanges();
    const buttons = Array.from(
      fixture.nativeElement.querySelectorAll(".attention__action"),
    ) as HTMLButtonElement[];
    expect(buttons.map(button => button.querySelector("span.text-body-10")?.textContent)).toEqual([
      "Участники без команды",
      "Работы без первой оценки",
    ]);
    expect(fixture.nativeElement.textContent).not.toContain("Проекты не сдали решение");
    data.set({
      ...base,
      attention: {
        participantsWithoutTeam: 0,
        projectsAwaitingEvaluation: 0,
        delayedExperts: { total: 0, items: [] },
        projectsNotSubmitted: { applicable: true, total: 4 },
      },
    });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain("Ничего не требует внимания");
  });

  it("non-competitive скрывает строку даже с notSubmitted > 0 и не делает detail request", () => {
    const fixture = TestBed.createComponent(ProgramAnalyticsComponent);
    fixture.detectChanges();
    const drilldown = fixture.debugElement.query(By.directive(AnalyticsDrilldownComponent))
      .componentInstance as AnalyticsDrilldownComponent;
    expect(data()?.solutionFunnel.notSubmitted).toBeGreaterThan(0);
    expect(fixture.nativeElement.textContent).not.toContain("Проекты не сдали решение");
    drilldown.openAttention("projects-not-submitted", document.createElement("button"));
    expect(
      TestBed.inject(GetProgramManagerProjectsNotSubmittedUseCase).execute,
    ).not.toHaveBeenCalled();
  });

  it("renders independent project and participant region cards without normalizing legacy names", () => {
    const fixture = TestBed.createComponent(ProgramAnalyticsComponent);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const cards = root.querySelectorAll(".regions-grid > .regions");
    expect(cards).toHaveLength(2);
    expect(cards[0].querySelector("h2")?.textContent).toBe("Регионы проектов");
    expect(cards[1].querySelector("h2")?.textContent).toBe("Регионы участников");
    const rows = (card: Element) =>
      Array.from(card.querySelectorAll("tbody tr"), row => [
        row.querySelector("th")?.textContent?.trim(),
        row.querySelector("td")?.textContent?.trim(),
      ]);
    expect(rows(cards[0])).toEqual([
      ["Москва", "5"],
      ["Казань", "2"],
    ]);
    expect(rows(cards[1])).toEqual([
      ["Москва", "12"],
      ["Набережные Челны", "2"],
    ]);
  });

  it.each(["regions", "participantRegions"] as const)(
    "shows an independent empty state for %s",
    key => {
      const base = overview();
      data.set({ ...base, summary: { ...base.summary, [key]: { total: 0, items: [] } } });
      const fixture = TestBed.createComponent(ProgramAnalyticsComponent);
      fixture.detectChanges();
      const root = fixture.nativeElement as HTMLElement;
      expect(root.querySelectorAll(".regions .analytics-empty-state")).toHaveLength(1);
      expect(root.querySelectorAll("app-analytics-region-chart")).toHaveLength(1);
      expect(root.querySelector(".regions .analytics-empty-state")?.textContent?.trim()).toBe(
        key === "regions"
          ? "У проектов пока не указаны регионы"
          : "У участников пока не указаны регионы",
      );
    },
  );

  it("считает и форматирует отношение участников программы к проектам", () => {
    const base = overview();
    const fixture = TestBed.createComponent(ProgramAnalyticsComponent);

    data.set({
      ...base,
      summary: {
        ...base.summary,
        participants: { total: 21 },
        projects: { total: 6 },
      },
    });
    fixture.detectChanges();
    const participantsPerProjectValue = () =>
      (fixture.nativeElement as HTMLElement)
        .querySelector('[data-testid="summary-participants-per-project"] .summary-card__value')
        ?.textContent?.trim();
    expect(participantsPerProjectValue()).toBe("3,5");

    data.set({
      ...base,
      summary: {
        ...base.summary,
        participants: { total: 18 },
        projects: { total: 6 },
      },
    });
    fixture.detectChanges();
    expect(participantsPerProjectValue()).toBe("3,0");

    data.set({
      ...base,
      summary: {
        ...base.summary,
        participants: { total: 18 },
        projects: { total: 0 },
      },
    });
    fixture.detectChanges();
    expect(participantsPerProjectValue()).toBe("0,0");
  });

  it("строит воронки только из participantFunnel и solutionFunnel", () => {
    const model = overview();
    model.participantFunnel = {
      ...model.participantFunnel,
      registrations: 11,
      uniqueParticipants: 7,
      visitedParticipants: 6,
      withTeam: 4,
      projectCreators: 3,
    };
    data.set(model);
    const fixture = TestBed.createComponent(ProgramAnalyticsComponent);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const participants = root.querySelector('[data-testid="participant-funnel"]')?.textContent;
    const solutions = root.querySelector('[data-testid="solution-funnel"]')?.textContent;

    expect(participants).toContain("Зарегистрировались");
    expect(participants).not.toContain("Уникальные участники");
    const rows = Array.from(root.querySelectorAll('[data-testid="participant-funnel"] tbody tr'));
    expect(rows.map(row => row.querySelector("th")?.firstChild?.textContent?.trim())).toEqual([
      "Зарегистрировались",
      "Заходили на платформу",
      "Вступили в команду",
    ]);
    expect(rows.map(row => row.querySelector("td")?.textContent?.trim())).toEqual(["7", "6", "4"]);
    expect(data()?.participantFunnel.registrations).toBe(11);
    const tooltips = fixture.debugElement
      .queryAll(By.directive(TooltipComponent))
      .map(element => (element.componentInstance as TooltipComponent).text());
    expect(participants).toContain("Уникальные зарегистрированные участники программы.");
    expect(tooltips.some(text => text.includes("зафиксированное посещение платформы"))).toBe(true);
    expect(tooltips.some(text => text.includes("регистрационные записи"))).toBe(false);
    expect(root.querySelector('[data-testid="attention-block"]')?.textContent).toContain(
      "Участники без команды",
    );
    expect(participants).toContain("Вступили в команду");
    expect(participants).not.toContain("Создали проект");
    expect(participants).not.toContain("Сдали проект");
    const submitted = Array.from(
      root.querySelectorAll('[data-testid="solution-funnel"] tbody tr'),
    ).find(row => row.querySelector("th")?.textContent?.trim().startsWith("Сдано"));
    expect(submitted?.querySelector("td")?.textContent?.trim()).toBe("6");
    expect(solutions).toContain("Создано");
    expect(solutions).not.toMatch(/не сдано|Черновик/i);
    expect(solutions).toContain("Сдано");
    expect(solutions).toContain("Оценено");
    expect(root.querySelector('[data-testid="solution-funnel"] h2')?.textContent?.trim()).toBe(
      "Воронка проектов",
    );
    expect(solutions).not.toContain("Воронка решений");
    expect(root.querySelectorAll('[data-testid="solution-funnel"] tbody tr')).toHaveLength(3);
    expect(
      root.querySelectorAll(
        '[data-testid="participant-funnel"] canvas, [data-testid="solution-funnel"] canvas',
      ),
    ).toHaveLength(2);
  });

  it("учитывает квоту в пояснении и поддерживает старый ответ без неё", () => {
    const model = overview();
    model.evaluationStatus.mode = "distributed";
    model.evaluationStatus.requiredEvaluators = 3;
    data.set(model);
    const fixture = TestBed.createComponent(ProgramAnalyticsComponent);
    fixture.detectChanges();
    const hint = () =>
      fixture.componentInstance["attention"]().find(item => item.key === "awaiting-evaluation")!
        .tooltip;
    expect(hint()).toContain("нужное число полных оценок от разных экспертов");
    const detail = fixture.debugElement.query(By.directive(AnalyticsDrilldownComponent))
      .componentInstance as AnalyticsDrilldownComponent;
    expect(detail.awaitingTitle()).toBe("Работы ожидают оценивания");
    data.set({
      ...model,
      evaluationStatus: { ...model.evaluationStatus, requiredEvaluators: null },
    });
    expect(hint()).toContain("частью назначений");
    data.set({ ...model, evaluationStatus: { ...model.evaluationStatus, mode: "open" } });
    fixture.detectChanges();
    expect(hint()).toContain("ни одной оценки");
    expect(detail.awaitingTitle()).toBe("Работы без первой оценки");
  });

  it("считает прогресс по фактическим назначениям независимо от числа оценок на проект", () => {
    const model = overview();
    model.evaluationStatus.requiredEvaluators = 1;
    model.evaluationStatus.maxEvaluationsPerProject = 3;
    data.set(model);
    const fixture = TestBed.createComponent(ProgramAnalyticsComponent);
    fixture.detectChanges();
    const card = fixture.nativeElement.querySelector('[data-testid="evaluation-statuses"]');
    expect(card.querySelector('[data-testid="evaluation-percentage"]').textContent).toContain(
      "62%",
    );
    expect(card.textContent).toContain("Готово 5 из 8");
    expect(card.querySelector('[data-testid="evaluation-limit"]')).toBeNull();
  });

  it("не выдаёт отсутствие новой метрики посещения за ноль", () => {
    const model = overview();
    delete model.participantFunnel.visitedParticipants;
    Object.assign(model.participantFunnel, { onboardedParticipants: 6 });
    data.set(model);
    const fixture = TestBed.createComponent(ProgramAnalyticsComponent);
    fixture.detectChanges();
    const row = fixture.nativeElement.querySelector(
      '[data-testid="participant-funnel"] tbody tr:nth-child(2)',
    );
    expect(row.querySelector("td").textContent).toBe("Данные пока недоступны");
  });

  it("technical registrations alone do not remove the participant zero state", () => {
    const model = overview();
    model.participantFunnel = {
      registrations: 11,
      uniqueParticipants: 0,
      withTeam: 0,
      projectCreators: 0,
      submittedProjectCreators: 0,
    };
    data.set(model);
    const fixture = TestBed.createComponent(ProgramAnalyticsComponent);
    fixture.detectChanges();
    const card = (fixture.nativeElement as HTMLElement).querySelector(
      '[data-testid="participant-funnel"]',
    );
    expect(card?.querySelectorAll("li")).toHaveLength(0);
    expect(card?.textContent).toContain("Пока нет данных по участникам");
  });

  it("keeps metric labels and numbers in separate typography roles", () => {
    const fixture = TestBed.createComponent(ProgramAnalyticsComponent);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    for (const selector of [
      ".evaluation__assignment-action > span",
      ".attention__action > span.text-body-10",
    ]) {
      expect(root.querySelectorAll(selector)).toHaveLength(2);
      for (const label of root.querySelectorAll(selector))
        expect(label.classList.contains("text-body-10")).toBe(true);
    }
    expect(
      root.querySelectorAll(
        ".evaluation__assignment-action strong.text-body-10, .attention strong.text-body-10",
      ),
    ).toHaveLength(0);
  });

  it("shows assignment progress without duplicating project statuses in open mode", () => {
    const fixture = TestBed.createComponent(ProgramAnalyticsComponent);
    fixture.detectChanges();
    const card = fixture.nativeElement.querySelector('[data-testid="evaluation-statuses"]');
    expect(card.textContent).toContain("Открытое оценивание");
    expect(card.querySelector("h2").textContent).toBe("Ход оценивания");
    expect(card.querySelector("[role=progressbar]").getAttribute("aria-valuenow")).toBe("62.5");
    expect(card.querySelector("app-analytics-funnel-chart")).toBeNull();
    expect(card.textContent).not.toMatch(/Частично оценено|Максимум экспертов|Назначений всего/);
    expect(card.querySelectorAll('[data-testid="assignment-statuses"] button')).toHaveLength(2);
    expect(fixture.nativeElement.querySelector(".attention").textContent).toContain(
      "Работы без первой оценки",
    );
  });

  it("keeps project completion in the project funnel and assignment completion in evaluation", () => {
    const model = overview();
    model.evaluationStatus.mode = "distributed";
    model.evaluationStatus.projects.partiallyEvaluated = 1;
    data.set(model);
    const fixture = TestBed.createComponent(ProgramAnalyticsComponent);
    fixture.detectChanges();
    const card = fixture.nativeElement.querySelector('[data-testid="evaluation-statuses"]');
    expect(card.textContent).toContain("Распределенное оценивание");
    expect(card.textContent).toContain("Готово 5 из 8");
    expect(card.textContent).not.toMatch(/Частично оценено|Почему 0|совместимы/);
    expect(card.querySelector("canvas")).toBeNull();
    expect(
      fixture.nativeElement.querySelector('[data-testid="solution-funnel"] canvas'),
    ).not.toBeNull();
  });

  it("использует attention backend напрямую, без frontend approximation", () => {
    const base = overview();
    data.set({
      ...base,
      summary: { ...base.summary, participants: { total: 100 } },
      attention: {
        participantsWithoutTeam: 3,
        projectsAwaitingEvaluation: 1,
        projectsNotSubmitted: { applicable: false, total: 0 },
        delayedExperts: { total: 0, items: [] },
      },
    });
    const fixture = TestBed.createComponent(ProgramAnalyticsComponent);
    fixture.detectChanges();
    const attention = (fixture.nativeElement as HTMLElement).querySelector(
      '[data-testid="attention-block"]',
    );

    expect(attention?.textContent).toContain("Участники без команды");
    expect(attention?.textContent).toContain("3");
    expect(attention?.textContent).toContain("Работы без первой оценки");
    expect(attention?.textContent).not.toContain("97");
    expect(attention?.querySelectorAll(".attention__list li").length).toBe(2);
    expect(attention?.querySelectorAll(".attention__list li strong").length).toBe(2);
  });

  it("keeps assignment arrows and removes attention arrows while preserving zero-state disabling", () => {
    const fixture = TestBed.createComponent(ProgramAnalyticsComponent);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    for (const button of root.querySelectorAll<HTMLButtonElement>(
      ".evaluation__assignment-action, .attention__action",
    )) {
      expect(button.type).toBe("button");
      const arrow = button.querySelector<HTMLElement>(
        ".evaluation__assignment-arrow, .attention__arrow",
      )!;
      if (button.classList.contains("attention__action")) expect(arrow).toBeNull();
      else {
        expect(arrow.parentElement).toBe(button);
        expect(arrow.getAttribute("aria-hidden")).toBe("true");
        expect(arrow.querySelector("use")?.getAttribute("xlink:href")).toContain("arrowright");
      }
      const count = Number(button.querySelector("strong")!.textContent);
      expect(button.disabled).toBe(count === 0);
    }
  });

  it("marks zero attention rows and keeps tooltip controls separate and keyboard accessible", () => {
    const fixture = TestBed.createComponent(ProgramAnalyticsComponent);
    fixture.detectChanges();
    const drilldown = fixture.debugElement.query(By.directive(AnalyticsDrilldownComponent))
      .componentInstance as AnalyticsDrilldownComponent;
    const open = vi.spyOn(drilldown, "openAttention").mockImplementation(() => {});
    const delayed = vi.spyOn(drilldown, "openDelayed").mockImplementation(() => {});
    const rows = fixture.nativeElement.querySelectorAll(
      ".attention__list li",
    ) as NodeListOf<HTMLElement>;
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      const action = row.querySelector<HTMLButtonElement>(".attention__action")!;
      const tooltip = row.querySelector<HTMLElement>("app-tooltip")!;
      expect(action.parentElement).toBe(row);
      expect(tooltip.parentElement).toBe(row);
      expect(action.querySelector("app-tooltip")).toBeNull();
      expect(row.classList.contains("attention__row--disabled")).toBe(action.disabled);
      expect(tooltip.tabIndex).toBe(0);
      expect(tooltip.getAttribute("role")).toBe("button");
      tooltip.click();
      fixture.detectChanges();
      expect(tooltip.getAttribute("aria-expanded")).toBe("true");
      tooltip.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      fixture.detectChanges();
      expect(tooltip.getAttribute("aria-expanded")).toBe("false");
      tooltip.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      fixture.detectChanges();
      expect(tooltip.getAttribute("aria-expanded")).toBe("true");
      if (action.disabled) action.click();
    }
    expect(open).not.toHaveBeenCalled();
    expect(delayed).not.toHaveBeenCalled();
    rows[0].querySelector<HTMLButtonElement>(".attention__action")!.click();
    expect(open).toHaveBeenCalledOnce();
  });

  it("показывает раздельную динамику и общие значения выбранной даты", async () => {
    const fixture = TestBed.createComponent(ProgramAnalyticsComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    const chart = (fixture.nativeElement as HTMLElement).querySelector(
      '[data-testid="activity-dynamics"]',
    );

    expect(chart?.textContent).toContain("Новые регистрации");
    expect(chart?.textContent).toContain("Отправленные решения");
    expect(chart?.querySelectorAll("canvas")).toHaveLength(2);
    const plots = chart?.querySelectorAll<HTMLElement>('[role="slider"]');
    expect(plots).toHaveLength(2);
    plots?.[0].dispatchEvent(new FocusEvent("focus"));
    plots?.[0].dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight" }));
    fixture.detectChanges();
    expect(plots?.[1].getAttribute("aria-valuetext")).toContain(
      "02.08: новые регистрации — 1, отправленные решения — 1",
    );
    expect(chart?.querySelector(".activity-chart__readout")?.textContent).toContain("02.08");
    plots?.[0].dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    fixture.detectChanges();
    expect(chart?.querySelector(".activity-chart__readout")?.textContent).toContain(
      "Наведите указатель",
    );
  });

  it("exports each loaded region dataset independently and prevents repeated clicks", async () => {
    let resolve!: () => void;
    vi.mocked(exportRegions).mockReturnValueOnce(
      new Promise<void>(done => {
        resolve = done;
      }),
    );
    const fixture = TestBed.createComponent(ProgramAnalyticsComponent);
    fixture.detectChanges();
    const buttons = fixture.nativeElement.querySelectorAll(
      ".regions__export:not(.analytics__export-trigger)",
    ) as NodeListOf<HTMLButtonElement>;
    expect(buttons).toHaveLength(2);
    expect(exportRegions).not.toHaveBeenCalled();
    buttons[0].click();
    buttons[0].click();
    fixture.detectChanges();
    expect(buttons[0].disabled).toBe(true);
    expect(buttons[1].disabled).toBe(false);
    expect(exportRegions).toHaveBeenCalledExactlyOnceWith(
      "project-regions",
      data()!.summary.regions.items,
    );
    buttons[1].click();
    expect(exportRegions).toHaveBeenLastCalledWith(
      "participant-regions",
      data()!.summary.participantRegions.items,
    );
    resolve();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(buttons[0].disabled).toBe(false);
  });

  it("disables empty region exports and keeps export errors local to their card", async () => {
    const empty = overview();
    empty.summary.regions = { total: 0, items: [] };
    data.set(empty);
    vi.mocked(exportRegions).mockRejectedValueOnce(new Error("internal details"));
    const fixture = TestBed.createComponent(ProgramAnalyticsComponent);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const buttons = root.querySelectorAll<HTMLButtonElement>(
      ".regions__export:not(.analytics__export-trigger)",
    );
    expect(buttons[0].disabled).toBe(true);
    expect(buttons[0].title).toBe("Нет данных для выгрузки");
    buttons[0].click();
    expect(exportRegions).not.toHaveBeenCalled();
    buttons[1].click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(
      root.querySelector('[data-testid="participant-regions"] [role="alert"]')?.textContent,
    ).toContain("Не удалось создать Excel");
    expect(root.textContent).not.toContain("internal details");
    expect(root.querySelector(".activity")).not.toBeNull();
    buttons[1].click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(root.querySelector('[data-testid="participant-regions"] [role="alert"]')).toBeNull();
  });

  it("показывает отдельные zero states для каждого блока", () => {
    data.set({
      summary: {
        participants: { total: 0 },
        projects: { total: 0 },
        experts: { total: 0 },
        regions: { total: 0, items: [] },
        participantRegions: { total: 0, items: [] },
      },
      participantFunnel: {
        registrations: 0,
        uniqueParticipants: 0,
        withTeam: 0,
        projectCreators: 0,
        submittedProjectCreators: 0,
      },
      solutionFunnel: { created: 0, notSubmitted: 0, submitted: 0, evaluated: 0 },
      evaluationStatus: {
        mode: "open",
        maxEvaluationsPerProject: null,
        assignments: { total: 0, pending: 0, evaluated: 0 },
        projects: {
          submitted: 0,
          awaitingEvaluation: 0,
          partiallyEvaluated: 0,
          evaluated: 0,
        },
      },
      attention: {
        participantsWithoutTeam: 0,
        projectsAwaitingEvaluation: 0,
        projectsNotSubmitted: { applicable: false, total: 0 },
        delayedExperts: { total: 0, items: [] },
      },
      activity: activity(30, true),
      cases: {
        configured: false,
        submissionApplicable: false,
        items: [],
        withoutCase: { participantsTotal: 0, projectsTotal: 0, notSubmitted: 0, submitted: 0 },
      },
    });
    const fixture = TestBed.createComponent(ProgramAnalyticsComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain("У проектов пока не указаны регионы");
    expect(fixture.nativeElement.textContent).toContain("У участников пока не указаны регионы");
    expect(fixture.nativeElement.textContent).toContain("Пока нет данных по участникам");
    expect(fixture.nativeElement.textContent).toContain("Нет решений для отображения");
    expect(fixture.nativeElement.textContent).toContain("Нет назначений экспертов");
    expect(fixture.nativeElement.textContent).toContain("Ничего не требует внимания");
    const emptyStates = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll(".analytics-empty-state"),
    ) as HTMLElement[];
    expect(emptyStates).toHaveLength(9);
    expect(emptyStates.every(state => state.querySelector("i") === null)).toBe(true);
    expect(emptyStates.every(state => !state.textContent?.trim().endsWith("."))).toBe(true);
    expect(fixture.nativeElement.querySelector(".attention--empty")).not.toBeNull();
    expect(fixture.nativeElement.querySelector(".attention__empty")).not.toBeNull();
    expect(
      fixture.nativeElement.querySelector(".attention > .analytics-empty-state"),
    ).not.toBeNull();
    expect(fixture.nativeElement.querySelector(".regions > .analytics-empty-state")).not.toBeNull();
    expect(fixture.nativeElement.textContent).toContain("За последние 30 дней активности не было");
    expect(fixture.nativeElement.querySelector(".activity__note")).toBeNull();
    expect(fixture.nativeElement.textContent).toContain("Кейсы не настроены для этой программы");
    expect(
      fixture.nativeElement.querySelector('[data-testid="cases-card"] .analytics-empty-state i'),
    ).toBeNull();
  });

  it("показывает loading и recoverable error", () => {
    pending.set(true);
    data.set(null);
    const fixture = TestBed.createComponent(ProgramAnalyticsComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="analytics-loading"]')).not.toBeNull();

    pending.set(false);
    failed.set(true);
    error.set({ kind: "network" });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="analytics-error"]')).not.toBeNull();
    expect(fixture.nativeElement.textContent).toContain("Повторить");
  });

  it("открывает четыре выгрузки одним меню и возвращает фокус после Escape", async () => {
    const fixture = TestBed.createComponent(ProgramAnalyticsComponent);
    fixture.detectChanges();
    const trigger = fixture.nativeElement.querySelector(
      ".analytics__export-trigger",
    ) as HTMLButtonElement;
    expect(trigger.getAttribute("aria-label")).toBe("Выгрузить данные программы");
    expect(fixture.nativeElement.textContent).not.toContain("Управление программой");
    expect(document.querySelector('[role="menu"]')).toBeNull();
    for (const label of ["Вся программа", "Все проекты", "Сданные проекты", "Оценки проектов"]) {
      trigger.click();
      await fixture.whenStable();
      const items = Array.from(document.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'));
      expect(items.map(item => item.textContent?.trim())).toEqual([
        "Вся программа",
        "Все проекты",
        "Сданные проекты",
        "Оценки проектов",
      ]);
      items.find(item => item.textContent?.trim() === label)!.click();
      await fixture.whenStable();
      expect(document.querySelector('[role="menu"]')).toBeNull();
    }
    expect(exports.downloadProgram).toHaveBeenCalledOnce();
    expect(exports.downloadProjects).toHaveBeenCalledOnce();
    expect(exports.downloadSubmittedProjects).toHaveBeenCalledOnce();
    expect(exports.downloadRates).toHaveBeenCalledOnce();
    trigger.click();
    await fixture.whenStable();
    document
      .querySelector('[role="menuitem"]')!
      .dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", keyCode: 27, bubbles: true }));
    await fixture.whenStable();
    expect(document.querySelector('[role="menu"]')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });
});
