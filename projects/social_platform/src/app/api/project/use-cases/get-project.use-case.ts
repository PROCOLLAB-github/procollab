/** @format */

import { inject, Injectable } from "@angular/core";
import { catchError, map, Observable, of } from "rxjs";
import { Project } from "@domain/project/project.model";
import { ProjectRepositoryPort } from "@domain/project/ports/project.repository.port";
import { fail, ok, Result } from "@domain/shared/result.type";

/** Сценарий: один проект по id; ошибка → `get_project_error`. */
@Injectable({ providedIn: "root" })
export class GetProjectUseCase {
  private readonly projectRepositoryPort = inject(ProjectRepositoryPort);

  execute(
    id: number,
    programLinkId?: number,
  ): Observable<Result<Project, { kind: "get_project_error"; cause?: unknown }>> {
    const project =
      programLinkId === undefined
        ? this.projectRepositoryPort.getOne(id)
        : this.projectRepositoryPort.getOne(id, programLinkId);
    return project.pipe(
      map(project => ok<Project>(project)),
      catchError(error => of(fail({ kind: "get_project_error" as const, cause: error }))),
    );
  }
}
