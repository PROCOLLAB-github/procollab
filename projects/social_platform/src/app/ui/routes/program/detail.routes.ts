/** @format */

import { Routes } from "@angular/router";
import { ProgramListComponent } from "../../pages/program/detail/list/list.component";
import { ProgramDetailResolver } from "../../pages/program/detail/detail.resolver";
import { DeatilComponent } from "@ui/widgets/detail/detail.component";
import { ProgramDetailMainComponent } from "@ui/pages/program/detail/main/main.component";
import { ProgramProjectsResolver } from "@ui/pages/program/detail/list/projects.resolver";
import { ProgramMembersResolver } from "@ui/pages/program/detail/list/members.resolver";
import { ProgramDetailMainUIInfoService } from "@api/program/facades/detail/ui/program-detail-main-ui-info.service";
import { ProgramAnalyticsComponent } from "@ui/pages/program/detail/analytics/analytics.component";

/** Маршруты детальной страницы программы: информация, проекты и участники. */
export const PROGRAM_DETAIL_ROUTES: Routes = [
  {
    path: "",
    component: DeatilComponent,
    providers: [ProgramDetailMainUIInfoService],
    resolve: {
      data: ProgramDetailResolver,
    },
    // Перезапуск резолвера при смене :programId в SPA-навигации между программами
    // (иначе остаются данные предыдущей программы).
    runGuardsAndResolvers: "always",
    data: { listType: "program" },
    children: [
      {
        path: "",
        component: ProgramDetailMainComponent,
      },
      {
        path: "projects",
        component: ProgramListComponent,
        resolve: {
          data: ProgramProjectsResolver,
        },
        data: { listType: "projects" },
      },
      {
        path: "members",
        component: ProgramListComponent,
        resolve: {
          data: ProgramMembersResolver,
        },
        data: { listType: "members" },
      },
      {
        path: "projects-rating",
        component: ProgramListComponent,
        data: { listType: "rating" },
      },
      {
        path: "projects-rating/:projectId",
        loadComponent: () =>
          import("@ui/pages/program/rating/project-assessment.component").then(
            c => c.ProjectAssessmentComponent,
          ),
        canDeactivate: [component => component.canLeave()],
      },
      {
        path: "analytics/evaluation",
        loadComponent: () =>
          import("@ui/pages/program/management/evaluation-management.component").then(
            c => c.EvaluationManagementComponent,
          ),
        canDeactivate: [component => component.canLeave()],
        runGuardsAndResolvers: "paramsOrQueryParamsChange",
      },
      {
        path: "analytics/participants",
        loadComponent: () =>
          import("@ui/pages/program/detail/analytics/participants/participants.component").then(
            c => c.ProgramManagementParticipantsComponent,
          ),
      },
      {
        path: "analytics/projects",
        loadComponent: () =>
          import("@ui/pages/program/detail/analytics/projects/projects.component").then(
            c => c.ProgramManagementProjectsComponent,
          ),
      },
      {
        path: "analytics/certificates",
        loadComponent: () =>
          import("@ui/pages/program/detail/analytics/certificates/certificates-page.component").then(
            c => c.ProgramCertificatesPageComponent,
          ),
        canDeactivate: [component => component.canLeave()],
      },
      {
        path: "analytics",
        component: ProgramAnalyticsComponent,
      },
    ],
  },
  {
    path: "register",
    pathMatch: "full",
    // Старые закладки не должны возвращать пользователя во встроенную форму регистрации.
    redirectTo: "",
  },
];
