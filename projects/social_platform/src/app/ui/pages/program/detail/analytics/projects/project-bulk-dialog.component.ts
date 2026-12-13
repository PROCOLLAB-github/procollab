/** @format */

import { HttpErrorResponse } from "@angular/common/http";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  output,
  signal,
} from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import {
  ProgramManagementProjectBulkService,
  ProjectBulkExpert,
  ProjectBulkPreview,
  ProjectBulkRequest,
  ProjectBulkResult,
} from "@api/program/program-management-project-bulk.service";
import { ModalComponent } from "@ui/primitives/modal/modal.component";
import { AlertDirective, ButtonDirective, ChoiceDirective, DialogHeaderComponent } from "@uilib";
import { finalize, Observable } from "rxjs";

@Component({
  selector: "app-project-bulk-dialog",
  imports: [
    AlertDirective,
    ButtonDirective,
    ChoiceDirective,
    DialogHeaderComponent,
    ModalComponent,
  ],
  templateUrl: "./project-bulk-dialog.component.html",
  styleUrl: "./project-submit-dialog.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProjectBulkDialogComponent {
  readonly request = input.required<ProjectBulkRequest>();
  readonly closed = output<void>();
  readonly completed = output<ProjectBulkResult>();

  private readonly api = inject(ProgramManagementProjectBulkService);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly experts = signal<ProjectBulkExpert[] | null>(null);
  protected readonly selected = signal<number[]>([]);
  protected readonly preview = signal<ProjectBulkPreview | null>(null);
  protected readonly pending = signal<"experts" | "preview" | "apply" | null>(null);
  protected readonly error = signal("");
  protected readonly issues = computed(
    () => this.preview()?.items.filter(item => item.errors.length) ?? [],
  );

  ngOnInit(): void {
    this.check();
  }

  protected choose(id: number, checked: boolean): void {
    this.selected.update(ids => (checked ? [...ids, id] : ids.filter(value => value !== id)));
    this.preview.set(null);
    this.error.set("");
  }

  protected check(): void {
    if (this.pending()) return;
    this.preview.set(null);
    const request = this.request();
    if (request.action === "assign") {
      if (!this.experts()) {
        this.run("experts", this.api.experts(request), value => this.experts.set(value.experts));
        return;
      }
      if (!this.selected().length) return;
    }
    this.run("preview", this.api.preview(request, this.selected()), value =>
      this.preview.set(value),
    );
  }

  protected confirm(): void {
    const preview = this.preview();
    const token = preview?.previewToken;
    if (!preview?.canApply || !token || this.pending()) return;
    this.run("apply", this.api.apply(this.request(), this.selected(), token), value => {
      this.completed.emit(value);
    });
  }

  protected close(): void {
    if (this.pending() !== "apply") this.closed.emit();
  }

  private run<T>(
    step: "experts" | "preview" | "apply",
    operation: Observable<T>,
    receive: (result: T) => void,
  ): void {
    this.pending.set(step);
    this.error.set("");
    operation
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.pending.set(null)),
      )
      .subscribe({
        next: receive,
        error: (error: HttpErrorResponse) => {
          if (step === "apply") this.preview.set(null);
          this.error.set(
            projectBulkError(error, "Не удалось выполнить действие. Повторите проверку."),
          );
        },
      });
  }
}

export function projectBulkError(error: HttpErrorResponse, fallback: string): string {
  if (error.status === 401 || error.status === 403)
    return "У вас нет доступа к массовым действиям этой программы.";
  if (error.status === 404) return "Один или несколько проектов недоступны в этой программе.";
  if (typeof error.error?.detail === "string") return error.error.detail;
  if (Array.isArray(error.error) && typeof error.error[0] === "string") return error.error[0];
  return fallback;
}
