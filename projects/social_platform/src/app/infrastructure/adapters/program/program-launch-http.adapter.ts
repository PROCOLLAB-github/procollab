/** @format */
import { inject, Injectable } from "@angular/core";
import { HttpParams } from "@angular/common/http";
import { ApiService } from "@corelib";
import { ProgramLaunchRepositoryPort } from "@domain/program/ports/program-launch.repository.port";
import {
  ManagedProgram,
  ManagedProgramsPage,
  ManagedProgramsQuery,
  ProgramCreation,
  ProgramLaunch,
  ProgramPreview,
} from "@domain/program/program-launch.model";

import {
  ProgramLaunchCases,
  ProgramLaunchSettings,
  ProgramLaunchSettingsWrite,
  ProgramProjectFields,
  ProgramProjectFieldWrite,
} from "@domain/program/program-launch-settings.model";

@Injectable()
export class ProgramLaunchHttpAdapter implements ProgramLaunchRepositoryPort {
  private readonly api = inject(ApiService);
  capabilities() {
    return this.api.get<{ canCreateProgram: boolean }>("/programs/capabilities/");
  }
  create(body: ProgramCreation) {
    return this.api.post<ManagedProgram>("/programs/drafts/", body);
  }
  managed(query: ManagedProgramsQuery) {
    return this.api.get<ManagedProgramsPage>(
      "/programs/managed-launch/",
      new HttpParams()
        .set("search", query.search)
        .set("limit", query.limit)
        .set("offset", query.offset),
    );
  }
  readiness(id: number) {
    return this.api.get<ProgramLaunch>(`/programs/${id}/management/launch/`);
  }
  publish(id: number, revision: string) {
    return this.api.post<ProgramLaunch>(`/programs/${id}/management/publish/`, { revision });
  }
  settings(id: number) {
    return this.api.get<ProgramLaunchSettings>(`/programs/${id}/management/`);
  }
  updateSettings(id: number, section: "basic" | "dates", body: ProgramLaunchSettingsWrite) {
    return this.api.patch<ProgramLaunchSettings>(
      `/programs/${id}/management/settings/${section}/`,
      body,
    );
  }
  cases(id: number) {
    return this.api.get<ProgramLaunchCases>(`/programs/${id}/management/settings/cases/`);
  }
  updateCases(id: number, options: string[], expectedUpdatedAt: string) {
    return this.api.patch<ProgramLaunchCases>(`/programs/${id}/management/settings/cases/`, {
      options,
      expectedUpdatedAt,
    });
  }
  projectFields(id: number) {
    return this.api.get<ProgramProjectFields>(this.projectFieldsPath(id));
  }
  createProjectField(id: number, body: ProgramProjectFieldWrite) {
    return this.api.post<ProgramProjectFields>(this.projectFieldsPath(id), body);
  }
  updateProjectField(id: number, fieldId: number, body: Partial<ProgramProjectFieldWrite>) {
    return this.api.patch<ProgramProjectFields>(this.projectFieldsPath(id, fieldId), body);
  }
  deleteProjectField(id: number, fieldId: number) {
    return this.api.delete<ProgramProjectFields>(this.projectFieldsPath(id, fieldId));
  }
  private projectFieldsPath(id: number, fieldId?: number): string {
    const path = `/programs/${id}/management/settings/project-fields/`;
    return fieldId === undefined ? path : `${path}${fieldId}/`;
  }
  returnToDraft(id: number, expectedUpdatedAt: string) {
    return this.api.post<ProgramLaunchSettings>(`/programs/${id}/management/return-to-draft/`, {
      expectedUpdatedAt,
    });
  }
  preview(id: number) {
    return this.api.get<ProgramPreview>(`/programs/${id}/management/preview/`);
  }
}
