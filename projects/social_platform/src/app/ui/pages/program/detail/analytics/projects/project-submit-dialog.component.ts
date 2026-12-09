/** @format */

import { DatePipe } from "@angular/common";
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
import {
  ProgramManagementProjectSubmitService,
  ProgramProjectSubmitPreview,
  ProgramProjectSubmitTarget,
} from "@api/program/program-management-project-submit.service";
import { ModalComponent } from "@ui/primitives/modal/modal.component";
import { AlertDirective, ButtonDirective, DialogHeaderComponent } from "@uilib";
import { finalize } from "rxjs";

export interface ProjectSubmitDialogRequest extends ProgramProjectSubmitTarget {
  projectName: string;
}

@Component({
  selector: "app-project-submit-dialog",
  imports: [AlertDirective, ButtonDirective, DatePipe, DialogHeaderComponent, ModalComponent],
  templateUrl: "./project-submit-dialog.component.html",
  styleUrl: "./project-submit-dialog.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProjectSubmitDialogComponent implements OnInit {
  readonly request = input.required<ProjectSubmitDialogRequest>();
  readonly closed = output<void>();
  readonly submitted = output<{ target: ProgramProjectSubmitTarget; alreadySubmitted: boolean }>();

  private readonly api = inject(ProgramManagementProjectSubmitService);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly preview = signal<ProgramProjectSubmitPreview | null>(null);
  protected readonly pending = signal<"preview" | "apply" | null>(null);
  protected readonly error = signal("");
  protected readonly token = computed(() => {
    const preview = this.preview();
    return preview?.canSubmit && !preview.submitted ? preview.previewToken : null;
  });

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
          this.error.set(this.errorMessage(error, "Не удалось проверить готовность проекта.")),
      });
  }

  protected confirm(): void {
    const token = this.token();
    if (this.pending() || !token) return;
    const target = this.request();
    this.pending.set("apply");
    this.api
      .apply(target, token)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.pending.set(null)),
      )
      .subscribe({
        next: result => this.submitted.emit({ target, alreadySubmitted: result.alreadySubmitted }),
        error: (error: HttpErrorResponse) => {
          this.preview.set(null);
          this.error.set(
            this.errorMessage(error, "Не удалось сдать проект. Проверьте его готовность ещё раз."),
          );
        },
      });
  }

  protected close(): void {
    if (this.pending() === "apply") return;
    if (this.preview()?.submitted) {
      this.submitted.emit({ target: this.request(), alreadySubmitted: true });
    } else {
      this.closed.emit();
    }
  }

  private errorMessage(error: HttpErrorResponse, fallback: string): string {
    if (error.status === 401 || error.status === 403) {
      return "У вас нет доступа к ручной сдаче проекта в этой программе.";
    }
    if (error.status === 404) return "Ручная сдача для этого проекта недоступна.";
    if (error.status === 409) {
      return "Данные проекта изменились. Проверьте готовность проекта ещё раз перед сдачей.";
    }
    return fallback;
  }
}
