/** @format */

import { inject, Injectable } from "@angular/core";
import { ApiService } from "@corelib";

export interface ProgramProjectDetachTarget {
  programId: number;
  programProjectId: number;
}

export interface ProgramProjectDetachPreview {
  projectName: string;
  removedAssignmentsCount: number;
  removedExperts: string[];
  scoreCount: number;
  inRanking: boolean;
  fieldValueCount: number;
  previewToken: string;
}

@Injectable({ providedIn: "root" })
export class ProgramManagementProjectDetachService {
  private readonly api = inject(ApiService);

  preview(target: ProgramProjectDetachTarget) {
    return this.api.get<ProgramProjectDetachPreview>(this.detachUrl(target) + "preview/");
  }

  apply(target: ProgramProjectDetachTarget, previewToken: string) {
    return this.api.post<{ detached: true }>(this.detachUrl(target) + "apply/", { previewToken });
  }

  private detachUrl({ programId, programProjectId }: ProgramProjectDetachTarget): string {
    return `/programs/${programId}/management/projects/${programProjectId}/detach/`;
  }
}
