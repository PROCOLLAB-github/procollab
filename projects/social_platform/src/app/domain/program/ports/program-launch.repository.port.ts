/** @format */
import { Observable } from "rxjs";
import {
  ManagedProgram,
  ManagedProgramsPage,
  ManagedProgramsQuery,
  ProgramCreation,
  ProgramLaunch,
  ProgramPreview,
} from "../program-launch.model";

import {
  ProgramLaunchCases,
  ProgramLaunchSettings,
  ProgramLaunchSettingsWrite,
  ProgramProjectFields,
  ProgramProjectFieldWrite,
} from "../program-launch-settings.model";

export abstract class ProgramLaunchRepositoryPort {
  abstract capabilities(): Observable<{ canCreateProgram: boolean }>;
  abstract create(body: ProgramCreation): Observable<ManagedProgram>;
  abstract managed(query: ManagedProgramsQuery): Observable<ManagedProgramsPage>;
  abstract readiness(id: number): Observable<ProgramLaunch>;
  abstract publish(id: number, revision: string): Observable<ProgramLaunch>;
  abstract preview(id: number): Observable<ProgramPreview>;
  abstract settings(id: number): Observable<ProgramLaunchSettings>;
  abstract updateSettings(
    id: number,
    section: "basic" | "dates",
    body: ProgramLaunchSettingsWrite,
  ): Observable<ProgramLaunchSettings>;
  abstract cases(id: number): Observable<ProgramLaunchCases>;
  abstract updateCases(
    id: number,
    options: string[],
    expectedUpdatedAt: string,
  ): Observable<ProgramLaunchCases>;
  abstract projectFields(id: number): Observable<ProgramProjectFields>;
  abstract createProjectField(
    id: number,
    body: ProgramProjectFieldWrite,
  ): Observable<ProgramProjectFields>;
  abstract updateProjectField(
    id: number,
    fieldId: number,
    body: Partial<ProgramProjectFieldWrite>,
  ): Observable<ProgramProjectFields>;
  abstract deleteProjectField(id: number, fieldId: number): Observable<ProgramProjectFields>;
  abstract returnToDraft(id: number, expectedUpdatedAt: string): Observable<ProgramLaunchSettings>;
}
