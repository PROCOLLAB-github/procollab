/** @format */

import { ProgramRepositoryPort } from "@domain/program/ports/program.repository.port";
import { ProgramAttentionActionsUseCase } from "@api/program/use-cases/program-attention-actions.use-case";

import { ComponentFixture, TestBed } from "@angular/core/testing";
import { By } from "@angular/platform-browser";
import { provideRouter, Router } from "@angular/router";
import { CdkTrapFocus } from "@angular/cdk/a11y";
import { DATE_PIPE_DEFAULT_OPTIONS } from "@angular/common";
import { firstValueFrom, of, Subject } from "rxjs";
import { GetProgramManagerAssignmentsUseCase } from "@api/program/use-cases/get-program-manager-assignments.use-case";
import { GetProgramManagerAssignmentScoresUseCase } from "@api/program/use-cases/get-program-manager-assignment-scores.use-case";
import { GetProgramManagerParticipantsWithoutTeamUseCase } from "@api/program/use-cases/get-program-manager-participants-without-team.use-case";
import { GetProgramManagerParticipantsWithoutVisitUseCase } from "@api/program/use-cases/get-program-manager-participants-without-visit.use-case";
import { GetProgramManagerProjectsAwaitingEvaluationUseCase } from "@api/program/use-cases/get-program-manager-projects-awaiting-evaluation.use-case";
import { GetProgramManagerProjectsNotSubmittedUseCase } from "@api/program/use-cases/get-program-manager-projects-not-submitted.use-case";
import {
  ProgramAnalyticsDrilldownService,
  AnalyticsAttentionView,
} from "@api/program/facades/detail/program-analytics-drilldown.service";
import {
  attentionParticipant,
  attentionProject,
  participantsPage,
  projectsPage,
  notSubmittedPage,
  notSubmittedProject,
} from "@domain/program/program-analytics-attention.fixture";
import { fail, ok } from "@domain/shared/result.type";
import { SnackbarService } from "@domain/shared/snackbar.service";
import { AvatarComponent } from "@ui/primitives/avatar/avatar.component";
import { ModalComponent } from "@ui/primitives/modal/modal.component";
import { AnalyticsDrilldownComponent } from "./analytics-drilldown.component";

describe("Attention views: real overlay", () => {
  let fixture: ComponentFixture<AnalyticsDrilldownComponent>;
  let state: ProgramAnalyticsDrilldownService;
  let modal: ModalComponent;
  let trigger: HTMLButtonElement;
  const participants = { execute: vi.fn() };
  const visit = { execute: vi.fn() };
  const projects = { execute: vi.fn() };
  const notSubmitted = { execute: vi.fn() };
  const actions = { preview: vi.fn(), send: vi.fn(), export: vi.fn() };
  const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]')!;
  const button = (text: string) =>
    Array.from(dialog().querySelectorAll<HTMLButtonElement>("button")).find(
      item => item.textContent?.trim() === text,
    )!;
  const closeButton = () =>
    dialog().querySelector<HTMLButtonElement>(
      'button[aria-label="Закрыть детализацию аналитики"]',
    )!;

  beforeEach(async () => {
    actions.preview.mockReset().mockReturnValue(
      of(
        ok({
          token: "preview",
          selectedCount: 1,
          recipientCount: 1,
          withoutAssignmentsCount: 0,
          unavailableCount: 0,
          previewText: "Анна, здравствуйте!",
          expiresIn: 900,
          recipients: [{ userId: 123, fullName: "Анна Петрова", email: "anna@example.com" }],
        }),
      ),
    );
    actions.send.mockReset().mockReturnValue(of(ok({ createdCount: 1, skippedCount: 0 })));
    actions.export.mockReset();
    participants.execute.mockReset().mockReturnValue(of(ok(participantsPage())));
    visit.execute.mockReset().mockReturnValue(of(ok(participantsPage())));
    projects.execute.mockReset().mockReturnValue(of(ok(projectsPage())));
    notSubmitted.execute.mockReset().mockReturnValue(of(ok(notSubmittedPage())));
    await TestBed.configureTestingModule({
      imports: [AnalyticsDrilldownComponent],
      providers: [
        { provide: ProgramAttentionActionsUseCase, useValue: actions },
        {
          provide: ProgramRepositoryPort,
          useValue: { getCaseProjects: () => of({}), exportCaseProjects: vi.fn() },
        },
        provideRouter([]),
        { provide: DATE_PIPE_DEFAULT_OPTIONS, useValue: { timezone: "UTC" } },
        { provide: GetProgramManagerParticipantsWithoutTeamUseCase, useValue: participants },
        { provide: GetProgramManagerParticipantsWithoutVisitUseCase, useValue: visit },
        { provide: GetProgramManagerProjectsAwaitingEvaluationUseCase, useValue: projects },
        { provide: GetProgramManagerProjectsNotSubmittedUseCase, useValue: notSubmitted },
        {
          provide: GetProgramManagerAssignmentsUseCase,
          useValue: { execute: vi.fn().mockReturnValue(of(ok([]))) },
        },
        { provide: GetProgramManagerAssignmentScoresUseCase, useValue: { execute: vi.fn() } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(AnalyticsDrilldownComponent);
    fixture.componentRef.setInput("programId", 12);
    fixture.componentRef.setInput("notSubmittedApplicable", true);
    fixture.autoDetectChanges();
    await fixture.whenStable();
    state = fixture.debugElement.injector.get(ProgramAnalyticsDrilldownService);
    modal = fixture.debugElement.query(By.directive(ModalComponent)).componentInstance;
    trigger = document.createElement("button");
    document.body.append(trigger);
    trigger.focus();
  });
  afterEach(() => {
    fixture.destroy();
    trigger.remove();
  });

  async function open(view: AnalyticsAttentionView = "participants-without-team"): Promise<void> {
    const attached = firstValueFrom(modal.overlayRef!.attachments());
    fixture.componentInstance.openAttention(view, trigger);
    expect(document.activeElement).toBe(trigger);
    await attached;
    await fixture.whenStable();
  }

  it("participants: реальные поля, local date, legacy city, fallback, актуальный count", async () => {
    participants.execute.mockReturnValue(
      of(
        ok(
          participantsPage({
            count: 2,
            results: [
              attentionParticipant(),
              attentionParticipant({
                userId: 124,
                fullName: "Участник №124",
                city: null,
                registeredAt: null,
              }),
            ],
          }),
        ),
      ),
    );
    await open();
    for (const text of [
      "Участники без команды",
      "Анна Петрова",
      "Набережные Челны",
      "01.09.2026",
      "Не указано",
      "Нет данных",
      "Найдено: 2",
    ])
      expect(dialog().textContent).toContain(text);
    expect(
      fixture.debugElement
        .queryAll(By.directive(AvatarComponent))
        .every(item => item.componentInstance.url() === ""),
    ).toBe(true);
    expect(dialog().querySelector("a")?.getAttribute("href")).toBe("/office/profile/123");
    expect(dialog().textContent).not.toMatch(/Ищет команду|Вуз|email|Напомнить/);
  });

  it("visit opens the participant list with server search and pagination", async () => {
    visit.execute.mockReturnValue(of(ok(participantsPage({ count: 30 }))));
    await open("participants-without-visit");
    expect(dialog().textContent).toContain("Участники еще не заходили на платформу");
    expect(dialog().textContent).toContain("Анна Петрова");
    expect(dialog().querySelector("input")?.placeholder).toBe("Поиск по имени");
    expect(dialog().querySelector("a")?.getAttribute("href")).toBe("/office/profile/123");
    expect(participants.execute).not.toHaveBeenCalled();
    button("Далее").click();
    await fixture.whenStable();
    expect(visit.execute).toHaveBeenLastCalledWith(12, { search: "", limit: 25, offset: 25 });
    state.searchDraft.set(" Анна ");
    state.applyAttentionSearch();
    await fixture.whenStable();
    expect(visit.execute).toHaveBeenLastCalledWith(12, {
      search: "Анна",
      limit: 25,
      offset: 0,
    });
  });

  it("server search только submit, clear, count и pagination из detail", async () => {
    participants.execute.mockReturnValue(
      of(
        ok(
          participantsPage({
            count: 61,
            results: Array.from({ length: 25 }, (_, i) => attentionParticipant({ userId: i + 1 })),
          }),
        ),
      ),
    );
    await open();
    expect(dialog().textContent).toContain("1–25 из 61");
    button("Далее").click();
    await fixture.whenStable();
    expect(participants.execute).toHaveBeenLastCalledWith(12, {
      search: "",
      limit: 25,
      offset: 25,
    });
    expect(dialog().textContent).toContain("26–50 из 61");
    const input = dialog().querySelector("input")!;
    input.value = " Анна ";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    await fixture.whenStable();
    expect(participants.execute).toHaveBeenCalledTimes(2);
    dialog()
      .querySelector("form")!
      .dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    await fixture.whenStable();
    expect(participants.execute).toHaveBeenLastCalledWith(12, {
      search: "Анна",
      limit: 25,
      offset: 0,
    });
    button("Очистить").click();
    await fixture.whenStable();
    expect(input.value).toBe("");
    expect(participants.execute).toHaveBeenLastCalledWith(12, { search: "", limit: 25, offset: 0 });
  });

  it("distributed: одна работа на строку, причины, прогресс, nullable leader/date", async () => {
    const rawProject = attentionProject({
      programProjectId: 72,
      project: { id: 56, name: "Ёлка" },
      leader: { userId: 124, fullName: "Алёна Петрова", avatar: null },
      status: "awaiting_evaluation",
      reason: "no_completed_evaluations",
      reasonLabel: "Нет завершённых оценок",
      assignmentsCompleted: 0,
    });
    projects.execute.mockReturnValue(
      of(
        ok(
          projectsPage({
            count: 3,
            results: [
              attentionProject(),
              attentionProject({
                programProjectId: 71,
                leader: null,
                submittedAt: null,
                reason: "no_assignments",
                reasonLabel: "Эксперты не назначены",
                assignmentsTotal: 0,
                assignmentsCompleted: 0,
              }),
              rawProject,
            ],
          }),
        ),
      ),
    );
    await open("projects-awaiting-evaluation");
    for (const text of [
      "Работы ожидают оценивания",
      "03.09.2026",
      "Частично оценено",
      "Завершили: 1 из 3",
      "Не указан",
      "Дата сдачи неизвестна",
      "Нет назначений",
      "Нет завершенных оценок",
      "Ёлка",
      "Алёна Петрова",
    ])
      expect(dialog().textContent).toContain(text);
    expect(dialog().querySelectorAll("tbody tr")).toHaveLength(3);
    expect(dialog().querySelector('[data-reason="no_completed_evaluations"]')?.textContent).toBe(
      "Нет завершенных оценок",
    );
    expect(rawProject.reasonLabel).toBe("Нет завершённых оценок");
    expect(dialog().querySelector('[data-reason="no_assignments"]')).not.toBeNull();
    expect(dialog().querySelector("a")?.getAttribute("href")).toBe("/office/projects/55");
    expect(dialog().textContent).not.toContain("Еще не сданы");
  });

  it.each([true, false, null])(
    "not-submitted: deadline open=%s, row fields и mobile labels",
    async openState => {
      notSubmitted.execute.mockReturnValue(
        of(
          ok(
            notSubmittedPage({
              submissionOpen: openState === true,
              submissionDeadline: openState === null ? null : "2026-09-10T23:59:00Z",
              count: 2,
              results: [
                notSubmittedProject(),
                notSubmittedProject({
                  programProjectId: 71,
                  leader: null,
                  project: { id: 56, name: "Очень длинное название проекта ".repeat(10) },
                }),
              ],
            }),
          ),
        ),
      );
      await open("projects-not-submitted");
      const metadata = dialog().querySelector('[data-testid="submission-deadline"]')?.textContent;
      expect(metadata).toContain(
        openState === null
          ? "Срок сдачи не указан"
          : openState
            ? "Сдача открыта до"
            : "Срок сдачи завершен",
      );
      if (openState !== null) expect(metadata).toMatch(/10\.09\.2026, 23:59/);
      for (const text of [
        "Проекты не сдали решение",
        "Проект А",
        "Анна Петрова",
        "Не указан",
        "01.09.2026",
        "Найдено: 2",
      ])
        expect(dialog().textContent).toContain(text);
      expect(dialog().querySelector('[data-label="Статус"]')?.textContent).toContain(
        openState === true ? "Не сдано" : "Срок сдачи завершен",
      );
      expect(
        Array.from(dialog().querySelectorAll("tbody tr:first-child td"), cell =>
          cell.getAttribute("data-label"),
        ),
      ).toEqual(["Проект", "Руководитель", "В программе с", "Статус", "Действие"]);
      expect(dialog().querySelector("a")?.getAttribute("href")).toBe("/office/projects/55");
      expect(dialog().querySelectorAll("tbody tr")).toHaveLength(2);
    },
  );

  it("not-submitted: server search via submit/button, clear and page", async () => {
    notSubmitted.execute.mockReturnValue(
      of(
        ok(
          notSubmittedPage({
            count: 61,
            results: Array.from({ length: 25 }, (_, i) =>
              notSubmittedProject({ programProjectId: i + 1 }),
            ),
          }),
        ),
      ),
    );
    await open("projects-not-submitted");
    const input = dialog().querySelector("input")!;
    input.value = " Проект ";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    await fixture.whenStable();
    expect(notSubmitted.execute).toHaveBeenCalledTimes(1);
    button("Найти").click();
    await fixture.whenStable();
    expect(notSubmitted.execute).toHaveBeenLastCalledWith(12, {
      search: "Проект",
      limit: 25,
      offset: 0,
    });
    button("Далее").click();
    await fixture.whenStable();
    expect(dialog().textContent).toContain("26–50 из 61");
    expect(notSubmitted.execute).toHaveBeenLastCalledWith(12, {
      search: "Проект",
      limit: 25,
      offset: 25,
    });
    button("Очистить").click();
    await fixture.whenStable();
    expect(input.value).toBe("");
    expect(notSubmitted.execute).toHaveBeenLastCalledWith(12, { search: "", limit: 25, offset: 0 });
  });

  it.each(["disconnected", "destroy"])(
    "not-submitted %s: no focus restoration, cancellation",
    async action => {
      const pending = new Subject();
      notSubmitted.execute.mockReturnValue(pending);
      await open("projects-not-submitted");
      const focus = vi.spyOn(trigger, "focus");
      if (action === "disconnected") {
        trigger.remove();
        const detached = firstValueFrom(modal.overlayRef!.detachments());
        fixture.componentInstance.closeAnalyticsModal();
        await detached;
        await fixture.whenStable();
      } else {
        fixture.destroy();
        (modal.overlayRef!.keydownEvents() as Subject<KeyboardEvent>).next(
          new KeyboardEvent("keydown", { key: "Escape" }),
        );
      }
      expect(focus).not.toHaveBeenCalled();
      expect(pending.observed).toBe(false);
      expect(state.notSubmittedPage()).toBeNull();
    },
  );

  it("open: nullable progress —, не 0 из 0", async () => {
    projects.execute.mockReturnValue(
      of(
        ok(
          projectsPage({
            mode: "open",
            results: [
              attentionProject({
                reason: "awaiting_first_evaluation",
                reasonLabel: "Ожидает первой оценки",
                assignmentsTotal: null,
                assignmentsCompleted: null,
              }),
            ],
          }),
        ),
      ),
    );
    await open("projects-awaiting-evaluation");
    expect(dialog().querySelector('[data-label="Прогресс"]')?.textContent?.trim()).toBe("—");
    expect(dialog().textContent).toContain("Ожидает первой оценки");
  });

  it.each([
    "participants-without-visit",
    "participants-without-team",
    "projects-awaiting-evaluation",
    "projects-not-submitted",
  ] as const)("%s: loading, empty, search_empty, error и retry отдельно", async view => {
    const api =
      view === "participants-without-visit"
        ? visit
        : view === "participants-without-team"
          ? participants
          : view === "projects-not-submitted"
            ? notSubmitted
            : projects;
    const page =
      view === "participants-without-team" || view === "participants-without-visit"
        ? participantsPage()
        : view === "projects-not-submitted"
          ? notSubmittedPage()
          : projectsPage();
    const loading = new Subject();
    api.execute.mockReturnValueOnce(loading);
    await open(view);
    expect(dialog().textContent).toContain("Загружаем список");
    loading.next(ok({ ...page, count: 0, results: [] }));
    await fixture.whenStable();
    expect(dialog().textContent).toContain(
      view === "participants-without-visit"
        ? "Все зарегистрированные участники уже заходили на платформу."
        : view === "participants-without-team"
          ? "Все зарегистрированные участники уже состоят в командах."
          : view === "projects-not-submitted"
            ? "Все проекты программы уже сданы."
            : "Нет работ, ожидающих оценивания.",
    );
    api.execute.mockReturnValueOnce(of(ok({ ...page, count: 0, results: [] })));
    state.searchDraft.set("нет");
    state.applyAttentionSearch();
    await fixture.whenStable();
    expect(dialog().textContent).toContain("По вашему запросу ничего не найдено.");
    for (const [kind, message] of [
      ["unauthorized", "Авторизуйтесь заново"],
      ["forbidden", "Нет доступа к данным этой программы."],
      ["not_found", "Программа не найдена."],
      ["network", "Проверьте соединение"],
    ] as const) {
      api.execute.mockReturnValueOnce(of(fail({ kind, body: "secret" })));
      state.loadAttention();
      await fixture.whenStable();
      expect(dialog().querySelector('[role="alert"]')?.textContent).toContain(message);
      expect(dialog().textContent).not.toContain("secret");
      expect(dialog().textContent).not.toContain("По вашему запросу ничего не найдено.");
      button("Повторить загрузку").click();
      await fixture.whenStable();
      expect(dialog().querySelector('[role="alert"]')).toBeNull();
    }
  });

  it.each([
    "participants-without-visit",
    "participants-without-team",
    "projects-awaiting-evaluation",
    "projects-not-submitted",
  ] as const)("%s: один trap, focus, Escape/backdrop/button единый close", async view => {
    let trap: CdkTrapFocus | undefined;
    for (const method of ["Escape", "backdrop", "button"]) {
      await open(view);
      const currentTrap = fixture.debugElement
        .query(By.directive(CdkTrapFocus))
        .injector.get(CdkTrapFocus);
      trap ??= currentTrap;
      expect(currentTrap).toBe(trap);
      expect(document.activeElement).toBe(closeButton());
      expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(1);
      expect(trap.enabled).toBe(true);
      expect(dialog().querySelectorAll('.cdk-focus-trap-anchor[tabindex="0"]')).toHaveLength(2);
      const close = vi.spyOn(fixture.componentInstance, "closeAnalyticsModal");
      const detached = firstValueFrom(modal.overlayRef!.detachments());
      if (method === "Escape")
        (modal.overlayRef!.keydownEvents() as Subject<KeyboardEvent>).next(
          new KeyboardEvent("keydown", { key: "Escape" }),
        );
      else if (method === "backdrop")
        document.querySelector<HTMLElement>(".modal__overlay")!.click();
      else closeButton().click();
      await detached;
      await fixture.whenStable();
      expect(close).toHaveBeenCalledOnce();
      close.mockRestore();
      expect(document.activeElement).toBe(trigger);
      expect(state.attentionPage()).toBeNull();
    }
  });

  it("закрывает варианты выгрузки по Escape без потери выделения в детализации", async () => {
    await open("participants-without-visit");
    dialog().querySelector<HTMLInputElement>('thead input[type="checkbox"]')!.click();
    await fixture.whenStable();
    const menu = dialog().querySelector<HTMLButtonElement>(
      '[aria-label="Варианты выгрузки в Excel"]',
    )!;
    menu.click();
    await fixture.whenStable();
    expect(menu.getAttribute("aria-expanded")).toBe("true");
    (modal.overlayRef!.keydownEvents() as Subject<KeyboardEvent>).next(
      new KeyboardEvent("keydown", { key: "Escape" }),
    );
    await fixture.whenStable();
    expect(menu.getAttribute("aria-expanded")).toBe("false");
    expect(state.selectedCount()).toBeGreaterThan(0);
    expect(state.open()).toBe(true);
    expect(actions.export).not.toHaveBeenCalled();
  });

  it("checkbox selection opens an inline reviewed reminder and returns keyboard focus", async () => {
    await open("participants-without-visit");
    expect(button("Напомнить")).toBeUndefined();
    dialog().querySelector<HTMLInputElement>('input[type="checkbox"]')!.click();
    await fixture.whenStable();
    expect(state.selectedCount()).toBe(1);
    button("Напомнить").click();
    await fixture.whenStable();
    expect(dialog().textContent).toContain("Получателей: 1");
    expect(dialog().textContent).toContain("Отправить следующим людям");
    expect(dialog().textContent).toContain("Анна Петрова");
    expect(dialog().textContent).toContain("anna@example.com");
    expect(dialog().querySelector('[aria-label^="Убрать из получателей"]')).toBeNull();
    expect(dialog().textContent).not.toContain("Выбрано:");
    expect(dialog().querySelector(".attention-list-tools__export")).toBeNull();
    expect(
      Array.from(dialog().querySelectorAll("footer button"), item => item.textContent?.trim()),
    ).toEqual(["Отмена", "Отправить"]);
    expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(1);
    expect(document.activeElement).toBe(dialog().querySelector("h2"));
    expect(dialog().querySelector("h2")?.textContent?.trim()).toBe("Отправить напоминание");
    expect(actions.send).not.toHaveBeenCalled();
    button("Отмена").click();
    await fixture.whenStable();
    expect(dialog().querySelector<HTMLInputElement>('input[type="checkbox"]')!.checked).toBe(true);
    expect(document.activeElement?.tagName).toBe("H2");
  });

  it("select all found selects beyond the visible page, send requires confirmation", async () => {
    const notification = vi.spyOn(TestBed.inject(SnackbarService), "success");
    visit.execute.mockReturnValue(of(ok(participantsPage({ count: 75 }))));
    await open("participants-without-visit");
    const header = dialog().querySelector<HTMLInputElement>('thead input[type="checkbox"]')!;
    expect(header.getAttribute("aria-label")).toBe("Выбрать все строки таблицы");
    expect(dialog().textContent).not.toContain("Выбрать все найденные");
    header.click();
    await fixture.whenStable();
    expect(state.selectedCount()).toBe(75);
    button("Напомнить").click();
    await fixture.whenStable();
    expect(actions.preview.mock.lastCall[2].selection.mode).toBe("all");
    expect(actions.send).not.toHaveBeenCalled();
    button("Отправить").click();
    await fixture.whenStable();
    expect(actions.send).toHaveBeenCalledExactlyOnceWith(
      12,
      "participants-without-visit",
      "preview",
    );
    expect(notification).toHaveBeenCalledExactlyOnceWith(
      "Напоминания созданы: 1. Письма поставлены в очередь.",
    );
    expect(dialog().textContent).not.toContain("Письма поставлены в очередь");
  });

  it("блокирует напоминание для выбранной работы без экспертов при открытом оценивании", async () => {
    projects.execute.mockReturnValue(
      of(
        ok(
          projectsPage({
            mode: "open",
            results: [
              attentionProject({
                reason: "awaiting_first_evaluation",
                assignmentsTotal: null,
                assignmentsCompleted: null,
                experts: [],
              }),
            ],
          }),
        ),
      ),
    );
    await open("projects-awaiting-evaluation");
    dialog().querySelector<HTMLInputElement>('tbody input[type="checkbox"]')!.click();
    await fixture.whenStable();

    expect(button("Напомнить").disabled).toBe(true);
    expect(dialog().querySelector('[aria-label="О напоминании"]')).not.toBeNull();
    expect(actions.preview).not.toHaveBeenCalled();
  });

  it.each([
    "participants-without-visit",
    "participants-without-team",
    "projects-awaiting-evaluation",
    "projects-not-submitted",
  ] as const)("RouterLink %s закрывает без return focus в покидаемую программу", async view => {
    const navigate = vi.spyOn(TestBed.inject(Router), "navigateByUrl").mockResolvedValue(true);
    await open(view);
    const focus = vi.spyOn(trigger, "focus");
    const detached = firstValueFrom(modal.overlayRef!.detachments());
    dialog().querySelector<HTMLAnchorElement>("a")!.click();
    await detached;
    await fixture.whenStable();
    expect(navigate).toHaveBeenCalledOnce();
    expect(focus).not.toHaveBeenCalled();
    expect(state.open()).toBe(false);
  });
});
