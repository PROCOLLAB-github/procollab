/** @format */

import type { ProjectSections } from "@domain/program/program-project-form.model";

import type {
  PartnerProgramFields,
  PartnerProgramFieldsValues,
} from "@domain/program/partner-program-fields.model";

export interface PartnerProgramInfoDto {
  id: number;
  name?: string;
  programLinkId: number;
  programId: number;
  isSubmitted: boolean;
  canSubmit: boolean;
  sections?: ProjectSections;
  programLinkCount?: number;
  programFields?: PartnerProgramFields[];
  programFieldValues?: PartnerProgramFieldsValues[];
}
