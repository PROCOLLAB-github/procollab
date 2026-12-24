/** @format */

import { HttpClient } from "@angular/common/http";
import { inject, Injectable } from "@angular/core";
import { API_URL } from "@corelib";

export interface ReportProgram {
  id: number;
  name: string;
  isCompetitive: boolean;
}

export interface ProgramReport {
  id: string;
  title: string;
  period: string;
  generatedAt: string;
  filters: string[];
  columns: string[];
  rows: (string | number)[][];
  total: number;
  notes: string[];
  presentation?: "count" | "share" | "table" | "file";
  answerText?: string;
  shareLabel?: string;
  countLabel?: string;
  fileName?: string;
  expiresAt?: string;
  summary?: string;
  baseTotal?: number | null;
  baseLabel?: string | null;
  shareRequested?: boolean;
  share?: number | null;
  warnings?: string[];
}

export interface ReportAnswer {
  kind: "report" | "clarify" | "unsupported";
  message: string;
  context: string | null;
  choices?: string[];
  report?: ProgramReport;
}

export type ReportRequest = (
  | { message: string; context?: string }
  | { refresh: true; context: string }
) & { requestId: string; retry?: true };

@Injectable({ providedIn: "root" })
export class ProgramReportAssistantApi {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = inject(API_URL);

  programs() {
    return this.http.get<{ programs: ReportProgram[]; mode?: "local" | "ai" }>(
      this.apiUrl + "/programs/report-assistant/",
    );
  }

  query(programId: number, body: ReportRequest) {
    return this.http.post<ReportAnswer>(this.programUrl(programId), body);
  }

  shown(programId: number, reportId: string) {
    return this.http.post(this.programUrl(programId), { shown: reportId });
  }

  excel(programId: number, reportId: string) {
    return this.http.get(this.programUrl(programId) + encodeURIComponent(reportId) + "/excel/", {
      responseType: "blob",
    });
  }

  private programUrl(programId: number): string {
    return this.apiUrl + `/programs/${programId}/report-assistant/`;
  }
}
