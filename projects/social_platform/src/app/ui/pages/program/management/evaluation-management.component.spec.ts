/** @format */
import { InteractivityChecker } from "@angular/cdk/a11y";
import { TestBed } from "@angular/core/testing";
import { By } from "@angular/platform-browser";
import { Router, provideRouter } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { of } from "rxjs";
import { ApiService } from "@corelib";
import { ProgramDetailMainUIInfoService } from "@api/program/facades/detail/ui/program-detail-main-ui-info.service";
import { EvaluationUseCase } from "@api/program/use-cases/evaluation.use-case";
import { Program } from "@domain/program/program.model";
import { PROGRAM_DETAIL_ROUTES } from "@ui/routes/program/detail.routes";
import { ManagementCriteriaComponent } from "./criteria/criteria.component";
import { EvaluationManagementComponent } from "./evaluation-management.component";

const route = PROGRAM_DETAIL_ROUTES[0].children!.find(
  route => route.path === "analytics/evaluation",
)!;
const path = "/office/program/12/analytics/evaluation";

async function setup(manager = true) {
  const api = {
    criteria: vi.fn(() =>
      of({
        revision: "first",
        locked: false,
        supportedTypes: ["int"],
        criteria: [],
      }),
    ),
    workspace: vi.fn(() =>
      of({
        revision: "first",
        requiredEvaluators: 1,
        submittedProjects: 1,
        readyProjects: 0,
        experts: [],
        projects: [{ id: 5, name: "Тестовый проект", teamUserIds: [], experts: [] }],
      }),
    ),
    results: vi.fn(() =>
      of({
        programId: 12,
        programName: "Программа",
        generatedAt: "",
        requiredEvaluators: 1,
        maximum: 10,
        hasNumericCriteria: false,
        caseOptions: [],
        criteria: [],
        groups: [],
      }),
    ),
  };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        {
          path: "office/program/:programId",
          children: [
            { ...route, loadComponent: undefined, component: EvaluationManagementComponent },
          ],
        },
      ]),
      ProgramDetailMainUIInfoService,
      { provide: EvaluationUseCase, useValue: api },
      { provide: ApiService, useValue: { get: () => of({ seen: [] }) } },
    ],
  });
  TestBed.inject(ProgramDetailMainUIInfoService).program.set({
    ...Program.default(),
    id: 12,
    name: "Программа",
    draft: true,
    isUserManager: manager,
    isUserExpert: !manager,
  });
  const harness = await RouterTestingHarness.create();
  const router = TestBed.inject(Router);
  return { api, harness, router };
}

describe("Навигация по оцениванию", () => {
  it("открывает критерии, экспертов, назначения и результаты по параметру tab", async () => {
    const { api, harness } = await setup();
    for (const [tab, title, child] of [
      ["criteria", "Критерии", "app-management-criteria"],
      ["experts", "Эксперты", "app-management-experts"],
      ["allocation", "Назначения", "#evaluation-assignment-project"],
      ["results", "Результаты", "app-management-results"],
    ]) {
      await harness.navigateByUrl(path + "?tab=" + tab, EvaluationManagementComponent);
      const host = harness.routeNativeElement!;
      expect(
        host.querySelector(".evaluation-management__sections [aria-current]")?.textContent?.trim(),
      ).toBe(title);
      expect(host.querySelector(child)).toBeTruthy();
    }
    expect(api.criteria).toHaveBeenCalledExactlyOnceWith(12);
    expect(api.workspace).toHaveBeenCalledExactlyOnceWith(12);
    expect(api.results).toHaveBeenCalledExactlyOnceWith(12);
  });

  it("оставляет правки критериев после Escape и меняет вкладку после подтверждения", async () => {
    const { api, harness, router } = await setup();
    vi.spyOn(TestBed.inject(InteractivityChecker), "isFocusable").mockReturnValue(true);
    await harness.navigateByUrl(path, EvaluationManagementComponent);
    const root = harness.routeDebugElement!;
    const criteria = root.query(By.directive(ManagementCriteriaComponent))
      .componentInstance as ManagementCriteriaComponent;
    criteria.edit();
    criteria.editor.patchValue({ name: "Сроки" });
    criteria.apply();
    expect(criteria.dirty()).toBe(true);

    const changeTab = () => router.navigateByUrl(path + "?tab=experts");
    const stayButton = () =>
      document.querySelector<HTMLButtonElement>(
        '[aria-labelledby="evaluation-discard-title"] [cdkFocusInitial]',
      );
    const cancelled = changeTab();
    await vi.waitFor(() => expect(stayButton()).toBeTruthy());
    await vi.waitFor(() => expect(document.activeElement).toBe(stayButton()));
    stayButton()!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(await cancelled).toBe(false);
    expect(router.url).toBe(path);
    expect(criteria.criteria().map(criterion => criterion.name)).toEqual(["Сроки"]);
    expect(api.workspace).not.toHaveBeenCalled();

    const accepted = changeTab();
    await vi.waitFor(() => expect(stayButton()).toBeTruthy());
    Array.from(stayButton()!.parentElement!.querySelectorAll("button"))
      .find(button => button.textContent?.trim() === "Закрыть без сохранения")!
      .click();
    expect(await accepted).toBe(true);
    expect(router.url).toBe(path + "?tab=experts");
  });

  it("показывает отказ эксперту без запросов оценивания", async () => {
    const { api, harness } = await setup(false);
    await harness.navigateByUrl(path + "?tab=results", EvaluationManagementComponent);
    expect(harness.routeNativeElement?.textContent).toContain(
      "Оценивание доступно организаторам программы.",
    );
    expect(harness.routeNativeElement?.querySelector("app-program-management-header")).toBeNull();
    expect(api.criteria).not.toHaveBeenCalled();
    expect(api.workspace).not.toHaveBeenCalled();
    expect(api.results).not.toHaveBeenCalled();
  });
});
