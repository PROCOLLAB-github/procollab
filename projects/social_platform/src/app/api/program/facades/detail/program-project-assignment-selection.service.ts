/** @format */

import { Injectable } from "@angular/core";
import { ProjectBulkSelectedRow } from "@api/program/program-management-project-bulk.service";

interface AssignmentSelection {
  programId: number;
  projects: Pick<ProjectBulkSelectedRow, "id" | "projectId">[];
}

@Injectable({ providedIn: "root" })
export class ProgramProjectAssignmentSelection {
  private selection: AssignmentSelection | null = null;

  set(selection: AssignmentSelection): void {
    this.selection = selection;
  }

  clear(selection: AssignmentSelection): void {
    if (this.selection === selection) this.selection = null;
  }

  take(programId: number): AssignmentSelection["projects"] | null {
    if (this.selection?.programId !== programId) return null;
    const { projects } = this.selection;
    this.selection = null;
    return projects;
  }
}
