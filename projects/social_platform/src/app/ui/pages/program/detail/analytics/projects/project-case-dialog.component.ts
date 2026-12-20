/** @format */

import { HttpErrorResponse } from "@angular/common/http";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  OnInit,
  output,
  signal,
} from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { FormsModule } from "@angular/forms";
import {
  ProgramManagementProjectCaseService,
  ProgramProjectCaseOptions,
  ProgramProjectCasePreview,
  ProgramProjectCaseTarget,
} from "@api/program/program-management-project-case.service";
import { ModalComponent } from "@ui/primitives/modal/modal.component";
import { AlertDirective, ButtonDirective, DialogHeaderComponent, FieldDirective } from "@uilib";
import { finalize } from "rxjs";

export interface ProjectCaseDialogRequest extends ProgramProjectCaseTarget {
  projectName: string;
}

@Component({
  selector: "app-project-case-dialog",
  imports: [
    AlertDirective,
    ButtonDirective,
    DialogHeaderComponent,
    FieldDirective,
    FormsModule,
    ModalComponent,
  ],
  templateUrl: "./project-case-dialog.component.html",
  styleUrl: "./project-case-dialog.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProjectCaseDialogComponent implements OnInit {
  readonly request = input.required<ProjectCaseDialogRequest>();
  readonly closed = output<void>();
  readonly applied = output<{ target: ProgramProjectCaseTarget; caseName: string }>();

  private readonly api = inject(ProgramManagementProjectCaseService);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly options = signal<ProgramProjectCaseOptions | null>(null);
  protected readonly caseName = signal("");
  protected readonly preview = signal<ProgramProjectCasePreview | null>(null);
  protected readonly pending = signal<"options" | "preview" | "apply" | null>(null);
  protected readonly error = signal("");
  protected readonly caseOptions = computed(() => {
    const options = this.options();
    if (!options) return [];
    const { currentCase, caseOptions } = options;
    return currentCase && !caseOptions.includes(currentCase)
      ? [currentCase, ...caseOptions]
      : caseOptions;
  });
  protected readonly caseChoices = computed(() => {
    const currentCase = this.options()?.currentCase;
    return this.caseOptions().filter(name => name !== currentCase);
  });

  ngOnInit(): void {
    this.loadOptions();
  }

  protected loadOptions(): void {
    if (this.pending()) return;
    this.error.set("");
    this.pending.set("options");
    this.api
      .options(this.request())
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.pending.set(null)),
      )
      .subscribe({
        next: options => this.options.set(options),
        error: (error: HttpErrorResponse) =>
          this.error.set(this.errorMessage(error, "Не удалось загрузить варианты кейсов.")),
      });
  }

  protected selectCase(caseName: string): void {
    if (this.pending() || !this.caseChoices().includes(caseName)) return;
    this.caseName.set(caseName);
    this.preview.set(null);
    this.error.set("");
    this.check();
  }

  protected check(): void {
    const caseName = this.caseName();
    if (this.pending() || !this.caseChoices().includes(caseName)) return;
    this.preview.set(null);
    this.error.set("");
    this.pending.set("preview");
    this.api
      .preview(this.request(), caseName)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.pending.set(null)),
      )
      .subscribe({
        next: preview => {
          this.options.update(
            options => options && { ...options, currentCase: preview.currentCase },
          );
          this.preview.set(preview);
        },
        error: (error: HttpErrorResponse) =>
          this.error.set(this.errorMessage(error, "Не удалось проверить последствия смены кейса.")),
      });
  }

  protected confirm(): void {
    const preview = this.preview();
    if (this.pending() || !preview?.previewToken || preview.caseName !== this.caseName()) return;
    const target = this.request();
    this.error.set("");
    this.pending.set("apply");
    this.api
      .apply(target, preview.caseName, preview.previewToken)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.pending.set(null)),
      )
      .subscribe({
        next: result => this.applied.emit({ target, caseName: result.caseName }),
        error: (error: HttpErrorResponse) => {
          this.preview.set(null);
          this.error.set(
            this.errorMessage(error, "Не удалось сменить кейс. Проверьте последствия ещё раз."),
          );
        },
      });
  }

  protected close(): void {
    if (this.pending() !== "apply") this.closed.emit();
  }

  private errorMessage(error: HttpErrorResponse, fallback: string): string {
    if (error.status === 401 || error.status === 403) {
      return "У вас нет доступа к смене кейса проекта в этой программе.";
    }
    if (error.status === 404) return "Смена кейса для этого проекта недоступна.";
    if (error.status === 409) {
      return "Данные проекта изменились. Проверьте последствия ещё раз перед сменой кейса.";
    }
    if (error.status === 400) {
      return "Не удалось выбрать этот кейс. Откройте окно снова, чтобы загрузить актуальные варианты.";
    }
    return fallback;
  }
}
