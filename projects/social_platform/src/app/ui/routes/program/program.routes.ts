/** @format */

import { inject } from "@angular/core";
import { CanMatchFn, RedirectFunction, Route, Router, Routes } from "@angular/router";
import { ProgramComponent } from "../../pages/program/program.component";
import { ProgramMainComponent } from "../../pages/program/main/main.component";
import { ProgramLaunchUseCase } from "@api/program/use-cases/program-launch.use-case";
import { ProgramLaunchRepositoryPort } from "@domain/program/ports/program-launch.repository.port";
import { ProgramLaunchHttpAdapter } from "@infrastructure/adapters/program/program-launch-http.adapter";
import type { ProgramCreateComponent } from "@ui/pages/program/create/create.component";
import { DeatilComponent } from "@ui/widgets/detail/detail.component";
import { ProgramDetailMainComponent } from "@ui/pages/program/detail/main/main.component";
import { ProgramDetailMainUIInfoService } from "@api/program/facades/detail/ui/program-detail-main-ui-info.service";
import { ProgramManagementResolver } from "@ui/pages/program/detail/detail.resolver";
import { programPreviewResolver } from "@ui/pages/program/launch/preview.resolver";
import type { ProgramLaunchComponent } from "@ui/pages/program/launch/launch.component";
const programContext = {
  providers: [ProgramDetailMainUIInfoService],
  resolve: { data: ProgramManagementResolver },
};

// При повторе запроса после отказа заново получаем полномочия с сервера.
// У организатора смена фильтров не должна перезагружать всю программу.
const recheckProgramAccess: NonNullable<Route["runGuardsAndResolvers"]> = (from, to) =>
  from.params["programId"] !== to.params["programId"] || !from.data["data"]?.isUserManager;

const matchTab =
  (name: string): CanMatchFn =>
  () =>
    inject(Router).currentNavigation()?.extractedUrl.queryParamMap.get("tab") === name;

type EvaluationSection = "criteria" | "experts" | "allocation" | "results";

function evaluationRoute(path: string, section: EvaluationSection, canMatch?: CanMatchFn): Route {
  return {
    ...programContext,
    path: ":programId/management/" + path,
    ...(canMatch ? { canMatch: [canMatch] } : {}),
    data: { evaluationSection: section },
    loadComponent: () =>
      import("@ui/pages/program/management/evaluation-management.component").then(
        m => m.EvaluationManagementComponent,
      ),
    canDeactivate: [component => component.canLeave()],
    // «Повторить» после отказа заново проверяет права на том же адресе.
    runGuardsAndResolvers: "always",
  };
}

function legacyManagementRedirect(section: string): RedirectFunction {
  return ({ params, queryParams, fragment }) =>
    inject(Router).createUrlTree(["/office/program", params["programId"], "management", section], {
      queryParams,
      fragment: fragment ?? undefined,
    });
}

const legacyEvaluation: RedirectFunction = ({ params, queryParams, fragment }) => {
  const { tab, ...filters } = queryParams;
  const section =
    tab === "experts" || tab === "results" ? tab : tab === "allocation" ? "projects" : "settings";
  return inject(Router).createUrlTree(
    ["/office/program", params["programId"], "management", section],
    {
      queryParams: {
        ...filters,
        ...(section === "settings"
          ? { tab: "criteria" }
          : section === "projects"
            ? { tab: "allocation" }
            : {}),
      },
      fragment: fragment ?? undefined,
    },
  );
};

/** Конфигурация маршрутов для модуля "Программы". */
export const PROGRAM_ROUTES: Routes = [
  {
    path: "",
    providers: [
      ProgramLaunchUseCase,
      { provide: ProgramLaunchRepositoryPort, useClass: ProgramLaunchHttpAdapter },
    ],
    children: [
      evaluationRoute("settings", "criteria", matchTab("criteria")),
      evaluationRoute("experts", "experts"),
      evaluationRoute("projects", "allocation", matchTab("allocation")),
      evaluationRoute("results", "results"),
      {
        ...programContext,
        path: ":programId/management/analytics",
        runGuardsAndResolvers: recheckProgramAccess,
        data: { managementPage: "analytics" },
        loadComponent: () =>
          import("@ui/pages/program/management/management-projects-overview.component").then(
            m => m.ProgramManagementProjectsOverviewComponent,
          ),
      },
      {
        ...programContext,
        path: ":programId/management/projects/:linkId/evaluation",
        loadComponent: () =>
          import("@ui/pages/program/detail/analytics/projects/project-evaluation.component").then(
            m => m.ProgramManagementProjectEvaluationComponent,
          ),
      },
      {
        ...programContext,
        path: ":programId/management/projects",
        runGuardsAndResolvers: recheckProgramAccess,
        data: { managementPage: "projects" },
        loadComponent: () =>
          import("@ui/pages/program/management/management-projects-overview.component").then(
            m => m.ProgramManagementProjectsOverviewComponent,
          ),
        canDeactivate: [component => component?.canLeave() ?? true],
      },
      {
        ...programContext,
        path: ":programId/management/certificates",
        loadComponent: () =>
          import("@ui/pages/program/detail/analytics/certificates/certificates-page.component").then(
            m => m.ProgramCertificatesPageComponent,
          ),
        canDeactivate: [component => component.canLeave()],
      },
      {
        path: ":programId/management",
        pathMatch: "full",
        redirectTo: ":programId/management/participants",
      },
      {
        path: ":programId/analytics/evaluation",
        pathMatch: "full",
        redirectTo: legacyEvaluation,
      },
      ...["projects", "certificates"].map(section => ({
        path: ":programId/analytics/" + section,
        pathMatch: "full" as const,
        redirectTo: legacyManagementRedirect(section),
      })),
      {
        path: ":programId/analytics",
        pathMatch: "full",
        redirectTo: legacyManagementRedirect("analytics"),
      },
      {
        ...programContext,
        path: ":programId/management/participants",
        loadComponent: () =>
          import("@ui/pages/program/detail/analytics/participants/participants.component").then(
            m => m.ProgramManagementParticipantsComponent,
          ),
      },
      {
        path: ":programId/analytics/participants",
        pathMatch: "full",
        redirectTo: ":programId/management/participants",
      },
      {
        path: ":programId/management/settings",
        loadComponent: () =>
          import("@ui/pages/program/management/launch-settings.component").then(
            m => m.ProgramLaunchSettingsComponent,
          ),
        canDeactivate: [component => component.canDeactivate()],
        runGuardsAndResolvers: "paramsOrQueryParamsChange",
      },
      {
        path: "",
        component: ProgramComponent,
        children: [
          {
            path: "",
            pathMatch: "full",
            redirectTo: "all",
          },
          {
            path: "all",
            component: ProgramMainComponent,
          },
          {
            path: "managed",
            loadComponent: () =>
              import("@ui/pages/program/managed/managed.component").then(
                m => m.ManagedProgramsComponent,
              ),
          },
        ],
      },
      {
        path: "create",
        loadComponent: () =>
          import("@ui/pages/program/create/create.component").then(m => m.ProgramCreateComponent),
        canDeactivate: [(component: ProgramCreateComponent) => component?.canDeactivate() ?? true],
      },
      {
        path: ":programId/preview",
        component: DeatilComponent,
        providers: [ProgramDetailMainUIInfoService],
        resolve: { data: programPreviewResolver },
        runGuardsAndResolvers: "always",
        data: { listType: "program" },
        children: [{ path: "", component: ProgramDetailMainComponent }],
      },
      {
        path: ":programId/launch",
        loadComponent: () =>
          import("@ui/pages/program/launch/launch.component").then(m => m.ProgramLaunchComponent),
        canDeactivate: [(component: ProgramLaunchComponent) => component?.canDeactivate() ?? true],
      },
      {
        path: ":programId",
        loadChildren: () => import("./detail.routes").then(c => c.PROGRAM_DETAIL_ROUTES),
      },
    ],
  },
];
