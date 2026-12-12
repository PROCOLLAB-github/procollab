/** @format */

export interface ExpertCasePool {
  caseName: string | null;
  expertIds: number[];
}

export interface ExpertAllocationWrite {
  expertIds: number[];
  projectIds?: number[];
  casePools?: ExpertCasePool[];
  revision: string;
  seed?: number;
  previousPlanToken?: string;
  assignmentOverrides?: { projectId: number; expertIds: number[] }[];
}

export interface AllocationProjectInfo {
  projectId: number;
  projectName: string;
  caseName: string | null;
}

export interface ExpertAllocationPlan {
  revision: string;
  planToken: string;
  assignments: (AllocationProjectInfo & { expertId: number; expertName: string })[];
  shortages: (AllocationProjectInfo & { missing: number })[];
  unavailableProjects: { projectId: number; projectName: string; reason: "draft" }[];
  canReroll: boolean;
  load: {
    expertId: number;
    name: string;
    before: number;
    after: number;
    assignedBefore: number;
    assignedAfter: number;
  }[];
}

export interface ExpertQuotaPreview {
  revision: string;
  requiredEvaluators: number;
  submittedProjects: number;
  projectsMissingExperts: number;
  readyBefore: number;
  readyAfter: number;
  missingAssignments: number;
  surplusAssignments: number;
  maxProjectRatesAfter?: number;
}
