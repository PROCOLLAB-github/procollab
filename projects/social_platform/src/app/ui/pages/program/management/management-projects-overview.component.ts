/** @format */

import { ChangeDetectionStrategy, Component, computed, inject, signal } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute, Router } from "@angular/router";
import { AlertDirective, ButtonDirective } from "@uilib";
import { ProgramDetailMainUIInfoService } from "@api/program/facades/detail/ui/program-detail-main-ui-info.service";
import { GetProgramUseCase } from "@api/program/use-cases/get-program.use-case";
import { programManagementStatus } from "@utils/program-deadlines";
import { ProgramAnalyticsComponent } from "../detail/analytics/analytics.component";
import { ProgramManagementProjectsComponent } from "../detail/analytics/projects/projects.component";
import { SolutionAnalyticsComponent } from "../detail/analytics/solution-analytics.component";
import { ProgramManagementHeaderComponent } from "./management-header.component";
import { SolutionApplicationsComponent } from "./solution-applications/solution-applications.component";

@Component({
  selector: "app-program-management-projects-overview",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AlertDirective,
    ButtonDirective,
    ProgramAnalyticsComponent,
    ProgramManagementProjectsComponent,
    ProgramManagementHeaderComponent,
    SolutionAnalyticsComponent,
    SolutionApplicationsComponent,
  ],
  template: `
    @if (accessDenied()) {
      <main class="solution-management program-launch-controls">
        <section appAlert="error" role="alert">
          <h2>
            {{
              currentProgram()
                ? "У вас нет доступа к управлению этой программой."
                : "Не удалось проверить доступ к программе."
            }}
          </h2>
          <button type="button" appButton="secondary" (click)="retryAccess()">Повторить</button>
        </section>
      </main>
    } @else if (solutionProgram(); as program) {
      <main class="solution-management">
        <app-program-management-header
          [programId]="program.id"
          [name]="program.name"
          [draft]="program.draft === true"
          [status]="
            program.draft ? '' : status(program.datetimeRegistrationEnds, program.datetimeFinished)
          "
          [active]="page() === 'analytics' ? 'overview' : 'projects'"
        />
        @if (page() === "analytics") {
          <app-solution-analytics [programId]="program.id" [dates]="program" />
        } @else {
          <app-solution-applications
            [program]="{ id: program.id, isCompetitive: program.isCompetitive !== false }"
            (busyChange)="busy.set($event)"
          />
        }
      </main>
    } @else if (page() === "analytics") {
      <app-program-analytics />
    } @else {
      <app-program-management-projects />
    }
  `,
  styles: `
    h2 {
      margin: 0;
      font-size: 16px;
      font-weight: 600;
      line-height: 24px;
    }

    .solution-management {
      max-width: 863px;
      min-width: 0;
      margin: 24px auto 48px;
      padding-bottom: 128px;
    }

    @media (max-width: 999px) {
      .solution-management {
        margin: 24px 20px 40px;
      }
    }
  `,
})
export class ProgramManagementProjectsOverviewComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly data = toSignal(this.route.data, { requireSync: true });
  private readonly current = inject(ProgramDetailMainUIInfoService).program;
  private readonly params = toSignal(this.route.paramMap, { requireSync: true });
  private readonly getProgram = inject(GetProgramUseCase);
  private readonly programId = computed(() => Number(this.params().get("programId")));

  protected readonly page = computed(() => this.data()["managementPage"]);
  protected readonly status = programManagementStatus;
  protected readonly busy = signal(false);
  protected readonly currentProgram = computed(() => {
    const program = this.current();
    return program?.id === this.programId() ? program : undefined;
  });
  protected readonly accessDenied = computed(() => this.currentProgram()?.isUserManager !== true);

  protected retryAccess(): void {
    this.getProgram.invalidate(this.programId());
    void this.router.navigateByUrl(this.router.url, {
      onSameUrlNavigation: "reload",
      replaceUrl: true,
    });
  }

  protected readonly solutionProgram = computed(() => {
    const program = this.currentProgram();
    return program?.solutionStorageMode === "solution" && program.isUserManager ? program : null;
  });

  canLeave(): boolean {
    return !this.busy();
  }
}
