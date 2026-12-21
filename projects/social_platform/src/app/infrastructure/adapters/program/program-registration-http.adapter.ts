/** @format */
import { inject, Injectable } from "@angular/core";
import { ApiService } from "@corelib";
import { ProgramRegistrationRepositoryPort } from "@domain/program/ports/program-registration.repository.port";
import {
  RegistrationSettings,
  RegistrationSchema,
  RegistrationPublic,
  RegistrationImport,
  RegistrationResult,
  RegistrationConnectionRequest,
} from "@domain/program/program-registration.model";
@Injectable()
export class ProgramRegistrationHttpAdapter implements ProgramRegistrationRepositoryPort {
  private readonly api = inject(ApiService);
  private root(id: number) {
    return `/programs/${id}`;
  }
  settings(id: number) {
    return this.api.get<RegistrationSettings>(`${this.root(id)}/management/registration/`);
  }
  save(
    id: number,
    revision: number,
    draft: RegistrationSchema,
    publish: boolean,
    confirmArchive = false,
  ) {
    const path = `${this.root(id)}/management/registration/`;
    const body = { revision, draft, ...(confirmArchive ? { confirmArchive: true } : {}) };
    return publish
      ? this.api.post<RegistrationSettings>(`${path}publish/`, body)
      : this.api.put<RegistrationSettings>(path, body);
  }
  requestConnection(id: number, request: RegistrationConnectionRequest) {
    return this.api.post<RegistrationSettings>(
      `${this.root(id)}/management/registration/connection/`,
      request,
    );
  }
  importOptions(id: number, file: File) {
    const data = new FormData();
    data.append("file", file);
    return this.api.post<RegistrationImport>(
      `${this.root(id)}/management/registration/import/`,
      data,
    );
  }
  publicForm(id: number) {
    return this.api.get<RegistrationPublic>(`${this.root(id)}/registration/`);
  }
  submit(id: number, data: object, signup: boolean) {
    return this.api.post<RegistrationResult>(
      `${this.root(id)}/registration/${signup ? "signup/" : ""}`,
      data,
    );
  }
  tokenAction(
    id: number,
    action: "confirm" | "resend",
    token: string,
    openedLink?: { linkOpened: true; browserProof?: string },
  ) {
    return this.api.post<RegistrationResult>(`${this.root(id)}/registration/${action}/`, {
      token,
      ...openedLink,
    });
  }
  resetPassword(id: number, email: string) {
    return this.api.post<void>("/auth/reset_password/", { email, registrationProgramId: id });
  }
}
