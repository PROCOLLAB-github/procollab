/** @format */

import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { RouterLink } from "@angular/router";
import { PageHeaderComponent } from "@uilib";
import { AppRoutes } from "@api/paths/app-routes";
import { ProgramManagementHelpComponent } from "./program-management-help.component";

@Component({
  selector: "app-program-management-header",
  imports: [RouterLink, PageHeaderComponent, ProgramManagementHelpComponent],
  template: `
    <header class="program-launch-controls">
      <app-page-header [title]="name()" [backRoute]="paths.program.managed()" />
      @if (draft()) {
        <p>Черновик</p>
      }
      <nav aria-label="Управление программой">
        <a
          class="ui-button ui-button--secondary"
          [routerLink]="paths.program.launch(programId())"
          [attr.aria-current]="active() === 'overview' ? 'page' : null"
          >{{ draft() ? "Подготовка" : "Публикация и ссылки" }}</a
        >
        <a
          class="ui-button ui-button--secondary"
          [routerLink]="paths.program.management(programId())"
          [attr.aria-current]="active() === 'settings' ? 'page' : null"
          >Настройки</a
        >
        @if (draft()) {
          <a
            class="ui-button ui-button--secondary"
            [routerLink]="paths.program.preview(programId())"
          >
            Предпросмотр программы
          </a>
        } @else {
          <a
            class="ui-button ui-button--secondary"
            [routerLink]="paths.program.analytics(programId())"
            >Аналитика</a
          >
          <a
            class="ui-button ui-button--secondary"
            [routerLink]="paths.program.detail(programId())"
          >
            Страница программы
          </a>
        }
        <app-program-management-help
          [programId]="programId()"
          [preferredGuide]="active() === 'overview' ? 'launch-v1' : 'settings-v1'"
        />
      </nav>
    </header>
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
    }
    header {
      display: grid;
      gap: 12px;
    }
    p {
      margin: 0;
    }
    nav {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    a[aria-current] {
      border-color: var(--accent);
      color: var(--accent-text, var(--accent));
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProgramManagementHeaderComponent {
  readonly programId = input.required<number>();
  readonly name = input.required<string>();
  readonly draft = input.required<boolean>();
  readonly active = input.required<"overview" | "settings">();
  readonly paths = AppRoutes;
}
