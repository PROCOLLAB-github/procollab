/** @format */
import { TestBed } from "@angular/core/testing";
import { of } from "rxjs";
import { EvaluationUseCase } from "@api/program/use-cases/evaluation.use-case";
import { ExpertWorkspace } from "@domain/program/evaluation-workspace.model";
import { ExpertAllocationComponent } from "./expert-allocation.component";

const workspace: ExpertWorkspace = {
  revision: "confirmed-revision",
  managedEvaluation: true,
  requiredEvaluators: 2,
  submittedProjects: 1,
  readyProjects: 0,
  missingAssignments: 2,
  experts: [
    {
      id: 5,
      name: "Ольга",
      email: "olga@example.test",
      status: "joined",
      assigned: 0,
      completed: 0,
      remaining: 0,
    },
    {
      id: 6,
      name: "Организатор",
      email: "manager@example.test",
      status: "joined",
      assigned: 0,
      completed: 0,
      remaining: 0,
      isOrganizer: true,
    },
    {
      id: 7,
      name: null,
      email: "pending@example.test",
      status: "pending",
      assigned: null,
      completed: null,
      remaining: null,
    },
  ],
  projects: [
    { id: 12, name: "Проект", caseName: "Кейс", leaderId: 99, teamUserIds: [], experts: [] },
  ],
};

const setup = (currentWorkspace = workspace) => {
  const calls = {
    previewExpertAllocation: vi.fn(() =>
      of({
        revision: workspace.revision,
        planToken: "signed-preview",
        assignments: [
          {
            projectId: 12,
            projectName: "Проект",
            caseName: "Кейс",
            expertId: 5,
            expertName: "Ольга",
          },
        ],
        shortages: [],
        unavailableProjects: [],
        canReroll: true,
        load: [],
      }),
    ),
    applyExpertAllocation: vi.fn(() => of(workspace)),
    previewExpertQuota: vi.fn(() =>
      of({
        revision: workspace.revision,
        requiredEvaluators: 3,
        submittedProjects: 1,
        projectsMissingExperts: 1,
        readyBefore: 0,
        readyAfter: 0,
        missingAssignments: 3,
        surplusAssignments: 0,
      }),
    ),
    saveExpertQuota: vi.fn(() => of({ ...workspace, requiredEvaluators: 3 })),
  };
  TestBed.configureTestingModule({
    imports: [ExpertAllocationComponent],
    providers: [{ provide: EvaluationUseCase, useValue: calls }],
  });
  const fixture = TestBed.createComponent(ExpertAllocationComponent);
  fixture.componentRef.setInput("programId", 42);
  fixture.componentRef.setInput("workspace", currentWorkspace);
  const updated = vi.fn();
  fixture.componentInstance.updated.subscribe(updated);
  fixture.detectChanges();
  const button = (label: string) => {
    const found = [...document.querySelectorAll("button")].find(
      btn => btn.textContent?.trim() === label,
    );
    if (!found) throw new Error("Missing button " + label);
    return found as HTMLButtonElement;
  };
  const click = (label: string) => {
    button(label).click();
    fixture.detectChanges();
  };
  return { fixture, button, click, calls, updated };
};

describe("Распределение экспертов", () => {
  it("предлагает план только с подключёнными экспертами и применяет последний подписанный предпросмотр", async () => {
    const { fixture, click, calls, updated } = setup();
    await new Promise(resolve => setTimeout(resolve, 0));
    fixture.detectChanges();
    expect(
      document.querySelector('[data-program-guide="allocation-manual"]')?.textContent,
    ).toContain("К проектам");
    click("Распределить автоматически");
    expect(
      document.querySelector('[data-program-guide="allocation-preview"]')?.textContent,
    ).toContain("Проект");
    expect(calls.previewExpertAllocation).toHaveBeenLastCalledWith(
      42,
      expect.objectContaining({
        revision: workspace.revision,
        expertIds: [5],
        seed: 0,
      }),
    );
    expect(calls.applyExpertAllocation).not.toHaveBeenCalled();
    click("Другой вариант");
    expect(calls.previewExpertAllocation).toHaveBeenLastCalledWith(
      42,
      expect.objectContaining({
        previousPlanToken: "signed-preview",
        seed: 1,
      }),
    );
    click("Подтвердить");
    expect(calls.applyExpertAllocation).toHaveBeenCalledWith(42, "signed-preview");
    expect(updated).toHaveBeenCalledWith(workspace);
  });

  it("позволяет проверить выбранных экспертов кейса без применения назначений", async () => {
    const { fixture, click, calls } = setup();
    await vi.waitFor(() => expect(document.querySelector("#expert-allocation-title")).toBeTruthy());
    click("Распределить автоматически");
    click("Настроить экспертов");
    document.querySelector<HTMLButtonElement>('[aria-label="Эксперты для кейса «Кейс»"]')!.click();
    fixture.detectChanges();
    expect(document.querySelector("#expert-allocation-title")?.textContent).toContain(
      "Эксперты для кейса «Кейс»",
    );
    click("Применить");
    expect(
      document.querySelector('[data-program-guide="allocation-review"]')?.textContent,
    ).toContain("Проверить назначения");
    click("Проверить назначения");
    expect(calls.previewExpertAllocation).toHaveBeenLastCalledWith(
      42,
      expect.objectContaining({ casePools: [{ caseName: "Кейс", expertIds: [5] }] }),
    );
    expect(calls.applyExpertAllocation).not.toHaveBeenCalled();
    fixture.detectChanges();
  });

  it("отличает отсутствие проектов от завершённого распределения", async () => {
    const { click, calls } = setup({ ...workspace, projects: [], submittedProjects: 0 });
    await vi.waitFor(() => expect(document.querySelector("#expert-allocation-title")).toBeTruthy());

    click("Распределить автоматически");

    const dialog = document.querySelector('[aria-labelledby="expert-allocation-title"]');
    expect(dialog?.textContent).toContain("Пока нет проектов для распределения.");
    expect(dialog?.textContent).not.toContain("Все проекты уже распределены.");
    expect(calls.previewExpertAllocation).not.toHaveBeenCalled();
  });

  it("требует свежий предпросмотр квоты и блокирует автоподбор до её сохранения", async () => {
    const { fixture, button, click, calls } = setup();
    await new Promise(resolve => setTimeout(resolve, 0));
    fixture.detectChanges();
    const quota = document.querySelector<HTMLInputElement>("#evaluation-quota")!;
    quota.value = "3";
    quota.dispatchEvent(new Event("input"));
    fixture.detectChanges();
    expect(button("Распределить автоматически").disabled).toBe(true);
    click("Посмотреть изменения");
    expect(calls.previewExpertQuota).toHaveBeenCalledWith(42, 3);
    expect(calls.saveExpertQuota).not.toHaveBeenCalled();
    quota.value = "4";
    quota.dispatchEvent(new Event("input"));
    fixture.detectChanges();
    expect(document.body.textContent).not.toContain("Сохранить и пересчитать");
  });
});
