/** @format */

import { inject } from "@angular/core";
import { ActivatedRouteSnapshot, ResolveFn } from "@angular/router";
import { map } from "rxjs";
import { Project } from "@domain/project/project.model";
import { ProjectsDetailUIInfoService } from "@api/project/facades/detail/ui/projects-detail-ui.service";
import { GetProjectUseCase } from "@api/project/use-cases/get-project.use-case";

/** Предзагружает данные проекта для чата. */
export const ProjectChatResolver: ResolveFn<Project> = (route: ActivatedRouteSnapshot) => {
  const getProjectUseCase = inject(GetProjectUseCase);
  const projectsDetailUIInfoService = inject(ProjectsDetailUIInfoService);
  const id = Number(route.paramMap.get("projectId") ?? route.parent?.paramMap.get("projectId"));

  return getProjectUseCase.execute(id).pipe(
    map(result => {
      if (!result.ok) {
        return new Project();
      }

      const project = result.value;
      if (!route.data?.["embeddedChat"]) {
        projectsDetailUIInfoService.applySetProject(project);
      }
      return project;
    }),
  );
};
