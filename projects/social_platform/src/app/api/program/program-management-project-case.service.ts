/** @format */

import { inject, Injectable } from "@angular/core";
import { ApiService } from "@corelib";

export interface ProgramProjectCaseTarget {
  programId: number;
  programProjectId: number;
}

export interface ProgramProjectCaseOptions {
  currentCase: string | null;
  caseOptions: string[];
}

export interface ProgramProjectCasePreview {
  currentCase: string | null;
  caseName: string;
  scoreCount: number;
  keptAssignmentsCount: number;
  removedAssignmentsCount: number;
  removedExperts: string[];
  previewToken: string;
}

@Injectable({ providedIn: "root" })
export class ProgramManagementProjectCaseService {
  private readonly api = inject(ApiService);

  options(target: ProgramProjectCaseTarget) {
    return this.api.get<ProgramProjectCaseOptions>(this.caseUrl(target));
  }

  preview(target: ProgramProjectCaseTarget, caseName: string) {
    return this.api.post<ProgramProjectCasePreview>(this.caseUrl(target) + "preview/", {
      caseName,
    });
  }

  apply(target: ProgramProjectCaseTarget, caseName: string, previewToken: string) {
    return this.api.post<{ caseName: string }>(this.caseUrl(target) + "apply/", {
      caseName,
      previewToken,
    });
  }

  private caseUrl({ programId, programProjectId }: ProgramProjectCaseTarget): string {
    return `/programs/${programId}/management/projects/${programProjectId}/case/`;
  }
}
