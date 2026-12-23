/** @format */

import { inject } from "@angular/core";
import { ActivatedRouteSnapshot, ResolveFn } from "@angular/router";
import { ProgramDetailMainUIInfoService } from "@api/program/facades/detail/ui/program-detail-main-ui-info.service";
import { isProjectApplicationMode } from "@domain/program/project-application-mode";
import { Program } from "@domain/program/program.model";
import { catchError, map, of, switchMap, tap } from "rxjs";
import { GetProgramUseCase } from "@api/program/use-cases/get-program.use-case";
import { ProgramLaunchUseCase } from "@api/program/use-cases/program-launch.use-case";

function resolveProgram(route: ActivatedRouteSnapshot, management?: ProgramLaunchUseCase) {
  const getProgram = inject(GetProgramUseCase);
  const ui = inject(ProgramDetailMainUIInfoService);
  const id = Number(route.params["programId"]);
  const program$ =
    Number.isSafeInteger(id) && id > 0
      ? getProgram
          .execute(id)
          .pipe(map(result => (result.ok && result.value.id === id ? result.value : new Program())))
      : of(new Program());

  return program$.pipe(
    switchMap(program => {
      if (!management || !program.id) return of(program);
      // Только изолированный контекст управления. Не меняем публичную роль
      // участника или организатора в карточке, ленте и редакторе новостей.
      const withAccess = (allowed: boolean) => ({ ...program, isUserManager: allowed });
      if (!isProjectApplicationMode(program.solutionStorageMode)) return of(withAccess(false));
      if (program.canManageProgram !== undefined) {
        return of(withAccess(program.canManageProgram === true));
      }
      if (program.isUserManager === true) return of(program);
      // Предыдущая версия API сообщает только о прямом назначении организатора.
      // Доступ администратора подтверждает сервер для той же самой программы.
      return management.settings(id).pipe(
        map(settings => withAccess(settings.id === id)),
        catchError(() => of(withAccess(false))),
      );
    }),
    tap(program => ui.applyFormatingProgramData(program)),
  );
}

export const ProgramDetailResolver: ResolveFn<Program> = route => resolveProgram(route);
export const ProgramManagementResolver: ResolveFn<Program> = route =>
  resolveProgram(route, inject(ProgramLaunchUseCase));
