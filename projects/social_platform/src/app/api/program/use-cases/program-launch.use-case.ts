/** @format */
import { inject, Injectable } from "@angular/core";
import { ProgramLaunchRepositoryPort } from "@domain/program/ports/program-launch.repository.port";
import { EventBus } from "@domain/shared/event-bus";
import { ProgramUpdated } from "@domain/program/program-updated.event";
import {
  ProgramLaunchSettingsWrite,
  ProgramProjectFieldWrite,
} from "@domain/program/program-launch-settings.model";
import { tap } from "rxjs";
@Injectable()
export class ProgramLaunchUseCase {
  private readonly repository = inject(ProgramLaunchRepositoryPort);
  private readonly events = inject(EventBus);
  readonly capabilities = this.repository.capabilities.bind(this.repository);
  readonly create = this.repository.create.bind(this.repository);
  readonly managed = this.repository.managed.bind(this.repository);
  readiness(id: number, recoverPublication = false) {
    return this.repository.readiness(id).pipe(
      tap(state => {
        if (!state.program.draft || recoverPublication) this.invalidate(id);
      }),
    );
  }
  publish(id: number, revision: string) {
    return this.repository.publish(id, revision).pipe(tap(() => this.invalidate(id)));
  }
  readonly preview = this.repository.preview.bind(this.repository);
  settings(id: number) {
    return this.repository.settings(id);
  }
  updateSettings(id: number, section: "basic" | "dates", body: ProgramLaunchSettingsWrite) {
    return this.repository.updateSettings(id, section, body).pipe(tap(() => this.invalidate(id)));
  }
  cases(id: number) {
    return this.repository.cases(id);
  }
  updateCases(id: number, options: string[], expectedUpdatedAt: string) {
    return this.repository
      .updateCases(id, options, expectedUpdatedAt)
      .pipe(tap(() => this.invalidate(id)));
  }
  projectFields(id: number) {
    return this.repository.projectFields(id);
  }
  createProjectField(id: number, body: ProgramProjectFieldWrite) {
    return this.repository.createProjectField(id, body).pipe(tap(() => this.invalidate(id)));
  }
  updateProjectField(id: number, fieldId: number, body: Partial<ProgramProjectFieldWrite>) {
    return this.repository
      .updateProjectField(id, fieldId, body)
      .pipe(tap(() => this.invalidate(id)));
  }
  deleteProjectField(id: number, fieldId: number) {
    return this.repository.deleteProjectField(id, fieldId).pipe(tap(() => this.invalidate(id)));
  }
  returnToDraft(id: number, expectedUpdatedAt: string) {
    return this.repository
      .returnToDraft(id, expectedUpdatedAt)
      .pipe(tap(() => this.invalidate(id)));
  }
  private invalidate(id: number) {
    this.events.emit<ProgramUpdated>({
      type: "ProgramUpdated",
      payload: { programId: id },
      occurredAt: new Date(),
    });
  }
}
