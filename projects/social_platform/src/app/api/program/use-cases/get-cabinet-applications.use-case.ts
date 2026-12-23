/** @format */

import { inject, Injectable } from "@angular/core";
import { EvaluationApplicationsQuery } from "@domain/program/evaluation-applications.model";
import { fail, ok } from "@domain/shared/result.type";
import { EvaluationHttpAdapter } from "@infrastructure/adapters/program/evaluation-http.adapter";
import { catchError, defer, map, of } from "rxjs";
import { evaluationApplicationsError } from "../evaluation-applications-error";

@Injectable({ providedIn: "root" })
export class GetCabinetApplicationsUseCase {
  private readonly repository = inject(EvaluationHttpAdapter);

  execute(query?: EvaluationApplicationsQuery) {
    return defer(() => this.repository.cabinetApplications(query)).pipe(
      map(value => ok(value)),
      catchError(error => of(fail(evaluationApplicationsError(error)))),
    );
  }
}
