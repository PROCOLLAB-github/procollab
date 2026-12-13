/**
 * Данные Angular-проектов только для чтения; currentProjectApplication не используется.
 *
 * @format
 */

import { SolutionRoleWidget } from "@domain/solution/solution-contract.model";

export type ProgramWidgetRole = "organizer" | "expert" | "participant";
export type ParticipantStage =
  | "none"
  | "not_submitted"
  | "submitted"
  | "review"
  | "evaluated"
  | "not_applicable";
export interface ParticipantWidget {
  participantProject: { id: number; name: string; programLinkId: number } | null;
  caseProvided: boolean;
  caseName: string | null;
  stage: ParticipantStage;
  submissionOpen: boolean;
}
export interface OrganizerWidget {
  participants: number;
  projects: number;
  submittedSolutions: number | null;
  participantsWithoutProject: number;
}
export interface ExpertWidget {
  mode: "open" | "distributed";
  assigned: number | null;
  remaining: number | null;
  evaluationEnds: string | null;
}
interface WidgetContext {
  programId: number;
  isCompetitive: boolean;
}
type LegacyRoleWidget = WidgetContext & { storageMode?: "legacy_project" } & (
    | { role: "participant"; participant: ParticipantWidget }
    | { role: "organizer"; organizer: OrganizerWidget }
    | { role: "expert"; expert: ExpertWidget }
  );
export type ProgramRoleWidget =
  | LegacyRoleWidget
  | Extract<SolutionRoleWidget, { storageMode: "solution" }>;

export type ProgramWidgetError =
  | "network"
  | "forbidden"
  | "unauthorized"
  | "not_found"
  | "integrity";
