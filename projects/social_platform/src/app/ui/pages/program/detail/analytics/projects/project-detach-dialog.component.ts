/** @format */

import { HttpErrorResponse } from "@angular/common/http";
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  input,
  OnInit,
  output,
  signal,
} from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import {
  ProgramManagementProjectDetachService,
  ProgramProjectDetachPreview,
  ProgramProjectDetachTarget,
} from "@api/program/program-management-project-detach.service";
import { ModalComponent } from "@ui/primitives/modal/modal.component";
import { AlertDirective, ButtonDirective, DialogHeaderComponent } from "@uilib";
import { finalize } from "rxjs";

export interface ProjectDetachDialogRequest extends ProgramProjectDetachTarget {
  projectName: string;
}

@Component({
  selector: "app-project-detach-dialog",
  imports: [AlertDirective, ButtonDirective, DialogHeaderComponent, ModalComponent],
  templateUrl: "./project-detach-dialog.component.html",
  styleUrl: "./project-detach-dialog.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProjectDetachDialogComponent implements OnInit {
  readonly request = input.required<ProjectDetachDialogRequest>();
  readonly closed = output<void>();
  readonly detached = output<ProgramProjectDetachTarget>();

  private readonly api = inject(ProgramManagementProjectDetachService);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly preview = signal<ProgramProjectDetachPreview | null>(null);
  protected readonly pending = signal<"preview" | "apply" | null>(null);
  protected readonly error = signal("");

  ngOnInit(): void {
    this.check();
  }

  protected check(): void {
    if (this.pending()) return;
    this.preview.set(null);
    this.error.set("");
    this.pending.set("preview");
    this.api
      .preview(this.request())
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.pending.set(null)),
      )
      .subscribe({
        next: preview => this.preview.set(preview),
        error: (error: HttpErrorResponse) =>
          this.error.set(this.errorMessage(error, "Не удалось проверить последствия открепления.")),
      });
  }

  protected confirm(): void {
    const previewToken = this.preview()?.previewToken;
    if (this.pending() || !previewToken) return;
    const target = this.request();
    this.pending.set("apply");
    this.api
      .apply(target, previewToken)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.pending.set(null)),
      )
      .subscribe({
        next: () => {
          this.preview.set(null);
          this.detached.emit(target);
        },
        error: (error: HttpErrorResponse) => {
          this.preview.set(null);
          this.error.set(
            this.errorMessage(error, "Не удалось открепить проект. Проверьте последствия ещё раз."),
          );
        },
      });
  }

  protected close(): void {
    if (this.pending() !== "apply") this.closed.emit();
  }

  private errorMessage(error: HttpErrorResponse, fallback: string): string {
    if (error.status === 401 || error.status === 403) {
      return "У вас нет доступа к откреплению проекта от этой программы.";
    }
    if (error.status === 404) return "Связь проекта с этой программой не найдена.";
    if (error.status === 409) {
      return "Данные проекта в программе изменились. Проверьте последствия ещё раз.";
    }
    return fallback;
  }
}
