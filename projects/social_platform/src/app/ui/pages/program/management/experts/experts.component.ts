/** @format */
import { HttpErrorResponse } from "@angular/common/http";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { FormControl, ReactiveFormsModule, Validators } from "@angular/forms";
import { Observable, finalize } from "rxjs";
import { EvaluationUseCase } from "@api/program/use-cases/evaluation.use-case";
import {
  ExpertRow,
  ExpertWorkspace,
  ProjectExpertsWrite,
} from "@domain/program/evaluation-workspace.model";
import { evaluationError } from "@utils/evaluation-workspace";
import { AlertDirective, ButtonDirective, ChoiceDirective, FieldDirective } from "@uilib";

@Component({
  selector: "app-management-experts",
  imports: [ReactiveFormsModule, AlertDirective, ButtonDirective, ChoiceDirective, FieldDirective],
  templateUrl: "./experts.component.html",
  styleUrl: "./experts.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ManagementExpertsComponent {
  readonly programId = input.required<number>();
  readonly busyChange = output<boolean>();
  private readonly api = inject(EvaluationUseCase);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly workspace = signal<ExpertWorkspace | null>(null);
  protected readonly loading = signal(false);
  protected readonly busy = signal(false);
  protected readonly stale = signal(false);
  protected readonly error = signal("");
  protected readonly success = signal("");
  protected readonly email = new FormControl("", {
    nonNullable: true,
    validators: [Validators.required, Validators.email],
  });
  protected readonly selectedProjectId = signal<number | null>(null);
  protected readonly expertIds = signal<ReadonlySet<number>>(new Set());
  protected readonly selectedProject = computed(() =>
    this.workspace()?.projects?.find(p => p.id === this.selectedProjectId()),
  );
  protected readonly eligibleExperts = computed(
    () =>
      this.workspace()?.experts.filter(
        (e): e is ExpertRow & { id: number } => e.status === "joined" && typeof e.id === "number",
      ) ?? [],
  );
  protected readonly addIds = computed(() => {
    const current = new Set(this.selectedProject()?.experts.map(e => e.expertId));
    return [...this.expertIds()].filter(id => !current.has(id));
  });
  protected readonly historicalExperts = computed(() => {
    const roster = new Set(this.eligibleExperts().map(e => e.id));
    return this.selectedProject()?.experts.filter(e => !roster.has(e.expertId)) ?? [];
  });
  protected readonly changed = computed(
    () =>
      this.addIds().length > 0 ||
      (this.selectedProject()?.experts.some(e => !this.expertIds().has(e.expertId)) ?? false),
  );
  protected readonly statusLabels: Record<ExpertRow["status"], string> = {
    joined: "Подключён",
    pending: "Ожидает принятия",
    expired: "Срок приглашения истёк",
    revoked: "Приглашение отозвано",
  };
  private sequence = 0;

  constructor() {
    effect(() => {
      const id = this.programId();
      untracked(() => this.reload(id));
    });
    effect(() => this.busyChange.emit(this.busy()));
  }

  protected reload(id = this.programId()): void {
    const sequence = ++this.sequence;
    this.error.set("");
    this.loading.set(true);
    this.api
      .workspace(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: data => {
          if (sequence !== this.sequence) return;
          this.workspace.set(data);
          this.stale.set(false);
          this.selectProject(this.selectedProjectId());
          this.loading.set(false);
        },
        error: error => {
          if (sequence !== this.sequence) return;
          this.workspace.set(null);
          this.error.set(evaluationError(error));
          this.loading.set(false);
        },
      });
  }

  protected selectProject(id: number | null): void {
    this.selectedProjectId.set(id);
    const project = this.selectedProject();
    this.expertIds.set(new Set(project?.experts.map(e => e.expertId) ?? []));
  }

  protected isAssigned(expertId: number): boolean {
    return this.selectedProject()?.experts.some(e => e.expertId === expertId) ?? false;
  }

  protected isProtected(expertId: number): boolean {
    return (
      this.selectedProject()?.experts.some(e => e.expertId === expertId && e.protected) ?? false
    );
  }

  protected toggleExpert(id: number): void {
    if (this.busy() || this.isProtected(id)) return;
    this.expertIds.update(ids => {
      const next = new Set(ids);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  protected invite(): void {
    if (this.busy()) return;
    this.email.setValue(this.email.value.trim());
    this.email.markAsTouched();
    if (this.email.invalid) return;
    this.mutate(this.api.invite(this.programId(), this.email.value), "Приглашение создано.", () => {
      this.email.reset();
      this.reload();
    });
  }

  protected invitationAction(invitationId: number, action: "revoke" | "resend"): void {
    if (this.busy()) return;
    if (action === "revoke" && !window.confirm("Отозвать приглашение эксперта?")) return;
    const message =
      action === "revoke" ? "Приглашение отозвано." : "Приглашение отправлено повторно.";
    this.mutate(this.api.invitationAction(this.programId(), invitationId, action), message, () =>
      this.reload(),
    );
  }

  protected save(mode: ProjectExpertsWrite["mode"]): void {
    const project = this.selectedProject();
    const workspace = this.workspace();
    if (!project || !workspace || this.busy() || this.loading() || this.stale()) return;
    const expertIds = mode === "add" ? this.addIds() : [...this.expertIds()];
    if (mode === "replace" && !this.changed()) return;
    if (mode === "add" && !expertIds.length) return;
    if (mode === "replace" && !window.confirm("Заменить назначения выбранного проекта?")) return;
    this.mutate(
      this.api.saveProjectExperts(this.programId(), {
        revision: workspace.revision,
        projectIds: [project.id],
        expertIds,
        mode,
      }),
      "Назначения сохранены.",
      updated => {
        this.workspace.set(updated);
        this.selectProject(project.id);
      },
    );
  }

  private mutate<T>(request: Observable<T>, message: string, apply: (response: T) => void): void {
    const id = this.programId();
    this.busy.set(true);
    this.error.set("");
    this.success.set("");
    request
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.busy.set(false)),
      )
      .subscribe({
        next: response => {
          if (id !== this.programId()) return;
          this.success.set(message);
          apply(response);
        },
        error: error => {
          if (id !== this.programId()) return;
          if (error instanceof HttpErrorResponse && error.status === 409) this.stale.set(true);
          this.error.set(evaluationError(error));
        },
      });
  }
}
