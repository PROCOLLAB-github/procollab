/** @format */

import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  HostListener,
  inject,
  signal,
  viewChild,
} from "@angular/core";
import { HttpErrorResponse } from "@angular/common/http";
import { FormBuilder, ReactiveFormsModule, Validators } from "@angular/forms";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import {
  BehaviorSubject,
  catchError,
  combineLatest,
  defer,
  EMPTY,
  finalize,
  forkJoin,
  map,
  Observable,
  of,
  switchMap,
} from "rxjs";
import { AlertDirective, ButtonDirective, FieldDirective } from "@uilib";
import { AppRoutes } from "@api/paths/app-routes";
import { ProgramLaunchUseCase } from "@api/program/use-cases/program-launch.use-case";
import {
  ProgramLaunchBasicSettings,
  ProgramLaunchCases,
  ProgramLaunchDates,
  ProgramLaunchSettings,
} from "@domain/program/program-launch-settings.model";
import { evaluationError } from "@utils/evaluation-workspace";
import { ProgramManagementHeaderComponent } from "./management-header.component";
import { ManagementProjectFieldsComponent } from "./project-fields.component";
import { ProgramMaterialsComponent } from "./program-materials.component";
import { ManagementOrganizersComponent } from "./organizers/organizers.component";
import { ManagementRegistrationComponent } from "./registration/registration.component";

const BASIC_FIELDS = [
  { key: "name", label: "Название программы", maxLength: 255 },
  { key: "city", label: "Город", maxLength: 255 },
  { key: "tag", label: "Метка программы", maxLength: 255 },
  { key: "imageAddress", label: "Ссылка на логотип", type: "url" },
  { key: "coverImageAddress", label: "Ссылка на обложку", type: "url" },
  { key: "mobileCoverImageAddress", label: "Ссылка на мобильную обложку", type: "url" },
  { key: "advertisementImageAddress", label: "Ссылка на изображение для анонса", type: "url" },
  { key: "presentationAddress", label: "Ссылка на положение о программе", type: "url" },
  { key: "landingUrl", label: "Ссылка на сайт программы", type: "url" },
] as const satisfies readonly {
  key: keyof ProgramLaunchBasicSettings;
  label: string;
  type?: string;
  maxLength?: number;
}[];

const DATE_FIELDS = [
  { key: "datetimeStarted", label: "Начало программы" },
  { key: "datetimeRegistrationEnds", label: "Окончание регистрации" },
  { key: "datetimeProjectSubmissionEnds", label: "Окончание приёма проектов" },
  { key: "datetimeEvaluationEnds", label: "Окончание оценивания" },
  { key: "datetimeFinished", label: "Окончание программы" },
] as const satisfies readonly { key: keyof ProgramLaunchDates; label: string }[];

const SETTINGS_TABS = [
  { id: "basic", label: "Страница" },
  { id: "dates", label: "Сроки" },
  { id: "registration", label: "Регистрация" },
  { id: "cases", label: "Кейсы" },
  { id: "project-fields", label: "Дополнительные поля проектов" },
  { id: "materials", label: "Материалы" },
  { id: "organizers", label: "Организаторы" },
] as const;

type SettingsTab = (typeof SETTINGS_TABS)[number]["id"];

function settingsTab(value: string | null): SettingsTab {
  if (value === "project-form") return "cases";
  return SETTINGS_TABS.find(tab => tab.id === value)?.id ?? "basic";
}

function toMoscowInput(value: string | null): string {
  if (!value) return "";
  const time = Date.parse(value);
  return Number.isFinite(time) ? new Date(time + 3 * 3600_000).toISOString().slice(0, 16) : "";
}

@Component({
  selector: "app-program-launch-settings",
  imports: [
    RouterLink,
    ReactiveFormsModule,
    AlertDirective,
    ButtonDirective,
    FieldDirective,
    ProgramManagementHeaderComponent,
    ProgramMaterialsComponent,
    ManagementProjectFieldsComponent,
    ManagementOrganizersComponent,
    ManagementRegistrationComponent,
  ],
  templateUrl: "./launch-settings.component.html",
  styleUrl: "./launch-settings.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProgramLaunchSettingsComponent {
  private readonly api = inject(ProgramLaunchUseCase);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroy = inject(DestroyRef);
  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly materialsEditor = viewChild(ProgramMaterialsComponent);
  private readonly organizersEditor = viewChild(ManagementOrganizersComponent);
  private readonly projectFieldsEditor = viewChild(ManagementProjectFieldsComponent);
  readonly registrationEditor = viewChild(ManagementRegistrationComponent);
  private readonly caseOptions = viewChild<ElementRef<HTMLTextAreaElement>>("caseOptions");
  private readonly focusCases = signal(false);
  private readonly refresh = new BehaviorSubject(0);

  readonly paths = AppRoutes;
  readonly tabs = SETTINGS_TABS;
  readonly basicFields: readonly {
    key: (typeof BASIC_FIELDS)[number]["key"];
    label: string;
    type?: string;
    maxLength?: number;
  }[] = BASIC_FIELDS;
  readonly dateFields = DATE_FIELDS;
  readonly tab = signal<SettingsTab>("basic");
  readonly fromLaunch = signal(false);
  readonly program = signal<ProgramLaunchSettings | null>(null);
  readonly cases = signal<ProgramLaunchCases | null>(null);
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly loadError = signal<string | null>(null);
  readonly casesError = signal<string | null>(null);
  readonly saveError = signal<string | null>(null);
  readonly saved = signal(false);
  readonly confirmReopen = signal(false);
  readonly basic = this.fb.group({
    name: ["", [Validators.required, Validators.pattern(/\S/), Validators.maxLength(255)]],
    city: [""],
    tag: [""],
    description: [""],
    imageAddress: [""],
    coverImageAddress: [""],
    mobileCoverImageAddress: [""],
    advertisementImageAddress: [""],
    presentationAddress: [""],
    landingUrl: [""],
    legacyTeamMinSize: [""],
    legacyTeamMaxSize: [""],
  });
  readonly dates = this.fb.group({
    datetimeStarted: [""],
    datetimeRegistrationEnds: [""],
    datetimeProjectSubmissionEnds: [""],
    datetimeEvaluationEnds: [""],
    datetimeFinished: [""],
  });
  readonly registration = this.fb.group({
    registrationLink: ["", Validators.pattern(/https?:\/\/[^\s]+/i)],
  });
  readonly caseForm = this.fb.group({ options: [""] });

  constructor() {
    afterRenderEffect(() => {
      if (this.focusCases()) this.caseOptions()?.nativeElement.focus();
    });
    combineLatest([this.route.paramMap, this.route.queryParamMap, this.refresh])
      .pipe(
        switchMap(([params, query]) =>
          defer(() => {
            const id = Number(params.get("programId"));
            const tab = settingsTab(query.get("tab"));
            this.tab.set(tab);
            this.fromLaunch.set(query.get("return") === "launch");
            this.focusCases.set(tab === "cases" && query.get("focus") === "cases");
            this.program.set(null);
            this.cases.set(null);
            this.saved.set(false);
            this.saveError.set(null);
            this.confirmReopen.set(false);
            this.loadError.set(null);
            this.casesError.set(null);
            this.loading.set(true);
            return forkJoin({
              program: this.api.settings(id),
              cases:
                tab === "cases"
                  ? this.api.cases(id).pipe(
                      catchError(error => {
                        this.casesError.set(evaluationError(error));
                        return of(null);
                      }),
                    )
                  : of(null),
            }).pipe(
              catchError(error => {
                this.loadError.set(evaluationError(error));
                return EMPTY;
              }),
              finalize(() => this.loading.set(false)),
            );
          }),
        ),
        takeUntilDestroyed(this.destroy),
      )
      .subscribe(({ program, cases }) => {
        this.resetSettings(program);
        if (cases) this.resetCases(cases);
      });
  }

  private resetSettings(program: ProgramLaunchSettings) {
    this.program.set(program);
    const basicValues = {
      name: program.name,
      city: program.city ?? "",
      tag: program.tag ?? "",
      description: program.description ?? "",
      imageAddress: program.imageAddress ?? "",
      coverImageAddress: program.coverImageAddress ?? "",
      mobileCoverImageAddress: program.mobileCoverImageAddress ?? "",
      advertisementImageAddress: program.advertisementImageAddress ?? "",
      presentationAddress: program.presentationAddress ?? "",
      landingUrl: program.landingUrl ?? "",
      legacyTeamMinSize: program.legacyTeamMinSize?.toString() ?? "",
      legacyTeamMaxSize: program.legacyTeamMaxSize?.toString() ?? "",
    };
    this.basic.reset(basicValues);
    this.dates.reset({
      datetimeStarted: toMoscowInput(program.datetimeStarted),
      datetimeRegistrationEnds: toMoscowInput(program.datetimeRegistrationEnds),
      datetimeProjectSubmissionEnds: toMoscowInput(program.datetimeProjectSubmissionEnds),
      datetimeEvaluationEnds: toMoscowInput(program.datetimeEvaluationEnds),
      datetimeFinished: toMoscowInput(program.datetimeFinished),
    });
    this.registration.reset({ registrationLink: program.registrationLink ?? "" });
  }

  private resetCases(cases: ProgramLaunchCases) {
    this.cases.set(cases);
    this.caseForm.reset({ options: cases.options.join("\n") });
  }

  private dirty(): boolean {
    return (
      this.basic.dirty ||
      this.dates.dirty ||
      this.registration.dirty ||
      this.caseForm.dirty ||
      !!this.materialsEditor()?.hasUnsavedChanges() ||
      !!this.organizersEditor()?.dirty() ||
      !!this.registrationEditor()?.hasUnsavedChanges() ||
      !!this.projectFieldsEditor()?.hasUnsavedChanges()
    );
  }

  canDeactivate(): boolean {
    return (
      !this.saving() &&
      !this.materialsEditor()?.busy() &&
      !this.organizersEditor()?.busy() &&
      !this.registrationEditor()?.busy() &&
      !this.projectFieldsEditor()?.busy() &&
      (!this.dirty() || window.confirm("Есть несохранённые изменения. Выйти без сохранения?"))
    );
  }

  @HostListener("window:beforeunload", ["$event"])
  beforeUnload(event: BeforeUnloadEvent): void {
    if (
      this.dirty() ||
      this.saving() ||
      this.materialsEditor()?.busy() ||
      this.organizersEditor()?.busy() ||
      this.registrationEditor()?.busy() ||
      this.projectFieldsEditor()?.busy()
    )
      event.preventDefault();
  }

  readonly confirmDiscardInvitation = async () =>
    window.confirm("Закрыть приглашение без отправки?");

  readonly confirmDiscardRegistrationField = async () =>
    window.confirm("Закрыть редактор поля без сохранения?");

  leaveOrganizers(): void {
    const program = this.program();
    this.program.set(null);
    this.cases.set(null);
    void this.router.navigateByUrl(
      program && !program.draft ? this.paths.program.detail(program.id) : this.paths.program.list(),
      { replaceUrl: true },
    );
  }

  reload(): void {
    if (this.canDeactivate()) this.refresh.next(this.refresh.value + 1);
  }

  save(reopen = false, goToMaterials = false): void {
    const program = this.program();
    if (!program || this.saving() || this.registrationEditor()?.busy()) return;

    const tab = this.tab();
    if (tab === "materials" || tab === "organizers" || tab === "project-fields") return;
    const form =
      tab === "cases"
        ? this.caseForm
        : tab === "registration"
          ? this.registration
          : tab === "dates"
            ? this.dates
            : this.basic;
    if (!form.dirty) return;
    if (tab === "basic") {
      const min = this.basic.controls.legacyTeamMinSize.value.trim();
      const max = this.basic.controls.legacyTeamMaxSize.value.trim();
      if (
        [min, max].some(
          value =>
            value &&
            (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value)) || Number(value) < 1),
        )
      ) {
        this.saveError.set("Укажите целое число участников от 1.");
        return;
      }
      if (min && max && Number(min) > Number(max)) {
        this.saveError.set("Максимум участников не может быть меньше минимума.");
        return;
      }
    }
    if (form.invalid) {
      form.markAllAsTouched();
      this.saveError.set(
        tab === "registration"
          ? "Укажите ссылку, которая начинается с http:// или https://."
          : "Проверьте заполненные поля.",
      );
      return;
    }

    this.saved.set(false);
    this.saveError.set(null);
    this.confirmReopen.set(false);
    if (tab === "cases") {
      const cases = this.cases();
      if (!cases) return;
      const options = this.caseForm.controls.options.value
        .split(/\r?\n/)
        .map(value => value.trim())
        .filter(Boolean);
      this.saveRequest(
        this.api
          .updateCases(program.id, options, cases.updatedAt)
          .pipe(map(value => () => this.resetCases(value))),
        goToMaterials ? () => this.openMaterials() : undefined,
      );
      return;
    }
    const fields = Object.fromEntries(
      Object.entries(form.controls)
        .filter(([, control]) => control.dirty)
        .map(([field, control]) => {
          const value = control.value.trim();
          if (field === "legacyTeamMinSize" || field === "legacyTeamMaxSize")
            return [field, value ? Number(value) : null];
          if (tab !== "dates") {
            return [
              field,
              field === "name" || field === "city" || field === "tag" ? value : value || null,
            ];
          }
          return [field, value ? new Date(`${value}:00+03:00`).toISOString() : null];
        }),
    );
    this.saveRequest(
      this.api
        .updateSettings(program.id, tab === "dates" ? "dates" : "basic", {
          ...fields,
          expectedUpdatedAt: program.updatedAt,
          ...(reopen ? { confirmReopen: true } : {}),
        })
        .pipe(map(value => () => this.resetSettings(value))),
    );
  }

  openMaterials(): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { tab: "materials", return: this.fromLaunch() ? "launch" : null },
    });
  }

  private saveRequest(response: Observable<() => void>, onSuccess?: () => void): void {
    this.saving.set(true);
    response
      .pipe(
        finalize(() => this.saving.set(false)),
        takeUntilDestroyed(this.destroy),
      )
      .subscribe({
        next: apply => {
          apply();
          this.saved.set(true);
          this.saving.set(false);
          onSuccess?.();
        },
        error: error => {
          if (
            error instanceof HttpErrorResponse &&
            error.error?.code === "reopen_confirmation_required"
          ) {
            this.confirmReopen.set(true);
          } else {
            this.saveError.set(evaluationError(error));
          }
        },
      });
  }
}
