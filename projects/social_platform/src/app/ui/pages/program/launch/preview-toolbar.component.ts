/** @format */
import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { RouterLink } from "@angular/router";
import { finalize } from "rxjs";
import { AlertDirective, ButtonDirective, DialogHeaderComponent } from "@uilib";
import { ProgramRegistrationUseCase } from "@api/program/use-cases/program-registration.use-case";
import { ProgramRegistrationRepositoryPort } from "@domain/program/ports/program-registration.repository.port";
import { RegistrationSchema } from "@domain/program/program-registration.model";
import { ProgramRegistrationHttpAdapter } from "@infrastructure/adapters/program/program-registration-http.adapter";
import { ModalComponent } from "@ui/primitives/modal/modal.component";
import { registrationControls } from "@ui/widgets/registration-fields/registration-fields.component";
import { RegistrationPreviewContentComponent } from "@ui/widgets/registration-fields/registration-preview-content.component";
import { evaluationError } from "@utils/evaluation-workspace";
import { ProgramDetailMainUIInfoService } from "@api/program/facades/detail/ui/program-detail-main-ui-info.service";
import { AppRoutes } from "@api/paths/app-routes";

@Component({
  selector: "app-program-preview-toolbar",
  imports: [
    RouterLink,
    AlertDirective,
    ButtonDirective,
    DialogHeaderComponent,
    ModalComponent,
    RegistrationPreviewContentComponent,
  ],
  providers: [
    ProgramRegistrationUseCase,
    { provide: ProgramRegistrationRepositoryPort, useClass: ProgramRegistrationHttpAdapter },
  ],
  template: `
    @if (program(); as program) {
      <section class="preview-toolbar program-launch-controls">
        <p>Предпросмотр программы</p>
        <a class="ui-button ui-button--secondary" [routerLink]="paths.program.launch(program.id)">
          К подготовке программы
        </a>
        <button
          type="button"
          appButton="secondary"
          [disabled]="loading()"
          [appButtonLoading]="loading()"
          (click)="preview($event)"
        >
          Предпросмотр анкеты
        </button>
        <p>Действия участника в предпросмотре недоступны.</p>
        @if (error(); as message) {
          <p appAlert="error" role="alert">{{ message }}</p>
        }
      </section>
      <app-modal
        bodyClass="program-registration-preview"
        [open]="schema() !== null"
        labelledBy="program-preview-registration-heading"
        (openChange)="!$event && close()"
      >
        <section class="preview-toolbar__dialog">
          <app-dialog-header
            title="Предпросмотр анкеты"
            titleId="program-preview-registration-heading"
            (closed)="close()"
          />
          @if (schema(); as draft) {
            <div class="preview-toolbar__scroll">
              <app-registration-preview-content [fields]="draft.fields" [group]="group" />
            </div>
          }
        </section>
      </app-modal>
    }
  `,
  styleUrl: "./preview-toolbar.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProgramPreviewToolbarComponent {
  readonly program = inject(ProgramDetailMainUIInfoService).program;
  readonly paths = AppRoutes;
  private readonly api = inject(ProgramRegistrationUseCase);
  private readonly destroy = inject(DestroyRef);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly schema = signal<RegistrationSchema | null>(null);
  group = registrationControls([]);
  private trigger: HTMLElement | null = null;

  preview(event: Event): void {
    const id = this.program()?.id;
    if (!id || this.loading()) return;
    this.trigger = event.currentTarget as HTMLElement;
    this.loading.set(true);
    this.error.set(null);
    this.api
      .settings(id)
      .pipe(
        takeUntilDestroyed(this.destroy),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: ({ draft }) => {
          if (id !== this.program()?.id) return;
          if (draft.mode === "external") {
            this.error.set("В программе выбран внешний способ регистрации.");
            return;
          }
          this.group = registrationControls(draft.fields);
          this.schema.set(draft);
        },
        error: error => {
          if (id === this.program()?.id) this.error.set(evaluationError(error));
        },
      });
  }

  close(): void {
    this.schema.set(null);
    this.trigger?.focus();
    this.trigger = null;
  }
}
