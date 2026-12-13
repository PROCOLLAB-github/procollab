/** @format */

import { Routes } from "@angular/router";
import { OfficeComponent } from "../../pages/office/office.component";
import { ProfileEditComponent } from "../../pages/profile/edit/edit.component";
import { MembersComponent } from "@ui/pages/members/members.component";
import { MembersResolver } from "@ui/pages/members/members.resolver";
import { ProgramDetailResolver } from "@ui/pages/program/detail/detail.resolver";
import { ProgramDetailMainUIInfoService } from "@api/program/facades/detail/ui/program-detail-main-ui-info.service";

/** Конфигурация маршрутов для модуля офиса. */
export const OFFICE_ROUTES: Routes = [
  {
    path: "onboarding",
    loadChildren: () => import("../onboarding/onboarding.routes").then(c => c.ONBOARDING_ROUTES),
  },
  {
    path: "",
    component: OfficeComponent,
    children: [
      {
        path: "",
        pathMatch: "full",
        redirectTo: "program",
      },
      {
        path: "feed",
        loadChildren: () => import("../feed/feed.routes").then(c => c.FEED_ROUTES),
      },
      {
        path: "vacancies",
        loadChildren: () => import("../vacancy/vacancies.routes").then(c => c.VACANCIES_ROUTES),
      },
      {
        path: "projects",
        loadChildren: () => import("../projects/projects.routes").then(c => c.PROJECTS_ROUTES),
      },
      {
        path: "evaluation/:programId/projects/:projectId",
        providers: [ProgramDetailMainUIInfoService],
        resolve: { data: ProgramDetailResolver },
        loadComponent: () =>
          import("@ui/pages/program/rating/project-assessment.component").then(
            c => c.ProjectAssessmentComponent,
          ),
        canDeactivate: [component => component?.canLeave() ?? true],
      },
      {
        path: "evaluation",
        loadComponent: () =>
          import("@ui/pages/evaluation/programs/evaluation-programs.component").then(
            c => c.EvaluationProgramsComponent,
          ),
      },
      {
        path: "program",
        loadChildren: () => import("../program/program.routes").then(c => c.PROGRAM_ROUTES),
      },
      // {
      //   path: "chats",
      //   loadChildren: () => import("../chat/chat.routes").then(c => c.CHAT_ROUTES),
      // },
      {
        path: "courses",
        loadChildren: () => import("../courses/courses.routes").then(c => c.COURSES_ROUTES),
      },
      {
        path: "members",
        component: MembersComponent,
        resolve: {
          data: MembersResolver,
        },
      },
      {
        path: "profile/edit",
        component: ProfileEditComponent,
      },
      {
        path: "profile/:id",
        loadChildren: () =>
          import("../profile/profile-detail.routes").then(c => c.PROFILE_DETAIL_ROUTES),
      },
      {
        path: "courses",
        loadChildren: () =>
          import("../courses/course-detail.routes").then(c => c.COURSE_DETAIL_ROUTES),
      },
      {
        path: "vacancies",
        loadChildren: () =>
          import("../vacancy/vacancies-detail.routes").then(c => c.VACANCIES_DETAIL_ROUTES),
      },
      {
        path: "**",
        redirectTo: "/error/404",
      },
    ],
  },
];
