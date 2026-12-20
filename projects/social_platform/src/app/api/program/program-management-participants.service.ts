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
  region?: string | null;
  lastActivity?: string | null;
  hasRegistrationAnswers?: boolean;
}

export interface ProgramManagementParticipantsPage {
  count: number;
  totalCount?: number;
  regionOptions?: string[];
  next: string | null;
  previous: string | null;
  results: ProgramManagementParticipant[];
}

export type ParticipantActivity = "all" | "active" | "inactive" | "period";
export type ParticipantOrder = "activity_asc" | "activity_desc";

export interface ParticipantListFilters {
  search: string;
  order: ParticipantOrder;
  regionScope?: "selected" | "without_region";
  region?: string;
  activity?: Exclude<ParticipantActivity, "all">;
  activityFrom?: string;
  activityTo?: string;
}

export interface ParticipantListQuery extends ParticipantListFilters {
  limit: number;
  offset: number;
}

export interface ProgramManagementParticipantAnswers extends ProgramManagementParticipant {
  answers: { key: string | null; label: string | null; text: string }[];
}

export type ParticipantExportSelection =
  | { selectedParticipantIds: number[]; excludedParticipantIds?: never }
  | { selectedParticipantIds?: never; excludedParticipantIds: number[] };

export interface ProgramManagementParticipantExport {
  id: string;
  status: "queued" | "ready" | "failed" | "expired";
  detail: string;
}

export interface ProgramParticipantRemovalTarget {
  programId: number;
  registrationIds: number[];
}

export interface ProgramParticipantRemovalPreview {
  previewToken: string;
  participantCount: number;
  participants: { id: number; name: string }[];
  projects: { name: string; inRanking: boolean; fieldValueCount: number }[];
  teamChanges: {
    name: string;
    membersCount: number;
    invitationsCount: number;
    members?: { id: number; name: string }[];
    submitted?: boolean;
  }[];
  removedAssignmentsCount: number;
  scoreCount: number;
}

@Injectable({ providedIn: "root" })
export class ProgramManagementParticipantsService {
  private readonly api = inject(ApiService);

  list(
    programId: number,
    query: ParticipantListQuery,
  ): Observable<ProgramManagementParticipantsPage> {
    const params = this.filterParams(query).set("limit", query.limit).set("offset", query.offset);
    return this.api.get(`/programs/${programId}/management/participants/`, params);
  }

  selection(programId: number, filters: ParticipantListFilters) {
    return this.api.get<{ ids: number[] }>(
      `/programs/${programId}/management/participants/selection/`,
      this.filterParams(filters),
    );
  }

  private filterParams(query: ParticipantListFilters): HttpParams {
    let params = new HttpParams().set("order", query.order);
    if (query.search) params = params.set("search", query.search);
    if (query.regionScope) params = params.set("region_scope", query.regionScope);
    if (query.region) params = params.set("region", query.region);
    if (query.activity) params = params.set("activity", query.activity);
    if (query.activityFrom) params = params.set("activity_from", query.activityFrom);
    if (query.activityTo) params = params.set("activity_to", query.activityTo);

    return params;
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

  createExport(
    programId: number,
    query: ParticipantListFilters,
    selection?: ParticipantExportSelection,
  ): Observable<ProgramManagementParticipantExport> {
    const url = selection
      ? `/programs/${programId}/management/participants/export-selection-jobs/`
      : this.exportJobsUrl(programId);
    return this.api.post(url, { query, ...selection });
  }

  exportStatus(programId: number, jobId: string): Observable<ProgramManagementParticipantExport> {
    return this.api.get(`${this.exportJobsUrl(programId)}${jobId}/`);
  }

  downloadExport(programId: number, jobId: string): Observable<Blob> {
    return this.api.getFile(`${this.exportJobsUrl(programId)}${jobId}/download/`);
  }

  previewRemoval({ programId, registrationIds }: ProgramParticipantRemovalTarget) {
    return this.api.post<ProgramParticipantRemovalPreview>(
      `${this.removalUrl(programId)}preview/`,
      { registrationIds },
    );
  }

  applyRemoval(
    { programId, registrationIds }: ProgramParticipantRemovalTarget,
    previewToken: string,
  ) {
    return this.api.post<{ removed: number }>(`${this.removalUrl(programId)}apply/`, {
      registrationIds,
      previewToken,
    });
  }

  private removalUrl(programId: number): string {
    return `/programs/${programId}/management/participants/removal/`;
  }

  private exportJobsUrl(programId: number): string {
    return `/programs/${programId}/management/participants/export-jobs/`;
  }
}
