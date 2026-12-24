/** @format */

import { HTTP_INTERCEPTORS, provideHttpClient, withInterceptorsFromDi } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { API_URL, CamelcaseInterceptor } from "@corelib";
import { saveAs } from "file-saver";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ReportAssistantSession } from "./report-assistant.session";

vi.mock("file-saver", () => ({ saveAs: vi.fn() }));

const programsUrl = "/api/programs/report-assistant/";
const queryUrl = "/api/programs/2/report-assistant/";
const competitive = { id: 2, name: "Конкурс", is_competitive: true };
const accelerator = { id: 3, name: "Акселератор", is_competitive: false };
const workbook = {
  id: "report-1",
  title: "Участники",
  period: "За все время",
  generated_at: "20 декабря, 12:00 МСК",
  total: 0,
  rows: [],
  columns: ["Участники"],
  filters: [],
  notes: [],
};
const reportAnswer = { kind: "report", message: "", context: "report-context", report: workbook };

describe("Панель отчетов: запросы и доступ к данным", () => {
  let session: ReportAssistantSession;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptorsFromDi()),
        provideHttpClientTesting(),
        { provide: API_URL, useValue: "/api" },
        { provide: HTTP_INTERCEPTORS, multi: true, useClass: CamelcaseInterceptor },
        ReportAssistantSession,
      ],
    });
    http = TestBed.inject(HttpTestingController);
    session = TestBed.inject(ReportAssistantSession);
    vi.clearAllMocks();
  });

  afterEach(() => http.verify());

  function open(programId: number | null, programs = [competitive, accelerator]): void {
    session.setPage(programId);
    http.expectOne({ method: "GET", url: programsUrl }).flush({ programs, mode: "local" });
  }

  function generate(): void {
    session.send("Сколько участников?");
    http.expectOne({ method: "POST", url: queryUrl }).flush(reportAnswer);
  }

  it("выбирает текущую программу и скрывает кнопку на странице недоступной программы", () => {
    open(2);
    expect(session.selected()?.id).toBe(2);
    expect(session.examples().some(example => example.includes("по каждому кейсу"))).toBe(true);
    expect(session.mode()).toBe("local");

    open(80);
    expect(session.selected()).toBeUndefined();
    expect(session.programs()).toEqual([]);
  });

  it("в списке запрашивает выбор для нескольких программ и подставляет единственную", () => {
    open(null);
    expect(session.selected()).toBeUndefined();
    session.changeProgram(3);
    expect(session.examples().some(example => example.includes("по каждому кейсу"))).toBe(false);

    open(null, [accelerator]);
    expect(session.selected()?.id).toBe(3);
  });

  it("передает контекст уточнения, показывает пустой отчет и очищает переписку для нового запроса", () => {
    open(2);
    session.send("Участники");
    const request = http.expectOne({ method: "POST", url: queryUrl });
    expect(request.request.body).toEqual({ message: "Участники", request_id: expect.any(String) });
    request.flush({
      kind: "clarify",
      message: "За какой период?",
      choices: ["За все время"],
      context: "clarify",
    });

    session.send("За все время");
    const followup = http.expectOne(queryUrl);
    expect(followup.request.body).toMatchObject({ message: "За все время", context: "clarify" });
    followup.flush(reportAnswer);
    expect(session.turns()[1].answer.report?.rows).toEqual([]);
    expect(session.turns()[1].answer.report?.generatedAt).toContain("МСК");

    session.send("Разбей по городам");
    const breakdown = http.expectOne(queryUrl);
    expect(breakdown.request.body.context).toBe("report-context");
    breakdown.flush(reportAnswer);

    session.reset();
    expect(session.turns()).toEqual([]);
    expect(session.selected()?.id).toBe(2);
  });

  it("читает вложенные поля V2 и сохраняет серверное форматирование доли", () => {
    open(2);
    session.send("Сколько участников из Москвы и какая это доля?");
    const report = {
      ...workbook,
      summary: "Из Москвы — 15 из 34 (44,1 %)",
      base_total: 34,
      base_label: "Участники",
      share_requested: true,
      share: 44.1,
      warnings: ["У 7 участников город не указан."],
      columns: ["Город", "Участники", "Доля"],
      rows: [["Москва", 15, "44,1 %"]],
    };
    http.expectOne(queryUrl).flush({ ...reportAnswer, report });
    expect(session.turns()[0].answer.report).toMatchObject({
      summary: report.summary,
      baseTotal: 34,
      baseLabel: report.base_label,
      shareRequested: true,
      share: 44.1,
      rows: report.rows,
      warnings: report.warnings,
    });

    session.refresh(0);
    http.expectOne(queryUrl).flush({
      ...reportAnswer,
      report: { ...report, base_total: 0, share: null, rows: [["Москва", 0, "—"]] },
    });
    expect(session.turns()[0].answer.report).toMatchObject({
      baseTotal: 0,
      share: null,
      rows: [["Москва", 0, "—"]],
    });
  });

  it("после ошибки модели создает новую попытку с теми же условиями", () => {
    open(2);
    session.send("Произвольный вопрос");
    const first = http.expectOne(queryUrl);
    const id = first.request.body.request_id;
    first.flush({ detail: "Недоступно" }, { status: 503, statusText: "Unavailable" });
    expect(session.issue()?.retry).toBeDefined();
    session.retry();
    const next = http.expectOne(queryUrl);
    expect(next.request.body.request_id).not.toBe(id);
    expect(next.request.body).toEqual({
      message: "Произвольный вопрос",
      request_id: expect.any(String),
      retry: true,
    });
    next.flush({ kind: "unsupported", message: "Попробуйте запросить отчет.", context: null });
    expect(session.turns()).toHaveLength(1);
    expect(session.turns()[0].answer.kind).toBe("unsupported");
    expect(session.issue()).toBeNull();
  });

  it("после обрыва сети сохраняет идентификатор, при исчерпании бюджета показывает причину", () => {
    open(2);
    session.send("Сколько участников?");
    const first = http.expectOne(queryUrl);
    const id = first.request.body.request_id;
    first.error(new ProgressEvent("network"));
    session.retry();
    const next = http.expectOne(queryUrl);
    expect(next.request.body.request_id).toBe(id);
    next.flush({ detail: "Лимит ИИ-запросов исчерпан." }, { status: 429, statusText: "Limit" });
    expect(session.issue()?.message).toBe("Лимит ИИ-запросов исчерпан.");
    expect(session.issue()?.retry).toBeUndefined();
  });

  it("отменяет запросы предыдущей программы и списка при смене страницы", () => {
    open(2);
    session.send("Сколько участников?");
    const action = http.expectOne(queryUrl);
    session.changeProgram(3);
    expect(action.cancelled).toBe(true);
    expect(session.turns()).toEqual([]);

    session.setPage(2);
    const list = http.expectOne(programsUrl);
    session.leavePage();
    expect(list.cancelled).toBe(true);
    expect(session.programs()).toEqual([]);
  });

  it("обновляет конкретный отчет и скачивает его серверный Excel", () => {
    open(2);
    generate();
    session.shown("report-1");
    const shown = http.expectOne(queryUrl);
    expect(shown.request.body).toEqual({ shown: "report-1" });
    shown.flush({ ok: true });
    session.refresh(0);
    const update = http.expectOne(queryUrl);
    expect(update.request.body).toMatchObject({ refresh: true, context: "report-context" });
    update.flush({ ...reportAnswer, report: { ...workbook, id: "report-2" } });
    expect(session.turns()).toHaveLength(1);

    const excelUrl = queryUrl + "report-2/excel/";
    session.download(0);
    const excel = new Blob(["excel"]);
    const file = http.expectOne({ method: "GET", url: excelUrl });
    expect(file.request.responseType).toBe("blob");
    file.flush(excel);
    expect(saveAs).toHaveBeenCalledWith(excel, "Отчет.xlsx");

    session.download(0);
    http.expectOne(excelUrl).flush(new Blob(), { status: 410, statusText: "Gone" });
    expect(session.turns()[0].fileExpired).toBe(true);
    expect(session.issue()).toBeNull();
    session.download(0);
    http.expectNone(excelUrl);
  });

  it("при отзыве доступа во время скачивания скрывает данные и перечитывает доступные программы", () => {
    open(2);
    generate();
    session.draft.set("Черновик");
    session.download(0);
    session.loadPrograms();
    const previousList = http.expectOne(programsUrl);
    http.expectOne(queryUrl + "report-1/excel/").flush(new Blob(), {
      status: 403,
      statusText: "Forbidden",
    });

    expect(session.turns()).toEqual([]);
    expect(session.draft()).toBe("");
    expect(session.accessRevoked()).toBe(true);
    expect(saveAs).not.toHaveBeenCalled();
    expect(previousList.cancelled).toBe(true);
    http.expectOne(programsUrl).flush({ programs: [accelerator] });
    expect(session.programs()).toEqual([]);
  });

  it("при перепроверке программы отменяет работу и очищает данные после отзыва доступа", () => {
    open(null, [competitive]);
    generate();
    session.send("Новый вопрос");
    const pending = http.expectOne(queryUrl);
    session.draft.set("Черновик");

    session.loadPrograms();
    session.loadPrograms();
    expect(session.checkingAccess()).toBe(true);
    http.expectOne(programsUrl).flush({ programs: [accelerator] });
    expect(pending.cancelled).toBe(true);
    expect(session.checkingAccess()).toBe(false);
    expect(session.turns()).toEqual([]);
    expect(session.draft()).toBe("");
    expect(session.accessRevoked()).toBe(true);
    expect(session.selected()?.id).toBe(3);
  });
});
