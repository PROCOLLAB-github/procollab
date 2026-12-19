/** @format */

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  linkedSignal,
  signal,
} from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute, RouterLink } from "@angular/router";
import { AppRoutes } from "@api/paths/app-routes";
import { ProgramDetailMainUIInfoService } from "@api/program/facades/detail/ui/program-detail-main-ui-info.service";
import { ApiService } from "@corelib";
import { ManagementCriterion } from "@domain/program/program-criteria.model";
import { ResultProject } from "@domain/program/program-results.model";
import { AsyncState, failure, initial, success } from "@domain/shared/async-state";
import { EVALUATION_SECTIONS } from "@ui/pages/program/management/evaluation-sections";
import { ProgramManagementHeaderComponent } from "@ui/pages/program/management/management-header.component";
import { ResultProjectScoresComponent } from "@ui/pages/program/management/results/result-project-scores.component";
import { programManagementStatus } from "@utils/program-deadlines";
import { AlertDirective, ButtonDirective, StateComponent } from "@uilib";

interface ProjectEvaluation {
  programId: number;
  projectId: number;
  programLinkId: number;
  name: string;
  submitted: boolean;
  criteria: ManagementCriterion[];
  result: ResultProject | null;
}

@Component({
  selector: "app-program-management-project-evaluation",
  imports: [
    AlertDirective,
    ButtonDirective,
    ProgramManagementHeaderComponent,
    ResultProjectScoresComponent,
    RouterLink,
    StateComponent,
  ],
  templateUrl: "./project-evaluation.component.html",
  styleUrls: [
    "../../../management/evaluation-management.component.scss",
    "./project-evaluation.component.scss",
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProgramManagementProjectEvaluationComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly api = inject(ApiService);
  private readonly program = inject(ProgramDetailMainUIInfoService).program;
  private readonly params = toSignal(this.route.paramMap, { requireSync: true });
  private readonly returnParams = toSignal(this.route.queryParams, { requireSync: true });
  private readonly revision = signal(0);
  protected readonly paths = AppRoutes;
  protected readonly sections = EVALUATION_SECTIONS;
  protected readonly programId = computed(() => Number(this.params().get("programId")));
  protected readonly linkId = computed(() => Number(this.params().get("linkId")));
  protected readonly managerProgram = computed(() => {
    const program = this.program();
    return program?.isUserManager && program.id === this.programId() ? program : null;
  });
  protected readonly programStatus = computed(() => {
    const program = this.managerProgram();
    return program && !program.draft
      ? programManagementStatus(program.datetimeRegistrationEnds, program.datetimeFinished)
      : "";
  });
  protected readonly listPath = computed(() =>
    AppRoutes.program.analyticsProjects(this.programId()),
  );
  protected readonly listParams = computed(() => ({
    ...this.returnParams(),
    selected: this.linkId(),
  }));
  protected readonly denied = computed(() => {
    const program = this.program();
    return program?.id === this.programId() && !program.isUserManager;
  });
  protected readonly missingProgram = computed(() => {
    const id = this.programId();
    const program = this.program();
    return !Number.isSafeInteger(id) || id <= 0 || (!!program && !program.id);
  });
  protected readonly invalidLink = computed(
    () => !Number.isSafeInteger(this.linkId()) || this.linkId() <= 0,
  );
  private readonly request = computed(() => ({
    programId: this.managerProgram()?.id,
    linkId: this.linkId(),
    revision: this.revision(),
  }));
  protected readonly evaluation = linkedSignal({
    source: this.request,
    computation: (): AsyncState<ProjectEvaluation> => initial(),
  });

  constructor() {
    effect(onCleanup => {
      const request = this.request();
      const { programId, linkId } = request;
      if (!programId || this.invalidLink()) return;

      const error = "Не удалось загрузить детали оценки.";
      const subscription = this.api
        .get<ProjectEvaluation>(`/programs/${programId}/management/projects/${linkId}/evaluation/`)
        .subscribe({
          next: detail => {
            if (this.request() !== request) return;
            this.evaluation.set(
              detail?.programId === programId &&
                detail.programLinkId === linkId &&
                Array.isArray(detail.criteria) &&
                (detail.result === null ||
                  (detail.result?.id === linkId && detail.result.projectId === detail.projectId))
                ? success(detail)
                : failure(error),
            );
          },
          error: () => {
            if (this.request() === request) this.evaluation.set(failure(error));
          },
        });
      onCleanup(() => subscription.unsubscribe());
    });
  }

  protected retry(): void {
    this.revision.update(value => value + 1);
  }
}
