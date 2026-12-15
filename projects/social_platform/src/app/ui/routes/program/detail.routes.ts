/** @format */

import { CanDeactivateFn, Routes } from "@angular/router";
import { ProgramListComponent } from "../../pages/program/detail/list/list.component";
import { ProgramDetailResolver } from "../../pages/program/detail/detail.resolver";
import { DeatilComponent } from "@ui/widgets/detail/detail.component";
import { ProgramDetailMainComponent } from "@ui/pages/program/detail/main/main.component";
import { ProgramProjectsResolver } from "@ui/pages/program/detail/list/projects.resolver";
import { ProgramMembersResolver } from "@ui/pages/program/detail/list/members.resolver";
import { ProgramDetailMainUIInfoService } from "@api/program/facades/detail/ui/program-detail-main-ui-info.service";

const canLeaveSolution: CanDeactivateFn<
  { canLeave(): boolean | Promise<boolean> } | null
> = component => component?.canLeave() ?? true;

/** Маршруты детальной страницы программы: информация, проекты и участники. */
export const PROGRAM_DETAIL_ROUTES: Routes = [
  {
    path: "solutions-rating",
    providers: [ProgramDetailMainUIInfoService],
    resolve: { data: ProgramDetailResolver },
    runGuardsAndResolvers: "pathParamsChange",
    loadComponent: () =>
      import("@ui/pages/program/solution-evaluation/solution-evaluation-list.component").then(
        m => m.SolutionEvaluationListComponent,
      ),
  },
  {
    path: "solutions/:solutionId/evaluation",
    canDeactivate: [canLeaveSolution],
    loadComponent: () =>
      import("@ui/pages/program/solution-evaluation/solution-evaluation.component").then(
        m => m.SolutionEvaluationComponent,
      ),
  },
  ...["solutions/new", "solutions/:solutionId/edit", "solutions/:solutionId"].map(path => ({
    path,
    canDeactivate: [canLeaveSolution],
    loadComponent: () =>
      import("@ui/pages/program/solution/solution.component").then(m => m.ProgramSolutionComponent),
  })),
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
      ...["published-solutions", "published-solutions/:solutionId"].map(path => ({
        path,
        loadComponent: () =>
          import("@ui/pages/program/published-solutions/published-solutions.component").then(
            m => m.PublishedSolutionsComponent,
          ),
      })),
      {
        path: "",
        component: ProgramDetailMainComponent,
      },
      {
        path: "projects",
        loadComponent: () =>
          import("@ui/pages/program/published-solutions/published-projects.component").then(
            m => m.ProgramProjectsPageComponent,
          ),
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
    ],
  },
  {
    path: "register",
    pathMatch: "full",
    // Старые закладки не должны возвращать пользователя во встроенную форму регистрации.
    redirectTo: "",
  },
];
