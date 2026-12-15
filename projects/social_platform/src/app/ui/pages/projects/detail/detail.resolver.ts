/** @format */

import { inject } from "@angular/core";
import { ActivatedRouteSnapshot, RedirectCommand, ResolveFn, Router } from "@angular/router";
import { map, of, switchMap } from "rxjs";
import { ProjectSubscriber } from "@domain/project/project-subscriber.model";
import { parseProgramLinkId } from "@domain/project/program-link-fields.model";
import { AppRoutes } from "@api/paths/app-routes";
import { Project } from "@domain/project/project.model";
import { ProjectsDetailUIInfoService } from "@api/project/facades/detail/ui/projects-detail-ui.service";
import { GetProjectUseCase } from "@api/project/use-cases/get-project.use-case";
import { GetProjectSubscribersUseCase } from "@api/project/use-cases/get-project-subscribers.use-case";

/** Предзагружает данные проекта и его подписчиков. */
export const ProjectDetailResolver: ResolveFn<[Project, ProjectSubscriber[]]> = (
  route: ActivatedRouteSnapshot,
) => {
  const getProjectUseCase = inject(GetProjectUseCase);
  const getProjectSubscribersUseCase = inject(GetProjectSubscribersUseCase);
  const projectsDetailUIInfoService = inject(ProjectsDetailUIInfoService);

  const router = inject(Router);
  const projectId = Number(route.paramMap.get("projectId"));
  const queryLink = route.queryParamMap.get("programLinkId");
  const linkId = parseProgramLinkId(queryLink);
  const genericProject = () =>
    new RedirectCommand(router.parseUrl(AppRoutes.projects.detail(projectId)), {
      replaceUrl: true,
    });
  if (queryLink !== null && !linkId) return genericProject();
  const project = linkId
    ? getProjectUseCase.execute(projectId, linkId)
    : getProjectUseCase.execute(projectId);

  return project.pipe(
    switchMap(result => {
      if (linkId && (!result.ok || result.value.partnerProgram?.programLinkId !== linkId)) {
        return of(genericProject());
      }
      if (!result.ok) {
        projectsDetailUIInfoService.project.set(undefined);
        return of(
          new RedirectCommand(router.parseUrl(AppRoutes.projects.all()), { replaceUrl: true }),
        );
      }

      const project = result.value;
      const leaderInfo = project.collaborators.find(
        collaborator => collaborator.userId === project.leader,
      );

      projectsDetailUIInfoService.applySetProject({
        ...project,
        ...(leaderInfo && {
          leaderInfo: {
            firstName: leaderInfo.firstName,
            lastName: leaderInfo.lastName,
          },
        }),
      });

      return getProjectSubscribersUseCase
        .execute(project.id)
        .pipe(
          map(
            subscribersResult =>
              [project, subscribersResult.ok ? subscribersResult.value : []] as [
                Project,
                ProjectSubscriber[],
              ],
          ),
        );
    }),
  );
};
