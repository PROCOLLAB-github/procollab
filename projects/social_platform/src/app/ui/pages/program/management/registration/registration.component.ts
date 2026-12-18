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
  untracked,
} from "@angular/core";
import { HttpErrorResponse } from "@angular/common/http";
import { FormBuilder, ReactiveFormsModule, Validators } from "@angular/forms";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { finalize } from "rxjs";
import {
  ButtonDirective,
  FieldDirective,
  ChoiceDirective,
  AlertDirective,
  DialogHeaderComponent,
  IconComponent,
  SectionHeaderComponent,
} from "@uilib";
import { ModalComponent } from "@ui/primitives/modal/modal.component";
import { ProgramRegistrationUseCase } from "@api/program/use-cases/program-registration.use-case";
import { ProgramRegistrationRepositoryPort } from "@domain/program/ports/program-registration.repository.port";
import { ProgramRegistrationHttpAdapter } from "@infrastructure/adapters/program/program-registration-http.adapter";
import {
  RegistrationField,
  RegistrationImport,
  RegistrationSchema,
  RegistrationSettings,
} from "@domain/program/program-registration.model";
import { registrationControls } from "@ui/widgets/registration-fields/registration-fields.component";
import { RegistrationPreviewContentComponent } from "@ui/widgets/registration-fields/registration-preview-content.component";
import { evaluationError } from "@utils/evaluation-workspace";
import { SnackbarService } from "@domain/shared/snackbar.service";

@Component({
  selector: "app-management-registration",
  imports: [
    ReactiveFormsModule,
    ButtonDirective,
    FieldDirective,
    ChoiceDirective,
    AlertDirective,
    DialogHeaderComponent,
    IconComponent,
    SectionHeaderComponent,
    ModalComponent,
    RegistrationPreviewContentComponent,
  ],
  providers: [
    ProgramRegistrationUseCase,
    { provide: ProgramRegistrationRepositoryPort, useClass: ProgramRegistrationHttpAdapter },
  ],
  templateUrl: "./registration.component.html",
  styleUrl: "./registration.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ManagementRegistrationComponent {
  readonly programId = input.required<number>();
  readonly externalLink = input<string | null>(null);
  readonly externalLinkDirty = input(false);
  readonly savingExternalLink = input(false);
  readonly confirmDiscard = input.required<(message?: string) => Promise<boolean>>();
  readonly materials = output<void>();
  private readonly api = inject(ProgramRegistrationUseCase);
  private readonly destroy = inject(DestroyRef);
  private readonly snackbar = inject(SnackbarService);
  private readonly fb = inject(FormBuilder).nonNullable;
  readonly snapshot = signal<RegistrationSettings | null>(null);
  readonly draft = signal<RegistrationSchema>({ mode: "native", fields: [] });
  readonly loading = signal(false);
  readonly busy = signal(false);
  readonly controlsLocked = computed(
    () => this.busy() || this.loading() || this.savingExternalLink(),
  );
  readonly editorDirty = signal(false);
  readonly error = signal<string | null>(null);
  readonly dirty = computed(
    () => JSON.stringify(this.draft()) !== JSON.stringify(this.snapshot()?.draft ?? this.draft()),
  );
  readonly unpublishedChanges = computed(
    () =>
      !!this.snapshot()?.published &&
      JSON.stringify(this.draft()) !== JSON.stringify(this.snapshot()?.published),
  );
  readonly dialog = signal<
    | "field"
    | "preview"
    | "import"
    | "importPreview"
    | "archive"
    | "confirmArchive"
    | "connection"
    | null
  >(null);
  readonly connectionStatus = computed(() => {
    const data = this.snapshot();
    return data?.connection?.status ?? data?.externalStatus;
  });
  readonly canRequestConnection = computed(
    () => this.snapshot()?.connection === null && this.connectionStatus() === "not_connected",
  );
  readonly activeLink = computed(() => {
    const snapshot = this.snapshot();
    if (!snapshot || snapshot.programDraft) return null;
    return snapshot.published?.mode === "native" ? snapshot.link : this.externalLink();
  });
  readonly dialogError = signal<string | null>(null);
  readonly editing = signal<RegistrationField | null>(null);
  readonly importResult = signal<RegistrationImport | null>(null);
  previewGroup = registrationControls([]);
  private trigger: HTMLElement | null = null;
  private readonly confirmedFieldIds = new Set<string>();
  private archiveSave = { publish: false, goToMaterials: false };
  readonly editor = this.fb.group({
    label: ["", [Validators.required, Validators.pattern(/\S/), Validators.maxLength(255)]],
    type: this.fb.control<RegistrationField["type"]>("text"),
    helpText: ["", Validators.maxLength(1000)],
    required: [false],
    source: this.fb.control<RegistrationField["source"]>("own"),
    options: [""],
    allowOther: [false],
    position: [1, Validators.min(1)],
  });
  readonly connectionForm = this.fb.group({
    url: ["", [Validators.required, Validators.maxLength(200)]],
    comment: ["", Validators.maxLength(2000)],
    contact: ["", Validators.maxLength(500)],
  });
  readonly fieldTypes = [
    { id: "text", label: "Короткий текст" },
    { id: "textarea", label: "Развернутый ответ" },
    { id: "number", label: "Число" },
    { id: "date", label: "Дата" },
    { id: "select", label: "Один вариант из списка" },
    { id: "multiselect", label: "Несколько вариантов" },
  ];
  readonly isList = () => ["select", "multiselect"].includes(this.editor.controls.type.value);
  constructor() {
    effect(() => {
      this.programId();
      untracked(() => this.reload());
    });
    this.editor.valueChanges
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe(() => this.editorDirty.set(true));
  }

  hasUnsavedChanges(): boolean {
    if (this.dialog() === "connection") return this.dirty() || this.connectionForm.dirty;
    return this.dirty() || (!!this.dialog() && this.editorDirty());
  }

  async reload() {
    if (this.controlsLocked()) return;
    const discardChanges = this.hasUnsavedChanges();
    if (
      discardChanges &&
      !(await this.confirmDiscard()("Обновление данных сбросит несохранённые изменения анкеты."))
    )
      return;
    if (this.controlsLocked() || this.destroy.destroyed) return;
    this.loading.set(true);
    this.error.set(null);
    this.api
      .settings(this.programId())
      .pipe(
        finalize(() => this.loading.set(false)),
        takeUntilDestroyed(this.destroy),
      )
      .subscribe({
        next: data => {
          if (discardChanges) this.discard();
          this.apply(data);
        },
        error: e => this.error.set(evaluationError(e)),
      });
  }
  private apply(data: RegistrationSettings) {
    this.snapshot.set(data);
    this.draft.set(structuredClone(data.draft));
    if (!data.published) this.confirmedFieldIds.clear();
  }
  discard() {
    const data = this.snapshot();
    if (data) this.draft.set(structuredClone(data.draft));
    this.dialog.set(null);
    this.editor.markAsPristine();
    this.editorDirty.set(false);
    this.confirmedFieldIds.clear();
    this.error.set(null);
  }
  setMode(mode: "native" | "external") {
    this.draft.update(d => ({ ...d, mode }));
  }
  typeLabel(field: RegistrationField) {
    return this.fieldTypes.find(t => t.id === field.type)?.label ?? field.type;
  }
  open(dialog: NonNullable<ReturnType<typeof this.dialog>>, event?: Event) {
    if (event) this.trigger = event.currentTarget as HTMLElement;
    this.dialogError.set(null);
    this.dialog.set(dialog);
    requestAnimationFrame(() => {
      if (this.dialog())
        document.querySelector<HTMLElement>('.registration-modal [aria-label="Закрыть"]')?.focus();
    });
  }
  async close() {
    if (this.busy()) return;
    const dialog = this.dialog();
    if (dialog === "import" || dialog === "importPreview") {
      this.open("field");
      return;
    }
    if (
      dialog === "field" &&
      this.editorDirty() &&
      !(await this.confirmDiscard()("Изменения поля анкеты будут потеряны."))
    )
      return;
    if (
      dialog === "connection" &&
      this.connectionForm.dirty &&
      !(await this.confirmDiscard()("Изменения заявки на подключение не будут отправлены."))
    )
      return;
    if (dialog !== this.dialog() || this.destroy.destroyed) return;
    this.dialog.set(null);
    this.editor.markAsPristine();
    this.editorDirty.set(false);
    queueMicrotask(() => this.trigger?.focus());
  }
  openConnection(event: Event) {
    if (this.controlsLocked() || !this.canRequestConnection()) return;
    this.connectionForm.reset();
    this.open("connection", event);
  }
  requestConnection() {
    if (this.dialog() !== "connection" || this.controlsLocked() || !this.canRequestConnection())
      return;
    this.dialogError.set(null);
    this.connectionForm.markAllAsTouched();
    const value = this.connectionForm.getRawValue();
    const url = value.url.trim();
    if (!/^https?:\/\/\S+$/i.test(url) || !URL.canParse(url)) {
      this.dialogError.set("Укажите полный адрес сайта, начиная с https:// или http://.");
      return;
    }
    if (this.connectionForm.invalid) {
      this.dialogError.set("Проверьте длину адреса сайта, комментария и контакта.");
      return;
    }
    this.busy.set(true);
    this.api
      .requestConnection(this.programId(), {
        url,
        comment: value.comment.trim(),
        contact: value.contact.trim(),
      })
      .pipe(
        finalize(() => this.busy.set(false)),
        takeUntilDestroyed(this.destroy),
      )
      .subscribe({
        next: ({ connection }) => {
          if (!connection) {
            this.dialogError.set("Не удалось подтвердить отправку заявки. Попробуйте ещё раз.");
            return;
          }
          this.snapshot.update(settings => settings && { ...settings, connection });
          this.connectionForm.markAsPristine();
          this.dialog.set(null);
          queueMicrotask(() => this.trigger?.focus());
          this.snackbar.success(
            connection.status === "connected"
              ? "Форма подключена."
              : "Запрос отправлен администратору.",
          );
        },
        error: error => this.dialogError.set(evaluationError(error)),
      });
  }
  edit(field: RegistrationField | null, event?: Event) {
    this.editing.set(field);
    this.editor.reset({
      label: field?.label ?? "",
      type: field?.type ?? "text",
      helpText: field?.helpText ?? "",
      required: field?.required ?? false,
      source: field?.source ?? "own",
      options: field?.options.join("\n") ?? "",
      allowOther: field?.allowOther ?? false,
      position: field ? this.draft().fields.indexOf(field) + 1 : this.draft().fields.length + 1,
    });
    this.editorDirty.set(false);
    this.open("field", event);
  }
  saveField() {
    this.editor.markAllAsTouched();
    this.dialogError.set(null);
    if (this.editor.invalid) {
      this.dialogError.set("Укажите название поля и позицию в анкете.");
      return;
    }
    const value = this.editor.getRawValue();
    const list = this.isList();
    const field: RegistrationField = {
      id: this.editing()?.id ?? "f" + crypto.randomUUID().replace(/-/g, ""),
      label: value.label.trim(),
      type: value.type,
      helpText: value.helpText.trim(),
      required: value.required,
      source: list ? value.source : "own",
      options: list && value.source === "own" ? this.parseOptions(value.options).options : [],
      allowOther: list && value.allowOther,
    };
    const fields = this.draft().fields.filter(f => f.id !== field.id);
    fields.splice(Math.max(0, Math.min(fields.length, value.position - 1)), 0, field);
    this.draft.update(d => ({ ...d, fields }));
    this.dialog.set(null);
    this.editor.markAsPristine();
    this.editorDirty.set(false);
    queueMicrotask(() => this.trigger?.focus());
  }
  remove(field: RegistrationField, event?: Event) {
    this.editing.set(field);
    if (this.snapshot()?.answeredFieldIds.includes(field.id)) this.open("archive", event);
    else this.removeNow();
  }
  removeNow() {
    const field = this.editing();
    if (field && this.dialog() === "archive") this.confirmedFieldIds.add(field.id);
    this.draft.update(d => ({ ...d, fields: d.fields.filter(f => f.id !== field?.id) }));
    this.dialog.set(null);
    this.snackbar.success(
      this.snapshot()?.published
        ? "Поле убрано из черновика. Примените изменения публикацией формы."
        : "Поле убрано из черновика. Сохраните черновик, чтобы применить изменения.",
    );
    queueMicrotask(() => this.trigger?.focus());
  }
  saveDraftAndContinue(): void {
    this.save(false, undefined, true);
  }

  save(publish = false, event?: Event, goToMaterials = false): void {
    const snapshot = this.snapshot();
    if (!snapshot || this.controlsLocked() || (goToMaterials && this.externalLinkDirty())) return;
    if (event) this.trigger = event.currentTarget as HTMLElement;
    if (publish && this.draft().mode === "external" && this.externalLinkDirty()) {
      this.error.set("Сначала сохраните внешнюю ссылку.");
      return;
    }
    const retained = new Set(this.draft().fields.map(field => field.id));
    const previous = [
      ...snapshot.draft.fields,
      ...(publish ? (snapshot.published?.fields ?? []) : []),
    ];
    const removedAnswered = previous.filter(
      field => !retained.has(field.id) && snapshot.answeredFieldIds.includes(field.id),
    );
    if (removedAnswered.some(field => !this.confirmedFieldIds.has(field.id))) {
      this.askArchiveConfirmation(publish, goToMaterials);
      return;
    }
    this.saveRequest(publish, removedAnswered.length > 0, goToMaterials);
  }

  private askArchiveConfirmation(publish: boolean, goToMaterials: boolean): void {
    this.archiveSave = { publish, goToMaterials };
    this.open("confirmArchive");
  }

  confirmArchive(): void {
    if (this.dialog() !== "confirmArchive" || this.controlsLocked()) return;
    this.dialog.set(null);
    this.saveRequest(this.archiveSave.publish, true, this.archiveSave.goToMaterials);
    queueMicrotask(() => this.trigger?.focus());
  }

  private saveRequest(publish: boolean, confirmArchive: boolean, goToMaterials: boolean): void {
    const snapshot = this.snapshot();
    if (!snapshot) return;
    const draft = this.draft();
    this.busy.set(true);
    this.error.set(null);
    this.api
      .save(this.programId(), snapshot.revision, draft, publish, confirmArchive)
      .pipe(
        finalize(() => this.busy.set(false)),
        takeUntilDestroyed(this.destroy),
      )
      .subscribe({
        next: data => {
          this.apply(data);
          if (publish) this.confirmedFieldIds.clear();
          const native = draft.mode === "native";
          const savedDraft = native ? "Анкета сохранена и проверена." : "Внешний способ сохранён.";
          const published = native ? "Форма опубликована." : "Внешний способ опубликован.";
          this.snackbar.success(
            !publish
              ? "Черновик сохранён."
              : data.programDraft
                ? `${savedDraft} Регистрация откроется вместе с программой.`
                : `${published} Ссылку можно отправлять участникам.`,
          );
          this.busy.set(false);
          if (goToMaterials) this.materials.emit();
        },
        error: e => {
          if (
            !confirmArchive &&
            e instanceof HttpErrorResponse &&
            e.status === 400 &&
            (e.error?.confirmArchive || e.error?.confirm_archive)
          ) {
            this.askArchiveConfirmation(publish, goToMaterials);
            return;
          }
          this.error.set(evaluationError(e));
        },
      });
  }
  preview(event?: Event) {
    this.previewGroup = registrationControls(this.draft().fields);
    this.open("preview", event);
  }
  async copy() {
    try {
      const link = this.activeLink();
      if (!link) return;
      await navigator.clipboard.writeText(link);
      this.snackbar.success("Ссылка скопирована.");
    } catch {
      this.snackbar.error("Не удалось скопировать. Выделите ссылку и скопируйте вручную.");
    }
  }
  private parseOptions(text: string): RegistrationImport {
    const seen = new Set<string>();
    let duplicates = 0,
      blanks = 0;
    const options: string[] = [];
    for (const row of text.split(/\r?\n/)) {
      const value = row.trim();
      if (!value) blanks++;
      else if (seen.has(value.toLocaleLowerCase())) duplicates++;
      else {
        seen.add(value.toLocaleLowerCase());
        options.push(value);
      }
    }
    return { options, duplicates, blanks };
  }
  pastePreview() {
    const result = this.parseOptions(this.editor.controls.options.value);
    if (
      !result.options.length ||
      result.options.length > 5000 ||
      result.options.some(v => v.length > 500)
    ) {
      this.dialogError.set(
        "Укажите от 1 до 5000 вариантов, по одному на строке, до 500 символов каждый.",
      );
      return;
    }
    this.importResult.set(result);
    this.open("importPreview");
  }
  upload(event: Event) {
    const input = event.target as HTMLInputElement,
      file = input.files?.[0];
    if (!file) return;
    input.value = "";
    this.busy.set(true);
    this.dialogError.set(null);
    this.api
      .importOptions(this.programId(), file)
      .pipe(
        finalize(() => this.busy.set(false)),
        takeUntilDestroyed(this.destroy),
      )
      .subscribe({
        next: result => {
          this.importResult.set(result);
          this.open("importPreview");
        },
        error: e => this.dialogError.set(evaluationError(e)),
      });
  }
  applyImport() {
    this.editor.controls.options.setValue(this.importResult()?.options.join("\n") ?? "");
    this.editor.markAsDirty();
    this.open("field");
  }
}
