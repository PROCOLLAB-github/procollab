/** @format */
import { DOCUMENT } from "@angular/common";
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  Injector,
  signal,
} from "@angular/core";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import {
  BehaviorSubject,
  catchError,
  combineLatest,
  defer,
  EMPTY,
  finalize,
  switchMap,
} from "rxjs";
import { AlertDirective, ButtonDirective, DialogHeaderComponent, FieldDirective } from "@uilib";
import { ModalComponent } from "@ui/primitives/modal/modal.component";
import { SnackbarService } from "@domain/shared/snackbar.service";
import { ProgramLaunchUseCase } from "@api/program/use-cases/program-launch.use-case";
import { ProgramLaunch } from "@domain/program/program-launch.model";
import { AppRoutes } from "@api/paths/app-routes";
import {
  isProjectApplicationMode,
  unsupportedProjectApplicationMode,
} from "@domain/program/project-application-mode";
import { ProgramManagementHeaderComponent } from "../management/management-header.component";
import { evaluationError } from "@utils/evaluation-workspace";

@Component({
  selector: "app-program-launch",
  imports: [
    ProgramManagementHeaderComponent,
    RouterLink,
    AlertDirective,
    ButtonDirective,
    FieldDirective,
    DialogHeaderComponent,
    ModalComponent,
  ],
  templateUrl: "./launch.component.html",
  styleUrl: "./launch.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProgramLaunchComponent {
  private readonly api = inject(ProgramLaunchUseCase);
  private readonly snackbar = inject(SnackbarService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  private readonly destroy = inject(DestroyRef);
  private readonly refresh = new BehaviorSubject(0);
  private contextId = 0;
  private recoveringPublication = false;
  private trigger: HTMLElement | null = null;
  private focusChecklist =
    this.router.getCurrentNavigation()?.extras.state?.["focusLaunchChecklist"] === true;
  readonly paths = AppRoutes;
  readonly state = signal<ProgramLaunch | null>(null);
  readonly loading = signal(false);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly publishError = signal<string | null>(null);
  readonly confirmOpen = signal(false);
  readyCount(): number {
    return this.state()?.checks.filter(check => check.ready).length ?? 0;
  }
  constructor() {
    combineLatest([this.route.paramMap, this.refresh])
      .pipe(
        switchMap(([params]) =>
          defer(() => {
            const id = Number(params.get("programId"));
            if (this.contextId !== id) {
              this.contextId = id;
              this.recoveringPublication = false;
              this.publishError.set(null);
            }
            this.state.set(null);
            this.loading.set(true);
            this.error.set(null);
            this.confirmOpen.set(false);
            return this.api.readiness(this.contextId, this.recoveringPublication).pipe(
              catchError(e => {
                this.error.set(evaluationError(e));
                return EMPTY;
              }),
              finalize(() => this.loading.set(false)),
            );
          }),
        ),
        takeUntilDestroyed(this.destroy),
      )
      .subscribe(state => {
        if (!isProjectApplicationMode(state.program.solutionStorageMode)) {
          this.error.set(unsupportedProjectApplicationMode);
          return;
        }
        this.state.set(state);
        if (state.program.draft && this.focusChecklist) {
          this.focusChecklist = false;
          afterNextRender(() => this.document.getElementById("program-launch-checklist")?.focus(), {
            injector: this.injector,
          });
        }
        this.recoveringPublication = false;
        if (!state.program.draft) this.publishError.set(null);
      });
    if (this.route.snapshot.queryParamMap.has("previewError"))
      this.publishError.set(
        "Предпросмотр недоступен. Проверьте доступ к программе и обновите данные.",
      );
  }
  reload() {
    if (!this.busy()) this.refresh.next(this.refresh.value + 1);
  }
  confirm(event: Event) {
    const state = this.state();
    if (!state?.program.draft || !state.canPublish || this.busy()) return;
    this.trigger = event.currentTarget as HTMLElement;
    this.publishError.set(null);
    this.confirmOpen.set(true);
  }
  closeConfirm() {
    if (this.busy()) return;
    this.confirmOpen.set(false);
    this.trigger?.focus();
  }
  applyPublication() {
    const state = this.state();
    if (!state?.program.draft || !state.canPublish || this.busy()) return;
    const id = state.program.id;
    this.busy.set(true);
    this.publishError.set(null);
    this.api
      .publish(id, state.revision)
      .pipe(
        finalize(() => this.busy.set(false)),
        takeUntilDestroyed(this.destroy),
      )
      .subscribe({
        next: value => {
          if (this.contextId !== id) return;
          this.state.set(value);
          this.confirmOpen.set(false);
        },
        error: e => {
          if (this.contextId !== id) return;
          this.publishError.set(evaluationError(e));
          this.confirmOpen.set(false);
          // A fresh checklist can recover a successful update after a lost response.
          this.recoveringPublication = true;
          this.refresh.next(this.refresh.value + 1);
        },
      });
  }
  async copy(link: string | null) {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      this.snackbar.success("Ссылка скопирована.");
    } catch {
      this.snackbar.error("Не удалось скопировать. Выделите ссылку и скопируйте вручную.");
    }
  }
  canDeactivate(): boolean {
    return !this.busy();
  }
}
