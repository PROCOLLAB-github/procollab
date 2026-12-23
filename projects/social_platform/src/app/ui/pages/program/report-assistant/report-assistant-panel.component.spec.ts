/** @format */

import { DialogRef } from "@angular/cdk/dialog";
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
    message: "",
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
      item => item.textContent?.trim() === label,
    )!;
  }

  it("в списке программ ждет выбора и позволяет выбрать первую программу", () => {
    fixture.destroy();
    session.setPage(null);
    fixture = TestBed.createComponent(ReportAssistantPanelComponent);
    element = fixture.nativeElement;
    fixture.detectChanges();

    const select = element.querySelector<HTMLSelectElement>("#report-program")!;
    expect(select.value).toBe("");
    expect(select.selectedOptions[0].textContent?.trim()).toBe("Выберите программу");
    expect(element.querySelector("textarea")).toBeNull();
    select.value = String(allowedPrograms[0].id);
    select.dispatchEvent(new Event("change"));
    fixture.detectChanges();
    expect(session.selected()?.id).toBe(allowedPrograms[0].id);
    expect(select.value).toBe(String(allowedPrograms[0].id));
    expect(element.querySelector("textarea")).not.toBeNull();
    expect(query).not.toHaveBeenCalled();
  });

  it("подставляет пример в поле, сворачивает панель и сохраняет черновик", () => {
    button("Сколько участников в программе?").click();
    fixture.detectChanges();
    expect(element.querySelector("textarea")?.value).toBe("Сколько участников в программе?");
    expect(query).not.toHaveBeenCalled();
    element.querySelector<HTMLButtonElement>('[aria-label="Свернуть отчеты"]')!.click();
    expect(close).toHaveBeenCalledOnce();
    expect(session.draft()).toBe("Сколько участников в программе?");
  });

  it("запрашивает подтверждение перед сменой программы с черновиком", () => {
    session.draft.set("Черновик");
    fixture.detectChanges();
    const select = element.querySelector<HTMLSelectElement>("select")!;
    const changeProgram = () => {
      select.value = "3";
      select.dispatchEvent(new Event("change"));
      fixture.detectChanges();
    };

    expect(select.value).toBe("2");
    changeProgram();
    expect(select.value).toBe("2");
    button("Сохранить черновик").click();
    expect(session.draft()).toBe("Черновик");
    fixture.detectChanges();

    changeProgram();
    button("Удалить черновик").click();
    fixture.detectChanges();
    expect(select.value).toBe("3");
    expect(session.draft()).toBe("");
    expect(element.textContent).not.toContain("по каждому кейсу");
  });

  it("показывает пустую выборку и выводит серверный текст без HTML-разметки", () => {
    session.send("Кто участвует?");
    fixture.detectChanges();
    expect(element.textContent).toContain("<b>Участники</b>");
    expect(element.querySelector("b")).toBeNull();
    expect(element.textContent).toContain("За выбранный период данных нет.");
    button("Новый запрос").click();
    fixture.detectChanges();
    expect(element.textContent).not.toContain("За выбранный период данных нет.");
    expect(session.selected()?.id).toBe(2);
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
