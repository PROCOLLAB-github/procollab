/** @format */

import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  HostListener,
  inject,
  signal,
  viewChild,
} from "@angular/core";
import { NgTemplateOutlet } from "@angular/common";
import { HttpErrorResponse } from "@angular/common/http";
import { userErrorMessage } from "@core/lib/models/error/user-error-message";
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
  firstValueFrom,
  switchMap,
} from "rxjs";
import { A11yModule } from "@angular/cdk/a11y";
import { CdkMenuModule } from "@angular/cdk/menu";
import { programManagementStatus } from "@utils/program-deadlines";
import { FileService } from "@corelib";
import {
  AlertDirective,
  ButtonDirective,
  DialogHeaderComponent,
  FieldDirective,
  IconComponent,
  ImageFramingDirective,
  SectionHeaderComponent,
} from "@uilib";
import { ModalComponent } from "@ui/primitives/modal/modal.component";
import { TooltipComponent } from "@ui/primitives/tooltip/tooltip.component";
import {
  ProgramImageFrame,
  ProgramImageFraming,
} from "@domain/program/program-image-framing.model";
import { ProgramImageCropComponent } from "./branding-preview/program-image-crop.component";
import { AppRoutes } from "@api/paths/app-routes";
import { ProgramLaunchUseCase } from "@api/program/use-cases/program-launch.use-case";
import {
  ProgramLaunchBasicSettings,
  ProgramLaunchDates,
  ProgramLaunchSettings,
  ProgramLaunchSettingsWrite,
} from "@domain/program/program-launch-settings.model";
import { evaluationError } from "@utils/evaluation-workspace";
import { ProgramManagementHeaderComponent } from "./management-header.component";
import { ManagementSolutionFormComponent } from "./solution-form/solution-form.component";
import { ManagementProjectFormComponent } from "./project-form/project-form.component";
import { ProgramMaterialsComponent } from "./program-materials.component";
import { ManagementOrganizersComponent } from "./organizers/organizers.component";
import { ManagementRegistrationComponent } from "./registration/registration.component";

const BASIC_FIELDS = [
  { key: "name", label: "Название программы", maxLength: 255, required: true },
  { key: "city", label: "Город", maxLength: 255, required: false },
] as const;

const BRAND_ASSETS = [
  {
    key: "coverImageAddress",
    frame: "cover",
    label: "Обложка программы",
    dimensions: "Рекомендуемый размер: 1800 × 320 px (примерно 5,6:1).",
    hint: "Показывается в шапке программы на компьютере.",
  },
  {
    key: "mobileCoverImageAddress",
    frame: "mobileCover",
    label: "Обложка для телефона",
    dimensions: "Рекомендуемый размер: 960 × 400 px (примерно 2,4:1).",
    hint: "Если отдельной обложки нет, используется основная.",
  },
  {
    key: "imageAddress",
    frame: "logo",
    label: "Аватар программы",
    dimensions: "Рекомендуемый размер: 512 × 512 px (1:1).",
    hint: "В карточке программы и в шапке ее страницы.",
  },
  {
    key: "advertisementImageAddress",
    frame: null,
    label: "Баннер регистрации",
    dimensions: "Рекомендуемая ширина: 1800 px.",
    hint: "Высоту можно выбрать любую — баннер показывается целиком и не обрезается. Его видят будущие участники программы.",
  },
] as const;
type BrandAsset = (typeof BRAND_ASSETS)[number];
interface BrandEdit {
  asset: BrandAsset;
  source: string;
  file?: File;
  uploadedUrl?: string;
}
const DEFAULT_IMAGE_FRAME: ProgramImageFrame = { x: 50, y: 50, zoom: 1 };
const IMAGE_MIME_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
const IMAGE_MAX_SIZE_MB = 10;
const DATE_FIELDS = [
  { key: "datetimeStarted", label: "Начало программы" },
  { key: "datetimeRegistrationEnds", label: "Окончание регистрации" },
  { key: "datetimeProjectSubmissionEnds", label: "Окончание приема решений" },
  { key: "datetimeEvaluationEnds", label: "Окончание оценивания" },
  { key: "datetimeFinished", label: "Окончание программы" },
] as const satisfies readonly { key: keyof ProgramLaunchDates; label: string }[];

const SETTINGS_TABS = [
  { id: "basic", label: "Страница" },
  { id: "dates", label: "Сроки" },
  { id: "registration", label: "Регистрация" },
  { id: "project-form", label: "Заявка проекта" },
  { id: "materials", label: "Материалы" },
  { id: "organizers", label: "Организаторы" },
] as const;

type SettingsTab = (typeof SETTINGS_TABS)[number]["id"];

function settingsTab(value: string | null): SettingsTab {
  if (value === "cases" || value === "project-fields") return "project-form";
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
    NgTemplateOutlet,
    RouterLink,
    ReactiveFormsModule,
    AlertDirective,
    ButtonDirective,
    FieldDirective,
    ProgramManagementHeaderComponent,
    ProgramMaterialsComponent,
    ManagementProjectFormComponent,
    ManagementSolutionFormComponent,
    A11yModule,
    CdkMenuModule,
    DialogHeaderComponent,
    ImageFramingDirective,
    IconComponent,
    ModalComponent,
    ProgramImageCropComponent,
    SectionHeaderComponent,
    ManagementOrganizersComponent,
    ManagementRegistrationComponent,
    TooltipComponent,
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
  private readonly projectFormEditor = viewChild(ManagementProjectFormComponent);
  private readonly files = inject(FileService);
  readonly registrationEditor = viewChild(ManagementRegistrationComponent);
  readonly uploading = signal<BrandAsset["key"] | null>(null);
  readonly crop = signal<BrandEdit | null>(null);
  readonly cropFrame = signal<ProgramImageFrame>(DEFAULT_IMAGE_FRAME);
  readonly cropReady = signal(false);
  readonly brandError = signal<string | null>(null);
  readonly dropTarget = signal<BrandAsset["key"] | null>(null);
  readonly assetError = signal<{ key: BrandAsset["key"]; text: string } | null>(null);
  readonly imageFileTypes = IMAGE_MIME_TYPES.join(",") + ",.jpg,.jpeg,.png,.webp,.gif";
  readonly imageFormats = `JPG, PNG, WebP или GIF · до ${IMAGE_MAX_SIZE_MB} МБ`;
  readonly confirmText = signal<string | null>(null);
  readonly confirmSaveAndMove = signal(false);
  readonly publicationConfirm = signal<ProgramLaunchSettings | null>(null);
  protected readonly solutionFormStatus = signal({ dirty: false, busy: false });
  private confirmResolve: ((choice: "stay" | "discard" | "save") => void) | null = null;
  private confirmTrigger: HTMLElement | null = null;
  readonly focusCases = signal(false);
  private readonly refresh = new BehaviorSubject(0);

  readonly paths = AppRoutes;
  readonly registrationStatus = programManagementStatus;
  readonly tabs = SETTINGS_TABS;
  readonly basicFields = BASIC_FIELDS;
  readonly dateFields = DATE_FIELDS;
  readonly submissionHintVisible = signal(false);
  readonly brandAssets = BRAND_ASSETS;
  readonly tab = signal<SettingsTab>("basic");
  readonly fromLaunch = signal(false);
  readonly program = signal<ProgramLaunchSettings | null>(null);
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly loadError = signal<string | null>(null);
  readonly saveError = signal<string | null>(null);
  readonly saved = signal(false);
  readonly confirmReopen = signal<{
    programId: number;
    body: ProgramLaunchSettingsWrite;
    submissionOnly: boolean;
    description: string;
  } | null>(null);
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
    imageFraming: this.fb.control<ProgramImageFraming>({}),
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

  constructor() {
    this.destroy.onDestroy(() => {
      this.resolveConfirm("stay");
      this.releaseImagePreview();
    });
    combineLatest([this.route.paramMap, this.route.queryParamMap, this.refresh])
      .pipe(
        switchMap(([params, query]) =>
          defer(() => {
            const id = Number(params.get("programId"));
            const tab = settingsTab(query.get("tab"));
            this.tab.set(tab);
            this.fromLaunch.set(query.get("return") === "launch");
            this.focusCases.set(
              tab === "project-form" &&
                (query.get("focus") === "cases" || query.get("tab") === "cases"),
            );
            this.closeCrop();
            this.assetError.set(null);
            this.program.set(null);
            this.saved.set(false);
            this.saveError.set(null);
            this.confirmReopen.set(null);
            this.publicationConfirm.set(null);
            this.loadError.set(null);
            this.loading.set(true);
            return this.api.settings(id).pipe(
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
      .subscribe(program => this.resetSettings(program));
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
      imageFraming: program.imageFraming ?? {},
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

  protected dirty(): boolean {
    return (
      this.hasUnsavedCrop() ||
      this.basic.dirty ||
      this.dates.dirty ||
      this.registration.dirty ||
      !!this.materialsEditor()?.hasUnsavedChanges() ||
      !!this.organizersEditor()?.dirty() ||
      !!this.registrationEditor()?.hasUnsavedChanges() ||
      !!this.projectFormEditor()?.dirty() ||
      (this.tab() === "project-form" && this.solutionFormStatus().dirty)
    );
  }

  private hasUnsavedCrop(): boolean {
    const crop = this.crop();
    if (!crop) return false;
    if (crop.file) return true;
    const kind = crop.asset.frame;
    if (!kind) return false;
    const original = { ...DEFAULT_IMAGE_FRAME, ...this.basic.controls.imageFraming.value[kind] };
    const frame = this.cropFrame();
    return frame.x !== original.x || frame.y !== original.y || frame.zoom !== original.zoom;
  }

  private isBusy(): boolean {
    return (
      this.saving() ||
      !!this.uploading() ||
      !!this.projectFormEditor()?.busy() ||
      (this.tab() === "project-form" && this.solutionFormStatus().busy) ||
      !!this.materialsEditor()?.busy() ||
      !!this.organizersEditor()?.busy() ||
      !!this.registrationEditor()?.busy()
    );
  }

  async canDeactivate(): Promise<boolean> {
    return (
      !this.isBusy() &&
      (this.skipDirtyGuard || !this.dirty() || (await this.requestConfirm()) === "discard")
    );
  }

  private requestConfirm(
    message = "При выходе изменения будут потеряны.",
    saveAndMove = false,
  ): Promise<"stay" | "discard" | "save"> {
    if (this.confirmResolve || this.confirmReopen() || this.publicationConfirm())
      return Promise.resolve("stay");
    this.confirmTrigger =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    this.confirmText.set(message);
    this.confirmSaveAndMove.set(saveAndMove);
    return new Promise(resolve => (this.confirmResolve = resolve));
  }

  resolveConfirm(choice: "stay" | "discard" | "save"): void {
    const resolve = this.confirmResolve;
    this.confirmResolve = null;
    this.confirmText.set(null);
    const trigger = this.confirmTrigger;
    this.confirmTrigger = null;
    if (choice === "stay") trigger?.focus();
    resolve?.(choice);
  }
  @HostListener("window:beforeunload", ["$event"])
  beforeUnload(event: BeforeUnloadEvent): void {
    if (this.dirty() || this.isBusy()) {
      event.preventDefault();
      event.returnValue = "";
    }
  }

  readonly confirmDiscardInvitation = async () =>
    (await this.requestConfirm("Изменения приглашения не будут отправлены.")) === "discard";

  readonly confirmDiscardRegistrationField = async (message?: string) =>
    (await this.requestConfirm(message)) === "discard";

  readonly confirmDiscardProjectField = async () =>
    (await this.requestConfirm("Изменения поля будут потеряны.")) === "discard";
  leaveOrganizers(): void {
    const program = this.program();
    this.program.set(null);
    void this.router.navigateByUrl(
      program && !program.draft ? this.paths.program.detail(program.id) : this.paths.program.list(),
      { replaceUrl: true },
    );
  }

  async reload(): Promise<void> {
    if (await this.canDeactivate()) this.refresh.next(this.refresh.value + 1);
  }

  cancelSettings(): void {
    const program = this.program();
    if (!program || this.isBusy()) return;
    this.resetSettings(program);
    this.saveError.set(null);
    this.saved.set(false);
    this.confirmReopen.set(null);
  }

  dateError(key: (typeof DATE_FIELDS)[number]["key"]): string | null {
    const values = this.dates.getRawValue();
    const timestamp = (value: string) => (value ? Date.parse(`${value}:00+03:00`) : Number.NaN);
    const finish = timestamp(values.datetimeFinished);
    if (key === "datetimeFinished" && finish <= timestamp(values.datetimeStarted))
      return "Окончание программы должно быть позже начала.";
    if (key === "datetimeRegistrationEnds" && timestamp(values.datetimeRegistrationEnds) > finish)
      return "Регистрация должна завершиться не позже окончания программы.";
    return null;
  }

  save(): void {
    const program = this.program();
    if (
      !program ||
      this.saving() ||
      this.uploading() ||
      this.registrationEditor()?.busy() ||
      this.confirmReopen() ||
      this.publicationConfirm()
    )
      return;

    const tab = this.tab();
    if (tab === "materials" || tab === "organizers" || tab === "project-form") return;
    const form =
      tab === "registration" ? this.registration : tab === "dates" ? this.dates : this.basic;
    if (!form.dirty) return;
    if (tab === "dates" && this.dateFields.some(field => this.dateError(field.key))) {
      this.dates.markAllAsTouched();
      return;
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
    this.confirmReopen.set(null);
    const fields = Object.fromEntries(
      Object.entries(form.controls)
        .filter(([, control]) => control.dirty)
        .map(([field, control]) => {
          if (field === "imageFraming") return [field, control.value];
          const value = String(control.value).trim();
          if (tab !== "dates") {
            return [
              field,
              field === "name" || field === "city" || field === "tag" ? value : value || null,
            ];
          }
          return [field, value ? new Date(`${value}:00+03:00`).toISOString() : null];
        }),
    );
    this.saveSettings(program, tab === "dates" ? "dates" : "basic", {
      ...fields,
      expectedUpdatedAt: program.updatedAt,
    });
  }

  closeReopen(): void {
    this.confirmReopen.set(null);
  }

  reopenStages(): void {
    const confirmation = this.confirmReopen();
    const program = this.program();
    this.closeReopen();
    if (
      !confirmation ||
      !program ||
      this.tab() !== "dates" ||
      this.isBusy() ||
      program.id !== confirmation.programId ||
      program.updatedAt !== confirmation.body.expectedUpdatedAt
    )
      return;
    this.saveSettings(program, "dates", { ...confirmation.body, confirmReopen: true });
  }

  private saveSettings(
    program: ProgramLaunchSettings,
    section: "basic" | "dates",
    body: ProgramLaunchSettingsWrite,
  ): void {
    this.saving.set(true);
    this.api
      .updateSettings(program.id, section, body)
      .pipe(
        finalize(() => this.saving.set(false)),
        takeUntilDestroyed(this.destroy),
      )
      .subscribe({
        next: value => {
          if (this.program()?.id !== program.id) return;
          this.resetSettings(value);
          this.saved.set(true);
        },
        error: error => {
          if (this.program()?.id !== program.id) return;
          if (
            section === "dates" &&
            !body.confirmReopen &&
            error instanceof HttpErrorResponse &&
            error.error?.code === "reopen_confirmation_required"
          ) {
            const changed = Object.keys(body).filter(key => key !== "expectedUpdatedAt");
            const submissionOnly =
              !program.draft &&
              !!program.isCompetitive &&
              changed.length === 1 &&
              changed[0] === "datetimeProjectSubmissionEnds";
            this.confirmReopen.set({
              programId: program.id,
              body,
              submissionOnly,
              description: submissionOnly
                ? "Сохранение снова откроет прием решений."
                : userErrorMessage(
                    error.error.detail,
                    "Изменение сроков снова откроет прием или оценивание.",
                  ),
            });
          } else {
            this.saveError.set(evaluationError(error));
          }
        },
      });
  }

  async materialsRequested(event?: MouseEvent): Promise<void> {
    if (event && (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey)) return;
    event?.preventDefault();
    if (this.tab() === "materials" || this.isBusy()) return;
    if (!this.dirty()) {
      this.openMaterials();
      return;
    }
    const projectForm = this.projectFormEditor();
    const registration = this.registrationEditor();
    const canSave = projectForm?.canSave() || (!!registration && !this.registration.dirty);
    const choice = await this.requestConfirm("При выходе изменения будут потеряны.", canSave);
    if (choice === "discard") {
      this.openMaterials(true);
    } else if (choice === "save") {
      if (projectForm && (await projectForm.save())) this.openMaterials();
      else if (registration) registration.saveDraftAndContinue();
    }
  }

  private skipDirtyGuard = false;

  openMaterials(discard = false): void {
    this.skipDirtyGuard = discard;
    void this.router
      .navigate([], {
        relativeTo: this.route,
        queryParams: { tab: "materials", return: this.fromLaunch() ? "launch" : null },
      })
      .finally(() => (this.skipDirtyGuard = false));
  }

  protected refreshSolutionSettingsVersion(programId: number): void {
    this.api
      .settings(programId)
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: settings => {
          const current = this.program();
          if (current?.id === programId && settings.updatedAt > current.updatedAt) {
            this.updateVersion(settings.updatedAt);
          }
        },
        error: () =>
          this.saveError.set(
            "Не удалось обновить версию настроек. Обновите данные перед сохранением.",
          ),
      });
  }

  updateVersion(updatedAt: string): void {
    this.program.update(program => program && { ...program, updatedAt });
  }

  selectBrandAsset(event: Event, asset: BrandAsset): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";
    if (file) this.previewBrandAsset(file, asset);
  }

  dragBrandAsset(event: DragEvent, asset: BrandAsset): void {
    event.preventDefault();
    if (this.uploading() || this.saving()) return;
    this.dropTarget.set(asset.key);
  }

  leaveBrandAsset(asset: BrandAsset): void {
    if (this.dropTarget() === asset.key) this.dropTarget.set(null);
  }

  dropBrandAsset(event: DragEvent, asset: BrandAsset): void {
    event.preventDefault();
    this.leaveBrandAsset(asset);
    const file = event.dataTransfer?.files[0];
    if (file) this.previewBrandAsset(file, asset);
  }

  private previewBrandAsset(file: File, asset: BrandAsset): void {
    if (this.uploading() || this.saving()) return;
    const supported = file.type
      ? IMAGE_MIME_TYPES.includes(file.type)
      : /\.(jpe?g|png|webp|gif)$/i.test(file.name);
    const error = !supported
      ? "Выберите изображение в формате JPG, PNG, WebP или GIF."
      : file.size > IMAGE_MAX_SIZE_MB * 1024 * 1024
        ? `Файл больше ${IMAGE_MAX_SIZE_MB} МБ.`
        : null;
    if (error) {
      if (this.crop()) this.brandError.set(error);
      else this.assetError.set({ key: asset.key, text: error });
      return;
    }
    this.releaseImagePreview();
    this.assetError.set(null);
    this.brandError.set(null);
    this.cropReady.set(false);
    this.cropFrame.set(DEFAULT_IMAGE_FRAME);
    this.crop.set({ asset, file, source: URL.createObjectURL(file) });
  }

  openCrop(asset: BrandAsset): void {
    const source = this.basic.controls[asset.key].value;
    if (!source || this.uploading() || this.saving()) return;
    this.releaseImagePreview();
    this.brandError.set(null);
    this.cropReady.set(false);
    this.cropFrame.set({
      ...DEFAULT_IMAGE_FRAME,
      ...(asset.frame ? this.basic.controls.imageFraming.value[asset.frame] : undefined),
    });
    this.crop.set({ asset, source });
  }

  closeCrop(): void {
    if (this.uploading()) return;
    this.releaseImagePreview();
    this.crop.set(null);
    this.brandError.set(null);
    this.dropTarget.set(null);
  }

  private releaseImagePreview(): void {
    const edit = this.crop();
    if (edit?.file) URL.revokeObjectURL(edit.source);
  }

  async saveBrandAsset(remove = false): Promise<void> {
    const edit = this.crop();
    const program = this.program();
    if (!edit || !program || this.saving() || this.uploading() || (!remove && !this.cropReady()))
      return;
    const { asset } = edit;
    this.saved.set(false);
    this.brandError.set(null);
    this.uploading.set(asset.key);
    let succeeded = false;
    try {
      let url = remove ? null : (edit.uploadedUrl ?? edit.source);
      if (!remove && edit.file && !edit.uploadedUrl) {
        const response = await firstValueFrom(
          this.files.uploadFile(edit.file).pipe(takeUntilDestroyed(this.destroy)),
        );
        url = response.url;
        this.crop.set({ ...edit, uploadedUrl: url });
      }
      const imageFraming = asset.frame
        ? {
            ...this.basic.controls.imageFraming.value,
            [asset.frame]: remove ? DEFAULT_IMAGE_FRAME : this.cropFrame(),
          }
        : undefined;
      const updated = await firstValueFrom(
        this.api
          .updateSettings(program.id, "basic", {
            expectedUpdatedAt: program.updatedAt,
            [asset.key]: url,
            ...(imageFraming ? { imageFraming } : {}),
          })
          .pipe(takeUntilDestroyed(this.destroy)),
      );
      this.program.set(updated);
      this.basic.controls[asset.key].setValue(updated[asset.key] ?? "");
      this.basic.controls.imageFraming.setValue(updated.imageFraming ?? {});
      this.saved.set(true);
      succeeded = true;
    } catch (error) {
      if (!this.destroy.destroyed) this.brandError.set(evaluationError(error));
    } finally {
      this.uploading.set(null);
      if (succeeded) this.closeCrop();
    }
  }

  askReturnToDraft(): void {
    const program = this.program();
    if (!program || program.draft || this.dirty() || this.isBusy()) return;
    this.publicationConfirm.set(program);
  }

  returnToDraft(): void {
    const program = this.program();
    const confirmation = this.publicationConfirm();
    if (!confirmation || this.isBusy()) return;
    if (
      !program ||
      program.draft ||
      this.dirty() ||
      program.id !== confirmation.id ||
      program.updatedAt !== confirmation.updatedAt
    ) {
      this.publicationConfirm.set(null);
      return;
    }
    this.saving.set(true);
    this.saveError.set(null);
    this.api
      .returnToDraft(program.id, program.updatedAt)
      .pipe(
        takeUntilDestroyed(this.destroy),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: value => {
          if (this.program()?.id !== program.id) return;
          this.resetSettings(value);
          this.saving.set(false);
          this.publicationConfirm.set(null);
          this.saved.set(true);
        },
        error: error => {
          if (this.program()?.id !== program.id) return;
          this.publicationConfirm.set(null);
          this.saveError.set(evaluationError(error));
        },
      });
  }
}
