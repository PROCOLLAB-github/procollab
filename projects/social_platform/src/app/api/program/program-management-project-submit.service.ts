/** @format */

import { inject, Injectable } from "@angular/core";
import { ApiService } from "@corelib";

export interface ProgramProjectSubmitTarget {
  programId: number;
  programProjectId: number;
}

export interface ProgramProjectSubmitPreview {
  projectName: string;
  submitted: boolean;
  submittedAt: string | null;
  deadline: string | null;
  afterDeadline: boolean;
  teamSize: number;
  teamEligible: boolean;
  requiredFields: { label: string; ready: boolean }[];
  errors: string[];
  canSubmit: boolean;
  previewToken: string | null;
}

export interface ProgramProjectSubmitResult {
  submitted: true;
  submittedAt: string | null;
  alreadySubmitted: boolean;
}

@Injectable({ providedIn: "root" })
export class ProgramManagementProjectSubmitService {
  private readonly api = inject(ApiService);

  preview(target: ProgramProjectSubmitTarget) {
    return this.api.get<ProgramProjectSubmitPreview>(this.submitUrl(target) + "preview/");
  }

  apply(target: ProgramProjectSubmitTarget, previewToken: string) {
    return this.api.post<ProgramProjectSubmitResult>(this.submitUrl(target) + "apply/", {
      previewToken,
    });
  }

  private submitUrl({ programId, programProjectId }: ProgramProjectSubmitTarget): string {
    return `/programs/${programId}/management/projects/${programProjectId}/submit/`;
  }
}
