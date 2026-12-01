/** @format */

import { HttpParams } from "@angular/common/http";
import { inject, Injectable } from "@angular/core";
import { Observable } from "rxjs";
import { ApiPagination } from "@domain/other/api-pagination.model";
import { ProjectRate } from "@domain/project/project-rate";
import { ProjectRatingCriterion } from "@domain/project/project-rating-criterion";
import { ProjectRatingCriterionOutput } from "@domain/project/project-rating-criterion-output";
import { ProjectRatingHttpAdapter } from "../../adapters/project/project-rating-http.adapter";
import { ProjectRatingRepositoryPort } from "@domain/project/ports/project-rating.repository.port";

/** Репозиторий оценки проектов программы: список, фильтры, выставление оценок. */
@Injectable({ providedIn: "root" })
export class ProjectRatingRepository implements ProjectRatingRepositoryPort {
  private readonly projectRatingAdapter = inject(ProjectRatingHttpAdapter);

  getAll(programId: number, params?: HttpParams): Observable<ApiPagination<ProjectRate>> {
    return this.projectRatingAdapter.getAll(programId, params);
  }

  postFilters(
    programId: number,
    filters: Record<string, string[]>,
    params?: HttpParams,
  ): Observable<ApiPagination<ProjectRate>> {
    return this.projectRatingAdapter.postFilters(programId, filters, params);
  }

  rate(
    projectId: number,
    scores: ProjectRatingCriterionOutput[],
    revision?: string,
  ): Observable<void> {
    return revision
      ? this.projectRatingAdapter.rate(projectId, scores, revision)
      : this.projectRatingAdapter.rate(projectId, scores);
  }

  /*
    функция преобразует данные из формы вида { 1: 'value', 2: '5', 3: true },
    где ключом (key) является id критерия оценки, а значение является непосредственно значением оценки,
    к виду [{ criterionId: 1, value: 'value' }, { criterionId: 2, value: 5 }, { criterionId: 3, value: 'true' }],
  */
  formValuesToDTO(
    criteria: ProjectRatingCriterion[],
    outputVals: Record<string, string | number | boolean>,
  ): ProjectRatingCriterionOutput[] {
    return criteria.map(criterion => {
      const key = String(criterion.id);
      let value = Object.prototype.hasOwnProperty.call(outputVals, key)
        ? outputVals[key]
        : criterion.value;

      // оценки с boolean значением переводятся в "string-boolean" (true => "True")
      if (typeof value === "boolean") {
        const boolString = String(value);
        value = boolString.charAt(0).toUpperCase() + boolString.slice(1);
      }

      // оценки с числовым значением из инпута приходят строкой, их нужно привести к number
      if (criterion.type === "int" || criterion.type === "float") {
        value = Number(value);
      }

      return { criterionId: criterion.id, value };
    });
  }
}
