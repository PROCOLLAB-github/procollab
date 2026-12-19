/** @format */

import { HttpParams } from "@angular/common/http";
import { inject, Injectable } from "@angular/core";
import { ApiService } from "@corelib";
import {
  ProgramCaseFilters,
  ProgramCaseSelection,
} from "@domain/program/program-case-analytics.model";

export interface ProjectBulkSelectedRow {
  id: number;
  projectId?: number;
  caseName: string | null;
  submitted: boolean;
  draft: boolean;
}

export type ProjectBulkAction = "submit" | "assign";

export interface ProjectBulkRequest {
  programId: number;
  ids: number[];
}

export interface ProjectBulkPreview {
  items: { id: number; name: string; errors: string[] }[];
  readyCount: number;
  alreadySubmittedCount: number;
  afterDeadline: boolean;
  canApply: boolean;
  previewToken: string | null;
}

export interface ProjectBulkResult {
  changedCount: number;
  alreadySubmittedCount: number;
}

@Injectable({ providedIn: "root" })
export class ProgramManagementProjectBulkService {
  private readonly api = inject(ApiService);

  selection(programId: number, selection: ProgramCaseSelection, filters: ProgramCaseFilters) {
    let params = new HttpParams().set("view", "case_analytics").set("case_scope", selection.scope);
    if (selection.scope === "selected") params = params.set("case_name", selection.caseName);
    if (filters.search) params = params.set("search", filters.search);
    if (filters.submission) params = params.set("submission", filters.submission);
    if (filters.evaluation) params = params.set("evaluation", filters.evaluation);
    return this.api.get<{ ids: number[]; totalCount: number; projects: ProjectBulkSelectedRow[] }>(
      this.root(programId) + "selection/",
      params,
    );
  }

  preview({ programId, ids }: ProjectBulkRequest) {
    return this.api.post<ProjectBulkPreview>(this.root(programId) + "bulk/preview/", {
      action: "submit",
      ids,
    });
  }

  apply({ programId, ids }: ProjectBulkRequest, previewToken: string) {
    return this.api.post<ProjectBulkResult>(this.root(programId) + "bulk/apply/", {
      action: "submit",
      ids,
      previewToken,
    });
  }

  private root(programId: number) {
    return `/programs/${programId}/management/projects/`;
  }
}
