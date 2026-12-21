/** @format */
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from "@angular/core";
import { HttpErrorResponse, HttpParams } from "@angular/common/http";
import { FormControl, ReactiveFormsModule, Validators } from "@angular/forms";
import { Router } from "@angular/router";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import {
  catchError,
  EMPTY,
  exhaustMap,
  finalize,
  firstValueFrom,
  startWith,
  Subject,
  tap,
} from "rxjs";
import { ApplyProjectToProgramUseCase } from "@api/program/use-cases/apply-project-to-program.use-case";
import { AssignProjectProgramUseCase } from "@api/program/use-cases/assign-project-program";
import { AppRoutes } from "@api/paths/app-routes";
import { ProjectRepositoryPort } from "@domain/project/ports/project.repository.port";
import {
  AlertDirective,
  ButtonDirective,
  ChoiceDirective,
  DialogBodyDirective,
  DialogFooterDirective,
  DialogHeaderComponent,
  FieldDirective,
} from "@uilib";
import { ModalComponent } from "@ui/primitives/modal/modal.component";
import { evaluationError } from "@utils/evaluation-workspace";

@Component({
  selector: "app-project-entry",
  imports: [
    AlertDirective,
    ButtonDirective,
    ChoiceDirective,
    DialogBodyDirective,
    DialogFooterDirective,
    DialogHeaderComponent,
    FieldDirective,
    ModalComponent,
    ReactiveFormsModule,
  ],
  templateUrl: "./project-entry.component.html",
  styleUrl: "./project-entry.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProjectEntryComponent {
  readonly programId = input.required<number>();
  readonly close = output<void>();
  private readonly projects = inject(ProjectRepositoryPort);
  private readonly assign = inject(AssignProjectProgramUseCase);
  private readonly apply = inject(ApplyProjectToProgramUseCase);
  private readonly router = inject(Router);
  private readonly destroy = inject(DestroyRef);
  private readonly pageRequests = new Subject<number>();
  private readonly filters = new HttpParams().set("application_sources", true).set("limit", 100);
  readonly paths = AppRoutes;
  readonly name = new FormControl("", {
    nonNullable: true,
    validators: [Validators.required, Validators.pattern(/\S/), Validators.maxLength(256)],
  });
  readonly choices = signal<{ id: number; name: string }[]>([]);
  readonly selection = signal<number | null>(null);
  readonly selectedChoice = computed(() => this.choices().find(row => row.id === this.selection()));
  readonly creating = signal(false);
  readonly loading = signal(false);
  readonly nextOffset = signal<number | null>(null);
  readonly pageError = signal<string | null>(null);
  readonly pending = signal(false);
  readonly error = signal<string | null>(null);
  readonly heading = computed(() => (this.creating() ? "Создать проект" : "Выберите проект"));

  constructor() {
    effect(onCleanup => {
      this.programId();
      this.choices.set([]);
      this.selection.set(null);
      this.nextOffset.set(null);
      const subscription = this.pageRequests
        .pipe(
          startWith(0),
          exhaustMap(offset => {
            this.loading.set(true);
            this.pageError.set(null);
            return this.projects.getMy(this.filters.set("offset", offset)).pipe(
              tap(page => {
                this.choices.update(rows => {
                  const byId = new Map(rows.map(row => [row.id, row]));
                  for (const { id, name } of page.results) byId.set(id, { id, name });
                  return Array.from(byId.values());
                });
                const next = offset + page.results.length;
                this.nextOffset.set(page.next && next > offset && next < page.count ? next : null);
              }),
              catchError(() => {
                this.nextOffset.set(offset);
                this.pageError.set(
                  offset === 0
                    ? "Не удалось загрузить список проектов."
                    : "Не удалось загрузить следующие проекты.",
                );
                return EMPTY;
              }),
              finalize(() => this.loading.set(false)),
            );
          }),
        )
        .subscribe();
      onCleanup(() => subscription.unsubscribe());
    });
  }

  loadMore(): void {
    const offset = this.nextOffset();
    if (offset !== null && !this.loading() && !this.creating() && !this.pending()) {
      this.pageRequests.next(offset);
    }
  }

  async submit(): Promise<void> {
    if (this.pending()) return;
    const creating = this.creating();
    const choice = this.selectedChoice();
    if (!creating && !choice) return;
    if (creating && this.name.invalid) {
      this.name.markAsTouched();
      return;
    }
    const programId = this.programId();
    this.pending.set(true);
    this.error.set(null);
    try {
      const result =
        choice && !creating
          ? await firstValueFrom(
              this.assign.execute(choice.id, programId).pipe(takeUntilDestroyed(this.destroy)),
            )
          : await firstValueFrom(
              this.apply
                .execute(programId, {
                  project: { name: this.name.value.trim() },
                  programFieldValues: [],
                })
                .pipe(takeUntilDestroyed(this.destroy)),
            );
      if (!result.ok) {
        const cause = result.error.cause;
        const previous = cause instanceof HttpErrorResponse ? cause.error : null;
        const projectId = previous?.project_id ?? previous?.projectId;
        const linkId = previous?.program_link_id ?? previous?.programLinkId;
        if (Number.isSafeInteger(projectId) && Number.isSafeInteger(linkId)) {
          await this.openCopy(projectId, linkId, !previous.submitted);
          return;
        }
        this.error.set(evaluationError(cause ?? result.error));
        return;
      }
      const copy = result.value;
      await this.openCopy(
        "newProjectId" in copy ? copy.newProjectId : copy.projectId,
        copy.programLinkId,
        "canEdit" in copy ? copy.canEdit : undefined,
      );
    } catch {
      if (!this.destroy.destroyed) this.error.set("Не удалось открыть проект. Повторите попытку.");
    } finally {
      if (!this.destroy.destroyed) this.pending.set(false);
    }
  }

  private async openCopy(id: number, link: number, canEdit = true): Promise<void> {
    const route = canEdit ? this.paths.projects.edit(id) : this.paths.projects.detail(id);
    const navigated = await this.router.navigate([route], {
      queryParams: canEdit
        ? { editingStep: "additional", fromProgram: true, programLinkId: link }
        : { programLinkId: link },
    });
    if (!navigated) throw new Error("Project navigation failed");
    if (!this.destroy.destroyed) this.close.emit();
  }
}
