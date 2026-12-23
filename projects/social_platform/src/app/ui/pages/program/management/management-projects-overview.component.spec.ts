/** @format */

import { Component, NO_ERRORS_SCHEMA } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { By } from "@angular/platform-browser";
import { firstValueFrom, of, throwError } from "rxjs";
import { GetProgramUseCase } from "@api/program/use-cases/get-program.use-case";
import { ProgramLaunchUseCase } from "@api/program/use-cases/program-launch.use-case";
import { Program } from "@domain/program/program.model";
import { ProgramRepositoryPort } from "@domain/program/ports/program.repository.port";
import { ProgramHttpAdapter } from "@infrastructure/adapters/program/program-http.adapter";
import { ProgramRepository } from "@infrastructure/repository/program/program.repository";
import { PROGRAM_ROUTES } from "@ui/routes/program/program.routes";
import { ProgramManagementProjectsOverviewComponent } from "./management-projects-overview.component";

@Component({ selector: "app-program-analytics", template: "" })
class TestProjectOverview {}

describe("Повторная проверка доступа к управлению программой", () => {
  it("перечитывает право с сервера для текущей программы и сохраняет кэш соседней", async () => {
    let canManageProgram = false;
    let unavailable = false;
    const getOne = vi.fn((id: number) => {
      if (id === 29 && unavailable) return throwError(() => new Error("Offline"));
      return of({
        ...Program.default(),
        id,
        solutionStorageMode: id === 31 ? "solution" : "legacy_project",
        isUserManager: false,
        canManageProgram: id === 31 || (id === 29 && canManageProgram),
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
      set: { imports: [TestProjectOverview], schemas: [NO_ERRORS_SCHEMA] },
    });
    const useCase = TestBed.inject(GetProgramUseCase);
    await firstValueFrom(useCase.execute(30));
    const harness = await RouterTestingHarness.create("/29/management/analytics?tab=overview");
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, "navigateByUrl");
    const alert = () => harness.routeNativeElement?.querySelector('[role="alert"]');
    const overview = () => harness.routeDebugElement?.query(By.directive(TestProjectOverview));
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
    expect(overview()).toBeTruthy();
    expect(router.url).toBe("/29/management/analytics?tab=overview");
    await firstValueFrom(useCase.execute(30));
    expect(getOne.mock.calls).toEqual([[30], [29], [29], [29]]);

    await harness.navigateByUrl("/31/management/analytics");
    expect(alert()?.textContent).toContain("У вас нет доступа");
    expect(overview()).toBeFalsy();

    await harness.navigateByUrl("/30/management/analytics");
    expect(alert()?.textContent).toContain("У вас нет доступа");
    expect(overview()).toBeFalsy();
  });
});
