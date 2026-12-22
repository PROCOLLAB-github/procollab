/** @format */
import { provideRouter } from "@angular/router";
import { TestBed } from "@angular/core/testing";
import { HttpErrorResponse } from "@angular/common/http";
import { NEVER, of, Subject, throwError } from "rxjs";
import { saveAs } from "file-saver";
import { ProgramProjectAssignmentSelection } from "@api/program/facades/detail/program-project-assignment-selection.service";
import { EvaluationUseCase } from "@api/program/use-cases/evaluation.use-case";
import { ExpertWorkspace } from "@domain/program/evaluation-workspace.model";
import { SnackbarService } from "@domain/shared/snackbar.service";
import { ManagementExpertsComponent } from "./experts.component";

vi.mock("file-saver", () => ({ saveAs: vi.fn() }));

const workspace: ExpertWorkspace = {
  revision: "assignment-revision",
  requiredEvaluators: 2,
  managedEvaluation: true,
  submittedProjects: 1,
  readyProjects: 0,
  missingAssignments: 0,
  experts: [
    {
      id: 8,
      userId: 81,
      name: "Защищённый",
      email: "saved@example.com",
      status: "joined",
      assigned: 1,
      completed: 1,
      remaining: 0,
    },
    {
      id: 9,
      userId: 91,
      name: "Предыдущий",
      email: "old@example.com",
      status: "joined",
      assigned: 1,
      completed: 0,
      remaining: 1,
    },
    {
      id: 10,
      userId: 101,
      name: "Новый",
      email: "new@example.com",
      status: "joined",
      assigned: 0,
      completed: 0,
      remaining: 0,
    },
  ],
  projects: [
    {
      id: 77,
      programLinkId: 88,
      name: "Проект",
      caseName: null,
      leaderId: 32,
      teamUserIds: [33],
      experts: [
        {
          expertId: 8,
          name: "Защищённый",
          email: "saved@example.com",
          completed: true,
          protected: true,
        },
        {
          expertId: 9,
          name: "Предыдущий",
          email: "old@example.com",
          completed: false,
          protected: false,
        },
      ],
    },
  ],
};

async function setupRoster(
  tab: "experts" | "distribution",
  data = workspace,
  incoming?: Parameters<ProgramProjectAssignmentSelection["set"]>[0],
) {
  const api = {
    workspace: vi.fn(() => of(data)),
    exportExperts: vi.fn(() => of(new Blob())),
    invite: vi.fn(() => of(undefined)),
    saveProjectExperts: vi.fn(() => of(data)),
    saveCaseScope: vi.fn(() => of(data)),
    bulkExperts: vi.fn(() => of(data)),
  };
  TestBed.configureTestingModule({
    imports: [ManagementExpertsComponent],
    providers: [provideRouter([]), { provide: EvaluationUseCase, useValue: api }],
  });
  if (incoming) TestBed.inject(ProgramProjectAssignmentSelection).set(incoming);
  const fixture = TestBed.createComponent(ManagementExpertsComponent);
  fixture.componentRef.setInput("programId", 12);
  fixture.componentRef.setInput("tab", tab);
  const confirmDiscard = vi.fn(async () => true);
  fixture.componentRef.setInput("confirmDiscard", confirmDiscard);
  fixture.detectChanges();
  const element: HTMLElement = fixture.nativeElement;
  const click = (text: string, host: ParentNode = document) => {
    fixture.detectChanges();
    const button = [...host.querySelectorAll("button")].find(b => b.textContent?.trim() === text);
    expect(button).toBeDefined();
    button!.click();
    fixture.detectChanges();
  };
  return { api, click, confirmDiscard, element, fixture };
}

async function setup(tab: "experts" | "distribution" = "distribution", data = workspace) {
  const { api, click, confirmDiscard, element, fixture } = await setupRoster(tab, data);
  if (tab === "experts") {
    element.querySelector<HTMLButtonElement>('[aria-label="Пригласить эксперта"]')!.click();
    fixture.detectChanges();
  } else {
    click("Изменить", element);
  }
  const selector = '[aria-labelledby="expert-action-title"]';
  await vi.waitFor(() => expect(document.querySelector(selector)).toBeTruthy());
  const dialog = document.querySelector<HTMLElement>(selector)!;
  const options = [...dialog.querySelectorAll<HTMLInputElement>("input[type=checkbox]")];
  const clickInDialog = (text: string) => click(text, dialog);
  return { api, options, click: clickInDialog, confirmDiscard, dialog, fixture };
}

it("показывает в распределении число проектов, которым нужны эксперты", async () => {
  const { element } = await setupRoster("distribution", {
    ...workspace,
    requiredEvaluators: 3,
    projects: [
      ...workspace.projects!,
      { ...workspace.projects![0], id: 78, programLinkId: 89, name: "Второй проект" },
    ],
  });
  expect(element.querySelector(".experts__attention strong")?.textContent?.trim()).toBe(
    "Требуют внимания: 2 проекта",
  );
});

it("отправляет приглашение из формы без перезагрузки", async () => {
  const { api, dialog, fixture, options } = await setup("experts");
  const notice = vi.spyOn(TestBed.inject(SnackbarService), "success");
  const email = dialog.querySelector<HTMLInputElement>("#evaluation-expert-email")!;
  email.value = "guest@example.com";
  email.dispatchEvent(new Event("input"));
  expect(options.every(option => !option.checked)).toBe(true);
  const submit = new Event("submit", { bubbles: true, cancelable: true });
  email.closest("form")!.dispatchEvent(submit);
  fixture.detectChanges();
  expect(api.invite).not.toHaveBeenCalled();
  expect(dialog.textContent).toContain("Выберите хотя бы один кейс");
  options[0].click();
  email.closest("form")!.dispatchEvent(submit);
  fixture.detectChanges();

  expect(submit.defaultPrevented).toBe(true);
  expect(api.invite).toHaveBeenCalledExactlyOnceWith(12, "guest@example.com");
  expect(notice).toHaveBeenCalledExactlyOnceWith(
    "Приглашение создано. Статус отправки письма обновится автоматически.",
  );
  expect(fixture.nativeElement.textContent).not.toContain("Приглашение создано.");
});

it("связывает сообщение о невалидном email с полем приглашения", async () => {
  const { api, click, dialog, fixture } = await setup("experts");
  const email = dialog.querySelector<HTMLInputElement>("#evaluation-expert-email")!;
  email.value = "guest";
  email.dispatchEvent(new Event("input"));
  click("Отправить приглашение");

  const errorId = email.getAttribute("aria-describedby");
  expect(email.getAttribute("aria-invalid")).toBe("true");
  expect(errorId).toBe("evaluation-expert-email-error");
  expect(dialog.querySelector(`#${errorId}`)?.textContent?.trim()).toBe(
    "Введите корректный email эксперта.",
  );
  expect(api.invite).not.toHaveBeenCalled();

  email.value = "guest@example.com";
  email.dispatchEvent(new Event("input"));
  fixture.detectChanges();
  expect(email.getAttribute("aria-invalid")).toBe("false");
  expect(email.hasAttribute("aria-describedby")).toBe(false);
  expect(dialog.querySelector(`#${errorId}`)).toBeNull();
});

it("выбирает кейс при пустом email и сохраняет черновик, если организатор остаётся", async () => {
  const { api, click, confirmDiscard, dialog, fixture, options } = await setup("experts");
  const email = dialog.querySelector<HTMLInputElement>("#evaluation-expert-email")!;
  email.dispatchEvent(new FocusEvent("blur"));
  fixture.detectChanges();
  expect(dialog.querySelector('[role="alert"]')).toBeNull();

  options[1].click();
  fixture.detectChanges();
  expect(options[1].checked).toBe(true);
  confirmDiscard.mockResolvedValueOnce(false);
  click("Отмена");
  await fixture.whenStable();
  expect(confirmDiscard).toHaveBeenCalledOnce();
  expect(options[1].checked).toBe(true);
  expect(dialog.isConnected).toBe(true);

  click("Отмена");
  await vi.waitFor(() => expect(dialog.isConnected).toBe(false));
  expect(api.invite).not.toHaveBeenCalled();
});

const invitation = {
  id: "invite-24",
  invitationId: 24,
  name: null,
  email: "pending@example.com",
  status: "pending" as const,
  assigned: null,
  completed: null,
  remaining: null,
};

it("сохраняет выбранный кейс для эксперта и приглашения одним действием", async () => {
  const { api, click, element, fixture } = await setupRoster("experts", {
    ...workspace,
    cases: ["Кейс А"],
    experts: [workspace.experts[0], invitation],
  });
  const select = element.querySelector<HTMLInputElement>(
    'thead input[aria-label="Выбрать всех экспертов по фильтрам"]',
  )!;
  select.click();
  fixture.detectChanges();
  const bulk = element.querySelector(".experts__roster-bulk")!;
  const resend = [...bulk.querySelectorAll("button")].find(
    button => button.textContent?.trim() === "Отправить повторно",
  );
  expect(resend?.disabled).toBe(true);
  click("Изменить кейсы", bulk);
  const dialog = '[aria-labelledby="expert-action-title"]';
  await vi.waitFor(() => expect(document.querySelector(dialog)).toBeTruthy());
  const scopeDialog = document.querySelector<HTMLElement>(dialog)!;
  const legend = scopeDialog.querySelector("fieldset legend")!;
  expect(legend.querySelector(".experts__sr")?.textContent?.trim()).toBe("Доступные кейсы");
  expect(legend.hasAttribute("aria-hidden")).toBe(false);
  const choices = scopeDialog.querySelectorAll<HTMLInputElement>("fieldset input");
  choices[1].click();
  click("Сохранить", scopeDialog);
  expect(api.bulkExperts).toHaveBeenCalledExactlyOnceWith(12, {
    action: "cases",
    revision: "assignment-revision",
    expertIds: [8],
    invitationIds: [24],
    allCases: false,
    caseNames: ["Кейс А"],
  });
  expect(element.querySelector(".experts__roster-bulk")).toBeNull();
});

it("подтверждает выход из массовой смены кейсов без сохранения", async () => {
  const { api, click, confirmDiscard, element, fixture } = await setupRoster("experts");
  element
    .querySelector<HTMLInputElement>(
      'thead input[aria-label="Выбрать всех экспертов по фильтрам"]',
    )!
    .click();
  fixture.detectChanges();
  click("Изменить кейсы", element.querySelector(".experts__roster-bulk")!);
  const selector = '[aria-labelledby="expert-action-title"]';
  await vi.waitFor(() => expect(document.querySelector(selector)).toBeTruthy());
  const dialog = document.querySelector<HTMLElement>(selector)!;
  dialog.querySelector<HTMLInputElement>("fieldset input")!.click();
  click("Отмена", dialog);
  await vi.waitFor(() => expect(dialog.isConnected).toBe(false));
  expect(confirmDiscard).toHaveBeenCalledOnce();
  expect(api.bulkExperts).not.toHaveBeenCalled();
});

it("оставляет доступными кейсы программы при пустом распределении", async () => {
  const { click, element } = await setupRoster("distribution", {
    ...workspace,
    cases: ["Городская среда"],
    projects: undefined,
  });
  click("Фильтры", element);
  const select = '[aria-labelledby="experts-filter-title"] select[formControlName="case"]';
  await vi.waitFor(() => expect(document.querySelector(select)).toBeTruthy());
  const options = Array.from(document.querySelector<HTMLSelectElement>(select)!.options);
  expect(options.map(option => option.textContent?.trim())).toEqual([
    "Все кейсы",
    "Городская среда",
    "Без выбранного кейса",
  ]);
});

it("открывает кейсы через меню и предлагает обновление при конфликте ревизии", async () => {
  const { api, click, element, fixture } = await setupRoster("experts", {
    ...workspace,
    cases: ["Кейс А"],
    experts: [{ ...workspace.experts[0], allCases: false, caseNames: ["Кейс А"] }],
  });
  api.saveCaseScope.mockReturnValueOnce(
    throwError(
      () =>
        new HttpErrorResponse({
          status: 409,
          error: { code: "stale_assignments", detail: "Данные изменились." },
        }),
    ),
  );
  element.querySelector<HTMLButtonElement>('[aria-label="Действия эксперта: Защищённый"]')!.click();
  fixture.detectChanges();
  await vi.waitFor(() => expect(document.querySelector('[role="menu"]')).toBeTruthy());
  click("Изменить кейсы", document.querySelector('[role="menu"]')!);
  const selector = '[aria-labelledby="expert-action-title"]';
  await vi.waitFor(() => expect(document.querySelector(selector)).toBeTruthy());
  const dialog = document.querySelector<HTMLElement>(selector)!;
  const choices = dialog.querySelectorAll<HTMLInputElement>("fieldset input");
  expect(choices[1].checked).toBe(true);
  choices[0].click();
  click("Сохранить", dialog);
  expect(api.saveCaseScope).toHaveBeenCalledExactlyOnceWith(12, 8, {
    revision: "assignment-revision",
    allCases: true,
    caseNames: [],
  });
  expect(dialog.querySelector('[role="alert"]')?.textContent).toContain("Данные изменились.");
  click("Обновить список", dialog);
  await vi.waitFor(() => expect(api.workspace).toHaveBeenCalledTimes(2));
});

it("обновляет статус письма, пока приглашение находится в очереди", async () => {
  vi.useFakeTimers();
  try {
    const current: ExpertWorkspace = {
      ...workspace,
      experts: [{ ...invitation, deliveryStatus: "queued" }],
    };
    const { api, element, fixture } = await setupRoster("experts", current);
    expect(element.textContent).toContain("Письмо в очереди");
    api.workspace.mockReturnValueOnce(
      of({
        ...current,
        experts: [{ ...invitation, deliveryStatus: "sent" }],
      }),
    );
    await vi.advanceTimersByTimeAsync(3000);
    fixture.detectChanges();
    expect(api.workspace).toHaveBeenCalledTimes(2);
    expect(element.textContent).toContain("Письмо отправлено");
  } finally {
    vi.useRealTimers();
  }
});

it("после остановки опроса позволяет обновить статус письма вручную", async () => {
  vi.useFakeTimers();
  try {
    const current: ExpertWorkspace = {
      ...workspace,
      experts: [{ ...invitation, deliveryStatus: "queued" }],
    };
    const { api, click, element, fixture } = await setupRoster("experts", current);
    api.workspace.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 503 })));
    await vi.advanceTimersByTimeAsync(118_000);
    fixture.detectChanges();
    expect(api.workspace).toHaveBeenCalledTimes(25);
    expect(element.textContent).toContain("Отправка занимает больше времени.");
    await vi.advanceTimersByTimeAsync(10_000);
    expect(api.workspace).toHaveBeenCalledTimes(25);

    api.workspace.mockReturnValueOnce(
      of({ ...current, experts: [{ ...invitation, deliveryStatus: "sent" }] }),
    );
    click("Обновить статус", element);
    expect(api.workspace).toHaveBeenCalledTimes(26);
    expect(element.textContent).toContain("Письмо отправлено");
    expect(element.textContent).not.toContain("Обновить статус");
    expect(api.invite).not.toHaveBeenCalled();
  } finally {
    vi.useRealTimers();
  }
});

it("не переносит запоздавший статус письма в другую программу", async () => {
  vi.useFakeTimers();
  try {
    const current: ExpertWorkspace = {
      ...workspace,
      experts: [{ ...invitation, deliveryStatus: "queued" }],
    };
    const { api, element, fixture } = await setupRoster("experts", current);
    const previousProgramStatus = new Subject<ExpertWorkspace>();
    api.workspace.mockReturnValueOnce(previousProgramStatus);
    await vi.advanceTimersByTimeAsync(3000);
    expect(api.workspace).toHaveBeenLastCalledWith(12);
    api.workspace.mockReturnValueOnce(of(workspace));
    fixture.componentRef.setInput("programId", 13);
    fixture.detectChanges();
    previousProgramStatus.next({
      ...current,
      experts: [{ ...invitation, deliveryStatus: "sent" }],
    });
    fixture.detectChanges();
    expect(api.workspace).toHaveBeenLastCalledWith(13);
    expect(element.textContent).toContain("Защищённый");
    expect(element.textContent).not.toContain("Письмо отправлено");
  } finally {
    vi.useRealTimers();
  }
});

it("после зависших запросов статуса завершает опрос и позволяет проверить письмо вручную", async () => {
  vi.useFakeTimers();
  try {
    const queued: ExpertWorkspace = {
      ...workspace,
      experts: [{ ...invitation, deliveryStatus: "queued" }],
    };
    const { api, click, element, fixture } = await setupRoster("experts", queued);
    api.workspace.mockReturnValue(NEVER);
    await vi.advanceTimersByTimeAsync(130_000);
    fixture.detectChanges();

    expect(api.workspace.mock.calls.length).toBeGreaterThan(2);
    expect(element.textContent).toContain("Отправка занимает больше времени.");
    const requestsAfterTimeout = api.workspace.mock.calls.length;
    await vi.advanceTimersByTimeAsync(20_000);
    expect(api.workspace).toHaveBeenCalledTimes(requestsAfterTimeout);

    api.workspace.mockReturnValueOnce(
      of({ ...queued, experts: [{ ...invitation, deliveryStatus: "sent" }] }),
    );
    click("Обновить статус", element);
    expect(api.workspace).toHaveBeenCalledTimes(requestsAfterTimeout + 1);
    expect(element.textContent).toContain("Письмо отправлено");
    expect(api.invite).not.toHaveBeenCalled();
  } finally {
    vi.useRealTimers();
  }
});

it("применяет и сбрасывает статус отдельно от черновика и передаёт фильтры в Excel", async () => {
  const { api, click, element, fixture } = await setupRoster("experts", {
    ...workspace,
    experts: [workspace.experts[0], invitation],
  });
  const selector = '[aria-labelledby="experts-filter-title"]';
  const openFilters = async (label: string) => {
    click(label, element);
    await vi.waitFor(() => expect(document.querySelector(selector)).toBeTruthy());
    return document.querySelector<HTMLElement>(selector)!;
  };
  const draft = (dialog: HTMLElement, value: string) => {
    const status = dialog.querySelector<HTMLSelectElement>("select")!;
    status.value = value;
    status.dispatchEvent(new Event("change"));
    fixture.detectChanges();
  };

  let dialog = await openFilters("Фильтры");
  draft(dialog, "pending");
  expect(element.querySelectorAll("tbody tr")).toHaveLength(2);
  dialog.querySelector<HTMLButtonElement>('[aria-label="Закрыть фильтры"]')!.click();
  fixture.detectChanges();
  await vi.waitFor(() => expect(document.querySelector(selector)).toBeNull());

  dialog = await openFilters("Фильтры");
  expect(dialog.querySelector("select")!.value).toBe("all");
  draft(dialog, "pending");
  click("Применить", dialog);
  expect(element.querySelectorAll("tbody tr")).toHaveLength(1);
  expect(element.querySelector("tbody")?.textContent).toContain(invitation.email);
  await vi.waitFor(() => expect(document.querySelector(selector)).toBeNull());

  const search = element.querySelector<HTMLInputElement>('input[type="search"]')!;
  search.value = " pending ";
  search.dispatchEvent(new Event("input"));
  fixture.detectChanges();
  element.querySelector<HTMLButtonElement>('[aria-label="Выгрузить экспертов в Excel"]')!.click();
  expect(api.exportExperts).toHaveBeenCalledExactlyOnceWith(12, "pending", "pending");
  expect(saveAs).toHaveBeenCalledWith(expect.any(Blob), "program-12-experts.xlsx");

  search.value = "";
  search.dispatchEvent(new Event("input"));
  dialog = await openFilters("Фильтры · 1");
  click("Сбросить", dialog);
  expect(dialog.querySelector("select")!.value).toBe("all");
  expect(element.querySelectorAll("tbody tr")).toHaveLength(1);
  click("Применить", dialog);
  expect(element.querySelectorAll("tbody tr")).toHaveLength(2);
});

it("выбирает экспертов со всех страниц по текущим фильтрам", async () => {
  const { click, element, fixture } = await setupRoster("experts", {
    ...workspace,
    experts: [
      ...Array.from({ length: 21 }, (_, index) => ({
        ...workspace.experts[0],
        id: index + 100,
        email: "selected" + index + "@example.com",
      })),
      invitation,
    ],
  });
  const search = element.querySelector<HTMLInputElement>('input[type="search"]')!;
  search.value = "selected";
  search.dispatchEvent(new Event("input"));
  fixture.detectChanges();
  expect(element.querySelectorAll("tbody tr")).toHaveLength(20);
  element
    .querySelector<HTMLInputElement>(
      'thead input[aria-label="Выбрать всех экспертов по фильтрам"]',
    )!
    .click();
  fixture.detectChanges();
  expect(element.textContent).toContain("Выбрано экспертов: 21");
  click("Далее", element);
  expect(element.querySelector<HTMLInputElement>("tbody input")!.checked).toBe(true);
  search.value = "pending";
  search.dispatchEvent(new Event("input"));
  fixture.detectChanges();
  expect(element.querySelector(".experts__roster-bulk")).toBeNull();
  expect(element.querySelector<HTMLInputElement>("tbody input")!.checked).toBe(false);
});

it("показывает в приглашении только имеющиеся кейсы при пустом распределении", async () => {
  const { element, fixture } = await setupRoster("experts", {
    ...workspace,
    cases: ["Городская среда"],
    projects: undefined,
  });
  element.querySelector<HTMLButtonElement>('[aria-label="Пригласить эксперта"]')!.click();
  fixture.detectChanges();
  const selector = '[aria-labelledby="expert-action-title"] .experts__case-choices label';
  await vi.waitFor(() => expect(document.querySelectorAll(selector)).toHaveLength(2));
  expect(Array.from(document.querySelectorAll(selector), el => el.textContent?.trim())).toEqual([
    "Все кейсы",
    "Городская среда",
  ]);
  expect(document.querySelector(selector + " input:checked")).toBeNull();
});

it("сохраняет ранее выданный доступ без кейса, даже если проекты уже распределены", async () => {
  const { element, fixture, click, api } = await setupRoster("experts", {
    ...workspace,
    projects: [],
    cases: ["Кейс А"],
    experts: [{ ...workspace.experts[0], allCases: false, caseNames: [null] }],
  });
  element.querySelector<HTMLButtonElement>('[aria-label="Действия эксперта: Защищённый"]')!.click();
  fixture.detectChanges();
  await vi.waitFor(() => expect(document.querySelector('[role="menu"]')).toBeTruthy());
  click("Изменить кейсы", document.querySelector('[role="menu"]')!);
  const selector = '[aria-labelledby="expert-action-title"]';
  await vi.waitFor(() => expect(document.querySelector(selector)).toBeTruthy());
  const dialog = document.querySelector<HTMLElement>(selector)!;
  const choices = dialog.querySelectorAll<HTMLInputElement>("fieldset input");
  expect(choices[2].checked).toBe(true);
  choices[1].click();
  click("Сохранить", dialog);
  expect(api.saveCaseScope).toHaveBeenCalledExactlyOnceWith(12, 8, {
    revision: workspace.revision,
    allCases: false,
    caseNames: [null, "Кейс А"],
  });
});

it("задаёт доступ к проектам без кейса при приглашении", async () => {
  const { api, click, dialog, fixture, options } = await setup("experts");
  const email = dialog.querySelector<HTMLInputElement>("#evaluation-expert-email")!;
  email.value = "guest@example.com";
  email.dispatchEvent(new Event("input"));
  options[1].click();
  expect(options[1].parentElement?.textContent?.trim()).toBe("Без выбранного кейса");
  click("Отправить приглашение");
  fixture.detectChanges();
  expect(api.invite).toHaveBeenCalledExactlyOnceWith(12, "guest@example.com", {
    allCases: false,
    caseNames: [null],
  });
});

describe("Ручное назначение эксперта", () => {
  it("выравнивает панель по рабочей области и убирает её при снятии выбора", async () => {
    const { element, fixture } = await setupRoster("distribution");
    fixture.componentRef.setInput("floatingPosition", {
      center: 420,
      width: 335,
      rosterWidth: 335,
    });
    fixture.detectChanges();
    const table = element.querySelector(".experts__table--allocation.experts__table--projects")!;
    table.querySelector<HTMLInputElement>("tbody input")!.click();
    fixture.detectChanges();
    const panel = element.querySelector<HTMLElement>(".experts__floating--projects")!;
    expect(panel.style.left).toBe("420px");
    expect(panel.style.width).toBe("335px");
    expect(panel.textContent).toContain("Выбрано проектов: 1");
    panel.querySelector<HTMLButtonElement>('[aria-label="Снять выбор проектов"]')!.click();
    fixture.detectChanges();
    expect(element.querySelector(".experts__floating--projects")).toBeNull();
  });

  it("показывает имя, инициалы, почту, кейсы и нагрузку эксперта при одиночном назначении", async () => {
    const { dialog, options } = await setup();
    const row = options[0].closest("label")!;
    expect(dialog.querySelector(".experts__dialog > strong")?.textContent?.trim()).toBe("Проект");
    expect(dialog.textContent?.replace(/\s+/g, " ")).toContain(
      "Количество экспертов на каждый проект: 2",
    );
    expect(options[0].getAttribute("aria-label")).toBe("Выбрать эксперта: Защищённый");
    const details = row.querySelector(`#${options[0].getAttribute("aria-describedby")}`)!;
    expect(row.querySelector("app-avatar")?.textContent?.trim()).toBe("З");
    expect(details.querySelector("strong")?.textContent?.trim()).toBe("Защищённый");
    expect(details.textContent).toContain("saved@example.com");
    expect(options[1].closest("label")?.textContent).toContain("Все кейсы · Осталось оценить: 1");
    expect(details.textContent).toContain("Оценка сохранена — снять назначение нельзя");
    expect(options[0].disabled).toBe(true);
  });

  it("показывает непринятое приглашение и блокирует добавление сверх лимита до освобождения места", async () => {
    const { api, options, fixture } = await setup("distribution", {
      ...workspace,
      experts: [...workspace.experts, invitation],
    });
    expect(options[3].disabled).toBe(true);
    expect(options[3].closest("label")?.textContent).toContain("Приглашение еще не принято");
    expect(options[2].disabled).toBe(true);
    expect(options[2].closest("label")?.textContent).toContain("Достигнут лимит экспертов");
    options[1].click();
    fixture.detectChanges();
    expect(options[2].disabled).toBe(false);
    expect(options[3].disabled).toBe(true);
    expect(api.saveProjectExperts).not.toHaveBeenCalled();
  });

  it("показывает причины блокировки для своей команды и другого кейса", async () => {
    const { options } = await setup("distribution", {
      ...workspace,
      experts: [
        ...workspace.experts,
        { ...workspace.experts[2], id: 11, userId: 33 },
        { ...workspace.experts[2], id: 12, allCases: false, caseNames: ["Город"] },
      ],
    });
    expect(options[3].disabled).toBe(true);
    expect(options[3].closest("label")?.textContent).toContain("Проект собственной команды");
    expect(options[4].disabled).toBe(true);
    expect(options[4].closest("label")?.textContent).toContain("Эксперт другого кейса");
  });

  it("предупреждает о назначениях сверх квоты и оставляет оценившего эксперта закреплённым", async () => {
    const { api, click, element } = await setupRoster("distribution", {
      ...workspace,
      requiredEvaluators: 1,
    });
    click("Изменить", element);
    const selector = '[aria-labelledby="expert-action-title"]';
    await vi.waitFor(() => expect(document.querySelector(selector)).toBeTruthy());
    const dialog = document.querySelector<HTMLElement>(selector)!;
    expect(dialog.textContent).toContain("Лишние назначения сохранены.");
    const options = dialog.querySelectorAll<HTMLInputElement>("fieldset input");
    expect(options[0].checked).toBe(true);
    expect(options[0].disabled).toBe(true);
    expect(options[1].checked).toBe(true);
    expect(options[1].disabled).toBe(false);
    expect(api.saveProjectExperts).not.toHaveBeenCalled();
  });

  it("открывает назначения по ID связи проекта с программой", async () => {
    const { fixture } = await setupRoster("distribution");
    const selector = '[aria-labelledby="expert-action-title"]';
    fixture.componentRef.setInput("allocationProjectLinkId", 77);
    fixture.detectChanges();
    expect(document.querySelector(selector)).toBeNull();
    fixture.componentRef.setInput("allocationProjectLinkId", 88);
    fixture.detectChanges();
    await vi.waitFor(() => expect(document.querySelector(selector)).toBeTruthy());
    const dialog = document.querySelector<HTMLElement>(selector)!;
    expect(dialog.textContent).toContain("Назначить экспертов");
    expect(dialog.querySelector<HTMLInputElement>("fieldset input")?.disabled).toBe(true);
  });
  it("просит подтвердить закрытие ручного назначения с изменениями", async () => {
    const { api, confirmDiscard, dialog, fixture, options } = await setup("distribution", {
      ...workspace,
      requiredEvaluators: 3,
    });
    options[2].click();
    fixture.detectChanges();
    confirmDiscard.mockResolvedValueOnce(false);
    dialog.querySelector<HTMLButtonElement>('[aria-label="Закрыть окно"]')!.click();
    await fixture.whenStable();
    expect(confirmDiscard).toHaveBeenCalledOnce();
    expect(dialog.isConnected).toBe(true);
    expect(options[2].checked).toBe(true);
    expect(api.saveProjectExperts).not.toHaveBeenCalled();
  });

  it("отличает пустой поиск от отсутствия экспертов и сохраняет состав", async () => {
    const { dialog, fixture, api } = await setup();
    const search = dialog.querySelector<HTMLInputElement>('input[type="search"]')!;
    search.value = "нет-совпадений";
    search.dispatchEvent(new Event("input"));
    fixture.detectChanges();
    expect(dialog.textContent).toContain(
      "Эксперты не найдены. Измените поиск или пригласите эксперта.",
    );
    expect(dialog.textContent?.replace(/\s+/g, " ")).toContain(
      "Выбрано 2 эксперта · Лимит на проект: 2",
    );
    expect(dialog.querySelectorAll("fieldset input")).toHaveLength(0);
    search.value = "";
    search.dispatchEvent(new Event("input"));
    fixture.detectChanges();
    expect(dialog.querySelectorAll("fieldset input:checked")).toHaveLength(2);
    expect(api.saveProjectExperts).not.toHaveBeenCalled();
  });

  it("добавляет только новые Expert.id к выбранному Project.id", async () => {
    const { api, options, click } = await setup("distribution", {
      ...workspace,
      requiredEvaluators: 3,
    });
    options[2].click();
    click("Сохранить состав");
    expect(api.saveProjectExperts).toHaveBeenCalledExactlyOnceWith(12, {
      revision: "assignment-revision",
      projectIds: [77],
      expertIds: [10],
      mode: "add",
    });
  });

  it("сохраняет защищённое назначение при подтверждённой замене", async () => {
    const { api, options, click, fixture } = await setup();
    expect(options[0].disabled).toBe(true);
    options[1].click();
    fixture.detectChanges();
    options[2].click();
    click("Сохранить состав");
    expect(api.saveProjectExperts).not.toHaveBeenCalled();
    click("Заменить назначения");
    expect(api.saveProjectExperts).toHaveBeenCalledExactlyOnceWith(12, {
      revision: "assignment-revision",
      projectIds: [77],
      expertIds: [8, 10],
      mode: "replace",
    });
  });
});

describe("Массовое распределение экспертов", () => {
  const selector = '[aria-labelledby="expert-action-title"]';
  const empty = { ...workspace.projects![0], experts: [] };

  it("открывает массовое назначение для входящего выбора и передаёт ID проектов, а не связей", async () => {
    const projects = [
      { ...empty, id: 77, programLinkId: 88, name: "Умный город", caseName: "Городская среда" },
      {
        ...empty,
        id: 78,
        programLinkId: 89,
        name: "Умный город 2",
        caseName: "Городская среда",
      },
      { ...empty, id: 89, programLinkId: 90 },
    ];
    const { api, click, fixture } = await setupRoster(
      "distribution",
      {
        ...workspace,
        requiredEvaluators: 3,
        projects,
        experts: [
          { ...workspace.experts[0], allCases: false, caseNames: ["Городская среда"] },
          { ...workspace.experts[1], allCases: false, caseNames: ["Другой кейс"] },
          invitation,
        ],
      },
      {
        programId: 12,
        projects: [{ id: 88, projectId: 77 }, { id: 89 }],
      },
    );
    await vi.waitFor(() => expect(document.querySelector(selector)).toBeTruthy());
    const dialog = document.querySelector<HTMLElement>(selector)!;
    expect(dialog.textContent).toContain("Назначить экспертов нескольким проектам");
    expect(dialog.textContent).toContain("Умный город · Умный город 2");
    expect(dialog.textContent?.replace(/\s+/g, " ")).toContain(
      "Выбрано 0 экспертов · Лимит на проект: 3",
    );
    expect(api.saveProjectExperts).not.toHaveBeenCalled();
    const choices = dialog.querySelectorAll<HTMLInputElement>("fieldset input");
    const row = choices[0].closest("label")!;
    expect(choices[0].getAttribute("aria-label")).toBe("Выбрать эксперта: Защищённый");
    expect(row.querySelector("app-avatar")?.textContent?.trim()).toBe("З");
    expect(row.textContent).toContain("saved@example.com");
    expect(row.textContent).toContain("Городская среда · Осталось оценить: 0");
    expect(choices[1].disabled).toBe(true);
    expect(choices[1].closest("label")?.textContent).toContain("Эксперт другого кейса");
    expect(choices[2].disabled).toBe(true);
    expect(choices[2].closest("label")?.textContent).toContain("Приглашение еще не принято");
    choices[0].click();
    fixture.detectChanges();
    expect(dialog.textContent?.replace(/\s+/g, " ")).toContain(
      "Выбрано 1 эксперт · Лимит на проект: 3",
    );
    click("Назначить 2 проектам", dialog);
    expect(api.saveProjectExperts).toHaveBeenCalledExactlyOnceWith(12, {
      revision: workspace.revision,
      projectIds: [77, 78],
      expertIds: [8],
      mode: "add",
    });
  });

  it("просит обновить межстраничный выбор, если часть проектов больше недоступна", async () => {
    const { api, element } = await setupRoster("distribution", workspace, {
      programId: 12,
      projects: [
        { id: 88, projectId: 77 },
        { id: 89, projectId: 78 },
      ],
    });
    expect(element.textContent).toContain("Выбранные проекты изменились.");
    expect(document.querySelector(selector)).toBeNull();
    expect(api.saveProjectExperts).not.toHaveBeenCalled();
  });

  it("выбирает проекты на всех страницах фильтра и назначает эксперта одним запросом", async () => {
    const projects = [
      ...Array.from({ length: 22 }, (_, index) => ({
        ...empty,
        id: index + 1,
        name: "Подходит " + (index + 1),
        caseName: "Кейс",
      })),
      { ...empty, id: 99, name: "Другой кейс", caseName: "Другой" },
    ];
    const { api, click, element, fixture } = await setupRoster("distribution", {
      ...workspace,
      projects,
    });
    const search = element.querySelector<HTMLInputElement>('input[type="search"]')!;
    search.value = "подходит";
    search.dispatchEvent(new Event("input"));
    fixture.detectChanges();
    expect(element.querySelectorAll("tbody tr")).toHaveLength(20);
    element.querySelector<HTMLInputElement>('thead input[type="checkbox"]')!.click();
    fixture.detectChanges();
    expect(element.textContent).toContain("Выбрано проектов: 22");
    click("Назначить экспертов", element);
    await vi.waitFor(() => expect(document.querySelector(selector)).toBeTruthy());
    const dialog = document.querySelector<HTMLElement>(selector)!;
    dialog.querySelector<HTMLInputElement>("fieldset input")!.click();
    click("Назначить 22 проектам", dialog);
    expect(api.saveProjectExperts).toHaveBeenCalledExactlyOnceWith(12, {
      revision: workspace.revision,
      projectIds: projects.slice(0, 22).map(project => project.id),
      expertIds: [8],
      mode: "add",
    });
  });

  it("фильтрует проекты без экспертов и запрещает массовый выбор разных кейсов для назначения", async () => {
    const projects = [
      { ...empty, id: 1, name: "Без назначений 1", caseName: "Кейс" },
      { ...empty, id: 2, name: "Без назначений 2", caseName: "Другой" },
      { ...workspace.projects![0], name: "С назначениями" },
    ];
    const { api, click, element, fixture } = await setupRoster("distribution", {
      ...workspace,
      projects,
    });
    click("Фильтры", element);
    const filters = '[aria-labelledby="experts-filter-title"]';
    await vi.waitFor(() => expect(document.querySelector(filters)).toBeTruthy());
    const dialog = document.querySelector<HTMLElement>(filters)!;
    dialog.querySelector<HTMLInputElement>('[formControlName="unassigned"]')!.click();
    click("Применить", dialog);
    expect(element.querySelectorAll("tbody tr")).toHaveLength(2);
    element.querySelector<HTMLInputElement>('thead input[type="checkbox"]')!.click();
    fixture.detectChanges();
    expect(element.textContent).toContain("Для ручного назначения выберите проекты одного кейса.");
    const assign = [...element.querySelectorAll("button")].find(
      button => button.textContent?.trim() === "Назначить экспертов",
    );
    expect(assign?.disabled).toBe(true);
    expect(api.saveProjectExperts).not.toHaveBeenCalled();
  });
});
