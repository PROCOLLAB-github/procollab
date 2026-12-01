/** @format */

import { HttpParams } from "@angular/common/http";
import { inject, Injectable } from "@angular/core";
import { ApiService } from "@corelib";
import { map, Observable } from "rxjs";

export interface ProgramManagementParticipant {
  id: number;
  userId: number | null;
  fullName: string;
  email: string | null;
  registeredAt: string;
}

export interface ProgramManagementParticipantsPage {
  count: number;
  next: string | null;
  previous: string | null;
  results: ProgramManagementParticipant[];
}

export interface ProgramManagementParticipantAnswers extends ProgramManagementParticipant {
  answers: { key: string | null; label: string | null; text: string }[];
}

export interface ProgramManagementParticipantExport {
  id: string;
  status: "queued" | "ready" | "failed" | "expired";
  detail: string;
}

@Injectable({ providedIn: "root" })
export class ProgramManagementParticipantsService {
  private readonly api = inject(ApiService);

  list(
    programId: number,
    query: { limit: number; offset: number; search: string },
  ): Observable<ProgramManagementParticipantsPage> {
    let params = new HttpParams().set("limit", query.limit).set("offset", query.offset);
    if (query.search) params = params.set("search", query.search);

    return this.api.get(`/programs/${programId}/management/participants/`, params);
  }

  answers(
    programId: number,
    registrationId: number,
  ): Observable<ProgramManagementParticipantAnswers> {
    return this.api.get(
      `/programs/${programId}/management/participants/${registrationId}/answers/`,
    );
  }

  latestExport(programId: number): Observable<ProgramManagementParticipantExport | null> {
    return this.api
      .get<{ job: ProgramManagementParticipantExport | null }>(this.exportJobsUrl(programId))
      .pipe(map(response => response.job));
  }

  createExport(programId: number, search: string): Observable<ProgramManagementParticipantExport> {
    return this.api.post(this.exportJobsUrl(programId), { query: { search } });
  }

  exportStatus(programId: number, jobId: string): Observable<ProgramManagementParticipantExport> {
    return this.api.get(`${this.exportJobsUrl(programId)}${jobId}/`);
  }

  downloadExport(programId: number, jobId: string): Observable<Blob> {
    return this.api.getFile(`${this.exportJobsUrl(programId)}${jobId}/download/`);
  }

  private exportJobsUrl(programId: number): string {
    return `/programs/${programId}/management/participants/export-jobs/`;
  }
}
