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
  caseName: string | null;
  submitted: boolean;
  draft: boolean;
}

export type ProjectBulkAction = "submit" | "assign";

export interface ProjectBulkRequest {
  programId: number;
  action: ProjectBulkAction;
  ids: number[];
}

export interface ProjectBulkExpert {
  id: number;
  name: string;
  email: string;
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

  experts({ programId, ids }: ProjectBulkRequest) {
    return this.api.post<{ experts: ProjectBulkExpert[] }>(this.root(programId) + "bulk/experts/", {
      ids,
    });
  }

  preview(request: ProjectBulkRequest, expertIds: number[]) {
    return this.api.post<ProjectBulkPreview>(
      this.root(request.programId) + "bulk/preview/",
      this.data(request, expertIds),
    );
  }

  apply(request: ProjectBulkRequest, expertIds: number[], previewToken: string) {
    return this.api.post<ProjectBulkResult>(this.root(request.programId) + "bulk/apply/", {
      ...this.data(request, expertIds),
      previewToken,
    });
  }

  private data({ action, ids }: ProjectBulkRequest, expertIds: number[]) {
    return action === "assign" ? { action, ids, expertIds } : { action, ids };
  }

  private root(programId: number) {
    return `/programs/${programId}/management/projects/`;
  }
}
