/** @format */

/** Интерфейс критерия оценки проекта */
import { ProjectRatingCriterionType } from "./project-rating-criterion-type";

export const EVALUATION_COMMENT_MAX_LENGTH = 1000;

export interface ProjectRatingCriterion {
  id: number;
  name: string;
  description: string;
  type: ProjectRatingCriterionType;
  minValue: number | null;
  maxValue: number | null;
  value: string | number;
  expertId: number;
}
