/** @format */

import type { ProjectSections } from "@domain/program/program-project-form.model";

import { PartnerProgramFields } from "@domain/program/partner-program-fields.model";

export class ProgramLinkField extends PartnerProgramFields {
  value!: string | null;
}

/** Authoritative definitions and saved values for one Project × Program relation. */
export class ProgramLinkFields {
  programLinkId!: number;
  programId!: number;
  projectId!: number;
  submitted!: boolean;
  /** Submission metadata belongs to this exact link and is computed by the backend. */
  isCompetitive!: boolean;
  submissionOpen!: boolean;
  submissionDeadline!: string | null;
  canSubmit!: boolean;

  sections?: ProjectSections;
  fields!: ProgramLinkField[];
}

/** Controlled failures of link-scoped fields/save/submit operations. */
export interface ProgramLinkFieldsError {
  kind:
    | "case_required"
    | "case_unavailable"
    | "submission_closed"
    | "submission_unavailable"
    | "already_submitted"
    | "not_competitive"
    | "network"
    | "server"
    | "unknown"
    | "context";
  cause?: unknown;
}

/** Parse a relation ID from a route without treating arbitrary query values as IDs. */
export function parseProgramLinkId(value: unknown): number | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  if (!/^[1-9]\d*$/.test(String(value))) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) ? id : null;
}
