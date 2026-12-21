/** @format */

import { DatePipe } from "@angular/common";
import { BulkPanelPositionDirective } from "../bulk-panel-position.directive";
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
import { takeUntilDestroyed, toSignal } from "@angular/core/rxjs-interop";
import { CdkMenuModule } from "@angular/cdk/menu";
import { FormBuilder, ReactiveFormsModule } from "@angular/forms";
import { ActivatedRoute, RouterLink } from "@angular/router";
import { AppRoutes } from "@api/paths/app-routes";
import { programManagementStatus } from "@utils/program-deadlines";
import { ProgramManagementHeaderComponent } from "@ui/pages/program/management/management-header.component";
import { ProgramDetailMainUIInfoService } from "@api/program/facades/detail/ui/program-detail-main-ui-info.service";
import {
  ParticipantActivity,
  ParticipantListFilters,
  ParticipantListQuery,
  ParticipantOrder,
  ProgramManagementParticipant,
  ProgramManagementParticipantAnswers,
  ProgramManagementParticipantExport,
  ProgramManagementParticipantsPage,
  ProgramManagementParticipantsService,
  ProgramParticipantRemovalTarget,
} from "@api/program/program-management-participants.service";
import { AsyncState, failure, initial, loading, success } from "@domain/shared/async-state";
import {
  AlertDirective,
  ButtonDirective,
  ChoiceDirective,
  DialogHeaderComponent,
  FieldDirective,
  IconComponent,
  PaginationComponent,
  StateComponent,
  TableDirective,
} from "@uilib";
import { ModalComponent } from "@ui/primitives/modal/modal.component";
import { RowAction, RowActionsComponent } from "@ui/primitives/row-actions/row-actions.component";
import { saveAs } from "file-saver";
import {
  catchError,
  debounceTime,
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

import { SolutionRegistrationRemovalComponent } from "@ui/pages/program/management/solution-applications/solution-registration-removal.component";
import { ParticipantRemovalDialogComponent } from "./participant-removal-dialog.component";

type ParticipantSelection =
  | { mode: "selected"; ids: ReadonlySet<number> }
  | { mode: "filtered"; excludedIds: ReadonlySet<number> };

const EXPORT_POLL_INTERVAL_MS = 3000;
const LEGACY_REMOVAL_LIMIT = 500;
const SOLUTION_REMOVAL_LIMIT = 10_000;
const DEFAULT_ORDER = "activity_desc";
const ACTIVITY_ORDER = [
  { value: "activity_desc", label: "Сначала активные", icon: "sort-activity-desc" },
  { value: "activity_asc", label: "Сначала неактивные", icon: "sort-activity-asc" },
] as const;

@Component({
  selector: "app-program-management-participants",
  imports: [
    AlertDirective,
    BulkPanelPositionDirective,
    ButtonDirective,
    CdkMenuModule,
    ChoiceDirective,
    DatePipe,
    DialogHeaderComponent,
    FieldDirective,
    IconComponent,
    ModalComponent,
    PaginationComponent,
    ParticipantRemovalDialogComponent,
    SolutionRegistrationRemovalComponent,
    ProgramManagementHeaderComponent,
    ReactiveFormsModule,
    RouterLink,
    RowActionsComponent,
    StateComponent,
    TableDirective,
  ],
  templateUrl: "./participants.component.html",
  styleUrl: "./participants.component.scss",
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProgramManagementParticipantsComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly injector = inject(Injector);
  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly pageTitle = viewChild.required<ElementRef<HTMLElement>>("pageTitle");
  private readonly bulkRemovalButton =
    viewChild<ElementRef<HTMLButtonElement>>("bulkRemovalButton");
  private readonly program = inject(ProgramDetailMainUIInfoService).program;
  private readonly participants = inject(ProgramManagementParticipantsService);
  private readonly routeProgramId = toSignal(
    this.route.paramMap.pipe(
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
  protected readonly paths = AppRoutes;
  protected readonly registrationStatus = programManagementStatus;
  protected readonly accessError = computed(() => {
    const program = this.program();
    const id = this.routeProgramId();
    if (id === null || (program && !program.id)) return "Программа не найдена.";
    if (program?.id === id && !program.isUserManager) {
      return "Список участников доступен только организаторам программы.";
    }
    return null;
  });

  protected readonly pageSize = 20;
  protected readonly searchInput = linkedSignal({
    source: this.routeProgramId,
    computation: () => "",
  });
  protected readonly query = linkedSignal({
    source: this.routeProgramId,
    computation: (): ParticipantListQuery => ({
      limit: this.pageSize,
      offset: 0,
      search: "",
      order: DEFAULT_ORDER,
    }),
  });
  private readonly searchChanges = new Subject<string>();
  protected readonly totalCount = linkedSignal({
    source: this.routeProgramId,
    computation: () => 0,
  });
  protected readonly regionOptions = linkedSignal({
    source: this.routeProgramId,
    computation: (): string[] => [],
  });
  protected readonly filterOpen = linkedSignal({
    source: this.routeProgramId,
    computation: () => false,
  });
  protected readonly filters = this.fb.group({
    region: "all",
    activity: this.fb.control<ParticipantActivity>("all"),
    from: "",
    to: "",
  });
  protected readonly filterError = signal<string | null>(null);
  protected readonly filterCount = computed(
    () => Number(!!this.query().regionScope) + Number(!!this.query().activity),
  );
  protected readonly hasFilters = computed(() => this.filterCount() > 0 || !!this.query().search);
  protected readonly orderOptions = ACTIVITY_ORDER;
  protected readonly orderLabel = computed(
    () => ACTIVITY_ORDER[this.query().order === "activity_desc" ? 0 : 1].label,
  );
  private readonly pageScope = computed(() => ({
    programId: this.managerProgramId(),
    query: this.query(),
  }));
  protected readonly selectedRegistration = linkedSignal({
    source: this.pageScope,
    computation: (): number | null => null,
  });
  private readonly selectionFilters = computed(() => this.scope(), {
    equal: (previous, current) => JSON.stringify(previous) === JSON.stringify(current),
  });
  private readonly selectionScope = computed(() => ({
    programId: this.managerProgramId(),
    filters: this.selectionFilters(),
  }));
  private readonly selection = linkedSignal({
    source: this.selectionScope,
    computation: (): ParticipantSelection => ({ mode: "selected", ids: new Set() }),
  });
  protected readonly removalRequest = linkedSignal({
    source: this.pageScope,
    computation: (): ProgramParticipantRemovalTarget | null => null,
  });
  protected readonly removalSelectionRequest = linkedSignal({
    source: this.pageScope,
    computation: (): {
      programId: number;
      count: number;
      pageIds: number[];
      excludedIds: ReadonlySet<number>;
    } | null => null,
  });
  protected readonly removalSelectionError = linkedSignal({
    source: this.pageScope,
    computation: () => "",
  });
  protected readonly removalBusy = computed(
    () => !!this.removalRequest() || !!this.removalSelectionRequest(),
  );
  private readonly restoringBulkRemovalFocus = linkedSignal({
    source: this.pageScope,
    computation: () => false,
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
  protected readonly selectedCount = computed(() => {
    const selection = this.selection();
    if (selection.mode === "selected") return selection.ids.size;
    const page = this.pageState();
    return page.status === "success"
      ? Math.max(0, page.data.count - selection.excludedIds.size)
      : 0;
  });
  protected readonly allMatchingSelected = computed(() => {
    const page = this.pageState();
    return (
      page.status === "success" && page.data.count > 0 && this.selectedCount() === page.data.count
    );
  });
  protected readonly selectedPageIds = computed(() => {
    const page = this.pageState();
    return page.status === "success"
      ? page.data.results.filter(row => this.isSelected(row.id)).map(row => row.id)
      : [];
  });
  protected readonly removalLimit = computed(() =>
    this.managerProgram()?.solutionStorageMode === "solution"
      ? SOLUTION_REMOVAL_LIMIT
      : LEGACY_REMOVAL_LIMIT,
  );
  protected readonly canRemoveSelection = computed(
    () =>
      this.pageState().status === "success" &&
      this.selectedCount() > 0 &&
      this.selectedCount() <= this.removalLimit() &&
      !this.removalBusy(),
  );

  private exportProgramId: number | null = null;
  private exportSearchRevision = 0;
  private readonly exportProgramChanged = new Subject<void>();
  private readonly exportSearchChanged = new Subject<void>();
  private readonly requestingExport = signal(false);
  protected readonly downloadingExport = signal(false);
  protected readonly canExport = computed(() => {
    const page = this.pageState();
    return page.status === "success" && page.data.count > 0 && !this.exportBusy();
  });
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
    this.searchChanges.pipe(debounceTime(300), takeUntilDestroyed()).subscribe(value => {
      if (value === this.searchInput()) this.applySearch(value.trim());
    });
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
          this.totalCount.set(page.totalCount ?? page.count);
          this.regionOptions.set(page.regionOptions ?? []);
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
      const selection = this.removalSelectionRequest();
      if (!selection) return;

      const request = this.participants
        .selection(selection.programId, this.selectionFilters())
        .subscribe({
          next: result => {
            if (this.removalSelectionRequest() !== selection) return;

            const ids = new Set(Array.isArray(result?.ids) ? result.ids : []);
            const validIds = [...ids].every(id => Number.isSafeInteger(id) && id > 0);
            for (const id of selection.excludedIds) ids.delete(id);
            if (
              !validIds ||
              ids.size !== selection.count ||
              selection.pageIds.some(id => !ids.has(id))
            ) {
              this.removalSelectionError.set(
                "Состав выборки изменился. Обновите список участников.",
              );
            } else {
              this.removalRequest.set({
                programId: selection.programId,
                registrationIds: [...ids],
              });
            }
            this.removalSelectionRequest.set(null);
            if (!this.removalRequest()) this.restoreBulkRemovalFocus();
          },
          error: error => {
            if (this.removalSelectionRequest() !== selection) return;
            this.removalSelectionError.set(
              this.requestError(
                error,
                "Не удалось получить выбранные регистрации. Повторите попытку.",
              ),
            );
            this.removalSelectionRequest.set(null);
            this.restoreBulkRemovalFocus();
          },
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
        next: answers => {
          if (!answers.answers.length) this.closeAnswers();
          else this.answerState.set(success(answers));
        },
        error: error =>
          this.answerState.set(
            failure(this.requestError(error, "Не удалось загрузить ответы анкеты.")),
          ),
      });
      onCleanup(() => request.unsubscribe());
    });
  }

  protected updateSearch(value: string): void {
    this.searchInput.set(value);
    this.searchChanges.next(value);
  }

  protected search(event: Event): void {
    event.preventDefault();
    this.applySearch(this.searchInput().trim());
  }

  private applySearch(search: string): void {
    this.applyQuery({ ...this.scope(), search });
  }

  protected clearFilters(): void {
    this.searchInput.set("");
    this.applyQuery({ search: "", order: this.query().order });
  }

  private scope(): ParticipantListFilters {
    const { search, order, regionScope, region, activity, activityFrom, activityTo } = this.query();
    return { search, order, regionScope, region, activity, activityFrom, activityTo };
  }

  private applyQuery(filters: ParticipantListFilters): void {
    if (JSON.stringify(filters) === JSON.stringify(this.scope())) return;
    this.exportSearchRevision++;
    this.exportSearchChanged.next();
    this.query.set({ ...filters, limit: this.pageSize, offset: 0 });
  }

  protected sort(order: ParticipantOrder): void {
    this.applyQuery({ ...this.scope(), order });
  }

  protected openFilters(): void {
    const query = this.query();
    this.filters.reset({
      region:
        query.regionScope === "selected" ? "region:" + query.region : (query.regionScope ?? "all"),
      activity: query.activity ?? "all",
      from: query.activityFrom ?? "",
      to: query.activityTo ?? "",
    });
    this.filterError.set(null);
    this.filterOpen.set(true);
  }

  protected resetFilterDraft(): void {
    this.filters.reset();
    this.filterError.set(null);
  }

  protected applyFilters(): void {
    const { region, activity, from, to } = this.filters.getRawValue();
    if (activity === "period") {
      if (!from && !to) {
        this.filterError.set("Укажите начало или конец периода.");
        return;
      }
      if (from && to && from > to) {
        this.filterError.set("Конец периода раньше начала.");
        return;
      }
    }
    const selectedRegion = region.startsWith("region:");
    this.applyQuery({
      search: this.query().search,
      order: this.query().order,
      regionScope: selectedRegion ? "selected" : region === "without_region" ? region : undefined,
      region: selectedRegion ? region.slice(7) : undefined,
      activity: activity === "all" ? undefined : activity,
      activityFrom: activity === "period" ? from || undefined : undefined,
      activityTo: activity === "period" ? to || undefined : undefined,
    });
    this.filterOpen.set(false);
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

  protected isSelected(registrationId: number): boolean {
    const selection = this.selection();
    return selection.mode === "filtered"
      ? !selection.excludedIds.has(registrationId)
      : selection.ids.has(registrationId);
  }

  protected toggleSelection(registrationId: number, checked: boolean): void {
    const page = this.pageState();
    if (
      this.removalBusy() ||
      page.status !== "success" ||
      !page.data.results.some(row => row.id === registrationId)
    )
      return;

    const selection = this.selection();
    if (selection.mode === "filtered") {
      const excludedIds = new Set(selection.excludedIds);
      if (checked) excludedIds.delete(registrationId);
      else excludedIds.add(registrationId);
      this.selection.set({ mode: "filtered", excludedIds });
    } else {
      const ids = new Set(selection.ids);
      if (checked) ids.add(registrationId);
      else ids.delete(registrationId);
      this.selection.set({ mode: "selected", ids });
    }
  }

  protected selectAllMatching(checked: boolean): void {
    const page = this.pageState();
    if (this.removalBusy() || page.status !== "success") return;

    if (checked) this.selection.set({ mode: "filtered", excludedIds: new Set() });
    else this.clearSelection();
  }

  protected clearSelection(): void {
    if (!this.removalBusy()) this.selection.set({ mode: "selected", ids: new Set() });
  }

  protected participantActions(person: ProgramManagementParticipant): RowAction[] {
    const actions: RowAction[] = [];
    if (person.userId) {
      actions.push({
        id: "profile",
        label: "Открыть профиль",
        routerLink: this.paths.profile.detail(person.userId),
      });
    }
    if (person.hasRegistrationAnswers) {
      actions.push({ id: "answers", label: "Посмотреть анкету" });
    }
    actions.push({ id: "remove", label: "Удалить из программы", destructive: true });
    return actions;
  }

  protected participantAction(registrationId: number, action: string): void {
    const page = this.pageState();
    if (this.managerProgramId() === null || this.removalBusy() || page.status !== "success") return;

    const person = page.data.results.find(row => row.id === registrationId);
    if (!person) return;
    if (action === "answers" && person.hasRegistrationAnswers) {
      this.selectedRegistration.set(registrationId);
    }
    if (action === "remove") this.openRemoval(registrationId);
  }

  protected openRemoval(registrationId?: number): void {
    const programId = this.managerProgramId();
    if (programId === null || this.removalBusy()) return;
    if (registrationId === undefined && !this.canRemoveSelection()) return;

    this.removalMessage.set("");
    this.removalSelectionError.set("");
    this.restoringBulkRemovalFocus.set(registrationId === undefined);
    const selection = this.selection();
    if (registrationId === undefined && selection.mode === "filtered") {
      this.removalSelectionRequest.set({
        programId,
        count: this.selectedCount(),
        pageIds: this.selectedPageIds(),
        excludedIds: selection.excludedIds,
      });
      return;
    }

    if (registrationId !== undefined) {
      this.removalRequest.set({ programId, registrationIds: [registrationId] });
    } else if (selection.mode === "selected") {
      this.removalRequest.set({ programId, registrationIds: [...selection.ids] });
    }
  }

  protected closeRemoval(): void {
    this.removalRequest.set(null);
    this.restoreBulkRemovalFocus();
  }

  private restoreBulkRemovalFocus(): void {
    if (!this.restoringBulkRemovalFocus()) return;
    this.restoringBulkRemovalFocus.set(false);
    const programId = this.managerProgramId();
    afterNextRender(
      () => {
        if (this.managerProgramId() === programId) {
          this.bulkRemovalButton()?.nativeElement.focus({ preventScroll: true });
        }
      },
      { injector: this.injector },
    );
  }

  protected registrationsRemoved(request: ProgramParticipantRemovalTarget, removed: number): void {
    if (request !== this.removalRequest() || request.programId !== this.managerProgramId()) return;

    this.removalRequest.set(null);
    this.restoringBulkRemovalFocus.set(false);
    this.clearSelection();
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

  protected closeAnswers(): void {
    this.selectedRegistration.set(null);
  }

  protected retryAnswers(): void {
    this.answerRefresh.update(value => value + 1);
  }

  protected createExport(selectedOnly = false): void {
    const programId = this.managerProgramId();
    if (programId === null || programId !== this.exportProgramId || !this.canExport()) return;

    const selection = selectedOnly ? this.selection() : null;
    if (selectedOnly && (!this.selectedCount() || this.removalBusy())) return;

    const exportSelection =
      selection?.mode === "selected"
        ? { selectedParticipantIds: [...selection.ids] }
        : selection?.excludedIds.size
          ? { excludedParticipantIds: [...selection.excludedIds] }
          : undefined;

    this.exportActionError.set(null);
    const searchRevision = this.exportSearchRevision;
    let requestedJobId: string | undefined;
    const request = this.participants.createExport(programId, this.scope(), exportSelection).pipe(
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
        searchRevision === this.exportSearchRevision &&
        (!selection || selection === this.selection())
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
