/** @format */

import { A11yModule } from "@angular/cdk/a11y";
import { BreakpointObserver } from "@angular/cdk/layout";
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
} from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute, ParamMap, Params, Router, RouterLink } from "@angular/router";
import { AppRoutes } from "@api/paths/app-routes";
import { ApiService } from "@corelib";
import { ProgramManagementHeaderComponent } from "@ui/pages/program/management/management-header.component";
import { ProgramProjectAssignmentSelection } from "@api/program/facades/detail/program-project-assignment-selection.service";
import { ProgramDetailMainUIInfoService } from "@api/program/facades/detail/ui/program-detail-main-ui-info.service";
import { ExportProgramCaseProjectsUseCase } from "@api/program/use-cases/export-program-case-projects.use-case";
import { GetProgramCaseProjectsUseCase } from "@api/program/use-cases/get-program-case-projects.use-case";
import { GetProgramFiltersUseCase } from "@api/program/use-cases/get-program-filters.use-case";
import { GetProgramLinkFieldsUseCase } from "@api/project/use-cases/get-program-link-fields.use-case";
import { PartnerProgramFields } from "@domain/program/partner-program-fields.model";
import {
  ProgramCaseError,
  ProgramCaseEvaluationFilter,
  ProgramCaseFilters,
  ProgramCasePage,
  ProgramCaseProject,
  ProgramCaseSelection,
  ProgramCaseSubmissionFilter,
} from "@domain/program/program-case-analytics.model";
import { PROGRAM_CASE_FIELD_NAME } from "@domain/program/program-case-field.const";
import { ProgramLinkField } from "@domain/project/program-link-fields.model";
import { AsyncState, failure, initial, loading, success } from "@domain/shared/async-state";
import { SnackbarService } from "@domain/shared/snackbar.service";
import {
  AlertDirective,
  AvatarComponent,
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
import {
  RowAction,
  RowActionEvent,
  RowActionsComponent,
} from "@ui/primitives/row-actions/row-actions.component";
import { programManagementStatus } from "@utils/program-deadlines";
import { analyticsRequestError } from "@utils/program-analytics-assignment";
import { presentationHref, saveCaseProjects } from "@utils/program-case-analytics";
import { combineLatest, map, of } from "rxjs";
import {
  ProgramManagementProjectBulkService,
  ProjectBulkAction,
  ProjectBulkRequest,
  ProjectBulkResult,
  ProjectBulkSelectedRow,
} from "@api/program/program-management-project-bulk.service";
import { ProjectBulkDialogComponent, projectBulkError } from "./project-bulk-dialog.component";
import { ProgramProjectSubmitTarget } from "@api/program/program-management-project-submit.service";
import { ProgramProjectCaseTarget } from "@api/program/program-management-project-case.service";
import { ProgramProjectDetachTarget } from "@api/program/program-management-project-detach.service";
import {
  ProjectCaseDialogComponent,
  ProjectCaseDialogRequest,
} from "./project-case-dialog.component";

import {
  ProjectDetachDialogComponent,
  ProjectDetachDialogRequest,
} from "./project-detach-dialog.component";
import {
  ProjectSubmitDialogComponent,
  ProjectSubmitDialogRequest,
} from "./project-submit-dialog.component";

interface ProjectsQuery {
  selection: ProgramCaseSelection;
  limit: number;
  offset: number;
  search: string;
  submission: ProgramCaseSubmissionFilter;
  evaluation: ProgramCaseEvaluationFilter;
}

type ProjectFilters = Pick<ProjectsQuery, "selection" | "submission" | "evaluation">;

const defaultFilters: ProjectFilters = {
  selection: { scope: "all" },
  submission: "all",
  evaluation: "all",
};

interface ProjectTeam {
  projectId: number;
  programLinkId: number;
  members: {
    id: number;
    name: string;
    role: string;
    email: string | null;
    avatar: string | null;
  }[];
}

interface ProjectsExportRequest {
  programId: number;
  programName: string;
  selection: ProgramCaseSelection;
  filters: ProgramCaseFilters;
}

@Component({
  selector: "app-program-management-projects",
  imports: [
    A11yModule,
    AlertDirective,
    AvatarComponent,
    BulkPanelPositionDirective,
    ButtonDirective,
    ChoiceDirective,
    DatePipe,
    DialogHeaderComponent,
    FieldDirective,
    IconComponent,
    ModalComponent,
    PaginationComponent,
    ProjectBulkDialogComponent,
    ProjectCaseDialogComponent,
    ProjectDetachDialogComponent,
    ProjectSubmitDialogComponent,
    RouterLink,
    RowActionsComponent,
    ProgramManagementHeaderComponent,
    StateComponent,
    TableDirective,
  ],
  templateUrl: "./projects.component.html",
  host: { "(document:keydown.escape)": "dismissTeamOnEscape($event)" },
  styleUrls: [
    "./projects.component.scss",
    "./projects-interactions.scss",
    "./projects-bulk-selection.scss",
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProgramManagementProjectsComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly api = inject(ApiService);
  private readonly injector = inject(Injector);
  private readonly program = inject(ProgramDetailMainUIInfoService).program;
  private readonly exportProjects = inject(ExportProgramCaseProjectsUseCase);
  private readonly getProjects = inject(GetProgramCaseProjectsUseCase);
  private readonly assignmentSelection = inject(ProgramProjectAssignmentSelection);
  private readonly bulkProjects = inject(ProgramManagementProjectBulkService);
  private readonly getFilters = inject(GetProgramFiltersUseCase);
  private readonly getLinkFields = inject(GetProgramLinkFieldsUseCase);
  private readonly snackbar = inject(SnackbarService);
  private readonly routeProgramId = toSignal(
    combineLatest([this.route.paramMap, this.route.parent?.paramMap ?? of(null)]).pipe(
      map(([params, parentParams]) => {
        const id = Number(params.get("programId") ?? parentParams?.get("programId"));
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
  protected readonly accessError = computed(() => {
    const program = this.program();
    const id = this.routeProgramId();
    if (id === null || (program && !program.id)) return "Программа не найдена.";
    if (program?.id === id && !program.isUserManager) {
      return "Список проектов доступен только организаторам программы.";
    }
    return null;
  });

  protected readonly programStatus = computed(() => {
    const program = this.managerProgram();
    return program && !program.draft
      ? programManagementStatus(program.datetimeRegistrationEnds, program.datetimeFinished)
      : "";
  });
  protected readonly projectPath = AppRoutes.projects.detail;
  protected readonly profilePath = AppRoutes.profile.detail;
  protected readonly mobile = toSignal(
    inject(BreakpointObserver)
      .observe("(max-width: 999px)")
      .pipe(map(state => state.matches)),
    { initialValue: false },
  );
  protected readonly presentationHref = presentationHref;
  protected readonly pageSize = 20;
  private readonly routeQueryParams = toSignal(this.route.queryParamMap, { requireSync: true });
  protected readonly query = computed(() => this.restoredQuery(this.routeQueryParams()), {
    equal: (a, b) =>
      a.search === b.search &&
      a.offset === b.offset &&
      a.selection.scope === b.selection.scope &&
      a.selection.caseName === b.selection.caseName &&
      a.submission === b.submission &&
      a.evaluation === b.evaluation,
  });
  private pendingSearch: string | null = null;
  private readonly routeSearch = computed(
    () => ({ programId: this.managerProgramId(), search: this.query().search }),
    { equal: (a, b) => a.programId === b.programId && a.search === b.search },
  );
  protected readonly searchInput = linkedSignal<
    { programId: number | null; search: string },
    string
  >({
    source: this.routeSearch,
    computation: ({ programId, search }, previous) =>
      previous?.source.programId === programId && this.pendingSearch === search
        ? previous.value
        : search,
  });
  private readonly pageRequest = computed(() => ({
    programId: this.managerProgramId(),
    query: this.query(),
  }));
  private readonly pageRefresh = signal(0);
  private readonly bulkScope = computed(() => {
    const { selection, search, submission, evaluation } = this.query();
    return JSON.stringify([this.managerProgramId(), selection, search, submission, evaluation]);
  });
  protected readonly bulkSelection = linkedSignal({
    source: this.bulkScope,
    computation: () => new Map<number, ProjectBulkSelectedRow>(),
  });
  protected readonly bulkAction = linkedSignal({
    source: this.bulkScope,
    computation: (): ProjectBulkRequest | null => null,
  });
  protected readonly bulkSelectionError = linkedSignal({
    source: this.bulkScope,
    computation: () => "",
  });
  protected readonly bulkSelecting = linkedSignal({
    source: this.bulkScope,
    computation: () => false,
  });
  private readonly bulkSelectionRequest = linkedSignal({
    source: this.bulkScope,
    computation: (): { programId: number; query: ProjectsQuery } | null => null,
  });
  private bulkTrigger?: HTMLElement;
  protected readonly allBulkSelected = computed(() => {
    const page = this.pageState();
    return (
      page.status === "success" &&
      !!page.data.count &&
      page.data.count === this.bulkSelection().size &&
      page.data.results.every(row => this.bulkSelection().has(row.programProjectId))
    );
  });
  protected readonly bulkAssignmentReason = computed(() => {
    if (!this.submissionApplicable()) return "В программе нет оценивания.";
    const rows = [...this.bulkSelection().values()];
    if (rows.some(row => !row.submitted)) return "В выборе есть проекты без сданного решения.";
    if (rows.some(row => row.draft))
      return "В выборе есть черновики заявок. Команде нужно завершить оформление заявки.";
    if (new Set(rows.map(row => row.caseName)).size > 1)
      return "Для ручного назначения выберите проекты одного кейса.";
    return "";
  });
  private readonly returnSelection = computed(() => this.routeQueryParams().get("selected"));
  protected readonly exportRequest = linkedSignal({
    source: this.managerProgramId,
    computation: (): ProjectsExportRequest | null => null,
  });
  protected readonly exportError = linkedSignal({
    source: this.managerProgramId,
    computation: (): string | null => null,
  });
  protected readonly caseAction = linkedSignal({
    source: this.managerProgramId,
    computation: (): ProjectCaseDialogRequest | null => null,
  });
  protected readonly submitAction = linkedSignal({
    source: this.managerProgramId,
    computation: (): ProjectSubmitDialogRequest | null => null,
  });
  protected readonly detachAction = linkedSignal({
    source: this.managerProgramId,
    computation: (): ProjectDetachDialogRequest | null => null,
  });
  protected readonly pageState = linkedSignal({
    source: this.pageRequest,
    computation: (): AsyncState<ProgramCasePage> => initial(),
  });
  protected readonly submissionApplicable = linkedSignal({
    source: this.managerProgramId,
    computation: () => false,
  });

  private readonly caseRefresh = signal(0);
  private readonly caseRequest = computed(() => ({
    programId: this.managerProgramId(),
    refresh: this.caseRefresh(),
  }));
  protected readonly caseState = linkedSignal({
    source: this.caseRequest,
    computation: (): AsyncState<PartnerProgramFields | undefined> => initial(),
  });
  protected readonly filterDraft = linkedSignal({
    source: this.managerProgramId,
    computation: (): ProjectFilters | null => null,
  });
  protected readonly filterCount = computed(() => {
    const { selection, submission, evaluation } = this.query();
    return (
      Number(selection.scope !== "all") +
      Number(submission !== "all") +
      Number(evaluation !== "all")
    );
  });
  protected readonly hasFilters = computed(() => !!this.query().search || this.filterCount() > 0);
  protected readonly listTitle = computed(() => {
    const page = this.pageState();
    if (page.status !== "success") return "Проекты";
    const total = page.data.totalCount ?? (this.hasFilters() ? undefined : page.data.count);
    return total === undefined ? "Проекты" : `Проекты · ${total}`;
  });

  private readonly teamRefresh = signal(0);
  private readonly teamHeading = viewChild<ElementRef<HTMLHeadingElement>>("teamHeading");
  private teamTrigger?: HTMLElement;
  protected readonly teamProject = linkedSignal({
    source: this.pageRequest,
    computation: (): ProgramCaseProject | null => null,
  });
  private readonly teamRequest = computed(() => ({
    programId: this.managerProgramId(),
    project: this.teamProject(),
    refresh: this.teamRefresh(),
  }));
  protected readonly teamState = linkedSignal({
    source: this.teamRequest,
    computation: (): AsyncState<ProjectTeam> => initial(),
  });

  protected readonly selectedProject = linkedSignal({
    source: this.pageRequest,
    computation: (): ProgramCaseProject | null => null,
  });
  private readonly detailRefresh = signal(0);
  private readonly detailRequest = computed(() => ({
    programId: this.managerProgramId(),
    project: this.selectedProject(),
    refresh: this.detailRefresh(),
  }));
  protected readonly detailState = linkedSignal({
    source: this.detailRequest,
    computation: (): AsyncState<ProgramLinkField[]> => initial(),
  });

  protected readonly range = computed(() => {
    const page = this.pageState();
    if (page.status !== "success" || !page.data.results.length) return "0";
    const { offset } = this.query();
    return `${offset + 1}–${offset + page.data.results.length} из ${page.data.count}`;
  });
  protected readonly emptyState = computed(() => {
    const { offset } = this.query();
    if (offset > 0) {
      return { title: "На этой странице больше нет проектов.", guide: "projects-page-empty" };
    }
    if (this.hasFilters()) {
      return {
        title: "Ничего не найдено",
        guide: "projects-filtered-empty",
      };
    }
    return { title: "В программе пока нет проектов", guide: "projects-empty" };
  });

  constructor() {
    effect(onCleanup => {
      const context = this.bulkSelectionRequest();
      if (!context) return;
      const { selection, search, submission, evaluation } = context.query;
      const request = this.bulkProjects
        .selection(context.programId, selection, {
          search,
          submission,
          evaluation,
        })
        .subscribe({
          next: result => {
            if (this.bulkSelectionRequest() !== context) return;
            const rows = new Map(result.projects.map(row => [row.id, row]));
            if (
              rows.size !== result.totalCount ||
              rows.size !== result.ids.length ||
              result.ids.some(id => !rows.has(id))
            ) {
              this.bulkSelectionError.set("Состав выборки изменился. Обновите список проектов.");
            } else {
              this.bulkSelection.set(rows);
            }
            this.bulkSelecting.set(false);
            this.bulkSelectionRequest.set(null);
          },
          error: (error: HttpErrorResponse) => {
            if (this.bulkSelectionRequest() !== context) return;
            this.bulkSelectionError.set(
              projectBulkError(error, "Не удалось выбрать проекты по фильтрам."),
            );
            this.bulkSelecting.set(false);
            this.bulkSelectionRequest.set(null);
          },
        });
      onCleanup(() => request.unsubscribe());
    });

    effect(onCleanup => {
      const input = this.searchInput();
      const programId = this.managerProgramId();
      if (programId === null || this.bulkAction() || input.trim() === this.query().search) return;
      const timer = setTimeout(() => {
        if (this.managerProgramId() === programId && this.searchInput() === input) {
          this.applySearch(input);
        }
      }, 300);
      onCleanup(() => clearTimeout(timer));
    });

    effect(onCleanup => {
      const context = this.teamRequest();
      const { programId, project } = context;
      if (programId === null || !project) return;

      const error = "Не удалось загрузить состав команды.";
      const request = this.api
        .get<ProjectTeam>(
          `/programs/${programId}/management/projects/${project.programProjectId}/team/`,
        )
        .subscribe({
          next: team => {
            if (this.teamRequest() !== context) return;
            this.teamState.set(
              team.projectId === project.project.id &&
                team.programLinkId === project.programProjectId
                ? success(team)
                : failure(error),
            );
          },
          error: () => {
            if (this.teamRequest() === context) this.teamState.set(failure(error));
          },
        });
      onCleanup(() => request.unsubscribe());
    });

    effect(onCleanup => {
      const context = this.exportRequest();
      if (!context) return;

      const { programId, programName, selection, filters } = context;
      const request = this.exportProjects
        .execute(programId, selection, filters)
        .subscribe(result => {
          if (untracked(this.exportRequest) !== context) return;
          this.exportRequest.set(null);
          if (result.ok) saveCaseProjects(result.value, programName, selection);
          else this.exportError.set("Не удалось выгрузить Excel. Попробуйте ещё раз.");
        });
      onCleanup(() => request.unsubscribe());
    });

    effect(onCleanup => {
      const context = this.pageRequest();
      const refresh = this.pageRefresh();
      if (context.programId === null) return;

      if (untracked(this.pageState).status !== "success") this.pageState.set(loading());
      const request = this.getProjects
        .execute(context.programId, context.query)
        .subscribe(result => {
          if (this.pageRequest() !== context || this.pageRefresh() !== refresh) return;
          if (result.ok) {
            this.submissionApplicable.set(result.value.submissionApplicable);
            this.pageState.set(success(result.value));
            const selected = untracked(this.selectedProject);
            if (selected) {
              this.selectedProject.set(
                result.value.results.find(
                  row => row.programProjectId === selected.programProjectId,
                ) ?? null,
              );
            }
          } else {
            this.pageState.set(failure(this.pageError(result.error)));
          }
        });
      onCleanup(() => request.unsubscribe());
    });

    effect(() => {
      const selected = this.returnSelection();
      if (selected === null || this.pageState().status !== "success") return;
      const context = this.pageRequest();
      afterNextRender(
        () => {
          if (this.returnSelection() !== selected || this.pageRequest() !== context) return;
          const linkId = Number(selected);
          const row = Number.isSafeInteger(linkId) && linkId > 0 ? this.returnRow(linkId) : null;
          if (row) row.focus();
          else void this.changeQuery({}, true);
        },
        { injector: this.injector },
      );
    });

    effect(onCleanup => {
      const context = this.caseRequest();
      if (context.programId === null) return;

      const request = this.getFilters.execute(context.programId).subscribe(result => {
        if (this.caseRequest() !== context) return;
        this.caseState.set(
          result.ok
            ? success(result.value.find(field => field.name === PROGRAM_CASE_FIELD_NAME))
            : failure("Не удалось загрузить варианты кейсов."),
        );
      });
      onCleanup(() => request.unsubscribe());
    });

    effect(onCleanup => {
      const context = this.detailRequest();
      const { programId, project } = context;
      if (programId === null || !project) return;

      const request = this.getLinkFields.execute(project.programProjectId).subscribe(result => {
        if (this.detailRequest() !== context) return;
        if (!result.ok) {
          this.detailState.set(failure("Не удалось загрузить поля проекта в этой программе."));
          return;
        }
        const snapshot = result.value;
        this.detailState.set(
          snapshot.programId === programId &&
            snapshot.projectId === project.project.id &&
            snapshot.programLinkId === project.programProjectId
            ? success(snapshot.fields)
            : failure("Получены данные другой записи. Повторите загрузку полей."),
        );
      });
      onCleanup(() => request.unsubscribe());
    });
  }

  private restoredQuery(params: ParamMap): ProjectsQuery {
    const search = (params.get("search") ?? "").trim().slice(0, 200);
    const submission = params.get("submission");
    const evaluation = params.get("evaluation");
    const scope = params.get("case_scope");
    const caseName = params.get("case_name");
    const offset = Number(params.get("offset") ?? 0);
    return {
      search,
      limit: this.pageSize,
      offset:
        Number.isSafeInteger(offset) && offset > 0
          ? Math.floor(offset / this.pageSize) * this.pageSize
          : 0,
      selection:
        scope === "selected" && caseName
          ? { scope, caseName }
          : scope === "without_case"
            ? { scope }
            : defaultFilters.selection,
      submission: submission === "submitted" || submission === "not_submitted" ? submission : "all",
      evaluation: evaluation === "evaluated" || evaluation === "not_evaluated" ? evaluation : "all",
    };
  }

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  private returnRow(linkId: number): HTMLAnchorElement | null {
    return this.host.nativeElement.querySelector(`#project-row-${linkId} a`);
  }

  protected search(event: Event): void {
    event.preventDefault();
    this.applySearch(this.searchInput());
  }

  private changeQuery(patch: Params, replaceUrl = false): Promise<boolean> {
    return this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { ...patch, selected: null },
      queryParamsHandling: "merge",
      replaceUrl,
    });
  }

  private filterParams({ selection, submission, evaluation }: ProjectFilters): Params {
    return {
      case_scope: selection.scope === "all" ? null : selection.scope,
      case_name: selection.caseName ?? null,
      submission,
      evaluation,
    };
  }

  private applySearch(value: string): void {
    const search = value.trim().slice(0, 200);
    if (search === this.query().search || search === this.pendingSearch) return;
    this.pendingSearch = search;
    void this.changeQuery({ search: search || null, offset: 0 }).finally(() => {
      if (this.pendingSearch === search) this.pendingSearch = null;
    });
  }

  protected resetFilters(): void {
    this.searchInput.set("");
    void this.changeQuery({ ...this.filterParams(defaultFilters), search: null, offset: 0 });
  }

  protected openFilters(): void {
    const { selection, submission, evaluation } = this.query();
    this.filterDraft.set({ selection, submission, evaluation });
  }

  protected resetFilterDraft(): void {
    this.filterDraft.set(defaultFilters);
  }

  protected applyFilters(event: Event): void {
    event.preventDefault();
    const draft = this.filterDraft();
    if (!draft) return;
    void this.changeQuery({ ...this.filterParams(draft), offset: 0 });
    this.filterDraft.set(null);
  }

  protected changeCase(choice: string, options: string[]): void {
    let selection: ProgramCaseSelection;
    if (choice === "all" || choice === "without_case") {
      selection = { scope: choice };
    } else {
      const caseName = options.find(option => "selected:" + option === choice);
      if (caseName === undefined) return;
      selection = { scope: "selected", caseName };
    }
    this.filterDraft.update(draft => draft && { ...draft, selection });
  }

  protected changeSubmission(submission: string): void {
    if (submission === "all" || submission === "submitted" || submission === "not_submitted") {
      this.filterDraft.update(draft => draft && { ...draft, submission });
    }
  }

  protected changeEvaluation(evaluation: string): void {
    if (evaluation === "all" || evaluation === "evaluated" || evaluation === "not_evaluated") {
      this.filterDraft.update(draft => draft && { ...draft, evaluation });
    }
  }

  protected rowActions(
    project: ProgramCaseProject,
    casesConfigured: boolean,
    expanded: boolean,
  ): RowAction[] {
    const reason = !this.submissionApplicable()
      ? "В программе нет оценивания"
      : !project.submitted
        ? "Решение ещё не сдано"
        : undefined;
    const programId = this.managerProgramId();
    const query = this.query();
    const actions: RowAction[] = [
      { id: "team", label: "Посмотреть команду" },
      { id: "fields", label: expanded ? "Свернуть поля в программе" : "Поля в программе" },
      {
        id: "evaluation",
        label: "Перейти к оценке",
        routerLink:
          programId === null
            ? undefined
            : `${AppRoutes.program.analyticsProjects(programId)}/${project.programProjectId}/evaluation`,
        queryParams: {
          ...this.filterParams(query),
          search: query.search || null,
          offset: query.offset,
          selected: project.programProjectId,
        },
        disabled: programId === null || !!reason,
        reason,
      },
    ];
    const href = presentationHref(project.project.presentationAddress);
    if (href) actions.push({ id: "presentation", label: "Открыть презентацию", href });
    actions.push(
      {
        id: "case",
        label: "Сменить кейс",
        disabled: !casesConfigured,
        reason: !casesConfigured ? "В программе не настроены кейсы" : undefined,
      },
      {
        id: "submit",
        label: "Сдать решение",
        disabled: !this.submissionApplicable() || project.submitted,
        reason: project.submitted
          ? "Решение уже сдано"
          : !this.submissionApplicable()
            ? "В программе нет сдачи решений"
            : undefined,
      },
      { id: "detach", label: "Открепить от программы", destructive: true },
    );
    return actions;
  }

  protected rowAction(project: ProgramCaseProject, action: RowActionEvent): void {
    switch (action.id) {
      case "team":
        this.teamTrigger = action.trigger;
        this.teamProject.set(project);
        afterNextRender(() => this.teamHeading()?.nativeElement.focus(), {
          injector: this.injector,
        });
        return;
      case "fields":
        this.toggleDetails(project);
        return;
      case "case":
        this.openCaseChange(project);
        return;
      case "submit":
        this.openSubmit(project);
        return;
      case "detach":
        this.openDetach(project);
        return;
    }
  }

  protected dismissTeamOnEscape(event: KeyboardEvent): void {
    if (
      event.defaultPrevented ||
      !this.teamProject() ||
      this.filterDraft() ||
      this.caseAction() ||
      this.submitAction() ||
      this.detachAction() ||
      this.bulkAction()
    ) {
      return;
    }
    event.preventDefault();
    this.closeTeam();
  }

  protected closeTeam(): void {
    this.teamProject.set(null);
    const trigger = this.teamTrigger;
    this.teamTrigger = undefined;
    afterNextRender(() => trigger?.focus({ preventScroll: true }), { injector: this.injector });
  }

  protected retryTeam(): void {
    this.teamRefresh.update(value => value + 1);
  }

  protected evaluationLabel(project: ProgramCaseProject): string {
    if (!this.submissionApplicable()) return "Не применяется";
    switch (project.evaluationStatus) {
      case "evaluated":
        return "Оценено";
      case "awaiting_evaluation":
        return "Не оценено";
      case "partially_evaluated":
        return project.assignmentsCompleted != null && project.assignmentsTotal != null
          ? `Частично · ${project.assignmentsCompleted}/${project.assignmentsTotal}`
          : "Частично";
      default:
        return "—";
    }
  }

  protected downloadProjects(): void {
    const programId = this.managerProgramId();
    const page = this.pageState();
    if (programId === null || this.exportRequest() || page.status !== "success" || !page.data.count)
      return;

    const { selection, search, submission, evaluation } = this.query();
    this.exportError.set(null);
    this.exportRequest.set({
      programId,
      programName: this.program()?.name ?? "",
      selection,
      filters: { search, submission, evaluation },
    });
  }

  protected toggleBulkRow(row: ProgramCaseProject, checked: boolean): void {
    this.bulkSelection.update(selection => {
      const result = new Map(selection);
      if (checked) {
        result.set(row.programProjectId, {
          id: row.programProjectId,
          projectId: row.project.id,
          caseName: row.case.name,
          submitted: row.submitted,
          draft: row.draft === true,
        });
      } else {
        result.delete(row.programProjectId);
      }
      return result;
    });
  }

  protected selectAllBulk(checked: boolean): void {
    if (!checked) {
      this.clearBulkSelection();
      return;
    }
    const programId = this.managerProgramId();
    if (programId === null || this.bulkSelecting()) return;
    this.bulkSelecting.set(true);
    this.bulkSelectionError.set("");
    this.bulkSelectionRequest.set({ programId, query: this.query() });
  }

  protected clearBulkSelection(): void {
    this.bulkSelectionRequest.set(null);
    this.bulkSelecting.set(false);
    this.bulkSelectionError.set("");
    this.bulkSelection.set(new Map());
  }

  protected openBulkAction(action: ProjectBulkAction, event: Event): void {
    const programId = this.managerProgramId();
    const ids = [...this.bulkSelection().keys()];
    if (
      programId === null ||
      !ids.length ||
      this.bulkSelecting() ||
      !this.submissionApplicable() ||
      (action === "assign" && this.bulkAssignmentReason())
    )
      return;
    if (action === "assign") {
      const transfer = { programId, projects: [...this.bulkSelection().values()] };
      this.assignmentSelection.set(transfer);
      void this.router
        .navigate([AppRoutes.program.management(programId, "projects")], {
          queryParams: { tab: "allocation" },
        })
        .then(
          navigated => {
            if (!navigated) this.assignmentSelection.clear(transfer);
          },
          () => this.assignmentSelection.clear(transfer),
        );
      return;
    }
    this.bulkTrigger = event.currentTarget as HTMLElement;
    this.bulkAction.set({ programId, ids });
  }

  protected closeBulkAction(): void {
    const trigger = this.bulkTrigger;
    this.bulkTrigger = undefined;
    this.bulkAction.set(null);
    afterNextRender(
      () => {
        const fallback =
          this.host.nativeElement.querySelector<HTMLElement>("#program-projects-title");
        (trigger?.isConnected ? trigger : fallback)?.focus({ preventScroll: true });
      },
      { injector: this.injector },
    );
  }

  protected bulkCompleted(result: ProjectBulkResult): void {
    const action = this.bulkAction();
    if (!action || action.programId !== this.managerProgramId()) return;
    this.closeBulkAction();
    this.clearBulkSelection();
    this.snackbar.success(`Сдано проектов: ${result.changedCount}.`);
    const page = this.pageState();
    const query = this.query();
    if (query.submission === "not_submitted" && page.status === "success") {
      const remaining = Math.max(0, page.data.count - result.changedCount);
      const lastOffset = Math.max(0, Math.ceil(remaining / this.pageSize) - 1) * this.pageSize;
      if (query.offset > lastOffset) {
        void this.changeQuery({ offset: lastOffset }, true);
        return;
      }
    }
    this.pageRefresh.update(value => value + 1);
  }

  protected changePage(step: -1 | 1): void {
    void this.changeQuery({ offset: Math.max(0, this.query().offset + step * this.pageSize) });
  }

  private toggleDetails(project: ProgramCaseProject): void {
    this.selectedProject.update(selected =>
      selected?.programProjectId === project.programProjectId ? null : project,
    );
  }

  protected openCaseChange(project: ProgramCaseProject): void {
    const programId = this.managerProgramId();
    if (programId === null) return;
    this.caseAction.set({
      programId,
      programProjectId: project.programProjectId,
      projectName: project.project.name.trim() || "Проект без названия",
    });
  }

  protected caseChanged(result: { target: ProgramProjectCaseTarget; caseName: string }): void {
    if (this.managerProgramId() !== result.target.programId) return;
    this.caseAction.set(null);
    this.clearBulkSelection();
    this.snackbar.success(`Кейс проекта изменён на «${result.caseName}».`);
    this.pageRefresh.update(value => value + 1);
  }

  protected openSubmit(project: ProgramCaseProject): void {
    const programId = this.managerProgramId();
    if (programId === null || !this.submissionApplicable() || project.submitted !== false) return;
    this.submitAction.set({
      programId,
      programProjectId: project.programProjectId,
      projectName: project.project.name.trim() || "Проект без названия",
    });
  }

  protected projectSubmitted(result: {
    target: ProgramProjectSubmitTarget;
    alreadySubmitted: boolean;
  }): void {
    if (this.managerProgramId() !== result.target.programId) return;
    this.submitAction.set(null);
    this.clearBulkSelection();
    this.snackbar.success(result.alreadySubmitted ? "Проект уже сдан." : "Проект сдан.");
    this.pageRefresh.update(value => value + 1);
  }

  protected openDetach(project: ProgramCaseProject): void {
    const programId = this.managerProgramId();
    if (programId === null) return;
    this.detachAction.set({
      programId,
      programProjectId: project.programProjectId,
      projectName: project.project.name.trim() || "Проект без названия",
    });
  }

  protected projectDetached(target: ProgramProjectDetachTarget): void {
    if (this.managerProgramId() !== target.programId) return;
    this.detachAction.set(null);
    this.clearBulkSelection();
    this.selectedProject.set(null);
    this.teamProject.set(null);
    this.pageState.set(loading());
    this.pageRefresh.update(value => value + 1);
    this.snackbar.success("Проект откреплён от программы.");
  }

  protected retryPage(): void {
    this.pageRefresh.update(value => value + 1);
  }

  protected retryCases(): void {
    this.caseRefresh.update(value => value + 1);
  }

  protected retryDetails(): void {
    this.detailRefresh.update(value => value + 1);
  }

  protected fieldValue(field: ProgramLinkField): string {
    if (field.fieldType === "checkbox") {
      if (field.value === "true") return "Да";
      if (field.value === "false") return "Нет";
    }
    return field.value?.trim() ? field.value : "Не заполнено";
  }

  private pageError(error: ProgramCaseError): string {
    switch (error.kind) {
      case "invalid":
        return "Не удалось применить фильтры. Обновите страницу и выберите актуальные значения.";
      case "unsupported":
        return "Список проектов программы временно недоступен.";
      case "not_found":
        return "Программа не найдена.";
      case "network":
        return "Не удалось загрузить список проектов.";
      default:
        return analyticsRequestError({ kind: error.kind });
    }
  }
}
