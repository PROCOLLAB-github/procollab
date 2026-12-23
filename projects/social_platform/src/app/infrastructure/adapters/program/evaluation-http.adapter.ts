/** @format */
import { HttpParams } from "@angular/common/http";
import { inject, Injectable } from "@angular/core";
import { ApiService } from "@corelib";
import {
  ManagementCriteria,
  ManagementCriteriaWrite,
} from "@domain/program/program-criteria.model";
import {
  ExpertAllocationPlan,
  ExpertAllocationWrite,
  ExpertQuotaPreview,
} from "@domain/program/expert-allocation.model";
import {
  EvaluationApplications,
  EvaluationApplicationsQuery,
} from "@domain/program/evaluation-applications.model";
import { ProgramResults, ResultsQuery } from "@domain/program/program-results.model";
import {
  ExpertCabinet,
  ExpertCabinetQuery,
  ExpertCaseScope,
  ExpertCaseScopeWrite,
  ExpertsBulkWrite,
  EvaluationPrograms,
  ExpertWorkspace,
  ExpertInvitation,
  ExpertRegistration,
  ExpertRegistered,
  InvitationAccepted,
  ProjectExpertsWrite,
} from "@domain/program/evaluation-workspace.model";

@Injectable({ providedIn: "root" })
export class EvaluationHttpAdapter {
  private readonly api = inject(ApiService);

  private management(id: number): string {
    return `/programs/${id}/management`;
  }

  private invitationPath(token: string): string {
    return `/evaluation/invitations/${encodeURIComponent(token)}/`;
  }

  criteria(id: number) {
    return this.api.get<ManagementCriteria>(`${this.management(id)}/criteria/`);
  }

  saveCriteria(id: number, data: ManagementCriteriaWrite) {
    return this.api.put<ManagementCriteria>(`${this.management(id)}/criteria/`, data);
  }

  results(id: number) {
    return this.api.get<ProgramResults>(`${this.management(id)}/results/`);
  }

  exportResults(id: number, query: ResultsQuery) {
    let params = new HttpParams()
      .set("search", query.search)
      .set("case_scope", query.caseScope)
      .set("order", query.order)
      .set("scope", query.scope)
      .set("status", query.status ?? "all");
    if (query.caseName) params = params.set("case_name", query.caseName);
    return this.api.getFile(`${this.management(id)}/results/export/`, params);
  }

  programs() {
    return this.api.get<EvaluationPrograms>("/evaluation/programs/");
  }

  cabinetApplications(query: EvaluationApplicationsQuery = {}) {
    let params = new HttpParams();
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined) params = params.set(key === "programId" ? "program_id" : key, value);
    }
    return this.api.get<EvaluationApplications>("/evaluation/applications/", params);
  }

  cabinet(query: ExpertCabinetQuery) {
    let params = new HttpParams()
      .set("include", "projects")
      .set("status", query.status)
      .set("limit", query.limit)
      .set("offset", query.offset);
    if (query.q) params = params.set("q", query.q);
    if (query.programId) params = params.set("program_id", query.programId);
    return this.api.get<ExpertCabinet>("/evaluation/programs/", params);
  }

  workspace(id: number) {
    return this.api.get<ExpertWorkspace>(`${this.management(id)}/experts/`);
  }

  exportExperts(
    id: number,
    q: string,
    status: ExpertWorkspace["experts"][number]["status"] | "all",
  ) {
    const params = new HttpParams().set("q", q).set("status", status);
    return this.api.getFile(`${this.management(id)}/experts/export/`, params);
  }

  bulkExperts(id: number, data: ExpertsBulkWrite) {
    return this.api.post<ExpertWorkspace>(`${this.management(id)}/experts/bulk/`, data);
  }

  saveCaseScope(id: number, expertId: number, data: ExpertCaseScopeWrite) {
    return this.api.put<ExpertWorkspace>(`${this.management(id)}/experts/${expertId}/cases/`, data);
  }

  saveInvitationCaseScope(id: number, invitationId: number, data: ExpertCaseScopeWrite) {
    return this.api.post<ExpertWorkspace>(
      `${this.management(id)}/expert-invitations/${invitationId}/cases/`,
      data,
    );
  }

  previewExpertAllocation(id: number, data: ExpertAllocationWrite) {
    return this.api.post<ExpertAllocationPlan>(`${this.management(id)}/expert-allocation/`, data);
  }

  applyExpertAllocation(id: number, planToken: string) {
    return this.api.post<ExpertWorkspace>(`${this.management(id)}/expert-allocation/apply/`, {
      planToken,
    });
  }

  previewExpertQuota(id: number, requiredEvaluators: number) {
    return this.api.post<ExpertQuotaPreview>(`${this.management(id)}/evaluators/`, {
      requiredEvaluators,
    });
  }

  saveExpertQuota(
    id: number,
    { requiredEvaluators, revision }: Pick<ExpertQuotaPreview, "requiredEvaluators" | "revision">,
  ) {
    return this.api.put<ExpertWorkspace>(`${this.management(id)}/evaluators/`, {
      requiredEvaluators,
      revision,
    });
  }

  saveProjectExperts(id: number, data: ProjectExpertsWrite) {
    return this.api.post<ExpertWorkspace>(`${this.management(id)}/project-experts/`, data);
  }

  invite(id: number, email: string, scope?: ExpertCaseScope) {
    return this.api.post(`${this.management(id)}/experts/`, { email, ...scope });
  }

  invitationAction(id: number, invitationId: number, action: "resend" | "revoke") {
    return this.api.post(
      `${this.management(id)}/expert-invitations/${invitationId}/${action}/`,
      {},
    );
  }

  invitation(token: string) {
    return this.api.get<ExpertInvitation>(this.invitationPath(token));
  }

  accept(token: string) {
    return this.api.post<InvitationAccepted>(`${this.invitationPath(token)}accept/`, {});
  }

  acceptOwn(id: number) {
    return this.api.post<InvitationAccepted>(`/evaluation/own-invitations/${id}/accept/`, {});
  }

  register(token: string, data: ExpertRegistration) {
    return this.api.post<ExpertRegistered>(`${this.invitationPath(token)}register/`, data);
  }

  resetPassword(email: string) {
    return this.api.post<void>("/auth/reset_password/", { email });
  }
}
