/** @format */

import { DatePipe } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  linkedSignal,
  signal,
  untracked,
} from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute, RouterLink } from "@angular/router";
import { AppRoutes } from "@api/paths/app-routes";
import { ProgramManagementHeaderComponent } from "@ui/pages/program/management/management-header.component";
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
import { ButtonDirective, FieldDirective, PaginationComponent, StateComponent } from "@uilib";
import { analyticsRequestError } from "@utils/program-analytics-assignment";
import { presentationHref, saveCaseProjects } from "@utils/program-case-analytics";
import { map } from "rxjs";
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

interface ProjectsExportRequest {
  programId: number;
  programName: string;
  selection: ProgramCaseSelection;
  filters: ProgramCaseFilters;
}

@Component({
  selector: "app-program-management-projects",
  imports: [
    ButtonDirective,
    DatePipe,
    FieldDirective,
    PaginationComponent,
    ProjectCaseDialogComponent,
    ProjectDetachDialogComponent,
    ProjectSubmitDialogComponent,
    RouterLink,
    ProgramManagementHeaderComponent,
    StateComponent,
  ],
  templateUrl: "./projects.component.html",
  styleUrl: "./projects.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProgramManagementProjectsComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly program = inject(ProgramDetailMainUIInfoService).program;
  private readonly exportProjects = inject(ExportProgramCaseProjectsUseCase);
  private readonly getProjects = inject(GetProgramCaseProjectsUseCase);
  private readonly getFilters = inject(GetProgramFiltersUseCase);
  private readonly getLinkFields = inject(GetProgramLinkFieldsUseCase);
  private readonly snackbar = inject(SnackbarService);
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
  protected readonly accessError = computed(() => {
    const program = this.program();
    const id = this.routeProgramId();
    if (id === null || (program && !program.id)) return "Программа не найдена.";
    if (program?.id === id && !program.isUserManager) {
      return "Список проектов доступен только организаторам программы.";
    }
    return null;
  });

  protected readonly projectPath = AppRoutes.projects.detail;
  protected readonly presentationHref = presentationHref;
  protected readonly pageSize = 25;
  protected readonly searchInput = linkedSignal({
    source: this.managerProgramId,
    computation: () => "",
  });
  protected readonly query = linkedSignal({
    source: this.managerProgramId,
    computation: (): ProjectsQuery => ({
      selection: { scope: "all" },
      limit: this.pageSize,
      offset: 0,
      search: "",
      submission: "all",
      evaluation: "all",
    }),
  });
  private readonly pageRequest = computed(() => ({
    programId: this.managerProgramId(),
    query: this.query(),
  }));
  private readonly pageRefresh = signal(0);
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
  protected readonly caseChoice = computed(() => {
    const selection = this.query().selection;
    return selection.scope === "selected" ? "selected:" + selection.caseName : selection.scope;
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
    const { offset, search, selection, submission, evaluation } = this.query();
    if (offset > 0) {
      return { title: "На этой странице больше нет проектов.", guide: "projects-page-empty" };
    }
    if (search || selection.scope !== "all" || submission !== "all" || evaluation !== "all") {
      return {
        title: "По выбранным условиям проекты не найдены.",
        guide: "projects-filtered-empty",
      };
    }
    return { title: "В программе пока нет проектов.", guide: "projects-empty" };
  });

  constructor() {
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

  protected search(event: Event): void {
    event.preventDefault();
    const search = this.searchInput().trim();
    this.searchInput.set(search);
    this.query.update(query => ({ ...query, search, offset: 0 }));
  }

  protected clearSearch(): void {
    this.searchInput.set("");
    if (this.query().search) this.query.update(query => ({ ...query, search: "", offset: 0 }));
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
    this.query.update(query => ({ ...query, selection, offset: 0 }));
  }

  protected changeSubmission(submission: string): void {
    if (submission !== "all" && submission !== "submitted" && submission !== "not_submitted") {
      return;
    }
    this.query.update(query => ({ ...query, submission, offset: 0 }));
  }

  protected changeEvaluation(evaluation: string): void {
    if (!this.submissionApplicable()) return;
    if (evaluation !== "all" && evaluation !== "evaluated" && evaluation !== "not_evaluated") {
      return;
    }
    this.query.update(query => ({ ...query, evaluation, offset: 0 }));
  }

  protected downloadProjects(): void {
    const programId = this.managerProgramId();
    if (programId === null || this.exportRequest() || this.pageState().status !== "success") return;

    const { selection, search, submission, evaluation } = this.query();
    this.exportError.set(null);
    this.exportRequest.set({
      programId,
      programName: this.program()?.name ?? "",
      selection,
      filters: { search, submission, evaluation },
    });
  }

  protected changePage(step: -1 | 1): void {
    this.query.update(query => ({
      ...query,
      offset: Math.max(0, query.offset + step * this.pageSize),
    }));
  }

  protected toggleDetails(project: ProgramCaseProject): void {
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
    this.selectedProject.set(null);
    this.pageState.set(loading());
    this.pageRefresh.update(value => value + 1);
    this.snackbar.success("Проект отвязан от программы.");
  }

  protected retryPage(): void {
    this.query.update(query => ({ ...query }));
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
