/** @format */

import { HttpErrorResponse } from "@angular/common/http";
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  input,
  OnInit,
  output,
  signal,
  viewChild,
} from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import {
  ProgramManagementParticipantsService,
  ProgramParticipantRemovalPreview,
  ProgramParticipantRemovalTarget,
} from "@api/program/program-management-participants.service";
import { ModalComponent } from "@ui/primitives/modal/modal.component";
import { AlertDirective, ButtonDirective, DialogHeaderComponent } from "@uilib";
import { finalize } from "rxjs";

@Component({
  selector: "app-participant-removal-dialog",
  imports: [AlertDirective, ButtonDirective, DialogHeaderComponent, ModalComponent],
  templateUrl: "./participant-removal-dialog.component.html",
  styleUrl: "./participant-removal-dialog.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ParticipantRemovalDialogComponent implements OnInit {
  readonly request = input.required<ProgramParticipantRemovalTarget>();
  readonly closed = output<void>();
  readonly removed = output<number>();

  private readonly api = inject(ProgramManagementParticipantsService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly description = viewChild<ElementRef<HTMLElement>>("description");
  protected readonly preview = signal<ProgramParticipantRemovalPreview | null>(null);
  protected readonly pending = signal<"preview" | "apply" | null>(null);
  protected readonly error = signal("");

  ngOnInit(): void {
    this.check();
  }

  protected check(): void {
    if (this.pending()) return;

    this.description()?.nativeElement.focus();
    this.preview.set(null);
    this.error.set("");
    this.pending.set("preview");
    this.api
      .previewRemoval(this.request())
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.pending.set(null)),
      )
      .subscribe({
        next: preview => this.preview.set(preview),
        error: (error: unknown) =>
          this.error.set(this.errorMessage(error, "Не удалось проверить последствия удаления.")),
      });
  }

  protected confirm(): void {
    const previewToken = this.preview()?.previewToken;
    if (this.pending() || !previewToken) return;

    this.description()?.nativeElement.focus();
    this.pending.set("apply");
    this.api
      .applyRemoval(this.request(), previewToken)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.pending.set(null)),
      )
      .subscribe({
        next: result => {
          this.preview.set(null);
          this.removed.emit(result.removed);
        },
        error: (error: unknown) => {
          this.preview.set(null);
          this.error.set(
            this.errorMessage(
              error,
              "Не удалось удалить регистрации. Проверьте последствия ещё раз.",
            ),
          );
        },
      });
  }

  protected close(): void {
    if (this.pending() !== "apply") this.closed.emit();
  }

  private errorMessage(error: unknown, fallback: string): string {
    if (!(error instanceof HttpErrorResponse)) return fallback;
    if (error.status === 401) return "Войдите снова, чтобы продолжить.";
    if (error.status === 403) return "Удалять регистрации могут только организаторы программы.";
    if (error.status === 404) return "Выбранные регистрации не найдены в этой программе.";
    if (error.status === 409) {
      const detail: unknown = error.error?.detail;
      return typeof detail === "string" && detail.trim()
        ? detail
        : "Данные программы изменились. Проверьте последствия ещё раз.";
    }
    return fallback;
  }
}
