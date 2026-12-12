/** @format */
import { Injectable, inject } from "@angular/core";
import { EvaluationHttpAdapter } from "@infrastructure/adapters/program/evaluation-http.adapter";

@Injectable({ providedIn: "root" })
export class EvaluationUseCase {
  private readonly repository = inject(EvaluationHttpAdapter);

  criteria = this.repository.criteria.bind(this.repository);
  saveCriteria = this.repository.saveCriteria.bind(this.repository);
  results = this.repository.results.bind(this.repository);
  exportResults = this.repository.exportResults.bind(this.repository);
  cabinet = this.repository.cabinet.bind(this.repository);
  workspace = this.repository.workspace.bind(this.repository);
  previewExpertAllocation = this.repository.previewExpertAllocation.bind(this.repository);
  applyExpertAllocation = this.repository.applyExpertAllocation.bind(this.repository);
  previewExpertQuota = this.repository.previewExpertQuota.bind(this.repository);
  saveExpertQuota = this.repository.saveExpertQuota.bind(this.repository);
  saveProjectExperts = this.repository.saveProjectExperts.bind(this.repository);
  invite = this.repository.invite.bind(this.repository);
  invitationAction = this.repository.invitationAction.bind(this.repository);
  invitation = this.repository.invitation.bind(this.repository);
  accept = this.repository.accept.bind(this.repository);
  acceptOwn = this.repository.acceptOwn.bind(this.repository);
  register = this.repository.register.bind(this.repository);
  resetPassword = this.repository.resetPassword.bind(this.repository);
}
