/** @format */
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

function setup() {
  const api = {
    workspace: vi.fn(() => of(workspace)),
    invite: vi.fn(() => of(undefined)),
    saveProjectExperts: vi.fn(() => of(workspace)),
  };
  TestBed.configureTestingModule({
    imports: [ManagementExpertsComponent],
    providers: [{ provide: EvaluationUseCase, useValue: api }],
  });
  const fixture = TestBed.createComponent(ManagementExpertsComponent);
  fixture.componentRef.setInput("programId", 12);
  fixture.detectChanges();
  const element: HTMLElement = fixture.nativeElement;
  const select = element.querySelector("select")!;
  select.value = "77";
  select.dispatchEvent(new Event("change"));
  fixture.detectChanges();
  const options = [...element.querySelectorAll<HTMLInputElement>("input[type=checkbox]")];
  const click = (text: string) => {
    fixture.detectChanges();
    const button = [...element.querySelectorAll("button")].find(
      b => b.textContent?.trim() === text,
    );
    expect(button).toBeDefined();
    button!.click();
    fixture.detectChanges();
  };
  return { api, options, click, element, fixture };
}

it("отправляет приглашение из формы без перезагрузки", () => {
  const { api, element, fixture } = setup();
  const email = element.querySelector<HTMLInputElement>("#evaluation-expert-email")!;
  email.value = "guest@example.com";
  email.dispatchEvent(new Event("input"));
  const submit = new Event("submit", { bubbles: true, cancelable: true });
  email.closest("form")!.dispatchEvent(submit);
  fixture.detectChanges();

  expect(submit.defaultPrevented).toBe(true);
  expect(api.invite).toHaveBeenCalledExactlyOnceWith(12, "guest@example.com");
});

describe("Ручное назначение эксперта", () => {
  it("добавляет только новые Expert.id к выбранному Project.id", () => {
    const { api, options, click } = setup();
    options[2].click();
    click("Добавить к назначениям");
    expect(api.saveProjectExperts).toHaveBeenCalledExactlyOnceWith(12, {
      revision: "assignment-revision",
      projectIds: [77],
      expertIds: [10],
      mode: "add",
    });
  });

  it("сохраняет защищённое назначение при замене остальных", () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    try {
      const { api, options, click } = setup();
      expect(options[0].disabled).toBe(true);
      options[1].click();
      options[2].click();
      click("Сохранить выбранные назначения");
      expect(api.saveProjectExperts).toHaveBeenCalledExactlyOnceWith(12, {
        revision: "assignment-revision",
        projectIds: [77],
        expertIds: [8, 10],
        mode: "replace",
      });
    } finally {
      confirm.mockRestore();
    }
  });
});
