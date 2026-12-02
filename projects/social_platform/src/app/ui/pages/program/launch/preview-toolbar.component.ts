/** @format */
import { ChangeDetectionStrategy, Component, inject } from "@angular/core";
import { RouterLink } from "@angular/router";
import { ProgramDetailMainUIInfoService } from "@api/program/facades/detail/ui/program-detail-main-ui-info.service";
import { AppRoutes } from "@api/paths/app-routes";

@Component({
  selector: "app-program-preview-toolbar",
  imports: [RouterLink],
  template: `
    @if (program(); as program) {
      <section class="preview-toolbar program-launch-controls">
        <p>Предпросмотр программы</p>
        <a class="ui-button ui-button--secondary" [routerLink]="paths.program.launch(program.id)">
          К подготовке программы
        </a>
        <p>Действия участника в предпросмотре недоступны.</p>
      </section>
    }
  `,
  styleUrl: "./preview-toolbar.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProgramPreviewToolbarComponent {
  readonly program = inject(ProgramDetailMainUIInfoService).program;
  readonly paths = AppRoutes;
}
