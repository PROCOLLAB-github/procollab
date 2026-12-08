/** @format */

import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  HostListener,
  Injector,
  OnInit,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from "@angular/core";
import { DatePipe, DOCUMENT, NgTemplateOutlet } from "@angular/common";
import { ActivatedRoute, NavigationEnd, Router, RouterLink } from "@angular/router";
import { FormBuilder, ReactiveFormsModule, Validators } from "@angular/forms";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { HttpErrorResponse } from "@angular/common/http";
import { userErrorMessage } from "@core/lib/models/error/user-error-message";
import { authLoginUrl } from "@core/lib/models/auth/auth-return-url";
import {
  EMPTY,
  Observable,
  Subject,
  catchError,
  debounceTime,
  distinctUntilChanged,
  expand,
  filter,
  finalize,
  map,
  of,
  startWith,
  switchMap,
  takeUntil,
  tap,
  timer,
} from "rxjs";
import { saveAs } from "file-saver";
import { A11yModule } from "@angular/cdk/a11y";
import { CdkMenuModule } from "@angular/cdk/menu";
import { ConnectedPosition } from "@angular/cdk/overlay";
import {
  ButtonDirective,
  FieldDirective,
  TableDirective,
  ChoiceDirective,
  PaginationComponent,
  AlertDirective,
  IconComponent,
  AvatarComponent,
  ImageFramingDirective,
  DialogHeaderComponent,
  SectionHeaderComponent,
  StateComponent,
} from "@uilib";
import { FileService } from "@corelib";
import { ProgramManagementRepositoryPort } from "@domain/program/ports/program-management.repository.port";
import {
  ManagementMaterial,
  ManagementParticipant,
  ManagementProject,
  ManagementSection,
  ManagementSettingsWrite,
  SettingsSection,
  ManagementSelectionProject,
  ParticipantRemovalPreview,
  ParticipantExportJob,
  ManagementProjectAction,
} from "@domain/program/program-management.model";
import { ProgramManagementHttpAdapter } from "@infrastructure/adapters/program/program-management-http.adapter";
import { ProgramManagementRepository } from "@infrastructure/repository/program/program-management.repository";
import { ProgramManagementUseCase } from "@api/program/use-cases/program-management.use-case";
import { ProgramManagementService } from "@api/program/facades/detail/program-management.service";
import { ProgramProjectAssignmentSelection } from "@api/program/facades/detail/program-project-assignment-selection.service";
import { ProgramDetailMainUIInfoService } from "@api/program/facades/detail/ui/program-detail-main-ui-info.service";
import { AppRoutes } from "@api/paths/app-routes";
import { ProgramManagementHeaderComponent } from "./management-header.component";
import { ModalComponent } from "@ui/primitives/modal/modal.component";
import {
  RowAction,
  RowActionEvent,
  RowActionsComponent,
} from "@ui/primitives/row-actions/row-actions.component";
import { ProgramAnalyticsComponent } from "../detail/analytics/analytics.component";
import { ProgramImageCropComponent } from "./branding-preview/program-image-crop.component";
import {
  ManagementProjectActionsComponent,
  ProjectActionRequest,
  ProjectActionDone,
} from "./project-actions/project-actions.component";
import { ManagementProjectFormComponent } from "./project-form/project-form.component";
import { ManagementSolutionFormComponent } from "./solution-form/solution-form.component";
import { SolutionApplicationsComponent } from "./solution-applications/solution-applications.component";
import { ManagementCriteriaComponent } from "./criteria/criteria.component";
import { ManagementExpertsComponent } from "./experts/experts.component";
import { SolutionExpertsComponent } from "./experts/solution-experts.component";
import { SolutionRegistrationRemovalComponent } from "./solution-applications/solution-registration-removal.component";
import { ResultProjectScoresComponent } from "./results/result-project-scores.component";
import { ManagementResultsComponent } from "./results/results.component";
import { ManagementOrganizersComponent } from "./organizers/organizers.component";
import { ManagementRegistrationComponent } from "./registration/registration.component";
import { ManagementCertificatesComponent } from "./certificates/certificates.component";
import { presentationHref } from "@utils/program-case-analytics";
import { evaluationLabel, fromMoscowInput, toMoscowInput } from "@utils/program-management";
import { DEFAULT_IMAGE_FRAME, programImageFraming } from "@utils/program-branding";
import {
  ProgramImageFrame,
  ProgramImageFraming,
  ProgramImageKey,
} from "@domain/program/program-image-framing.model";
import { SnackbarService } from "@domain/shared/snackbar.service";

import { TooltipComponent } from "@ui/primitives/tooltip/tooltip.component";

const PROGRAM_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
const PROGRAM_IMAGE_EXTENSIONS = /\.(?:jpe?g|png|webp|gif)$/i;
const PARTICIPANT_EXPORT_POLL_INTERVAL = 3000;

const IMAGE_FRAME_KEYS = {
  imageAddress: "logo",
  coverImageAddress: "cover",
  mobileCoverImageAddress: "mobileCover",
} as const satisfies Record<string, ProgramImageKey>;

type ProgramImageField = keyof typeof IMAGE_FRAME_KEYS | "advertisementImageAddress";

interface ImageEdit {
  programId: number;
  field: ProgramImageField;
  title: string;
  source: string | null;
  file: File | null;
  uploadedUrl?: string;
  frame: ProgramImageFrame;
}

@Component({
  selector: "app-program-management",
  templateUrl: "./management.component.html",
  styleUrls: [
    "./program-native-button.scss",
    "./program-native-field.scss",
    "./program-native-choice.scss",
    "./management.component.scss",
    "./management-list.scss",
  ],
  imports: [
    ProgramManagementHeaderComponent,
    NgTemplateOutlet,
    ImageFramingDirective,
    RouterLink,
    ReactiveFormsModule,
    DatePipe,
    A11yModule,
    CdkMenuModule,
    ButtonDirective,
    FieldDirective,
    TableDirective,
    ChoiceDirective,
    PaginationComponent,
    AlertDirective,
    IconComponent,
    AvatarComponent,
    ModalComponent,
    DialogHeaderComponent,
    SectionHeaderComponent,
    TooltipComponent,
    StateComponent,
    RowActionsComponent,
    ProgramAnalyticsComponent,
    ProgramImageCropComponent,
    ManagementProjectActionsComponent,
    ManagementProjectFormComponent,
    ManagementSolutionFormComponent,
    SolutionApplicationsComponent,
    ManagementCriteriaComponent,
    ManagementExpertsComponent,
    SolutionExpertsComponent,
    SolutionRegistrationRemovalComponent,
    ManagementResultsComponent,
    ResultProjectScoresComponent,
    ManagementOrganizersComponent,
    ManagementRegistrationComponent,
    ManagementCertificatesComponent,
  ],
  providers: [
    ProgramManagementService,
    ProgramManagementUseCase,
    ProgramManagementRepository,
    ProgramManagementHttpAdapter,
    { provide: ProgramManagementRepositoryPort, useExisting: ProgramManagementRepository },
    ProgramDetailMainUIInfoService,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProgramManagementComponent implements OnInit {
  readonly state = inject(ProgramManagementService);
  private readonly assignmentSelection = inject(ProgramProjectAssignmentSelection);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly destroyRef = inject(DestroyRef);
  private readonly snackbar = inject(SnackbarService);
  private readonly files = inject(FileService);
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  readonly paths = AppRoutes;
  signIn(): void {
    void this.router.navigateByUrl(authLoginUrl(this.router.url));
  }
  readonly href = presentationHref;
  readonly evaluationLabel = evaluationLabel;
  readonly section = signal<ManagementSection>("participants");
  readonly solutionActionBusy = signal(false);
  readonly settingsTab = signal<SettingsSection>("basic");
  readonly focusCases = signal(false);
  readonly search = this.fb.control("");
  readonly caseFilter = this.fb.control("all");
  readonly submissionFilter = this.fb.control("all");
  readonly evaluationFilter = this.fb.control("all");
  readonly regionFilter = this.fb.control("all");
  readonly activityFilter = this.fb.control("all");
  readonly activityFrom = this.fb.control("");
  readonly activityTo = this.fb.control("");
  readonly participantFiltersForm = this.fb.group({
    region: this.regionFilter,
    activity: this.activityFilter,
    from: this.activityFrom,
    to: this.activityTo,
  });
  readonly activityOrder = signal<"activity_asc" | "activity_desc">("activity_desc");
  readonly activitySortLabel = computed(() =>
    this.activityOrder() === "activity_desc" ? "Сначала активные" : "Сначала неактивные",
  );
  readonly projectFiltersOpen = signal(false);
  readonly projectFilterCount = signal(0);
  readonly projectFiltersForm = this.fb.group({
    case: this.caseFilter,
    submission: this.submissionFilter,
    evaluation: this.evaluationFilter,
  });
  readonly exportingProjects = signal(false);
  readonly participantFiltersOpen = signal(false);
  readonly participantFilterCount = signal(0);
  readonly activitySortOptions = [
    { value: "activity_desc", label: "Сначала активные", icon: "sort-activity-desc" },
    { value: "activity_asc", label: "Сначала неактивные", icon: "sort-activity-asc" },
  ] as const;
  readonly activitySortPositions: ConnectedPosition[] = [
    { originX: "end", originY: "bottom", overlayX: "end", overlayY: "top", offsetY: 4 },
    { originX: "end", originY: "top", overlayX: "end", overlayY: "bottom", offsetY: -4 },
  ];
  readonly participantFilterError = signal<string | null>(null);
  readonly exportingParticipants = signal(false);
  readonly downloadingParticipantExport = signal(false);
  private readonly loadingParticipantExport = signal(false);
  readonly participantExportJob = signal<ParticipantExportJob | null>(null);
  readonly participantExportStatusError = signal(false);
  readonly participantExportBusy = computed(
    () =>
      this.exportingParticipants() ||
      this.loadingParticipantExport() ||
      this.downloadingParticipantExport() ||
      this.participantExportJob()?.status === "queued",
  );
  readonly participantExportMessage = computed(() => {
    if (this.participantExportStatusError()) return "Не удалось обновить статус выгрузки.";
    const job = this.participantExportJob();
    switch (job?.status) {
      case "queued":
        return "Готовим Excel с участниками…";
      case "ready":
        return "Excel с участниками готов.";
      case "failed":
        return userErrorMessage(job.detail, "Не удалось подготовить Excel. Повторите выгрузку.");
      case "expired":
        return "Срок хранения Excel истек. Повторите выгрузку.";
      default:
        return "";
    }
  });
  private participantExportProgramId: number | null = null;
  private readonly participantExportScopeChanged = new Subject<void>();
  readonly participantAnswers = signal<ManagementParticipant | null>(null);
  readonly selectedRows = signal(new Set<number>());
  readonly selectedRowIds = computed(() => [...this.selectedRows()]);
  readonly selectedProjects = signal(new Map<number, ManagementSelectionProject>());
  readonly projectActionRequest = signal<ProjectActionRequest | null>(null);
  readonly projectActionBusy = signal(false);
  private projectActionTrigger: HTMLElement | null = null;
  readonly selectingRows = signal(false);
  readonly participantRemoval = signal<{
    ids: number[];
    preview: ParticipantRemovalPreview;
  } | null>(null);
  readonly removingParticipants = signal(false);
  readonly solutionRemovalRequest = signal<{ programId: number; ids: number[] } | null>(null);
  readonly tableError = signal<string | null>(null);
  private selectionKey = "";
  private selectionSequence = 0;
  readonly allRowsSelected = computed(
    () => this.count() > 0 && this.selectedRows().size === this.count(),
  );
  readonly assignmentReason = computed(() => {
    if (!this.state.program()?.isCompetitive) return "В программе нет оценивания.";
    const projects = [...this.selectedProjects().values()];
    if (projects.length !== this.selectedRows().size) return "Обновите выбор проектов.";
    if (projects.some(p => !p.submitted)) return "В выборе есть проекты без сданного решения.";
    if (projects.some(p => p.draft))
      return "В выборе есть черновики заявок. Команде нужно завершить оформление заявки.";
    if (new Set(projects.map(p => p.caseName)).size > 1)
      return "Для ручного назначения выберите проекты одного кейса.";
    return null;
  });
  readonly hasListFilters = computed(() => {
    const q = this.state.context?.query;
    // Depend on the list signals: context is updated before the request resolves.
    this.state.participants();
    this.state.projects();
    return (
      !!q &&
      (!!q.search ||
        (this.section() === "participants"
          ? (q.regionScope ?? "all") !== "all" || (q.activity ?? "all") !== "all"
          : q.caseScope !== "all" || q.submission !== "all" || (q.evaluation ?? "all") !== "all"))
    );
  });
  private searchNavigation: { value: string } | null = null;
  readonly saving = signal(false);
  readonly returningToDraft = signal(false);
  readonly certificatesForm = viewChild(ManagementCertificatesComponent);
  readonly certificatesStatus = signal({ dirty: false, busy: false });
  readonly uploading = signal<string | null>(null);
  readonly formError = signal<string | null>(null);
  readonly projectForm = viewChild(ManagementProjectFormComponent);
  readonly solutionForm = viewChild(ManagementSolutionFormComponent);
  private readonly managementLayout = viewChild<ElementRef<HTMLElement>>("managementLayout");
  readonly floatingPosition = signal<{
    center: number;
    width: number;
    rosterWidth: number;
  } | null>(null);
  readonly projectFormStatus = signal({ dirty: false, busy: false });
  readonly criteriaForm = viewChild(ManagementCriteriaComponent);
  readonly criteriaStatus = signal({ dirty: false, busy: false });
  readonly expertsStatus = signal({ dirty: false, busy: false });
  readonly expertsForm = viewChild(ManagementExpertsComponent);
  readonly solutionExpertsForm = viewChild(SolutionExpertsComponent);
  readonly organizersForm = viewChild(ManagementOrganizersComponent);
  readonly organizersStatus = signal({ dirty: false, busy: false });
  readonly registrationForm = viewChild(ManagementRegistrationComponent);
  readonly registrationStatus = signal({ dirty: false, busy: false });
  organizerAccessRemoved(): void {
    const id = this.state.program()?.id;
    this.organizersStatus.set({ dirty: false, busy: false });
    this.state.program.set(null);
    void this.router.navigateByUrl(id ? AppRoutes.program.detail(id) : "/office/program");
  }
  readonly confirmProjectFormDiscard = () =>
    this.confirm(
      "Есть несохраненные изменения",
      "При выходе изменения будут потеряны.",
      "Выйти без сохранения",
      true,
    );
  projectFormSaved(updatedAt: string): void {
    this.state.program.update(program => (program ? { ...program, updatedAt } : program));
  }
  readonly editingMaterial = signal<ManagementMaterial | "new" | null>(null);
  readonly materialDragActive = signal(false);
  readonly materialFileName = signal("");
  readonly materialUploadingFileName = signal("");
  private materialDragDepth = 0;
  readonly confirmation = signal<{
    title: string;
    text: string;
    label: string;
    safeCancel: boolean;
    canSave: boolean;
  } | null>(null);
  readonly mobile = signal(window.innerWidth < 1000);
  private confirmationCallback: ((choice: boolean | "save") => void) | null = null;
  private teamTrigger: HTMLElement | null = null;
  readonly allocation = signal(false);
  readonly allocationExpertId = signal<number | null>(null);
  readonly submissionHintVisible = signal(false);
  readonly imageFileTypes = [...PROGRAM_IMAGE_TYPES, ".jpg", ".jpeg", ".png", ".webp", ".gif"].join(
    ",",
  );
  readonly imageMaxSizeMb = 10;
  private readonly oversizedImage = signal<{ field: ProgramImageField; inEditor: boolean } | null>(
    null,
  );
  readonly imageFormats = "JPG, PNG, WebP или GIF";
  readonly imageDropTarget = signal<ProgramImageField | null>(null);
  readonly imageEdit = signal<ImageEdit | null>(null);
  readonly imageReady = signal(false);
  readonly imageError = signal<string | null>(null);
  private imageSaveResponse: ReturnType<typeof this.state.program> = null;

  readonly activeGroup = computed(() => {
    const section = this.section();
    if (section === "analytics") return "overview";
    if (section === "certificates") return "participants";
    if (
      section === "experts" ||
      section === "results" ||
      section === "evaluation" ||
      this.allocation() ||
      (section === "settings" && this.settingsTab() === "criteria")
    ) {
      return "evaluation";
    }
    return section;
  });
  readonly activeEvaluation = computed(() => {
    if (this.allocation()) return "allocation";
    if (this.section() === "settings") return "criteria";
    return this.section() === "evaluation" ? "results" : this.section();
  });
  readonly evaluationTabs = [
    { key: "criteria", section: "settings", query: { tab: "criteria" }, label: "Критерии" },
    { key: "experts", section: "experts", query: null, label: "Эксперты" },
    {
      key: "allocation",
      section: "projects",
      query: { tab: "allocation" },
      label: "Распределение",
    },
    { key: "results", section: "results", query: null, label: "Результаты" },
  ];
  readonly settingsTabs = [
    { id: "basic", label: "Страница" },
    { id: "dates", label: "Сроки" },
    { id: "registration", label: "Регистрация" },
    { id: "project-form", label: "Заявка проекта" },
    { id: "materials", label: "Материалы" },
    { id: "organizers", label: "Организаторы" },
  ];
  registrationStatusLabel(registrationEnd: string | null, finish: string | null): string {
    if (finish && Date.parse(finish) <= Date.now()) return "Завершена";
    return registrationEnd && Date.parse(registrationEnd) > Date.now()
      ? "Регистрация открыта"
      : "Опубликована";
  }
  readonly basicForm = this.fb.group({
    name: ["", [Validators.required, Validators.pattern(/\S/)]],
    city: [""],
    description: [""],
    imageAddress: [""],
    coverImageAddress: [""],
    mobileCoverImageAddress: [""],
    imageFraming: this.fb.control<ProgramImageFraming>(programImageFraming()),
    advertisementImageAddress: [""],
    presentationAddress: [""],
    landingUrl: [""],
  });
  readonly datesForm = this.fb.group({
    datetimeStarted: ["", Validators.required],
    datetimeRegistrationEnds: ["", Validators.required],
    datetimeProjectSubmissionEnds: [""],
    datetimeEvaluationEnds: [""],
    datetimeFinished: ["", Validators.required],
  });
  readonly materialForm = this.fb.group({
    title: ["", Validators.required],
    mode: ["link"],
    url: [""],
    file: [""],
  });
  readonly basicFields = [
    { key: "name", label: "Название программы", required: true },
    { key: "city", label: "Город" },
  ];
  readonly coverFields = [
    {
      key: "coverImageAddress",
      device: "desktop",
      label: "Компьютер",
      title: "Обложка программы",
      hint: "Показывается в шапке программы на компьютере.",
      dimensions: "Рекомендуемый размер: 1800 × 320 px (примерно 5,6:1).",
    },
    {
      key: "mobileCoverImageAddress",
      device: "mobile",
      label: "Телефон",
      title: "Обложка для телефона",
      hint: "Если отдельной обложки нет, используется основная.",
      dimensions: "Рекомендуемый размер: 960 × 400 px (примерно 2,4:1).",
    },
  ] as const;
  readonly images = [
    {
      key: "imageAddress",
      label: "Аватар программы",
      dimensions: "Рекомендуемый размер: 512 × 512 px (1:1).",
      hint: "В карточке программы и в шапке ее страницы.",
    },
    {
      key: "advertisementImageAddress",
      label: "Баннер регистрации",
      dimensions: "Рекомендуемая ширина: 1800 px.",
      hint: "Высоту можно выбрать любую — баннер показывается целиком и не обрезается. Его видят будущие участники программы.",
    },
  ] as const;
  readonly dateFields = [
    { key: "datetimeStarted", label: "Начало программы" },
    { key: "datetimeRegistrationEnds", label: "Окончание регистрации" },
    { key: "datetimeProjectSubmissionEnds", label: "Окончание приема решений" },
    { key: "datetimeEvaluationEnds", label: "Окончание оценивания" },
    { key: "datetimeFinished", label: "Окончание программы" },
  ];
  readonly count = computed(() =>
    this.section() === "participants"
      ? (this.state.participants()?.count ?? 0)
      : (this.state.projects()?.count ?? 0),
  );
  readonly listHeading = computed(() => {
    const participants = this.section() === "participants";
    const list = participants ? this.state.participants() : this.state.projects();
    const total = list?.totalCount ?? list?.count;
    const title = participants ? "Участники" : "Проекты";
    return total === undefined ? title : `${title} · ${total}`;
  });
  readonly offset = computed(() =>
    this.state.projects() || this.state.participants()
      ? (this.state.context?.query.offset ?? 0)
      : 0,
  );
  readonly pageSize = 20;
  readonly rangeEnd = computed(() => Math.min(this.offset() + this.pageSize, this.count()));
  readonly modalOpen = computed(
    () => !!this.confirmation() || !!this.editingMaterial() || !!this.imageEdit(),
  );
  readonly requestError = computed(() => this.errorMessage(this.state.error()));

  constructor() {
    afterNextRender(() => {
      const layout = this.managementLayout()?.nativeElement;
      if (!layout) return;
      const update = () => {
        const rect = layout.getBoundingClientRect();
        if (rect.width > 0) {
          this.floatingPosition.set({
            center: rect.left + rect.width / 2,
            width: Math.min(704, rect.width, window.innerWidth - 32),
            rosterWidth: Math.min(848, rect.width, window.innerWidth - 32),
          });
        }
      };
      const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
      observer?.observe(layout);
      window.addEventListener("resize", update);
      update();
      this.destroyRef.onDestroy(() => {
        observer?.disconnect();
        window.removeEventListener("resize", update);
      });
    });
    effect(() => {
      const program = this.state.program();
      untracked(() => {
        if (program && program !== this.imageSaveResponse) this.resetForms();
        this.imageSaveResponse = null;
      });
    });
    this.destroyRef.onDestroy(() => {
      const filePreview = this.imageEdit();
      if (filePreview?.file && filePreview.source) URL.revokeObjectURL(filePreview.source);
      this.confirmationCallback?.(false);
    });
  }
  @HostListener("window:resize") onResize(): void {
    this.mobile.set(window.innerWidth < 1000);
  }
  @HostListener("window:beforeunload", ["$event"]) onBeforeUnload(event: BeforeUnloadEvent): void {
    if (
      this.imageEdit()?.file ||
      this.dirty() ||
      this.saving() ||
      this.uploading() ||
      this.projectActionBusy() ||
      this.solutionActionBusy() ||
      this.projectFormStatus().busy ||
      this.criteriaStatus().busy ||
      this.expertsStatus().busy ||
      this.organizersStatus().busy ||
      this.registrationStatus().busy ||
      this.certificatesStatus().busy
    ) {
      event.preventDefault();
      event.returnValue = "";
    }
  }
  ngOnInit(): void {
    this.search.valueChanges
      .pipe(debounceTime(300), distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.submitSearch());
    this.router.events
      .pipe(
        filter(event => event instanceof NavigationEnd),
        startWith(null),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => {
        const raw =
          this.route.snapshot.data["managementSection"] ??
          this.route.snapshot.paramMap.get("section");
        const section = [
          "participants",
          "projects",
          "experts",
          "results",
          "analytics",
          "certificates",
          "settings",
          "evaluation",
        ].includes(raw)
          ? (raw as ManagementSection)
          : "participants";
        const q = this.route.snapshot.queryParamMap;
        const tab = q.get("tab");
        this.focusCases.set(tab === "project-form" && q.get("focus") === "cases");
        this.settingsTab.set(
          tab === "dates" ||
            tab === "materials" ||
            tab === "project-form" ||
            tab === "criteria" ||
            tab === "organizers" ||
            tab === "registration"
            ? tab
            : "basic",
        );
        this.section.set(section);
        this.allocation.set(section === "projects" && tab === "allocation");
        const expertId = Number(q.get("expert"));
        this.allocationExpertId.set(
          this.allocation() && Number.isSafeInteger(expertId) && expertId > 0 ? expertId : null,
        );
        const selectionKey = JSON.stringify([
          section,
          this.route.parent?.snapshot.paramMap.get("programId"),
          q.keys
            .filter(key => key !== "offset" && key !== "selected")
            .sort()
            .map(key => [key, q.getAll(key)]),
        ]);
        if (selectionKey !== this.selectionKey) {
          this.clearRows();
          this.projectActionRequest.set(null);
          this.participantRemoval.set(null);
          this.solutionRemovalRequest.set(null);
          this.tableError.set(null);
          this.selectionKey = selectionKey;
        }
        this.formError.set(null);
        const offset = Number(q.get("offset") ?? 0),
          id = Number(this.route.parent?.snapshot.paramMap.get("programId"));
        this.setParticipantExportScope(
          section === "participants" && Number.isSafeInteger(id) && id > 0 ? id : null,
        );
        if (!Number.isSafeInteger(id) || id < 1) return;
        const routeSearch = q.get("search") ?? "";
        const previous = this.state.context;
        const sameList = previous?.programId === id && previous.section === section;
        if (
          !sameList ||
          (routeSearch !== previous.query.search && routeSearch !== this.searchNavigation?.value)
        ) {
          this.search.setValue(routeSearch, { emitEvent: false });
        }
        const caseScope = q.get("case_scope");
        this.caseFilter.setValue(
          caseScope === "selected"
            ? `case:${q.get("case_name") ?? ""}`
            : caseScope === "without_case"
              ? "without_case"
              : "all",
          { emitEvent: false },
        );
        this.submissionFilter.setValue(q.get("submission") ?? "all", { emitEvent: false });
        this.evaluationFilter.setValue(q.get("evaluation") ?? "all", { emitEvent: false });
        this.regionFilter.setValue(
          q.get("region_scope") === "selected"
            ? `region:${q.get("region") ?? ""}`
            : q.get("region_scope") === "without_region"
              ? "without_region"
              : "all",
          { emitEvent: false },
        );
        const activity = q.get("activity");
        const activityMode =
          activity === "never"
            ? "inactive"
            : activity === "period" || activity === "active" || activity === "inactive"
              ? activity
              : "all";
        const order = q.get("order");
        this.activityOrder.set(order === "activity_asc" ? "activity_asc" : "activity_desc");
        this.activityFilter.setValue(activityMode, { emitEvent: false });
        this.activityFrom.setValue(q.get("activity_from") ?? "", { emitEvent: false });
        this.activityTo.setValue(q.get("activity_to") ?? "", { emitEvent: false });
        this.participantFilterCount.set(
          Number(this.regionFilter.value !== "all") + Number(activityMode !== "all"),
        );
        this.closeParticipantFilters();
        this.participantFilterError.set(null);
        this.projectFilterCount.set(
          Number(this.caseFilter.value !== "all") +
            Number(this.submissionFilter.value !== "all") +
            Number(this.evaluationFilter.value !== "all"),
        );
        this.closeProjectFilters();
        this.state.load({
          programId: id,
          section,
          linkId: Number(this.route.snapshot.paramMap.get("linkId")) || undefined,
          selectedId: Number(q.get("selected")) || undefined,
          query: {
            search: (q.get("search") ?? "").slice(0, 200),
            offset: Number.isSafeInteger(offset) && offset >= 0 ? offset : 0,
            limit: this.pageSize,
            evaluation:
              q.get("evaluation") === "evaluated"
                ? "evaluated"
                : q.get("evaluation") === "not_evaluated"
                  ? "not_evaluated"
                  : "all",
            submission:
              q.get("submission") === "submitted"
                ? "submitted"
                : q.get("submission") === "not_submitted"
                  ? "not_submitted"
                  : "all",
            caseScope:
              q.get("case_scope") === "selected"
                ? "selected"
                : q.get("case_scope") === "without_case"
                  ? "without_case"
                  : "all",
            caseName: q.get("case_name") ?? undefined,
            regionScope:
              q.get("region_scope") === "selected"
                ? "selected"
                : q.get("region_scope") === "without_region"
                  ? "without_region"
                  : "all",
            region: q.get("region") ?? undefined,
            activity: activityMode,
            order: this.activityOrder(),
            activityFrom: q.get("activity_from") ?? undefined,
            activityTo: q.get("activity_to") ?? undefined,
          },
        });
      });
  }
  changeQuery(patch: Record<string, string | number | null>): Promise<boolean> {
    return this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { ...patch, selected: null },
      queryParamsHandling: "merge",
    });
  }
  submitSearch(): void {
    const navigation = { value: this.search.value.trim() };
    this.searchNavigation = navigation;
    void this.changeQuery({ search: navigation.value || null, offset: 0 }).finally(() => {
      if (this.searchNavigation === navigation) this.searchNavigation = null;
    });
  }
  page(delta: number): void {
    void this.changeQuery({ offset: Math.max(0, this.offset() + delta * this.pageSize) });
  }
  sortByActivity(order: "activity_asc" | "activity_desc"): void {
    void this.changeQuery({
      order,
      offset: 0,
    });
  }
  openProjectFilters(): void {
    const q = this.state.context?.query;
    this.caseFilter.setValue(
      q?.caseScope === "selected"
        ? `case:${q.caseName ?? ""}`
        : q?.caseScope === "without_case"
          ? "without_case"
          : "all",
    );
    this.submissionFilter.setValue(q?.submission ?? "all");
    this.evaluationFilter.setValue(q?.evaluation ?? "all");
    this.projectFiltersOpen.set(true);
  }
  closeProjectFilters(): void {
    this.projectFiltersOpen.set(false);
  }
  resetProjectFilterDraft(): void {
    this.caseFilter.setValue("all");
    this.submissionFilter.setValue("all");
    this.evaluationFilter.setValue("all");
  }
  applyProjectFilters(): void {
    const key = this.caseFilter.value;
    void this.changeQuery({
      case_scope: key.startsWith("case:")
        ? "selected"
        : key === "without_case"
          ? "without_case"
          : null,
      case_name: key.startsWith("case:") ? key.slice(5) : null,
      submission: this.state.program()?.isCompetitive ? this.submissionFilter.value : null,
      evaluation: this.state.program()?.isCompetitive ? this.evaluationFilter.value : null,
      offset: 0,
    });
    this.closeProjectFilters();
  }
  exportProjects(): void {
    const ctx = this.state.context;
    if (!ctx || this.exportingProjects() || !this.count()) return;
    this.exportingProjects.set(true);
    this.state.api
      .exportProjects(ctx.programId, { ...ctx.query, search: this.search.value.trim() })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.exportingProjects.set(false)),
      )
      .subscribe({
        next: file => {
          saveAs(file, `program-${ctx.programId}-projects.xlsx`);
          if (this.state.context?.programId === ctx.programId && this.section() === "projects")
            this.snackbar.success("Excel с проектами по текущим фильтрам готов.");
        },
        error: () => {
          if (this.state.context?.programId === ctx.programId && this.section() === "projects")
            this.snackbar.error("Не удалось выгрузить проекты. Повторите попытку.");
        },
      });
  }
  openParticipantFilters(): void {
    const q = this.state.context?.query;
    this.regionFilter.setValue(
      q?.regionScope === "selected"
        ? `region:${q.region ?? ""}`
        : q?.regionScope === "without_region"
          ? "without_region"
          : "all",
    );
    this.activityFilter.setValue(q?.activity === "never" ? "inactive" : (q?.activity ?? "all"));
    this.activityFrom.setValue(q?.activityFrom ?? "");
    this.activityTo.setValue(q?.activityTo ?? "");
    this.participantFilterError.set(null);
    this.participantFiltersOpen.set(true);
  }
  closeParticipantFilters(): void {
    this.participantFiltersOpen.set(false);
    this.participantFilterError.set(null);
  }
  resetParticipantFilterDraft(): void {
    this.regionFilter.setValue("all");
    this.activityFilter.setValue("all");
    this.activityFrom.setValue("");
    this.activityTo.setValue("");
    this.participantFilterError.set(null);
  }
  applyParticipantFilters(): void {
    const mode = this.activityFilter.value,
      from = this.activityFrom.value,
      to = this.activityTo.value;
    if (mode === "period" && ((!from && !to) || (from && to && from > to))) {
      this.participantFilterError.set(
        !from && !to
          ? "Укажите начало или конец периода."
          : "Конец периода должен быть не раньше начала.",
      );
      return;
    }
    this.participantFilterError.set(null);
    const region = this.regionFilter.value;
    void this.changeQuery({
      region_scope: region.startsWith("region:")
        ? "selected"
        : region === "without_region"
          ? "without_region"
          : null,
      region: region.startsWith("region:") ? region.slice(7) : null,
      activity: mode === "all" ? null : mode,
      activity_from: mode === "period" ? from || null : null,
      activity_to: mode === "period" ? to || null : null,
      offset: 0,
    });
    this.closeParticipantFilters();
  }
  resetListFilters(): void {
    void this.changeQuery({
      search: null,
      case_scope: null,
      case_name: null,
      submission: null,
      evaluation: null,
      region_scope: null,
      region: null,
      activity: null,
      activity_from: null,
      activity_to: null,
      offset: 0,
    });
  }
  exportParticipants(): void {
    const ctx = this.state.context;
    if (
      !ctx ||
      ctx.programId !== this.participantExportProgramId ||
      this.participantExportBusy() ||
      this.participantFilterError()
    )
      return;
    this.createParticipantExport(
      ctx.programId,
      this.state.api.exportParticipants(ctx.programId, {
        ...ctx.query,
        search: this.search.value.trim(),
      }),
    );
  }
  private setParticipantExportScope(programId: number | null): void {
    if (this.participantExportProgramId === programId) return;
    this.participantExportScopeChanged.next();
    this.participantExportProgramId = programId;
    this.participantExportJob.set(null);
    this.participantExportStatusError.set(false);
    this.refreshParticipantExport();
  }
  refreshParticipantExport(): void {
    const programId = this.participantExportProgramId;
    if (
      programId === null ||
      this.loadingParticipantExport() ||
      this.exportingParticipants() ||
      (this.participantExportJob()?.status === "queued" && !this.participantExportStatusError())
    )
      return;
    this.loadingParticipantExport.set(true);
    this.participantExportStatusError.set(false);
    this.trackParticipantExport(
      programId,
      this.latestParticipantExport(programId).pipe(
        finalize(() => this.loadingParticipantExport.set(false)),
      ),
    );
  }
  private latestParticipantExport(programId: number): Observable<ParticipantExportJob | null> {
    return this.state.api.latestParticipantExport(programId).pipe(map(response => response.job));
  }
  private createParticipantExport(
    programId: number,
    request: Observable<ParticipantExportJob>,
  ): void {
    this.exportingParticipants.set(true);
    this.participantExportStatusError.set(false);
    let requestedJobId: string | null = null;
    const start = request.pipe(
      tap(job => {
        requestedJobId = job.id;
        if (job.status === "queued") this.snackbar.info("Выгрузка поставлена в очередь");
      }),
      catchError((error: HttpErrorResponse) => {
        if (error.status === 409 && error.error?.code === "export_in_progress") {
          this.snackbar.info("Уже запущена выгрузка. Дождитесь ее завершения.");
          return this.latestParticipantExport(programId);
        }
        this.snackbar.error(
          userErrorMessage(
            error.error?.detail,
            "Не удалось выгрузить участников. Повторите попытку.",
          ),
        );
        return EMPTY;
      }),
      finalize(() => this.exportingParticipants.set(false)),
    );
    this.trackParticipantExport(programId, start, job => {
      if (job.status === "ready" && job.id === requestedJobId) {
        this.snackbar.success("Excel с участниками готов.");
        this.downloadParticipantExport();
      }
    });
  }
  private trackParticipantExport(
    programId: number,
    start: Observable<ParticipantExportJob | null>,
    onJob?: (job: ParticipantExportJob) => void,
  ): void {
    start
      .pipe(
        expand(job =>
          job?.status === "queued"
            ? timer(PARTICIPANT_EXPORT_POLL_INTERVAL).pipe(
                switchMap(() => this.state.api.participantExportStatus(programId, job.id)),
              )
            : EMPTY,
        ),
        takeUntil(this.participantExportScopeChanged),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: job => {
          this.participantExportJob.set(job);
          if (job) onJob?.(job);
        },
        error: () => this.participantExportStatusError.set(true),
      });
  }
  downloadParticipantExport(): void {
    const programId = this.participantExportProgramId;
    const job = this.participantExportJob();
    if (programId === null || job?.status !== "ready" || this.downloadingParticipantExport())
      return;
    this.downloadingParticipantExport.set(true);
    this.state.api
      .downloadParticipantExport(programId, job.id)
      .pipe(
        takeUntil(this.participantExportScopeChanged),
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.downloadingParticipantExport.set(false)),
      )
      .subscribe({
        next: file => saveAs(file, `program-${programId}-participants.xlsx`),
        error: (error: HttpErrorResponse) => {
          if (error.status === 410) {
            this.participantExportJob.set({ ...job, status: "expired" });
            return;
          }
          if (error.status === 404 || error.status === 409) {
            this.participantExportJob.set(null);
            this.refreshParticipantExport();
          }
          this.snackbar.error("Не удалось скачать Excel. Повторите попытку.");
        },
      });
  }
  clearRows(): void {
    ++this.selectionSequence;
    this.selectingRows.set(false);
    this.selectedRows.set(new Set());
    this.selectedProjects.set(new Map());
  }
  toggleRow(row: ManagementParticipant | ManagementProject): void {
    if (this.state.pending() || this.selectingRows() || this.removingParticipants()) return;
    const ids = new Set(this.selectedRows()),
      projects = new Map(this.selectedProjects());
    if (ids.has(row.id)) {
      ids.delete(row.id);
      projects.delete(row.id);
    } else {
      ids.add(row.id);
      if ("projectId" in row)
        projects.set(row.id, {
          id: row.id,
          projectId: row.projectId,
          submitted: row.submitted,
          caseName: row.caseName,
          draft: !!row.draft,
        });
    }
    this.selectedRows.set(ids);
    this.selectedProjects.set(projects);
  }
  selectAllRows(): void {
    const ctx = this.state.context,
      kind = this.section();
    if (
      !ctx ||
      (kind !== "participants" && kind !== "projects") ||
      this.selectingRows() ||
      this.state.pending()
    )
      return;
    if (this.allRowsSelected()) {
      this.clearRows();
      return;
    }
    const key = this.selectionKey,
      seq = ++this.selectionSequence;
    this.selectingRows.set(true);
    this.tableError.set(null);
    this.state.api
      .selection(ctx.programId, kind, ctx.query)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          if (seq === this.selectionSequence) this.selectingRows.set(false);
        }),
      )
      .subscribe({
        next: result => {
          if (key !== this.selectionKey || seq !== this.selectionSequence) return;
          this.selectedRows.set(new Set(result.ids));
          this.selectedProjects.set(new Map((result.projects ?? []).map(p => [p.id, p])));
        },
        error: () => {
          if (seq === this.selectionSequence)
            this.snackbar.error("Не удалось выбрать все записи. Повторите попытку.");
        },
      });
  }
  assignSelectedProjects(): void {
    if (!this.selectedRows().size || this.assignmentReason()) return;
    const id = this.state.program()!.id;
    this.assignmentSelection.set(
      id,
      [...this.selectedProjects().values()].map(p => p.projectId),
    );
    void this.router.navigate([this.paths.program.management(id, "projects")], {
      queryParams: { tab: "allocation" },
    });
  }
  openExperts(): void {
    const programId = this.state.program()?.id;
    if (programId)
      void this.router.navigateByUrl(this.paths.program.management(programId, "experts"));
  }
  exportSelectedParticipants(): void {
    const ctx = this.state.context;
    const ids = this.selectedRowIds();
    if (
      !ctx ||
      ctx.programId !== this.participantExportProgramId ||
      !ids.length ||
      this.participantExportBusy()
    )
      return;
    this.tableError.set(null);
    this.createParticipantExport(
      ctx.programId,
      this.state.api.exportSelectedParticipants(ctx.programId, ids),
    );
  }
  previewParticipantRemoval(ids: number[]): void {
    const ctx = this.state.context;
    if (!ctx || !ids.length || this.removingParticipants() || this.solutionActionBusy()) return;
    if (this.state.program()?.solutionStorageMode === "solution") {
      this.solutionRemovalRequest.set({ programId: ctx.programId, ids: [...ids] });
      return;
    }
    const key = this.selectionKey;
    this.removingParticipants.set(true);
    this.tableError.set(null);
    this.state.api
      .previewParticipantRemoval(ctx.programId, ids)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.removingParticipants.set(false)),
      )
      .subscribe({
        next: preview => {
          if (key === this.selectionKey) this.participantRemoval.set({ ids, preview });
        },
        error: e => {
          if (key === this.selectionKey) this.showParticipantRemovalError(e);
        },
      });
  }
  cancelParticipantRemoval(): void {
    if (!this.removingParticipants()) this.participantRemoval.set(null);
  }
  removeParticipants(): void {
    const removal = this.participantRemoval(),
      ctx = this.state.context;
    if (!removal || !ctx || this.removingParticipants()) return;
    this.removingParticipants.set(true);
    this.tableError.set(null);
    this.state.api
      .removeParticipants(ctx.programId, removal.ids, removal.preview.previewToken)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.removingParticipants.set(false)),
      )
      .subscribe({
        next: result => {
          this.participantRemoval.set(null);
          this.clearRows();
          this.snackbar.success(`Удалено участников из программы: ${result.removed}.`);
          const lastOffset =
            Math.max(0, Math.ceil((this.count() - result.removed) / this.pageSize) - 1) *
            this.pageSize;
          if (this.offset() > lastOffset) void this.changeQuery({ offset: lastOffset });
          else this.state.retry();
        },
        error: e => {
          this.participantRemoval.set(null);
          this.showParticipantRemovalError(e);
        },
      });
  }
  private showParticipantRemovalError(error: HttpErrorResponse): void {
    const message = this.errorMessage(error);
    if (error.status >= 400 && error.status < 500) this.tableError.set(message);
    else this.snackbar.error(message);
  }
  solutionRegistrationsRemoved(count: number): void {
    this.solutionRemovalRequest.set(null);
    this.clearRows();
    this.snackbar.success(`Удалено участников из программы: ${count}.`);
    const lastOffset =
      Math.max(0, Math.ceil((this.count() - count) / this.pageSize) - 1) * this.pageSize;
    if (this.offset() > lastOffset) void this.changeQuery({ offset: lastOffset });
    else this.state.retry();
  }
  projectActions(project: ManagementProject): RowAction[] {
    const competitive = this.state.program()?.isCompetitive;
    const actions: RowAction[] = [
      { id: "team", label: "Посмотреть команду" },
      {
        id: "evaluation",
        label: "Перейти к оценке",
        routerLink: this.evaluationPath(project.id),
        queryParams: { ...this.returnQuery(), selected: project.id },
        disabled: !competitive || !project.submitted,
        reason: !competitive
          ? "В программе нет оценивания"
          : !project.submitted
            ? "Решение еще не сдано"
            : undefined,
      },
    ];
    const presentation = this.href(project.presentationUrl);
    if (presentation)
      actions.push({ id: "presentation", label: "Открыть презентацию", href: presentation });
    actions.push(
      {
        id: "change_case",
        label: "Сменить кейс",
        disabled: !this.state.projects()?.caseOptions.length,
        reason: "В программе не настроены кейсы",
      },
      {
        id: "submit",
        label: "Сдать решение",
        disabled: !competitive || project.submitted,
        reason: project.submitted ? "Решение уже сдано" : "В программе нет сдачи решений",
      },
      { id: "detach", label: "Открепить от программы", destructive: true },
    );
    return actions;
  }
  projectAction(project: ManagementProject, event: RowActionEvent): void {
    if (event.id === "team") {
      this.state.select(project);
      this.openTeam(event.trigger);
    } else if (["change_case", "detach", "submit"].includes(event.id)) {
      this.openProjectAction(
        event.id as ManagementProjectAction,
        [project.id],
        project.name,
        event.trigger,
      );
    }
  }
  openProjectAction(
    action: ManagementProjectAction,
    ids = this.selectedRowIds(),
    projectName?: string,
    trigger?: HTMLElement,
  ): void {
    const context = this.state.context;
    if (!context || !ids.length || this.projectActionBusy()) return;
    this.projectActionTrigger =
      trigger ??
      (this.managementLayout()?.nativeElement.ownerDocument.activeElement as HTMLElement | null);
    this.projectActionRequest.set({
      programId: context.programId,
      action,
      ids: [...ids],
      projectName,
    });
  }
  projectActionCompleted(result: ProjectActionDone): void {
    const context = this.state.context;
    if (!context || context.programId !== result.programId || this.section() !== "projects") return;
    this.projectActionRequest.set(null);
    this.clearRows();
    this.snackbar.success(
      result.action === "change_case"
        ? "Кейс проекта изменен."
        : result.action === "detach"
          ? "Проект откреплен от программы."
          : `Сдано решений: ${result.changedCount}.`,
    );
    const leavesSelection =
      result.action === "detach" ||
      (result.action === "change_case" && context.query.caseScope !== "all") ||
      (result.action === "submit" && context.query.submission === "not_submitted");
    const remaining = this.count() - (leavesSelection ? result.changedCount : 0);
    const lastOffset = Math.max(0, Math.ceil(remaining / this.pageSize) - 1) * this.pageSize;
    if (this.offset() > lastOffset) void this.changeQuery({ offset: lastOffset });
    else this.state.retry();
  }
  closeProjectAction(): void {
    if (this.projectActionBusy()) return;
    const trigger = this.projectActionTrigger;
    this.projectActionTrigger = null;
    this.projectActionRequest.set(null);
    afterNextRender(
      () => {
        setTimeout(() => {
          if (trigger?.isConnected) trigger.focus({ preventScroll: true });
        });
      },
      { injector: this.injector },
    );
  }
  materialActions(): RowAction[] {
    return [
      { id: "edit", label: "Изменить" },
      { id: "delete", label: "Удалить", destructive: true },
    ];
  }
  materialAction(material: ManagementMaterial, event: RowActionEvent): void {
    if (event.id === "edit") this.editMaterial(material);
    else if (event.id === "delete") void this.deleteMaterial(material);
  }
  participantActions(person: ManagementParticipant): RowAction[] {
    const actions: RowAction[] = [
      {
        id: "profile",
        label: "Открыть профиль",
        routerLink: this.paths.profile.detail(person.userId),
      },
    ];
    if (person.registrationAnswers?.length)
      actions.push({ id: "answers", label: "Посмотреть анкету" });
    actions.push({ id: "remove", label: "Удалить из программы", destructive: true });
    return actions;
  }
  participantAction(person: ManagementParticipant, event: RowActionEvent): void {
    if (event.id === "answers") this.participantAnswers.set(person);
    else if (event.id === "remove") this.previewParticipantRemoval([person.id]);
  }
  openTeam(event: Event | HTMLElement): void {
    this.teamTrigger = event instanceof HTMLElement ? event : (event.currentTarget as HTMLElement);
    this.state.openTeam();
    afterNextRender(() => this.document.getElementById("management-team-heading")?.focus(), {
      injector: this.injector,
    });
  }
  closeTeam(): void {
    this.state.closeTeam();
    afterNextRender(() => this.teamTrigger?.focus({ preventScroll: true }), {
      injector: this.injector,
    });
  }
  evaluationPath(linkId: number): string {
    return `${AppRoutes.program.management(this.state.program()!.id, "projects")}/${linkId}/evaluation`;
  }
  returnQuery(): Record<string, string | number> {
    return {
      ...this.route.snapshot.queryParams,
      selected: this.state.selected()?.id ?? Number(this.route.snapshot.paramMap.get("linkId")),
    };
  }
  dirty(): boolean {
    return (
      this.basicForm.dirty ||
      this.datesForm.dirty ||
      this.materialForm.dirty ||
      this.projectFormStatus().dirty ||
      this.criteriaStatus().dirty ||
      this.expertsStatus().dirty ||
      this.organizersStatus().dirty ||
      this.registrationStatus().dirty ||
      this.certificatesStatus().dirty
    );
  }
  async canLeave(): Promise<boolean> {
    if (
      this.imageEdit() ||
      this.saving() ||
      this.removingParticipants() ||
      this.projectActionBusy() ||
      this.solutionActionBusy() ||
      this.uploading() ||
      this.projectFormStatus().busy ||
      this.criteriaStatus().busy ||
      this.expertsStatus().busy ||
      this.organizersStatus().busy ||
      this.registrationStatus().busy ||
      this.certificatesStatus().busy
    )
      return false;
    if (!this.dirty()) return true;
    const projectForm = this.projectForm();
    const yes = await this.confirm(
      "Есть несохраненные изменения",
      "При выходе изменения будут потеряны.",
      "Выйти без сохранения",
      true,
      projectForm?.dirty() && projectForm.canSave() ? () => projectForm.save() : undefined,
    );
    if (yes) {
      this.basicForm.markAsPristine();
      this.datesForm.markAsPristine();
      this.materialForm.markAsPristine();
      this.editingMaterial.set(null);
      this.projectForm()?.discard();
      this.solutionForm()?.discard();
      this.projectFormStatus.set({ dirty: false, busy: false });
      this.criteriaForm()?.discard();
      this.criteriaStatus.set({ dirty: false, busy: false });
      this.expertsForm()?.discard();
      this.solutionExpertsForm()?.discard();
      this.expertsStatus.set({ dirty: false, busy: false });
      this.organizersForm()?.discard();
      this.organizersStatus.set({ dirty: false, busy: false });
      this.registrationForm()?.discard();
      this.registrationStatus.set({ dirty: false, busy: false });
      this.certificatesForm()?.discard();
      this.certificatesStatus.set({ dirty: false, busy: false });
    }
    return yes;
  }
  async reload(): Promise<void> {
    if (await this.canLeave()) this.state.retry();
  }
  resetForms(): void {
    const p = this.state.program();
    if (!p) return;
    this.basicForm.reset({
      name: p.name,
      city: p.city,
      description: p.description ?? "",
      imageAddress: p.imageAddress ?? "",
      coverImageAddress: p.coverImageAddress ?? "",
      mobileCoverImageAddress: p.mobileCoverImageAddress ?? "",
      imageFraming: programImageFraming(p.imageFraming),
      advertisementImageAddress: p.advertisementImageAddress ?? "",
      presentationAddress: p.presentationAddress ?? "",
      landingUrl: p.landingUrl ?? "",
    });
    this.datesForm.reset({
      datetimeStarted: toMoscowInput(p.datetimeStarted),
      datetimeRegistrationEnds: toMoscowInput(p.datetimeRegistrationEnds),
      datetimeProjectSubmissionEnds: toMoscowInput(p.datetimeProjectSubmissionEnds),
      datetimeEvaluationEnds: toMoscowInput(p.datetimeEvaluationEnds),
      datetimeFinished: toMoscowInput(p.datetimeFinished),
    });
    for (const name of [
      "datetimeStarted",
      "datetimeRegistrationEnds",
      "datetimeFinished",
    ] as const) {
      const control = this.datesForm.controls[name];
      control.setValidators(p.draft ? [] : [Validators.required]);
      control.updateValueAndValidity({ emitEvent: false });
    }
  }
  dateError(field: string): string | null {
    const values = this.datesForm.getRawValue();
    const timestamp = (value: string | null) => (value ? Date.parse(`${value}+03:00`) : Number.NaN);
    const start = timestamp(values.datetimeStarted),
      finish = timestamp(values.datetimeFinished),
      registration = timestamp(values.datetimeRegistrationEnds);
    if (field === "datetimeFinished" && finish <= start)
      return "Окончание программы должно быть позже начала.";
    if (field === "datetimeRegistrationEnds" && registration > finish)
      return "Регистрация должна завершиться не позже окончания программы.";
    return null;
  }
  async returnToDraft(): Promise<void> {
    const program = this.state.program();
    if (
      !program ||
      program.draft ||
      this.saving() ||
      this.uploading() ||
      this.state.pending() ||
      this.dirty() ||
      this.confirmation()
    )
      return;
    const yes = await this.confirm(
      "Вернуть программу в черновик?",
      "Программа исчезнет из каталога и станет недоступна участникам. Участники, заявки, решения и оценки сохранятся. Программу можно будет опубликовать снова через подготовку к запуску.",
      "Вернуть в черновик",
    );
    if (
      !yes ||
      this.destroyRef.destroyed ||
      this.saving() ||
      this.uploading() ||
      this.dirty() ||
      this.state.program()?.id !== program.id ||
      this.state.program()?.updatedAt !== program.updatedAt
    )
      return;
    this.saving.set(true);
    this.returningToDraft.set(true);
    this.formError.set(null);
    this.basicForm.disable({ emitEvent: false });
    this.state.api
      .returnToDraft(program.id, program.updatedAt)
      .pipe(
        finalize(() => {
          this.basicForm.enable({ emitEvent: false });
          this.saving.set(false);
          this.returningToDraft.set(false);
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: result => {
          if (this.state.program()?.id !== program.id) return;
          this.state.program.set(result);
          this.snackbar.success("Изменения сохранены.");
          afterNextRender(() => this.document.getElementById("program-launch-link")?.focus(), {
            injector: this.injector,
          });
        },
        error: (error: HttpErrorResponse) => {
          if (this.state.program()?.id === program.id) this.showSettingsRequestError(error);
        },
      });
  }
  save(confirmReopen = false): void {
    const p = this.state.program(),
      section = this.settingsTab();
    if (
      !p ||
      section === "materials" ||
      section === "project-form" ||
      section === "criteria" ||
      section === "organizers" ||
      section === "registration" ||
      this.saving() ||
      this.uploading()
    )
      return;
    const form = section === "basic" ? this.basicForm : this.datesForm;
    const dateError =
      section === "dates"
        ? this.dateFields.map(field => this.dateError(field.key)).find(Boolean)
        : null;
    if (form.invalid || dateError) {
      form.markAllAsTouched();
      this.formError.set(dateError || "Заполните обязательные поля.");
      return;
    }
    const body: ManagementSettingsWrite = { expectedUpdatedAt: p.updatedAt, confirmReopen };
    for (const [name, control] of Object.entries(form.controls))
      if (control.dirty)
        body[name] =
          section === "dates" && typeof control.value === "string"
            ? fromMoscowInput(control.value)
            : control.value;
    this.saving.set(true);
    this.formError.set(null);
    this.state.api
      .save(p.id, section, body)
      .pipe(
        finalize(() => this.saving.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: program => {
          this.state.program.set(program);
          this.resetForms();
          this.snackbar.success("Изменения сохранены.");
        },
        error: (error: HttpErrorResponse) => {
          if (error.error?.code === "reopen_confirmation_required") {
            const changed = Object.keys(body).filter(
              key => key !== "expectedUpdatedAt" && key !== "confirmReopen",
            );
            const submissionOnly =
              section === "dates" &&
              p.draft === false &&
              p.isCompetitive &&
              changed.length === 1 &&
              changed[0] === "datetimeProjectSubmissionEnds";
            void this.confirm(
              submissionOnly
                ? "Снова открыть прием решений?"
                : "Снова открыть прием или оценивание?",
              submissionOnly
                ? "Сохранение снова откроет прием решений."
                : userErrorMessage(
                    error.error.detail,
                    "Изменение сроков снова откроет прием или оценивание.",
                  ),
              submissionOnly ? "Открыть прием" : "Подтвердить и сохранить",
            ).then(yes => {
              if (yes) this.save(true);
            });
          } else this.showSettingsRequestError(error);
        },
      });
  }
  upload(event: Event, target: string): void {
    const input = event.target as HTMLInputElement,
      file = input.files?.[0];
    input.value = "";
    if (!file) return;
    this.uploadFile(file, target);
  }
  private uploadFile(file: File, target: string): void {
    if (this.saving() || this.uploading()) return;
    if (target === "material") {
      if (!this.editingMaterial() || this.materialForm.controls.mode.value !== "file") return;
      this.materialForm.controls.mode.markAsDirty();
      this.materialUploadingFileName.set(file.name);
    }
    if (target !== "material" && !file.type.startsWith("image/")) {
      this.formError.set("Выберите изображение.");
      return;
    }
    this.uploading.set(target);
    this.formError.set(null);
    this.files
      .uploadFile(file)
      .pipe(
        finalize(() => {
          if (target === "material") this.materialUploadingFileName.set("");
          this.uploading.set(null);
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: ({ url }) => {
          const control =
            target === "material" ? this.materialForm.controls.file : this.basicForm.get(target);
          control?.setValue(url);
          control?.markAsDirty();
          if (target === "material") this.materialFileName.set(file.name);
        },
        error: (error: HttpErrorResponse) =>
          this.formError.set(
            error.status === 413
              ? "Файл слишком большой. Выберите файл меньшего размера."
              : this.errorMessage(error),
          ),
      });
  }
  openImage(field: ProgramImageField): void {
    const program = this.state.program();
    if (!program || this.imageEdit() || this.saving() || this.uploading()) return;
    const item = [...this.coverFields, ...this.images].find(item => item.key === field);
    if (!item) return;
    const key = this.imageFrameKey(field);
    this.imageDropTarget.set(null);
    this.imageReady.set(false);
    this.imageError.set(null);
    this.imageEdit.set({
      programId: program.id,
      field,
      title:
        field === "coverImageAddress"
          ? "Обложка программы"
          : field === "mobileCoverImageAddress"
            ? "Обложка для телефона"
            : item.label,
      source: this.href(program[field] ?? null),
      file: null,
      frame: key ? programImageFraming(program.imageFraming)[key] : { ...DEFAULT_IMAGE_FRAME },
    });
  }

  selectImage(event: Event, field: ProgramImageField): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";
    if (file) this.previewImage(file, field);
  }

  onImageDragOver(event: DragEvent, field: ProgramImageField, inEditor = false): void {
    const transfer = event.dataTransfer;
    if (!transfer?.types.includes("Files")) return;
    event.preventDefault();
    const items = Array.from(transfer.items).filter(item => item.kind === "file");
    const acceptsFile =
      this.canDropImage(field, inEditor) &&
      items.length === 1 &&
      PROGRAM_IMAGE_TYPES.includes(items[0].type);
    transfer.dropEffect = acceptsFile ? "copy" : "none";
    this.imageDropTarget.set(acceptsFile ? field : null);
  }

  onImageDragLeave(event: DragEvent, field: ProgramImageField): void {
    const target = event.currentTarget as HTMLElement;
    if (event.relatedTarget instanceof Node && target.contains(event.relatedTarget)) return;
    if (this.imageDropTarget() === field) this.imageDropTarget.set(null);
  }

  onImageDrop(event: DragEvent, field: ProgramImageField, inEditor = false): void {
    const transfer = event.dataTransfer;
    if (!transfer || (!transfer.files.length && !transfer.types.includes("Files"))) return;
    event.preventDefault();
    this.imageDropTarget.set(null);
    if (transfer.files.length !== 1 || !this.canDropImage(field, inEditor)) return;
    this.previewImage(transfer.files[0], field);
  }

  private canDropImage(field: ProgramImageField, inEditor: boolean): boolean {
    if (this.saving() || this.uploading()) return false;
    const edit = this.imageEdit();
    return inEditor ? edit?.field === field : !edit && !this.basicForm.controls[field].value;
  }

  private previewImage(file: File, field: ProgramImageField): void {
    const supported = file.type
      ? PROGRAM_IMAGE_TYPES.includes(file.type)
      : PROGRAM_IMAGE_EXTENSIONS.test(file.name);
    if (!supported || this.saving() || this.uploading()) return;
    this.imageDropTarget.set(null);
    if (file.size > this.imageMaxSizeMb * 1024 ** 2) {
      this.oversizedImage.set({ field, inEditor: this.imageEdit()?.field === field });
      return;
    }
    this.oversizedImage.set(null);
    if (this.imageEdit()?.field !== field) this.openImage(field);
    const edit = this.imageEdit();
    if (!edit || edit.field !== field) return;
    if (edit.file && edit.source) URL.revokeObjectURL(edit.source);
    this.imageReady.set(false);
    this.imageError.set(null);
    this.imageEdit.set({
      ...edit,
      source: URL.createObjectURL(file),
      file,
      uploadedUrl: undefined,
      frame: { ...DEFAULT_IMAGE_FRAME },
    });
  }

  imageTooLarge(field: ProgramImageField, inEditor = false): boolean {
    const error = this.oversizedImage();
    return error?.field === field && error.inEditor === inEditor;
  }

  closeImage(): void {
    if (this.saving() || this.uploading()) return;
    this.discardImage();
  }

  private discardImage(): void {
    const edit = this.imageEdit();
    if (edit?.file && edit.source) URL.revokeObjectURL(edit.source);
    this.imageDropTarget.set(null);
    this.oversizedImage.set(null);
    this.imageEdit.set(null);
  }

  imageFrameKey(field: ProgramImageField): ProgramImageKey | null {
    return field === "advertisementImageAddress" ? null : IMAGE_FRAME_KEYS[field];
  }

  setImageFrame(frame: ProgramImageFrame): void {
    this.imageEdit.update(edit => (edit ? { ...edit, frame } : null));
  }

  saveImage(remove = false): void {
    const edit = this.imageEdit();
    const program = this.state.program();
    if (
      !edit ||
      !program ||
      program.id !== edit.programId ||
      this.saving() ||
      this.uploading() ||
      (!remove && !this.imageReady())
    )
      return;

    const key = this.imageFrameKey(edit.field);
    const framing = programImageFraming(program.imageFraming);
    if (key) framing[key] = remove ? { ...DEFAULT_IMAGE_FRAME } : edit.frame;
    if (key === "cover" && (remove || edit.file) && !program.mobileCoverImageAddress)
      framing.mobileCover = { ...DEFAULT_IMAGE_FRAME };

    this.saving.set(true);
    this.imageError.set(null);
    const address =
      edit.uploadedUrl ??
      (remove || !edit.file ? (remove ? "" : (program[edit.field] ?? "")) : null);
    const upload$ =
      address === null && edit.file ? this.files.uploadFile(edit.file) : of({ url: address ?? "" });
    upload$
      .pipe(
        switchMap(({ url }) => {
          if (edit.file && !remove)
            this.imageEdit.update(current => (current ? { ...current, uploadedUrl: url } : null));
          return this.state.api.save(program.id, "basic", {
            expectedUpdatedAt: program.updatedAt,
            [edit.field]: remove ? "" : url,
            ...(key ? { imageFraming: framing } : {}),
          });
        }),
        finalize(() => this.saving.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: updated => {
          if (this.state.program()?.id !== edit.programId) return;
          this.imageSaveResponse = updated;
          this.state.program.set(updated);
          this.basicForm.controls[edit.field].setValue(updated[edit.field] ?? "");
          if (key)
            this.basicForm.controls.imageFraming.setValue(
              programImageFraming(updated.imageFraming),
            );
          this.discardImage();
        },
        error: (error: HttpErrorResponse) =>
          this.imageError.set(
            error.status === 413
              ? "Файл слишком большой. Выберите файл меньшего размера."
              : this.errorMessage(error),
          ),
      });
  }
  onMaterialDragEnter(event: DragEvent): void {
    if (!event.dataTransfer?.types.includes("Files")) return;
    event.preventDefault();
    if (this.materialForm.controls.mode.value !== "file") return;
    this.materialDragDepth++;
    if (!this.saving() && !this.uploading()) this.materialDragActive.set(true);
  }
  onMaterialDragOver(event: DragEvent): void {
    if (!event.dataTransfer?.types.includes("Files")) return;
    event.preventDefault();
    event.dataTransfer.dropEffect =
      this.materialForm.controls.mode.value !== "file" || this.saving() || this.uploading()
        ? "none"
        : "copy";
  }
  onMaterialDragLeave(): void {
    this.materialDragDepth = Math.max(0, this.materialDragDepth - 1);
    if (!this.materialDragDepth) this.materialDragActive.set(false);
  }
  onMaterialDrop(event: DragEvent): void {
    const files = event.dataTransfer?.files;
    this.resetMaterialDrag();
    if (!event.dataTransfer?.types.includes("Files")) return;
    event.preventDefault();
    event.stopPropagation();
    if (
      !this.editingMaterial() ||
      this.materialForm.controls.mode.value !== "file" ||
      this.saving() ||
      this.uploading()
    )
      return;
    if (files?.length !== 1) {
      this.formError.set("Добавляйте по одному файлу в каждый материал.");
      return;
    }
    this.uploadFile(files[0], "material");
  }
  private resetMaterialDrag(): void {
    this.materialDragDepth = 0;
    this.materialDragActive.set(false);
  }
  editMaterial(material: ManagementMaterial | "new"): void {
    this.resetMaterialDrag();
    const file = material === "new" ? null : material.file;
    this.materialFileName.set(file ? file.name + (file.extension ? "." + file.extension : "") : "");
    this.editingMaterial.set(material);
    this.formError.set(null);
    this.materialForm.reset(
      material === "new"
        ? { title: "", mode: "link", url: "", file: "" }
        : {
            title: material.title,
            mode: material.file ? "file" : "link",
            url: material.file ? "" : material.url,
            file: material.file?.link ?? "",
          },
    );
  }
  async closeMaterial(): Promise<void> {
    if (this.saving() || this.uploading()) return;
    this.resetMaterialDrag();
    if (
      this.materialForm.dirty &&
      !(await this.confirm(
        "Закрыть без сохранения?",
        "Изменения материала будут потеряны.",
        "Закрыть без сохранения",
        true,
      ))
    )
      return;
    this.editingMaterial.set(null);
    this.materialForm.markAsPristine();
    this.formError.set(null);
  }
  saveMaterial(): void {
    const p = this.state.program(),
      current = this.editingMaterial(),
      value = this.materialForm.getRawValue();
    if (!p || !current || this.saving() || this.uploading()) return;
    if (this.materialForm.invalid || !(value.mode === "file" ? value.file : value.url)) {
      this.formError.set("Укажите название и файл или ссылку.");
      return;
    }
    this.saving.set(true);
    this.formError.set(null);
    this.state.api
      .saveMaterial(
        p.id,
        {
          title: value.title,
          url: value.mode === "link" ? value.url : null,
          file: value.mode === "file" ? value.file : null,
          expectedUpdatedAt: current === "new" ? undefined : current.updatedAt,
        },
        current === "new" ? undefined : current.id,
      )
      .pipe(
        finalize(() => this.saving.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: material => {
          this.state.program.update(p =>
            p
              ? {
                  ...p,
                  materials: [...p.materials.filter(m => m.id !== material.id), material].sort(
                    (a, b) => a.id - b.id,
                  ),
                }
              : p,
          );
          this.editingMaterial.set(null);
          this.materialForm.markAsPristine();
          this.snackbar.success("Изменения сохранены.");
        },
        error: (error: HttpErrorResponse) => this.showSettingsRequestError(error),
      });
  }
  async deleteMaterial(material: ManagementMaterial): Promise<void> {
    const p = this.state.program();
    if (
      !p ||
      this.saving() ||
      !(await this.confirm(
        "Удалить материал?",
        `«${material.title}» исчезнет из программы. Исходный файл сохранится.`,
        "Удалить материал",
      ))
    )
      return;
    this.saving.set(true);
    this.formError.set(null);
    this.state.api
      .deleteMaterial(p.id, material)
      .pipe(
        finalize(() => this.saving.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: () => {
          this.state.program.update(p =>
            p ? { ...p, materials: p.materials.filter(m => m.id !== material.id) } : p,
          );
          this.snackbar.success("Изменения сохранены.");
        },
        error: (error: HttpErrorResponse) => this.showSettingsRequestError(error),
      });
  }
  private confirm(
    title: string,
    text: string,
    label: string,
    safeCancel = false,
    saveBeforeLeaving?: () => Promise<boolean>,
  ): Promise<boolean> {
    this.confirmationCallback?.(false);
    this.confirmation.set({ title, text, label, safeCancel, canSave: !!saveBeforeLeaving });
    if (this.editingMaterial()) {
      // The modal stays open when the confirmation replaces the material form.
      afterNextRender(
        () => this.document.getElementById("management-confirmation-cancel")?.focus(),
        { injector: this.injector },
      );
    }
    return new Promise(resolve => {
      this.confirmationCallback = choice => {
        if (choice === "save" && saveBeforeLeaving) {
          void saveBeforeLeaving().then(resolve, () => resolve(false));
        } else {
          resolve(choice === true);
        }
      };
    });
  }
  resolveConfirmation(choice: boolean | "save"): void {
    const callback = this.confirmationCallback;
    this.confirmationCallback = null;
    this.confirmation.set(null);
    callback?.(choice);
  }
  dismissModal(): void {
    if (this.confirmation()) this.resolveConfirmation(false);
    else void this.closeMaterial();
  }
  private showSettingsRequestError(error: HttpErrorResponse): void {
    const message = this.errorMessage(error);
    if (error.status >= 400 && error.status < 500) this.formError.set(message);
    else this.snackbar.error(message);
  }
  errorMessage(error: HttpErrorResponse | null): string {
    if (error?.status === 403) return "У вас нет доступа к управлению этой программой.";
    if (error?.status === 401) return "Войдите в аккаунт, чтобы продолжить.";
    if (error?.status === 404) return "Программа или выбранный объект не найдены.";
    if (error?.status === 409)
      return userErrorMessage(
        error.error?.detail,
        "Данные изменились. Обновите страницу перед сохранением.",
      );
    if (error?.status === 400)
      return "Проверьте введенные значения и ссылки. Изменения сохранены в форме.";
    return "Не удалось выполнить запрос. Проверьте соединение и повторите попытку.";
  }
}
