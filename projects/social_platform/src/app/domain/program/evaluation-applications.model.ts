/** @format */

export type EvaluationProgramRef = {
  id: number;
  name: string;
};

export type EvaluationProjectRef = {
  kind: "legacy_project";
  programId: number;
  projectId: number;
  programLinkId: number;
  name: string;
};

export type EvaluationApplicationIssue = {
  path: string;
  code: string;
  fieldId: number | null;
  detail: string;
  criterionId?: number | null;
};

export type EvaluationApplicationsError = {
  code: string;
  detail: string;
  errors: Array<EvaluationApplicationIssue>;
  meta: Record<string, unknown>;
};

export type EvaluationApplication = {
  application: EvaluationProjectRef;
  assignmentId: number;
  program: EvaluationProgramRef;
  deadline: string | null;
  caseName: string | null;
  isCompleted: boolean;
  canRate: boolean;
  blockedReason: string | null;
};

export type EvaluationApplications = {
  count: number;
  limit: number;
  offset: number;
  pending: number;
  completed: number;
  unavailable: number;
  results: Array<EvaluationApplication>;
};

export type EvaluationApplicationsQuery = {
  status?: "pending" | "completed";
  q?: string;
  programId?: number;
  filters?: string;
  limit?: number;
  offset?: number;
};
