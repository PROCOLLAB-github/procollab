/** @format */

import { HttpErrorResponse } from "@angular/common/http";
import { inject, Injectable } from "@angular/core";
import { catchError, map, Observable, of } from "rxjs";
import { PasswordError } from "@domain/auth/results/password.result";
import { fail, ok, Result } from "@domain/shared/result.type";
import { AuthRepositoryPort } from "@domain/auth/ports/auth.repository.port";

/** Установка нового пароля по токену сброса. */
@Injectable({ providedIn: "root" })
export class SetPasswordUseCase {
  private readonly authRepositoryPort = inject(AuthRepositoryPort);

  execute(password: string, token: string): Observable<Result<void, PasswordError>> {
    return this.authRepositoryPort.setPassword(password, token).pipe(
      map(() => ok<void>(undefined)),
      catchError((error: unknown) => {
        if (
          error instanceof HttpErrorResponse &&
          (error.status === 404 ||
            error.status === 410 ||
            typeof error.error?.token === "string" ||
            Array.isArray(error.error?.token))
        ) {
          return of(fail({ kind: "invalid_token" as const }));
        }
        return of(fail({ kind: "unknown" as const, cause: error }));
      }),
    );
  }
}
