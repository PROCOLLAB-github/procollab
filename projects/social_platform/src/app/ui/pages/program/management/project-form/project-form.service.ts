/** @format */

import { HttpClient } from "@angular/common/http";
import { Injectable, inject } from "@angular/core";
import { API_URL } from "@corelib";
import {
  ManagementProjectForm,
  ManagementProjectFormWrite,
} from "@domain/program/program-project-form.model";

@Injectable({ providedIn: "root" })
export class ProjectFormService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = inject(API_URL);

  projectForm(id: number) {
    return this.http.get<ManagementProjectForm>(this.url(id));
  }

  saveProjectForm(id: number, body: ManagementProjectFormWrite) {
    // A retry after a lost response could conflict with the already committed revision.
    return this.http.put<ManagementProjectForm>(this.url(id), body);
  }

  private url(id: number): string {
    return `${this.apiUrl}/programs/${id}/management/project-form/`;
  }
}
