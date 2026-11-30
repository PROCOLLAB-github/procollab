/** @format */

import { HttpParams } from "@angular/common/http";
import { inject, Injectable } from "@angular/core";
import { ApiService } from "@corelib";
import { Observable } from "rxjs";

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
}
