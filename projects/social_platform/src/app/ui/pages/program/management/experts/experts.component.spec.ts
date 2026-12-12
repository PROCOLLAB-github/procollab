/** @format */
import { provideRouter } from "@angular/router";
import { TestBed } from "@angular/core/testing";
import { of } from "rxjs";
import { EvaluationUseCase } from "@api/program/use-cases/evaluation.use-case";
import { ExpertWorkspace } from "@domain/program/evaluation-workspace.model";
import { ManagementExpertsComponent } from "./experts.component";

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

async function setup(tab: "experts" | "distribution" = "distribution") {
  const api = {
    workspace: vi.fn(() => of(workspace)),
    invite: vi.fn(() => of(undefined)),
    saveProjectExperts: vi.fn(() => of(workspace)),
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

describe("Ручное назначение эксперта", () => {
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
