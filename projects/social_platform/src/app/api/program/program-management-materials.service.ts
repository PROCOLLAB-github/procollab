/** @format */

import { HttpParams } from "@angular/common/http";
import { inject, Injectable } from "@angular/core";
import { ApiService } from "@corelib";
import { ProgramUpdated } from "@domain/program/program-updated.event";
import { EventBus } from "@domain/shared/event-bus";
import { tap } from "rxjs";
import { ProgramShellInfoService } from "./facades/program-shell-info.service";

export interface ProgramMaterial {
  id: number;
  title: string;
  url: string | null;
  file: { id: string; link: string; name: string; extension: string; size: number } | null;
  updatedAt: string;
}

export interface ProgramMaterialWrite {
  title: string;
  url: string | null;
  file: string | null;
}

@Injectable({ providedIn: "root" })
export class ProgramManagementMaterialsService {
  private readonly api = inject(ApiService);
  private readonly events = inject(EventBus);
  private readonly publicPrograms = inject(ProgramShellInfoService);

  list(programId: number) {
    return this.api.get<ProgramMaterial[]>(this.materialsUrl(programId));
  }

  create(programId: number, body: ProgramMaterialWrite) {
    return this.api
      .post<ProgramMaterial>(this.materialsUrl(programId), body)
      .pipe(tap(() => this.invalidate(programId)));
  }

  update(programId: number, material: ProgramMaterial, body: ProgramMaterialWrite) {
    return this.api
      .patch<ProgramMaterial>(this.materialsUrl(programId, material.id), {
        ...body,
        expectedUpdatedAt: material.updatedAt,
      })
      .pipe(tap(() => this.invalidate(programId)));
  }

  delete(programId: number, material: ProgramMaterial) {
    return this.api
      .delete<void>(
        this.materialsUrl(programId, material.id),
        new HttpParams().set("expected_updated_at", material.updatedAt),
      )
      .pipe(tap(() => this.invalidate(programId)));
  }

  private materialsUrl(programId: number, materialId?: number): string {
    return (
      "/programs/" +
      programId +
      "/management/materials/" +
      (materialId === undefined ? "" : materialId + "/")
    );
  }

  private invalidate(programId: number): void {
    this.publicPrograms.invalidatePrograms();
    this.events.emit<ProgramUpdated>({
      type: "ProgramUpdated",
      payload: { programId },
      occurredAt: new Date(),
    });
  }
}
