/** @format */
import { InteractivityChecker } from "@angular/cdk/a11y";
import { TestBed } from "@angular/core/testing";
import { By } from "@angular/platform-browser";
import { Router, provideRouter } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { of } from "rxjs";
import { ApiService } from "@corelib";
import { GetProgramUseCase } from "@api/program/use-cases/get-program.use-case";
import { EvaluationUseCase } from "@api/program/use-cases/evaluation.use-case";
import { Program } from "@domain/program/program.model";
import { PROGRAM_ROUTES } from "@ui/routes/program/program.routes";
import { ManagementCriteriaComponent } from "./criteria/criteria.component";
import { EvaluationManagementComponent } from "./evaluation-management.component";

const legacy = "/office/program/12/analytics/evaluation";
const base = "/office/program/12/management";
const criteriaPath = base + "/settings?tab=criteria";
const expertsPath = base + "/experts";

async function setup(manager = true) {
  const invalidate = vi.fn();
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
          path: "office/program",
          children: PROGRAM_ROUTES,
        },
      ]),
      {
        provide: GetProgramUseCase,
        useValue: {
          invalidate,
          execute: () =>
            of({
              ok: true,
              value: {
                ...Program.default(),
                id: 12,
                name: "Программа",
                draft: true,
                isUserManager: manager,
                isUserExpert: !manager,
              },
            }),
        },
      },
      { provide: EvaluationUseCase, useValue: api },
      { provide: ApiService, useValue: { get: () => of({ seen: [] }) } },
    ],
  });
  const harness = await RouterTestingHarness.create();
  const router = TestBed.inject(Router);
  return { api, harness, router, invalidate, grantAccess: () => (manager = true) };
}

describe("Навигация по оцениванию", () => {
  it("открывает все четыре вкладки по адресам Dev и перенаправляет старые ссылки", async () => {
    const { api, harness, router } = await setup();
    for (const [url, title, child] of [
      [criteriaPath, "Критерии", "app-management-criteria"],
      [expertsPath, "Эксперты", "app-management-experts"],
      [base + "/projects?tab=allocation", "Распределение", "app-management-experts"],
      [base + "/results", "Результаты", "app-management-results"],
    ]) {
      await harness.navigateByUrl(url, EvaluationManagementComponent);
      const host = harness.routeNativeElement!;
      expect(
        host.querySelector(".evaluation-management__sections [aria-current]")?.textContent?.trim(),
      ).toBe(title);
      expect(host.querySelector(child)).toBeTruthy();
    }
    expect(api.criteria).toHaveBeenCalledExactlyOnceWith(12);
    expect(api.workspace.mock.calls).toEqual([[12], [12]]);
    expect(api.results).toHaveBeenCalledExactlyOnceWith(12);
    await harness.navigateByUrl(
      legacy + "?tab=allocation&expert=6#project",
      EvaluationManagementComponent,
    );
    const redirected = router.parseUrl(router.url);
    expect(router.url).toContain(base + "/projects");
    expect(redirected.queryParams).toEqual({ tab: "allocation", expert: "6" });
    expect(redirected.fragment).toBe("project");
  });

  it("защищает незавершённое редактирование критерия при перезагрузке", async () => {
    const { harness } = await setup();
    await harness.navigateByUrl(criteriaPath, EvaluationManagementComponent);
    const criteria = harness.routeDebugElement!.query(By.directive(ManagementCriteriaComponent))
      .componentInstance as ManagementCriteriaComponent;
    const canReload = () => window.dispatchEvent(new Event("beforeunload", { cancelable: true }));
    expect(canReload()).toBe(true);
    criteria.edit();
    harness.detectChanges();
    await vi.waitFor(() =>
      expect(document.querySelector('input[formControlName="name"]')).toBeTruthy(),
    );
    const name = document.querySelector<HTMLInputElement>('input[formControlName="name"]')!;
    name.value = "Качество решения";
    name.dispatchEvent(new Event("input", { bubbles: true }));
    harness.detectChanges();
    expect(criteria.editorDirty()).toBe(true);
    expect(canReload()).toBe(false);
    criteria.apply();
    expect(canReload()).toBe(false);
  });

  it("оставляет правки критериев после Escape и меняет вкладку после подтверждения", async () => {
    const { api, harness, router } = await setup();
    vi.spyOn(TestBed.inject(InteractivityChecker), "isFocusable").mockReturnValue(true);
    await harness.navigateByUrl(criteriaPath, EvaluationManagementComponent);
    const root = harness.routeDebugElement!;
    const criteria = root.query(By.directive(ManagementCriteriaComponent))
      .componentInstance as ManagementCriteriaComponent;
    criteria.edit();
    criteria.editor.patchValue({ name: "Сроки" });
    criteria.apply();
    expect(criteria.dirty()).toBe(true);

    const changeTab = () => router.navigateByUrl(expertsPath);
    const stayButton = () =>
      document.querySelector<HTMLButtonElement>(
        '[aria-labelledby="evaluation-discard-title"] [cdkFocusInitial]',
      );
    const cancelled = changeTab();
    await vi.waitFor(() => expect(stayButton()).toBeTruthy());
    await vi.waitFor(() => expect(document.activeElement).toBe(stayButton()));
    stayButton()!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(await cancelled).toBe(false);
    expect(router.url).toBe(criteriaPath);
    expect(criteria.criteria().map(criterion => criterion.name)).toEqual(["Сроки"]);
    expect(api.workspace).not.toHaveBeenCalled();

    const accepted = changeTab();
    await vi.waitFor(() => expect(stayButton()).toBeTruthy());
    Array.from(stayButton()!.parentElement!.querySelectorAll("button"))
      .find(button => button.textContent?.trim() === "Выйти без сохранения")!
      .click();
    expect(await accepted).toBe(true);
    expect(router.url).toBe(expertsPath);
  });

  it("очищает экспертный фильтр ссылки только после применения и сохраняет остальные параметры", async () => {
    const { harness, router } = await setup();
    const url = base + "/projects?tab=allocation&expert=6#project";
    await harness.navigateByUrl(url, EvaluationManagementComponent);
    const open = [
      ...harness.routeNativeElement!.querySelectorAll<HTMLButtonElement>("button"),
    ].find(button => button.textContent?.includes("Фильтры"))!;
    open.click();
    harness.detectChanges();
    const selector = '[aria-labelledby="experts-filter-title"]';
    await vi.waitFor(() => expect(document.querySelector(selector)).toBeTruthy());
    const modal = document.querySelector(selector)!;
    const buttons = Array.from(modal.querySelectorAll("button"));
    buttons.find(button => button.textContent?.trim() === "Сбросить")!.click();
    expect(router.url).toBe(url);
    buttons.find(button => button.textContent?.trim() === "Применить")!.click();
    await vi.waitFor(() => expect(router.url).toBe(base + "/projects?tab=allocation#project"));
  });

  it("использует общий диалог для несохранённого приглашения", async () => {
    const { harness } = await setup();
    vi.spyOn(TestBed.inject(InteractivityChecker), "isFocusable").mockReturnValue(true);
    await harness.navigateByUrl(expertsPath, EvaluationManagementComponent);
    harness
      .routeNativeElement!.querySelector<HTMLButtonElement>('[aria-label="Пригласить эксперта"]')!
      .click();
    harness.detectChanges();
    const selector = '[aria-labelledby="expert-action-title"]';
    await vi.waitFor(() => expect(document.querySelector(selector)).toBeTruthy());
    const dialog = document.querySelector(selector)!;
    const email = dialog.querySelector<HTMLInputElement>("input[type=email]")!;
    email.value = "expert@example.test";
    email.dispatchEvent(new Event("input"));
    harness.detectChanges();
    await vi.waitFor(() =>
      expect(window.dispatchEvent(new Event("beforeunload", { cancelable: true }))).toBe(false),
    );
    dialog.querySelector<HTMLButtonElement>('[aria-label="Закрыть окно"]')!.click();
    harness.detectChanges();
    const confirm = '[aria-labelledby="evaluation-discard-title"]';
    await vi.waitFor(() => expect(document.querySelector(confirm)).toBeTruthy());
    expect(document.querySelector(confirm)?.textContent).toContain("Есть несохраненные изменения");
    expect(document.querySelector(confirm)?.textContent).toContain(
      "При выходе изменения будут потеряны.",
    );
    Array.from(document.querySelectorAll<HTMLButtonElement>(confirm + " button"))
      .find(button => button.textContent?.trim() === "Выйти без сохранения")!
      .click();
    harness.detectChanges();
    await vi.waitFor(() => {
      harness.detectChanges();
      expect(document.querySelector(selector)).toBeNull();
    });
  });

  it("показывает отказ эксперту без запросов оценивания", async () => {
    const { api, harness } = await setup(false);
    await harness.navigateByUrl(base + "/results", EvaluationManagementComponent);
    expect(harness.routeNativeElement?.textContent).toContain(
      "У вас нет доступа к управлению этой программой.",
    );
    expect(harness.routeNativeElement?.querySelector("app-program-management-header")).toBeNull();
    expect(api.criteria).not.toHaveBeenCalled();
    expect(api.workspace).not.toHaveBeenCalled();
    expect(api.results).not.toHaveBeenCalled();
  });

  it("при повторе проверяет права заново и сохраняет адрес распределения с фильтрами", async () => {
    const { api, harness, router, invalidate, grantAccess } = await setup(false);
    const url = base + "/projects?tab=allocation&expert=6#project";
    await harness.navigateByUrl(url, EvaluationManagementComponent);
    const retry =
      harness.routeNativeElement!.querySelector<HTMLButtonElement>('[role="alert"] button');
    expect(retry?.textContent?.trim()).toBe("Повторить");
    expect(api.workspace).not.toHaveBeenCalled();
    grantAccess();
    retry!.click();
    await vi.waitFor(() => {
      harness.detectChanges();
      expect(api.workspace).toHaveBeenCalledExactlyOnceWith(12);
    });
    expect(invalidate).toHaveBeenCalledExactlyOnceWith(12);
    expect(router.url).toBe(url);
    expect(harness.routeNativeElement?.querySelector("app-program-management-header")).toBeTruthy();
  });
});
