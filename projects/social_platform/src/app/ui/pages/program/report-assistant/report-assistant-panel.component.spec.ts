/** @format */

import { DialogRef } from "@angular/cdk/dialog";
import { OverlayContainer } from "@angular/cdk/overlay";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import {
  ProgramReportAssistantApi,
  ReportAnswer,
} from "@api/program/program-report-assistant-api.service";
import { of, Subject } from "rxjs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ReportAssistantPanelComponent } from "./report-assistant-panel.component";
import { ReportAssistantSession } from "./report-assistant.session";

describe("Панель отчетов: интерфейс", () => {
  let fixture: ComponentFixture<ReportAssistantPanelComponent>;
  let element: HTMLElement;
  let session: ReportAssistantSession;
  const close = vi.fn();
  const answer: ReportAnswer = {
    kind: "report",
    message: "Отчет готов.",
    context: "report",
    report: {
      id: "snapshot",
      title: "<b>Участники</b>",
      period: "За все время",
      generatedAt: "20 декабря, 12:00 МСК",
      total: 0,
      rows: [],
      columns: ["Участники"],
      filters: [],
      notes: [],
    },
  };
  const query = vi.fn(() => of(answer));
  const allowedPrograms = [
    { id: 2, name: "Конкурс", isCompetitive: true },
    { id: 3, name: "Акселератор", isCompetitive: false },
  ];
  const programs = vi.fn(() => of({ programs: allowedPrograms }));

  beforeEach(() => {
    vi.clearAllMocks();
    TestBed.configureTestingModule({
      imports: [ReportAssistantPanelComponent],
      providers: [
        { provide: DialogRef, useValue: { close } },
        ReportAssistantSession,
        {
          provide: ProgramReportAssistantApi,
          useValue: {
            programs,
            query,
            shown: vi.fn(() => of({ ok: true })),
          },
        },
      ],
    });
    session = TestBed.inject(ReportAssistantSession);
    session.setPage(2);
    fixture = TestBed.createComponent(ReportAssistantPanelComponent);
    element = fixture.nativeElement;
    fixture.detectChanges();
  });

  function button(label: string): HTMLButtonElement {
    return Array.from(element.querySelectorAll("button")).find(
      item => item.getAttribute("aria-label") === label || item.textContent?.trim() === label,
    )!;
  }

  function chooseProgram(name: string): void {
    element.querySelector<HTMLButtonElement>("#report-program")!.click();
    fixture.detectChanges();
    const overlay = TestBed.inject(OverlayContainer).getContainerElement();
    const option = Array.from(
      overlay.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]'),
    ).find(item => item.textContent?.trim() === name);
    expect(option).toBeDefined();
    option!.click();
    fixture.detectChanges();
  }

  it("в списке программ ждет выбора и позволяет выбрать первую программу", () => {
    fixture.destroy();
    session.setPage(null);
    fixture = TestBed.createComponent(ReportAssistantPanelComponent);
    element = fixture.nativeElement;
    fixture.detectChanges();

    const select = element.querySelector<HTMLButtonElement>("#report-program")!;
    expect(select.textContent?.trim()).toBe("Выберите программу");
    expect(element.querySelector("textarea")).toBeNull();
    chooseProgram(allowedPrograms[0].name);
    expect(session.selected()?.id).toBe(allowedPrograms[0].id);
    expect(select.textContent?.trim()).toBe(allowedPrograms[0].name);
    expect(element.querySelector("textarea")).not.toBeNull();
    expect(query).not.toHaveBeenCalled();
  });

  it("подставляет пример в поле, сворачивает панель и сохраняет черновик", () => {
    const example = "Сколько участников из Москвы и какая это доля?";
    button(example).click();
    fixture.detectChanges();
    expect(element.querySelector("textarea")?.value).toBe(example);
    expect(query).not.toHaveBeenCalled();
    element.querySelector<HTMLButtonElement>('[aria-label="Свернуть отчеты"]')!.click();
    expect(close).toHaveBeenCalledOnce();
    expect(session.draft()).toBe(example);
  });

  it("запрашивает подтверждение перед сменой программы с черновиком", () => {
    session.draft.set("Черновик");
    fixture.detectChanges();
    const select = element.querySelector<HTMLButtonElement>("#report-program")!;
    const changeProgram = () => chooseProgram(allowedPrograms[1].name);

    expect(select.textContent?.trim()).toBe(allowedPrograms[0].name);
    changeProgram();
    expect(select.textContent?.trim()).toBe(allowedPrograms[0].name);
    button("Сохранить черновик").click();
    expect(session.draft()).toBe("Черновик");
    fixture.detectChanges();

    changeProgram();
    button("Удалить черновик").click();
    fixture.detectChanges();
    expect(select.textContent?.trim()).toBe(allowedPrograms[1].name);
    expect(session.draft()).toBe("");
    expect(element.textContent).not.toContain("по каждому кейсу");
  });

  it("показывает пустую выборку и выводит серверный текст без HTML-разметки", () => {
    session.send("Кто участвует?");
    fixture.detectChanges();
    expect(element.textContent).toContain("<b>Участники</b>");
    expect(element.querySelector("b")).toBeNull();
    expect(element.textContent).not.toContain("Отчет готов.");
    expect(element.textContent).toContain("За выбранный период данных нет.");
    button("Новый запрос").click();
    fixture.detectChanges();
    expect(element.textContent).not.toContain("За выбранный период данных нет.");
    expect(session.selected()?.id).toBe(2);
  });

  it("оставляет два примера для конкурса и подставляет раскрытый пример без отправки", () => {
    expect(element.querySelector("#more-report-examples")?.hasAttribute("hidden")).toBe(true);
    expect(button("Сколько решений по каждому кейсу?")).toBeDefined();
    const startOver = button("Новый запрос");
    expect(startOver.disabled).toBe(true);
    button("Еще примеры").click();
    fixture.detectChanges();
    expect(element.querySelector("#more-report-examples")?.hasAttribute("hidden")).toBe(false);
    button("Покажи динамику регистраций").click();
    fixture.detectChanges();
    expect(element.querySelector("textarea")?.value).toBe("Покажи динамику регистраций");
    expect(startOver.disabled).toBe(false);
    expect(query).not.toHaveBeenCalled();
  });

  it("выводит сводку V2, готовую долю и предупреждение на карточке", () => {
    const warning = "У 7 участников город не указан.";
    const note = "Город из текущего профиля.";
    const summary = "Участники из Москвы — 15 из 34 (44,1 %)";
    query.mockReturnValueOnce(
      of({
        ...answer,
        report: {
          ...answer.report!,
          total: 15,
          summary,
          columns: ["Город", "Участники", "Доля"],
          rows: [
            ["Москва", 15, "44,1 %"],
            ["Без города", 0, "—"],
          ],
          baseTotal: 34,
          baseLabel: "Участники без команды",
          warnings: [warning],
          notes: [warning, note],
        },
      }),
    );
    session.send("Кто участвует?");
    fixture.detectChanges();

    const card = element.querySelector(".report-card")!;
    const details = card.querySelector("details")!;
    expect(card.querySelector("h3")?.textContent?.trim()).toBe(summary);
    expect(card.querySelector(".report-table td:last-child")?.textContent).toContain("44,1 %");
    expect(
      card.querySelector(".report-table tbody tr:last-child td:last-child")?.textContent,
    ).toContain("—");
    expect(card.querySelector(":scope > .report-notes")?.textContent).toContain(warning);
    expect(details.open).toBe(false);
    expect(details.textContent).toContain("Участники без команды");
    expect(details.textContent).toContain("34");
    expect(details.textContent).toContain(note);
    expect(details.textContent).not.toContain(warning);
  });

  it.each([0, 44.1, null])("показывает шкалу только для определенной доли %s", share => {
    query.mockReturnValueOnce(
      of({
        ...answer,
        report: {
          ...answer.report!,
          presentation: "share",
          share,
          shareLabel: "Москва",
          countLabel: "4 из 8 участников",
          answerText: "Нет данных для расчета.",
        },
      }),
    );
    session.send("Какая доля?");
    fixture.detectChanges();
    const card = element.querySelector(".report-card")!;
    expect(!!card.querySelector(".share-track")).toBe(share !== null);
    expect(card.textContent).toContain(
      share === null ? "Нет данных для расчета." : share === 0 ? "0 %" : "44,1 %",
    );
    expect(card.querySelector("details button")?.textContent?.trim()).toBe("Пересчитать");
    expect(card.querySelector("details")?.open).toBe(false);
  });

  it("выделяет количество и оставляет пересчет внутри пояснения", () => {
    query.mockReturnValueOnce(
      of({
        ...answer,
        report: {
          ...answer.report!,
          presentation: "count",
          countLabel: "4 участника",
          answerText: "Из Москвы — 4 участника.",
        },
      }),
    );
    session.send("Сколько участников из Москвы?");
    fixture.detectChanges();
    const card = element.querySelector(".report-card")!;
    expect(card.querySelector("h3 strong")?.textContent).toBe("4 участника.");
    expect(card.querySelector(".report-share, .report-file, table")).toBeNull();
    expect(card.querySelector("details")?.open).toBe(false);
    expect(card.querySelector("details button")?.textContent?.trim()).toBe("Пересчитать");
    expect(card.querySelectorAll("button")).toHaveLength(2);
  });

  it("заменяет просроченное вложение только после явного пересчета", () => {
    query.mockReturnValueOnce(
      of({
        ...answer,
        report: {
          ...answer.report!,
          presentation: "file",
          fileName: "Участники.xlsx",
          expiresAt: "2000-01-01T00:00:00Z",
        },
      }),
    );
    session.send("Пришли файл");
    fixture.detectChanges();
    expect(element.querySelector(".report-download")).toBeNull();
    expect(query).toHaveBeenCalledOnce();
    element.querySelector<HTMLButtonElement>(".report-file")!.click();
    fixture.detectChanges();
    expect(query).toHaveBeenCalledTimes(2);
    expect(session.turns()).toHaveLength(1);
    expect(element.querySelector(".report-download")).not.toBeNull();
  });

  it("при возврате фокуса и видимости перепроверяет доступ и скрывает отозванный отчет", () => {
    session.send("Кто участвует?");
    fixture.detectChanges();
    const refreshedPrograms = new Subject<{ programs: typeof allowedPrograms }>();
    programs.mockReturnValueOnce(refreshedPrograms);
    window.dispatchEvent(new Event("focus"));
    document.dispatchEvent(new Event("visibilitychange"));
    fixture.detectChanges();

    expect(programs).toHaveBeenCalledTimes(2);
    expect(element.querySelector<HTMLElement>('[role="log"]')?.hidden).toBe(true);

    refreshedPrograms.next({ programs: [allowedPrograms[1]] });
    refreshedPrograms.complete();
    fixture.detectChanges();
    expect(element.textContent).toContain("Доступ к отчетам по выбранной программе потерян.");
    expect(element.querySelector(".report-card")).toBeNull();
  });
});
