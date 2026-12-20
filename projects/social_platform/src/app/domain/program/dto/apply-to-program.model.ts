/** @format */

import { Project } from "@domain/project/project.model";
import { ProjectNewAdditionalProgramFields } from "../partner-program-fields.model";

export interface ApplyToProgramDTO {
  project: Pick<Project, "name"> & Partial<Project>;
  programFieldValues: ProjectNewAdditionalProgramFields[];
}
