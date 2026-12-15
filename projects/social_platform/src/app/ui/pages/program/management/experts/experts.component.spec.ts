/** @format */
import { provideRouter } from "@angular/router";
import { TestBed } from "@angular/core/testing";
import { HttpErrorResponse } from "@angular/common/http";
import { of, throwError } from "rxjs";
import { saveAs } from "file-saver";
import { EvaluationUseCase } from "@api/program/use-cases/evaluation.use-case";
import { ExpertWorkspace } from "@domain/program/evaluation-workspace.model";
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

async function setupRoster(tab: "experts" | "distribution", data = workspace) {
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
  const fixture = TestBed.createComponent(ManagementExpertsComponent);
  fixture.componentRef.setInput("programId", 12);
  fixture.componentRef.setInput("tab", tab);
  fixture.detectChanges();
  const element: HTMLElement = fixture.nativeElement;
  const click = (text: string, host: ParentNode = document) => {
    fixture.detectChanges();
    const button = [...host.querySelectorAll("button")].find(b => b.textContent?.trim() === text);
    expect(button).toBeDefined();
    button!.click();
    fixture.detectChanges();
  };
  return { api, click, element, fixture };
}

async function setup(tab: "experts" | "distribution" = "distribution") {
  const { api, click, element, fixture } = await setupRoster(tab);
  click(tab === "experts" ? "Пригласить эксперта" : "Изменить", element);
  const selector = '[aria-labelledby="expert-action-title"]';
  await vi.waitFor(() => expect(document.querySelector(selector)).toBeTruthy());
  const dialog = document.querySelector<HTMLElement>(selector)!;
  const options = [...dialog.querySelectorAll<HTMLInputElement>("input[type=checkbox]")];
  const clickInDialog = (text: string) => click(text, dialog);
  return { api, options, click: clickInDialog, dialog, fixture };
}

it("отправляет приглашение из формы без перезагрузки", async () => {
  const { api, dialog, fixture } = await setup("experts");
  const email = dialog.querySelector<HTMLInputElement>("#evaluation-expert-email")!;
  email.value = "guest@example.com";
  email.dispatchEvent(new Event("input"));
  const submit = new Event("submit", { bubbles: true, cancelable: true });
  email.closest("form")!.dispatchEvent(submit);
  fixture.detectChanges();

  expect(submit.defaultPrevented).toBe(true);
  expect(api.invite).toHaveBeenCalledExactlyOnceWith(12, "guest@example.com");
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
  const select = element.querySelector<HTMLInputElement>(".experts__select-all input")!;
  select.click();
  fixture.detectChanges();
  const bulk = element.querySelector(".experts__roster-bulk")!;
  const resend = [...bulk.querySelectorAll("button")].find(
    button => button.textContent?.trim() === "Отправить приглашения",
  );
  expect(resend?.disabled).toBe(true);
  click("Изменить кейсы", bulk);
  const dialog = '[aria-labelledby="expert-action-title"]';
  await vi.waitFor(() => expect(document.querySelector(dialog)).toBeTruthy());
  const scopeDialog = document.querySelector<HTMLElement>(dialog)!;
  const choices = scopeDialog.querySelectorAll<HTMLInputElement>("fieldset input");
  choices[1].click();
  click("Сохранить кейсы", scopeDialog);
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
  element.querySelector<HTMLButtonElement>('[aria-label="Действия для Защищённый"]')!.click();
  fixture.detectChanges();
  await vi.waitFor(() => expect(document.querySelector('[role="menu"]')).toBeTruthy());
  click("Изменить кейсы", document.querySelector('[role="menu"]')!);
  const selector = '[aria-labelledby="expert-action-title"]';
  await vi.waitFor(() => expect(document.querySelector(selector)).toBeTruthy());
  const dialog = document.querySelector<HTMLElement>(selector)!;
  const choices = dialog.querySelectorAll<HTMLInputElement>("fieldset input");
  expect(choices[1].checked).toBe(true);
  choices[0].click();
  click("Сохранить кейсы", dialog);
  expect(api.saveCaseScope).toHaveBeenCalledExactlyOnceWith(12, 8, {
    revision: "assignment-revision",
    allCases: true,
    caseNames: [],
  });
  expect(dialog.querySelector('[role="alert"]')?.textContent).toContain("Данные изменились.");
  click("Обновить список", dialog);
  expect(api.workspace).toHaveBeenCalledTimes(2);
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
    await vi.advanceTimersByTimeAsync(4000);
    fixture.detectChanges();
    expect(api.workspace).toHaveBeenCalledTimes(2);
    expect(element.textContent).toContain("Письмо отправлено");
  } finally {
    vi.useRealTimers();
  }
});

it("передаёт в Excel текущий поиск и статус экспертов", async () => {
  const { api, click, element, fixture } = await setupRoster("experts", {
    ...workspace,
    experts: [workspace.experts[0], invitation],
  });
  const search = element.querySelector<HTMLInputElement>('input[type="search"]')!;
  search.value = " pending ";
  search.dispatchEvent(new Event("input"));
  click("Фильтры", element);
  const selector = '[aria-labelledby="expert-action-title"]';
  await vi.waitFor(() => expect(document.querySelector(selector)).toBeTruthy());
  const dialog = document.querySelector<HTMLElement>(selector)!;
  const status = dialog.querySelector<HTMLSelectElement>("select")!;
  status.value = "pending";
  status.dispatchEvent(new Event("change"));
  fixture.detectChanges();
  click("Готово", dialog);
  click("Скачать Excel", element);
  expect(api.exportExperts).toHaveBeenCalledExactlyOnceWith(12, "pending", "pending");
  expect(saveAs).toHaveBeenCalledWith(expect.any(Blob), "program-12-experts.xlsx");
});

describe("Ручное назначение эксперта", () => {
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
    expect(dialog.textContent).toContain("Назначение экспертов");
    expect(dialog.querySelector<HTMLInputElement>("fieldset input")?.disabled).toBe(true);
  });
  it("добавляет только новые Expert.id к выбранному Project.id", async () => {
    const { api, options, click } = await setup();
    options[2].click();
    click("Добавить к назначениям");
    expect(api.saveProjectExperts).toHaveBeenCalledExactlyOnceWith(12, {
      revision: "assignment-revision",
      projectIds: [77],
      expertIds: [10],
      mode: "add",
    });
  });

  it("сохраняет защищённое назначение при подтверждённой замене", async () => {
    const { api, options, click } = await setup();
    expect(options[0].disabled).toBe(true);
    options[1].click();
    options[2].click();
    click("Сохранить выбранные назначения");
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
