/** @format */

import { ChangeDetectionStrategy, Component, computed, inject } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute, Router } from "@angular/router";
import { AlertDirective, ButtonDirective } from "@uilib";
import { ProgramDetailMainUIInfoService } from "@api/program/facades/detail/ui/program-detail-main-ui-info.service";
import { GetProgramUseCase } from "@api/program/use-cases/get-program.use-case";
import { ProgramAnalyticsComponent } from "../detail/analytics/analytics.component";
import { ProgramManagementProjectsComponent } from "../detail/analytics/projects/projects.component";

@Component({
  selector: "app-program-management-projects-overview",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AlertDirective,
    ButtonDirective,
    ProgramAnalyticsComponent,
    ProgramManagementProjectsComponent,
  ],
  template: `
    @if (accessDenied()) {
      <main class="projects-management program-launch-controls">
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

    .projects-management {
      max-width: 863px;
      min-width: 0;
      margin: 24px auto 48px;
      padding-bottom: 128px;
    }

    @media (max-width: 999px) {
      .projects-management {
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
}
