/** @format */

import { DatePipe } from "@angular/common";
import { HttpErrorResponse } from "@angular/common/http";
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  Injector,
  linkedSignal,
  signal,
  untracked,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute, RouterLink } from "@angular/router";
import { AppRoutes } from "@api/paths/app-routes";
import { ProgramManagementHeaderComponent } from "@ui/pages/program/management/management-header.component";
import { ProgramDetailMainUIInfoService } from "@api/program/facades/detail/ui/program-detail-main-ui-info.service";
import {
  ProgramManagementParticipantAnswers,
  ProgramManagementParticipantExport,
  ProgramManagementParticipantsPage,
  ProgramManagementParticipantsService,
  ProgramParticipantRemovalTarget,
} from "@api/program/program-management-participants.service";
import { AsyncState, failure, initial, loading, success } from "@domain/shared/async-state";
import { ButtonDirective, FieldDirective, PaginationComponent, StateComponent } from "@uilib";
import { saveAs } from "file-saver";
import {
  catchError,
  EMPTY,
  expand,
  finalize,
  map,
  Observable,
  Subject,
  switchMap,
  takeUntil,
  tap,
  timer,
} from "rxjs";

import { ParticipantRemovalDialogComponent } from "./participant-removal-dialog.component";

const EXPORT_POLL_INTERVAL_MS = 3000;

@Component({
  selector: "app-program-management-participants",
  imports: [
    ButtonDirective,
    DatePipe,
    FieldDirective,
    PaginationComponent,
    ParticipantRemovalDialogComponent,
    RouterLink,
    ProgramManagementHeaderComponent,
    StateComponent,
  ],
  templateUrl: "./participants.component.html",
  styleUrl: "./participants.component.scss",
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProgramManagementParticipantsComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly injector = inject(Injector);
  private readonly pageTitle = viewChild.required<ElementRef<HTMLElement>>("pageTitle");
  private readonly program = inject(ProgramDetailMainUIInfoService).program;
  private readonly participants = inject(ProgramManagementParticipantsService);
  private readonly routeProgramId = toSignal(
    this.route.parent!.paramMap.pipe(
      map(params => {
        const id = Number(params.get("programId"));
        return Number.isInteger(id) && id > 0 ? id : null;
      }),
    ),
    { initialValue: null },
  );
  protected readonly managerProgram = computed(() => {
    const program = this.program();
    return program?.isUserManager && program.id === this.routeProgramId() ? program : null;
  });
  protected readonly managerProgramId = computed(() => this.managerProgram()?.id ?? null);
  protected readonly certificatesPath = AppRoutes.program.analyticsCertificates;
  protected readonly accessError = computed(() => {
    const program = this.program();
    const id = this.routeProgramId();
    if (id === null || (program && !program.id)) return "Программа не найдена.";
    if (program?.id === id && !program.isUserManager) {
      return "Список участников доступен только организаторам программы.";
    }
    return null;
  });

  protected readonly pageSize = 25;
  protected readonly searchInput = linkedSignal({
    source: this.routeProgramId,
    computation: () => "",
  });
  protected readonly query = linkedSignal({
    source: this.routeProgramId,
    computation: () => ({ limit: this.pageSize, offset: 0, search: "" }),
  });
  private readonly pageScope = computed(() => ({
    programId: this.managerProgramId(),
    query: this.query(),
  }));
  protected readonly selectedRegistration = linkedSignal({
    source: this.pageScope,
    computation: (): number | null => null,
  });
  protected readonly selectedRemovalIds = linkedSignal({
    source: this.pageScope,
    computation: () => new Set<number>(),
  });
  protected readonly removalRequest = linkedSignal({
    source: this.pageScope,
    computation: (): ProgramParticipantRemovalTarget | null => null,
  });
  protected readonly removalMessage = linkedSignal({
    source: this.managerProgramId,
    computation: () => "",
  });
  private readonly pageRefresh = signal(0);
  private readonly answerRefresh = signal(0);
  protected readonly pageState = signal<AsyncState<ProgramManagementParticipantsPage>>(initial());
  protected readonly answerState =
    signal<AsyncState<ProgramManagementParticipantAnswers>>(initial());

  private exportProgramId: number | null = null;
  private exportSearchRevision = 0;
  private readonly exportProgramChanged = new Subject<void>();
  private readonly exportSearchChanged = new Subject<void>();
  private readonly requestingExport = signal(false);
  protected readonly downloadingExport = signal(false);
  protected readonly exportJob = signal<ProgramManagementParticipantExport | null>(null);
  protected readonly exportStatusError = signal<string | null>(null);
  protected readonly exportActionError = signal<string | null>(null);
  protected readonly exportBusy = computed(
    () =>
      this.requestingExport() || this.downloadingExport() || this.exportJob()?.status === "queued",
  );
  protected readonly exportMessage = computed(() => {
    if (this.requestingExport()) return "Проверяем состояние выгрузки…";
    if (this.downloadingExport()) return "Скачиваем Excel…";
    switch (this.exportJob()?.status) {
      case "queued":
        return "Готовим Excel с участниками…";
      case "ready":
        return "Готова последняя выгрузка участников.";
      case "failed":
        return "Не удалось подготовить Excel. Повторите выгрузку.";
      case "expired":
        return "Срок хранения Excel истёк. Повторите выгрузку.";
      default:
        return "";
    }
  });

  protected readonly range = computed(() => {
    const page = this.pageState();
    if (page.status !== "success" || !page.data.results.length) return "0";
    const { offset } = this.query();
    return `${offset + 1}–${offset + page.data.results.length} из ${page.data.count}`;
  });

  constructor() {
    effect(onCleanup => {
      const programId = this.managerProgramId();
      this.exportProgramId = programId;
      this.exportJob.set(null);
      this.exportActionError.set(null);
      this.exportStatusError.set(null);
      if (programId === null) return;

      onCleanup(() => this.exportProgramChanged.next());
      untracked(() => this.trackExport(programId, this.participants.latestExport(programId)));
    });

    effect(onCleanup => {
      const programId = this.managerProgramId();
      const query = this.query();
      this.pageRefresh();
      this.pageState.set(initial());
      if (programId === null) return;

      this.pageState.set(loading());
      const request = this.participants.list(programId, query).subscribe({
        next: page => {
          const lastOffset = Math.max(0, Math.ceil(page.count / query.limit) - 1) * query.limit;
          if (!page.results.length && query.offset > lastOffset) {
            this.query.set({ ...query, offset: lastOffset });
            return;
          }
          this.pageState.set(success(page));
        },
        error: error =>
          this.pageState.set(
            failure(this.requestError(error, "Не удалось загрузить список участников.")),
          ),
      });
      onCleanup(() => request.unsubscribe());
    });

    effect(onCleanup => {
      const programId = this.managerProgramId();
      const registrationId = this.selectedRegistration();
      this.answerRefresh();
      this.answerState.set(initial());
      if (programId === null || registrationId === null) return;

      this.answerState.set(loading());
      const request = this.participants.answers(programId, registrationId).subscribe({
        next: answers => this.answerState.set(success(answers)),
        error: error =>
          this.answerState.set(
            failure(this.requestError(error, "Не удалось загрузить ответы анкеты.")),
          ),
      });
      onCleanup(() => request.unsubscribe());
    });
  }

  protected search(event: Event): void {
    event.preventDefault();
    const search = this.searchInput().trim();
    this.searchInput.set(search);
    this.applySearch(search);
  }

  protected clearSearch(): void {
    this.searchInput.set("");
    if (this.query().search) this.applySearch("");
  }

  private applySearch(search: string): void {
    if (search !== this.query().search) {
      this.exportSearchRevision++;
      this.exportSearchChanged.next();
    }
    this.query.set({ limit: this.pageSize, offset: 0, search });
  }

  protected changePage(step: -1 | 1): void {
    this.query.update(query => ({
      ...query,
      offset: Math.max(0, query.offset + step * this.pageSize),
    }));
  }

  protected retryPage(): void {
    this.query.update(query => ({ ...query }));
  }

  protected toggleRemovalSelection(registrationId: number, checked: boolean): void {
    const page = this.pageState();
    if (this.removalRequest() || page.status !== "success") return;

    const selected = new Set(this.selectedRemovalIds());
    if (!checked) {
      selected.delete(registrationId);
    } else if (
      selected.size < this.pageSize &&
      page.data.results.some(row => row.id === registrationId)
    ) {
      selected.add(registrationId);
    }
    this.selectedRemovalIds.set(selected);
  }

  protected selectPageForRemoval(checked: boolean): void {
    const page = this.pageState();
    if (this.removalRequest() || page.status !== "success") return;

    this.selectedRemovalIds.set(
      new Set(checked ? page.data.results.slice(0, this.pageSize).map(row => row.id) : []),
    );
  }

  protected openRemoval(): void {
    const programId = this.managerProgramId();
    const page = this.pageState();
    const selection = this.selectedRemovalIds();
    if (programId === null || this.removalRequest() || page.status !== "success") return;

    const registrationIds = page.data.results
      .filter(row => selection.has(row.id))
      .map(row => row.id);
    if (!registrationIds.length || registrationIds.length > this.pageSize) return;

    this.removalMessage.set("");
    this.removalRequest.set({ programId, registrationIds });
  }

  protected registrationsRemoved(request: ProgramParticipantRemovalTarget, removed: number): void {
    if (request !== this.removalRequest() || request.programId !== this.managerProgramId()) return;

    this.removalRequest.set(null);
    this.selectedRemovalIds.set(new Set());
    const expandedId = this.selectedRegistration();
    if (expandedId !== null && request.registrationIds.includes(expandedId)) {
      this.selectedRegistration.set(null);
      this.answerState.set(initial());
    }
    this.removalMessage.set(`Удалено регистраций: ${removed}.`);

    const page = this.pageState();
    const query = this.query();
    const remaining = page.status === "success" ? page.data.count - removed : 0;
    const lastOffset = Math.max(0, Math.ceil(remaining / query.limit) - 1) * query.limit;
    if (query.offset > lastOffset) {
      this.query.set({ ...query, offset: lastOffset });
    } else {
      this.pageRefresh.update(value => value + 1);
    }
    afterNextRender(
      () => {
        if (this.managerProgramId() === request.programId) this.pageTitle().nativeElement.focus();
      },
      { injector: this.injector },
    );
  }

  protected toggleAnswers(registrationId: number): void {
    this.selectedRegistration.update(selected =>
      selected === registrationId ? null : registrationId,
    );
  }

  protected retryAnswers(): void {
    this.answerRefresh.update(value => value + 1);
  }

  protected createExport(): void {
    const programId = this.managerProgramId();
    if (programId === null || programId !== this.exportProgramId || this.exportBusy()) return;

    this.exportActionError.set(null);
    const searchRevision = this.exportSearchRevision;
    let requestedJobId: string | undefined;
    const request = this.participants.createExport(programId, this.query().search).pipe(
      tap(job => {
        requestedJobId = job.id;
      }),
      catchError((error: unknown) => {
        if (error instanceof HttpErrorResponse && error.status === 409) {
          this.exportActionError.set("Уже выполняется другая выгрузка. Дождитесь её завершения.");
          return this.participants.latestExport(programId);
        }
        this.exportActionError.set(
          this.requestError(error, "Не удалось запустить выгрузку. Повторите попытку."),
        );
        return EMPTY;
      }),
    );
    this.trackExport(programId, request, job => {
      if (!requestedJobId && job && job.status !== "queued") this.exportActionError.set(null);
      if (
        job?.status === "ready" &&
        job.id === requestedJobId &&
        searchRevision === this.exportSearchRevision
      ) {
        this.downloadExport(true);
      }
    });
  }

  protected refreshExport(): void {
    const programId = this.managerProgramId();
    if (
      programId === null ||
      programId !== this.exportProgramId ||
      this.requestingExport() ||
      !this.exportStatusError()
    )
      return;

    this.exportActionError.set(null);
    this.trackExport(programId, this.participants.latestExport(programId));
  }

  private trackExport(
    programId: number,
    start: Observable<ProgramManagementParticipantExport | null>,
    onJob?: (job: ProgramManagementParticipantExport | null) => void,
  ): void {
    this.requestingExport.set(true);
    this.exportStatusError.set(null);
    start
      .pipe(
        expand(job =>
          job?.status === "queued"
            ? timer(EXPORT_POLL_INTERVAL_MS).pipe(
                switchMap(() => this.participants.exportStatus(programId, job.id)),
              )
            : EMPTY,
        ),
        takeUntil(this.exportProgramChanged),
        finalize(() => this.requestingExport.set(false)),
      )
      .subscribe({
        next: job => {
          if (programId !== this.managerProgramId()) return;
          this.requestingExport.set(false);
          this.exportJob.set(job);
          onJob?.(job);
        },
        error: error =>
          this.exportStatusError.set(
            this.requestError(error, "Не удалось обновить статус выгрузки."),
          ),
      });
  }

  protected downloadExport(automatic = false): void {
    const programId = this.managerProgramId();
    const job = this.exportJob();
    if (
      programId === null ||
      programId !== this.exportProgramId ||
      job?.status !== "ready" ||
      this.exportBusy()
    )
      return;

    this.exportActionError.set(null);
    this.downloadingExport.set(true);
    const request = this.participants.downloadExport(programId, job.id);
    (automatic ? request.pipe(takeUntil(this.exportSearchChanged)) : request)
      .pipe(
        takeUntil(this.exportProgramChanged),
        finalize(() => this.downloadingExport.set(false)),
      )
      .subscribe({
        next: file => {
          if (programId === this.managerProgramId()) {
            saveAs(file, `program-${programId}-participants.xlsx`);
          }
        },
        error: error => {
          if (programId !== this.managerProgramId()) return;
          const status = error instanceof HttpErrorResponse ? error.status : 0;
          if (status === 410) {
            this.exportJob.set({ ...job, status: "expired" });
            return;
          }
          if (status === 404 || status === 409) {
            this.exportJob.set(null);
            this.trackExport(programId, this.participants.latestExport(programId), latest => {
              if (!latest) this.exportActionError.set("Excel недоступен. Повторите выгрузку.");
            });
            return;
          }
          this.exportActionError.set(
            this.requestError(error, "Не удалось скачать Excel. Повторите попытку."),
          );
        },
      });
  }

  private requestError(error: unknown, fallback: string): string {
    const status = error instanceof HttpErrorResponse ? error.status : 0;
    if (status === 401) return "Войдите снова, чтобы продолжить.";
    if (status === 403) return "Доступ есть только у организаторов программы.";
    return fallback;
  }
}
