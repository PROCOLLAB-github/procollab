/** @format */

import type { ProgramImageFraming } from "./program-image-framing.model";
import type { ProgramRoleWidget } from "./program-role-widget.model";

export interface ProgramCurrentApplication {
  projectId: number;
  programLinkId: number;
  submitted: boolean;
}

/** Основная модель программы */
export class Program {
  id!: number;
  imageAddress!: string;
  coverImageAddress!: string;
  mobileCoverImageAddress?: string | null;
  imageFraming?: ProgramImageFraming | null;
  landingUrl?: string | null;
  presentationAddress!: string;
  advertisementImageAddress!: string;
  name!: string;
  description!: string;
  city!: string;
  tag!: string;
  year!: number;
  links!: string[];
  registrationLink!: string | null;
  registrationManaged?: boolean;
  materials!: { title: string; url: string }[];
  shortDescription!: string;
  datetimeRegistrationEnds!: string;
  datetimeStarted!: string;
  datetimeFinished!: string;
  datetimeProjectSubmissionEnds!: string;
  datetimeEvaluationEnds!: string;
  viewsCount!: number;
  likesCount!: number;
  isUserLiked!: boolean;
  isUserManager!: boolean;
  canManageProgram?: boolean;
  preview?: boolean;
  previewWidget?: ProgramRoleWidget;
  draft?: boolean;
  isCompetitive?: boolean;
  solutionStorageMode?: "legacy_project" | "solution";
  solutionActionAvailable?: boolean;
  solutionActionBlockedReason?: string | null;
  hasSubmittedTeamProject?: boolean;
  publishedProjectsAvailable?: boolean;
  isUserExpert?: boolean;
  pendingExpertInvitationId?: number | null;
  isUserMember!: boolean;
  currentProjectApplication!: ProgramCurrentApplication | null;
  welcomeAcknowledgedAt!: string | null;
  publishProjectsAfterFinish!: boolean;
  courseId!: number | null;
  courses!: { id: number; title: string; isAvailable: boolean }[];

  static default(): Program {
    return {
      id: 1,
      name: "",
      description: "",
      city: "",
      imageAddress: "",
      presentationAddress: "",
      links: [],
      materials: [],
      registrationLink: null,
      coverImageAddress: "",
      advertisementImageAddress: "",
      shortDescription: "",
      datetimeRegistrationEnds: "",
      datetimeStarted: "",
      datetimeFinished: "",
      datetimeProjectSubmissionEnds: "",
      datetimeEvaluationEnds: "",
      viewsCount: 1,
      tag: "",
      likesCount: 1,
      year: 0,
      isUserLiked: false,
      isUserMember: false,
      currentProjectApplication: null,
      welcomeAcknowledgedAt: null,
      isUserManager: false,
      publishProjectsAfterFinish: false,
      courseId: null,
      courses: [],
    };
  }
}

/** Схема данных программы для динамических полей */
export class ProgramDataSchema {
  [key: string]: {
    type: "text";
    name: string;
    placeholder: string;
  };
}
