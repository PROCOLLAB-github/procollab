/** @format */
import { ChangeDetectionStrategy, Component, computed, inject, signal } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute, RouterLink } from "@angular/router";
import { map } from "rxjs";
import { AppRoutes } from "@api/paths/app-routes";
import { ProgramDetailMainUIInfoService } from "@api/program/facades/detail/ui/program-detail-main-ui-info.service";
import { ButtonDirective, StateComponent } from "@uilib";
import { ManagementCriteriaComponent } from "./criteria/criteria.component";
import { ManagementResultsComponent } from "./results/results.component";
import { ManagementExpertsComponent } from "./experts/experts.component";

type EvaluationSection = "criteria" | "experts" | "results";

@Component({
  selector: "app-evaluation-management",
  imports: [
    RouterLink,
    ButtonDirective,
    StateComponent,
    ManagementCriteriaComponent,
    ManagementExpertsComponent,
    ManagementResultsComponent,
  ],
  templateUrl: "./evaluation-management.component.html",
  styleUrl: "./evaluation-management.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EvaluationManagementComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly program = inject(ProgramDetailMainUIInfoService).program;
  private readonly routeProgramId = toSignal(
    this.route.parent!.paramMap.pipe(map(params => Number(params.get("programId")))),
  );
  protected readonly programId = computed(() => {
    const program = this.program();
    return program && program.id === this.routeProgramId() && program.isUserManager
      ? program.id
      : null;
  });
  protected readonly accessError = computed(() => {
    const program = this.program();
    return (
      !!program && (!program.id || (program.id === this.routeProgramId() && !program.isUserManager))
    );
  });
  protected readonly analyticsPath = AppRoutes.program.analytics;
  protected readonly section = signal<EvaluationSection>("criteria");
  protected readonly sections: { key: EvaluationSection; label: string }[] = [
    { key: "criteria", label: "Критерии" },
    { key: "experts", label: "Эксперты и назначения" },
    { key: "results", label: "Результаты" },
  ];
  protected readonly criteriaState = signal({ dirty: false, busy: false });
  protected readonly expertsBusy = signal(false);
  protected readonly confirmDiscard = async () =>
    window.confirm("Отменить несохранённые изменения критериев?");

  async canLeave(): Promise<boolean> {
    if (this.expertsBusy() || this.criteriaState().busy) return false;
    return !this.criteriaState().dirty || this.confirmDiscard();
  }

  protected async select(section: EvaluationSection): Promise<void> {
    if (section === this.section() || !(await this.canLeave())) return;
    this.criteriaState.set({ dirty: false, busy: false });
    this.section.set(section);
  }
}
