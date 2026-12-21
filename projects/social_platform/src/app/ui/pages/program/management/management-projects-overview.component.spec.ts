/** @format */

import { Component, input, NO_ERRORS_SCHEMA, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { By } from "@angular/platform-browser";
import { firstValueFrom, of, throwError } from "rxjs";
import { ProgramDetailMainUIInfoService } from "@api/program/facades/detail/ui/program-detail-main-ui-info.service";
import { GetProgramUseCase } from "@api/program/use-cases/get-program.use-case";
import { ProgramLaunchUseCase } from "@api/program/use-cases/program-launch.use-case";
import { Program } from "@domain/program/program.model";
import { ProgramRepositoryPort } from "@domain/program/ports/program.repository.port";
import { ProgramHttpAdapter } from "@infrastructure/adapters/program/program-http.adapter";
import { ProgramRepository } from "@infrastructure/repository/program/program.repository";
import { PROGRAM_ROUTES } from "@ui/routes/program/program.routes";
import { programDeadlines, ProgramScheduleDates } from "@utils/program-deadlines";
import { ProgramManagementProjectsOverviewComponent } from "./management-projects-overview.component";

@Component({ selector: "app-solution-analytics", template: "" })
class TestSolutionOverview {
  readonly programId = input.required<number>();
  readonly dates = input<ProgramScheduleDates | null>(null);
}

describe("Календарь в обзоре отдельных заявок", () => {
  function setup() {
    const program = signal({
      id: 29,
      name: "Программа",
      isUserManager: true,
      solutionStorageMode: "solution",
      datetimeRegistrationEnds: "2027-01-20T12:00:00.000Z",
      datetimeProjectSubmissionEnds: "2027-01-24T12:00:00.000Z",
      datetimeEvaluationEnds: "2027-01-29T12:00:00.000Z",
    });
    TestBed.configureTestingModule({
      imports: [ProgramManagementProjectsOverviewComponent],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({ managementPage: "analytics" }),
            paramMap: of(convertToParamMap({ programId: "29" })),
          },
        },
        { provide: ProgramDetailMainUIInfoService, useValue: { program } },
        { provide: GetProgramUseCase, useValue: { invalidate: vi.fn() } },
      ],
    }).overrideComponent(ProgramManagementProjectsOverviewComponent, {
      set: { imports: [TestSolutionOverview], schemas: [NO_ERRORS_SCHEMA] },
    });
    const fixture = TestBed.createComponent(ProgramManagementProjectsOverviewComponent);
    const overview = (): TestSolutionOverview | undefined => {
      fixture.detectChanges();
      return fixture.debugElement.query(By.directive(TestSolutionOverview))?.componentInstance;
    };
    return { program, overview };
  }

  it("передает все три срока и обновляет их при изменении программы", () => {
    const { program, overview } = setup();
    const deadlines = () =>
      programDeadlines(overview()!.dates(), true, new Date("2027-01-16")).map(d => d.datetime);
    expect(overview()!.programId()).toBe(29);
    expect(deadlines()).toEqual([
      program().datetimeRegistrationEnds,
      program().datetimeProjectSubmissionEnds,
      program().datetimeEvaluationEnds,
    ]);
    program.update(p => ({ ...p, datetimeProjectSubmissionEnds: "" }));
    expect(deadlines()[1]).toBe(program().datetimeRegistrationEnds);
    program.update(p => ({ ...p, datetimeRegistrationEnds: "", datetimeEvaluationEnds: "" }));
    expect(deadlines()).toEqual([]);
  });

  it("не показывает обзор чужой программы и скрывает его при потере доступа", () => {
    const { program, overview } = setup();
    expect(overview()).toBeDefined();
    program.update(p => ({ ...p, id: 30 }));
    expect(overview()).toBeUndefined();
    program.update(p => ({ ...p, id: 29, isUserManager: false }));
    expect(overview()).toBeUndefined();
  });
});

describe("Повторная проверка доступа к управлению программой", () => {
  it("перечитывает право с сервера для текущей программы и сохраняет кэш соседней", async () => {
    let canManageProgram = false;
    let unavailable = false;
    const getOne = vi.fn((id: number) => {
      if (id === 29 && unavailable) return throwError(() => new Error("Offline"));
      return of({
        ...Program.default(),
        id,
        solutionStorageMode: "solution" as const,
        isUserManager: false,
        canManageProgram: id === 29 && canManageProgram,
      });
    });
    const analyticsRoute = PROGRAM_ROUTES[0].children!.find(
      route => route.path === ":programId/management/analytics",
    )!;
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          {
            ...analyticsRoute,
            component: ProgramManagementProjectsOverviewComponent,
            loadComponent: undefined,
          },
        ]),
        { provide: ProgramLaunchUseCase, useValue: { settings: vi.fn() } },
        { provide: ProgramRepositoryPort, useExisting: ProgramRepository },
        { provide: ProgramHttpAdapter, useValue: { getOne } },
      ],
    }).overrideComponent(ProgramManagementProjectsOverviewComponent, {
      set: { imports: [TestSolutionOverview], schemas: [NO_ERRORS_SCHEMA] },
    });
    const useCase = TestBed.inject(GetProgramUseCase);
    await firstValueFrom(useCase.execute(30));
    const harness = await RouterTestingHarness.create("/29/management/analytics?tab=overview");
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, "navigateByUrl");
    const alert = () => harness.routeNativeElement?.querySelector('[role="alert"]');
    const overview = () => harness.routeDebugElement?.query(By.directive(TestSolutionOverview));
    const retry = async () => {
      alert()?.querySelector("button")?.click();
      await navigate.mock.results.at(-1)?.value;
      harness.detectChanges();
    };

    expect(alert()?.textContent).toContain("У вас нет доступа");
    expect(overview()).toBeFalsy();
    unavailable = true;
    await retry();
    expect(alert()?.textContent).toContain("Не удалось проверить доступ");
    expect(overview()).toBeFalsy();
    expect(getOne.mock.calls).toEqual([[30], [29], [29]]);

    unavailable = false;
    canManageProgram = true;
    await retry();
    expect(alert()).toBeNull();
    expect(overview()?.componentInstance.programId()).toBe(29);
    expect(router.url).toBe("/29/management/analytics?tab=overview");
    await firstValueFrom(useCase.execute(30));
    expect(getOne.mock.calls).toEqual([[30], [29], [29], [29]]);

    await harness.navigateByUrl("/30/management/analytics");
    expect(alert()?.textContent).toContain("У вас нет доступа");
    expect(overview()).toBeFalsy();
  });
});
