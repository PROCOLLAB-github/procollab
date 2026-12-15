/** @format */
export interface ExpertRow {
  id: number | string;
  userId?: number;
  invitationId?: number;
  name: string | null;
  email: string;
  avatar?: string | null;
  status: "joined" | "pending" | "expired" | "revoked";
  deliveryStatus?: "queued" | "sent" | "failed";
  assigned: number | null;
  completed: number | null;
  remaining: number | null;
  isOrganizer?: boolean;
  allCases?: boolean;
  caseNames?: (string | null)[];
}
export interface ExpertWorkspace {
  revision: string;
  requiredEvaluators: number;
  managedEvaluation: boolean;
  submittedProjects: number;
  projectsMissingExperts?: number;
  unavailableProjects?: UnavailableEvaluationProject[];
  missingAssignments: number;
  readyProjects: number;
  experts: ExpertRow[];
  cases?: string[];
  projects?: DistributionProject[];
}
export interface DistributionProject {
  id: number;
  programLinkId?: number;
  name: string;
  caseName: string | null;
  leaderId: number;
  teamUserIds: number[];
  experts: {
    expertId: number;
    name: string;
    email: string;
    completed: boolean;
    protected: boolean;
  }[];
}
export interface ExpertCaseScope {
  allCases: boolean;
  caseNames: (string | null)[];
}
export interface ExpertCaseScopeWrite extends ExpertCaseScope {
  revision: string;
}
export interface ExpertsBulkWrite extends ExpertCaseScopeWrite {
  action: "cases" | "resend" | "revoke";
  expertIds: number[];
  invitationIds: number[];
}
export interface ProjectExpertsWrite {
  revision: string;
  projectIds: number[];
  expertIds: number[];
  mode: "add" | "replace";
}
export interface UnavailableEvaluationProject {
  projectId: number;
  projectName: string;
  reason: "draft";
}
export interface EvaluationProgram {
  id: number;
  name: string;
  imageAddress: string | null;
  datetimeEvaluationEnds: string | null;
  status: "joined" | "pending";
  storageMode?: "legacy_project" | "solution";
  canExportRates?: boolean;
  email?: string;
  invitationId?: number;
  assigned?: number;
  completed?: number;
  remaining?: number;
}
export interface EvaluationPrograms {
  results: EvaluationProgram[];
  hasAccess: boolean;
}
export interface ExpertCabinetQuery {
  status: "pending" | "completed";
  q?: string;
  programId?: number;
  limit: number;
  offset: number;
}
export interface ExpertCabinetProject {
  assignmentId: number;
  projectId: number;
  programId: number;
  name: string;
  caseName: string | null;
  isCompleted: boolean;
  canRate: boolean;
  blockedReason: string | null;
}
export interface ExpertCabinet extends EvaluationPrograms {
  projects: {
    count: number;
    limit: number;
    offset: number;
    pending: number;
    completed: number;
    unavailable: number;
    results: ExpertCabinetProject[];
  };
}
export interface ExpertInvitation {
  id: number;
  email: string;
  status: "pending" | "accepted" | "expired" | "revoked";
  expiresAt: string;
  program: EvaluationProgram;
  accountExists: boolean;
  loginEmail?: string;
  matchesAccount: boolean;
}
export interface ExpertRegistration {
  firstName: string;
  lastName: string;
  password: string;
  repeatPassword: string;
  acceptPolicy: boolean;
  acceptAge: boolean;
}
export interface InvitationAccepted {
  programId: number;
  accepted: boolean;
}
export interface ExpertRegistered {
  access: string;
  refresh: string;
  programId: number;
}
