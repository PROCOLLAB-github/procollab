/** @format */
import { inject, Injectable } from "@angular/core";
import { tap } from "rxjs";
import { ProgramOrganizersRepositoryPort } from "@domain/program/ports/program-organizers.repository.port";
import { OrganizerRegistration } from "@domain/program/program-organizers.model";
import { EventBus } from "@domain/shared/event-bus";
import { ProgramUpdated } from "@domain/program/program-updated.event";
import { ProgramShellInfoService } from "@api/program/facades/program-shell-info.service";
@Injectable({ providedIn: "root" })
export class ProgramOrganizersUseCase {
  private readonly repository = inject(ProgramOrganizersRepositoryPort);
  private readonly events = inject(EventBus);
  private readonly programs = inject(ProgramShellInfoService);

  private updated(programId: number): void {
    this.events.emit<ProgramUpdated>({
      type: "ProgramUpdated",
      payload: { programId },
      occurredAt: new Date(),
    });
  }
  readonly list = this.repository.list.bind(this.repository);
  readonly invite = this.repository.invite.bind(this.repository);
  readonly invitationAction = this.repository.invitationAction.bind(this.repository);
  readonly invitation = this.repository.invitation.bind(this.repository);
  readonly resetPassword = this.repository.resetPassword.bind(this.repository);

  accessLost(programId: number): void {
    this.invalidateAccess(programId);
    this.programs.refreshPrograms();
  }

  private invalidateAccess(programId: number): void {
    this.programs.invalidatePrograms();
    this.updated(programId);
  }

  remove(id: number, userId: number, revision: string) {
    return this.repository.remove(id, userId, revision).pipe(
      tap(result => {
        if ("accessRemoved" in result) this.accessLost(id);
        else this.updated(id);
      }),
    );
  }
  accept(token: string) {
    return this.repository.accept(token).pipe(tap(r => this.invalidateAccess(r.programId)));
  }
  register(token: string, data: OrganizerRegistration) {
    return this.repository.register(token, data).pipe(tap(r => this.invalidateAccess(r.programId)));
  }
}
