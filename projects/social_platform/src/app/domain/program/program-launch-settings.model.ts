/** @format */

import { PartnerProgramFields } from "./partner-program-fields.model";
import { ProgramImageFraming } from "./program-image-framing.model";

export interface ProgramLaunchBasicSettings {
  name: string;
  city: string;
  tag: string;
  description: string | null;
  imageAddress: string | null;
  imageFraming?: ProgramImageFraming | null;
  coverImageAddress: string | null;
  mobileCoverImageAddress?: string | null;
  advertisementImageAddress: string | null;
  presentationAddress: string | null;
  landingUrl?: string | null;
  registrationLink: string | null;
  legacyTeamMinSize: number | null;
  legacyTeamMaxSize: number | null;
}

export interface ProgramLaunchDates {
  datetimeStarted: string | null;
  datetimeRegistrationEnds: string | null;
  datetimeProjectSubmissionEnds: string | null;
  datetimeEvaluationEnds: string | null;
  datetimeFinished: string | null;
}

export interface ProgramLaunchSettings extends ProgramLaunchBasicSettings, ProgramLaunchDates {
  solutionStorageMode?: "legacy_project" | "solution";
  id: number;
  draft: boolean;
  updatedAt: string;
  programFormat?: string | null;
  isCompetitive?: boolean;
}

export interface ProgramLaunchCases {
  options: string[];
  updatedAt: string;
}

export type ProgramProjectFieldWrite = Pick<
  PartnerProgramFields,
  "label" | "fieldType" | "isRequired" | "helpText" | "options"
>;

export interface ProgramProjectField extends ProgramProjectFieldWrite {
  id: number;
  name: string;
  answersCount: number;
}

export interface ProgramProjectFields {
  fields: ProgramProjectField[];
}

export interface ProgramLaunchSettingsWrite
  extends Partial<ProgramLaunchBasicSettings>, Partial<ProgramLaunchDates> {
  expectedUpdatedAt: string;
  confirmReopen?: boolean;
}
