/** @format */

import { inject, Injectable } from "@angular/core";
import { ApiService } from "@corelib";

export interface ProgramManagementGuide {
  id: string;
  title: string;
  steps: { title: string; body: string }[];
}

export interface ProgramManagementHelpState {
  guides: ProgramManagementGuide[];
  seen: string[];
}

@Injectable({ providedIn: "root" })
export class ProgramManagementHelpService {
  private readonly api = inject(ApiService);

  load(programId: number) {
    return this.api.get<ProgramManagementHelpState>(
      `/programs/${programId}/management/help-state/`,
    );
  }

  markRead(programId: number, guide: string) {
    return this.api.post<ProgramManagementHelpState>(
      `/programs/${programId}/management/help-state/`,
      {
        guide,
      },
    );
  }
}
