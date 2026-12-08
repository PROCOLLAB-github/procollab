/** @format */

import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from "@angular/core";
import {
  FormBuilder,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from "@angular/forms";
import { HttpErrorResponse } from "@angular/common/http";
import { CdkMenuModule } from "@angular/cdk/menu";
import { userErrorMessage } from "@core/lib/models/error/user-error-message";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { firstValueFrom } from "rxjs";
import {
  AlertDirective,
  ButtonDirective,
  ChoiceDirective,
  DialogHeaderComponent,
  FieldDirective,
  IconComponent,
  SectionHeaderComponent,
} from "@uilib";
import { AppRoutes } from "@api/paths/app-routes";
import { ProgramManagementUseCase } from "@api/program/use-cases/program-management.use-case";
import {
  ManagementCase,
  ManagementFormField,
  ManagementProjectForm,
  ManagementProjectFormWrite,
  ProjectSections,
} from "@domain/program/program-project-form.model";
import { PartnerProgramFields } from "@domain/program/partner-program-fields.model";
import { ModalComponent } from "@ui/primitives/modal/modal.component";
import { ProgramFieldsComponent } from "@ui/widgets/program-fields/program-fields.component";
import { PROGRAM_FIELD_TYPE_LABELS, programFieldControl } from "@utils/program-field-controls";
import { SnackbarService } from "@domain/shared/snackbar.service";

@Component({
  selector: "app-management-project-form",
  templateUrl: "./project-form.component.html",
  styleUrl: "./project-form.component.scss",
  imports: [
    ReactiveFormsModule,
    AlertDirective,
    ButtonDirective,
    ChoiceDirective,
    DialogHeaderComponent,
    FieldDirective,
    IconComponent,
    ModalComponent,
    ProgramFieldsComponent,
    SectionHeaderComponent,
    CdkMenuModule,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ManagementProjectFormComponent {
  readonly programId = input.required<number>();
  readonly focusCases = input(false);
  readonly confirmDiscard = input.required<() => Promise<boolean>>();
  readonly statusChange = output<{ dirty: boolean; busy: boolean }>();
  readonly savedAt = output<string>();
  readonly materials = output<void>();
  readonly materialsUrl = computed(
    () => AppRoutes.program.management(this.programId(), "settings") + "?tab=materials",
  );
  private readonly api = inject(ProgramManagementUseCase);
  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly destroyRef = inject(DestroyRef);
  private readonly snackbar = inject(SnackbarService);

  openMaterials(event: MouseEvent): void {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    this.materials.emit();
  }
  readonly snapshot = signal<ManagementProjectForm | null>(null);
  readonly cases = signal<ManagementCase[]>([]);
  readonly fields = signal<ManagementFormField[]>([]);
  readonly sectionRows: { key: keyof ProjectSections; label: string }[] = [
    { key: "partners", label: "Партнеры и ресурсы" },
    { key: "achievements", label: "Достижения" },
    { key: "vacancies", label: "Вакансии" },
    { key: "programData", label: "Данные для программы" },
  ];
  readonly sections = signal<ProjectSections>({
    partners: true,
    achievements: true,
    vacancies: true,
    programData: true,
  });
  readonly team = signal<{ min: number | null; max: number | null }>({ min: null, max: null });
  readonly casesOpen = signal(false);
  readonly casesHeading = viewChild<ElementRef<HTMLElement>>("casesHeading");
  readonly removed = signal<{ field: ManagementFormField; index: number } | null>(null);
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly error = signal<string | null>(null);
  readonly conflict = signal(false);
  readonly caseIndex = signal<number | null>(null); // -1 is new
  readonly caseName = this.fb.control("", [
    Validators.required,
    Validators.pattern(/\S/),
    Validators.maxLength(1000),
  ]);
  readonly caseError = signal<string | null>(null);
  readonly editing = signal<ManagementFormField | "new" | null>(null);
  readonly editorDirty = signal(false);
  readonly editorError = signal<string | null>(null);
  readonly editor = this.fb.group({
    label: ["", [Validators.required, Validators.pattern(/\S/), Validators.maxLength(256)]],
    fieldType: this.fb.control<PartnerProgramFields["fieldType"]>("text"),
    helpText: ["", Validators.maxLength(4000)],
    options: this.fb.array<FormControl<string>>([]),
  });
  readonly typeLabels = PROGRAM_FIELD_TYPE_LABELS;
  readonly previewOpen = signal(false);
  readonly previewFields = signal<PartnerProgramFields[]>([]);
  readonly previewForm = new FormGroup({});
  readonly previewAttempt = signal(0);
  readonly previewMessage = signal<string | null>(null);
  readonly previewInvalid = signal(false);
  readonly dirty = computed(() => {
    const original = this.snapshot();
    return (
      !!original &&
      (JSON.stringify(this.writeBody()) !== JSON.stringify(this.writeBody(original)) ||
        this.editorDirty() ||
        this.caseIndex() !== null)
    );
  });
  readonly canSave = computed(
    () =>
      !!this.snapshot() &&
      (this.dirty() ||
        this.fields().some(field => !field.isRequired && this.requiredInForm(field))) &&
      !this.loading() &&
      !this.saving() &&
      !this.conflict() &&
      this.caseIndex() === null &&
      !this.editing(),
  );
  private newId = -10;
  private request = 0;

  constructor() {
    effect(() => {
      const id = this.programId();
      untracked(() => this.load(id));
    });
    effect(() =>
      this.statusChange.emit({ dirty: this.dirty(), busy: this.saving() || this.loading() }),
    );
    effect(() => {
      if (this.focusCases()) this.casesOpen.set(true);
    });
    effect(() => {
      if (this.focusCases()) this.casesHeading()?.nativeElement.focus();
    });
    this.editor.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.editorDirty.set(this.editor.dirty));
  }
  private writeBody(
    source?: ManagementProjectForm,
    applyRequired = false,
  ): ManagementProjectFormWrite {
    const snapshot = source ?? this.snapshot();
    return {
      expectedUpdatedAt: snapshot?.updatedAt ?? "",
      expectedRevision: snapshot?.revision ?? "",
      cases: (source?.cases ?? this.cases()).map(c => c.name),
      sections: source ? source.sections : snapshot?.sections ? this.sections() : undefined,
      teamMinSize: source ? source.teamMinSize : snapshot?.sections ? this.team().min : undefined,
      teamMaxSize: source ? source.teamMaxSize : snapshot?.sections ? this.team().max : undefined,
      fields: (source?.fields ?? this.fields()).map(f => ({
        id: f.id > 0 ? f.id : null,
        label: f.label,
        fieldType: f.fieldType,
        isRequired: applyRequired ? this.requiredInForm(f) : f.isRequired,
        isVisible: snapshot?.sections ? f.isVisible !== false : undefined,
        helpText: f.helpText,
        options: f.options,
      })),
    };
  }
  private load(id: number): void {
    const request = ++this.request;
    this.loading.set(true);
    this.error.set(null);
    this.api
      .projectForm(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: data => {
          if (request !== this.request) return;
          this.snapshot.set(data);
          this.discard();
          this.loading.set(false);
        },
        error: (error: HttpErrorResponse) => {
          if (request !== this.request) return;
          this.error.set(this.errorText(error));
          this.loading.set(false);
        },
      });
  }
  async reload(): Promise<void> {
    if (this.saving() || (this.dirty() && !(await this.confirmDiscard()()))) return;
    this.load(this.programId());
  }
  discard(): void {
    const snapshot = this.snapshot();
    this.cases.set(snapshot?.cases.map(c => ({ ...c })) ?? []);
    this.fields.set(snapshot?.fields.map(f => ({ ...f, options: [...f.options] })) ?? []);
    if (snapshot?.sections) this.sections.set(snapshot.sections);
    this.team.set({ min: snapshot?.teamMinSize ?? null, max: snapshot?.teamMaxSize ?? null });
    this.removed.set(null);
    this.caseIndex.set(null);
    this.editing.set(null);
    this.editorDirty.set(false);
    this.error.set(null);
    this.conflict.set(false);
  }
  async cancel(): Promise<void> {
    if (!this.dirty() || (await this.confirmDiscard()())) this.discard();
  }
  editCase(index = -1): void {
    if (this.saving()) return;
    this.caseIndex.set(index);
    this.caseName.reset(index < 0 ? "" : this.cases()[index].name);
    this.caseError.set(null);
    setTimeout(() => document.getElementById("case-name")?.focus());
  }
  saveCase(): void {
    const name = this.caseName.value.trim(),
      index = this.caseIndex();
    if (this.caseName.invalid || index === null) {
      this.caseError.set("Укажите название кейса.");
      return;
    }
    if (
      name.includes("|") ||
      this.cases().some(
        (c, i) => i !== index && c.name.toLocaleLowerCase() === name.toLocaleLowerCase(),
      )
    ) {
      this.caseError.set("Укажите уникальное название без символа |.");
      return;
    }
    this.cases.update(cases =>
      index < 0
        ? [...cases, { name, projectsCount: 0 }]
        : cases.map((c, i) => (i === index ? { ...c, name } : c)),
    );
    this.caseIndex.set(null);
  }
  deleteCase(index: number): void {
    if (!this.cases()[index].projectsCount && !this.saving())
      this.cases.update(cases => cases.filter((_, i) => i !== index));
  }
  editField(field: ManagementFormField | "new"): void {
    if (this.saving()) return;
    this.editor.controls.options.clear();
    const data =
      field === "new"
        ? { label: "", fieldType: "text" as const, helpText: "", options: [] }
        : field;
    for (const option of data.options)
      this.editor.controls.options.push(this.fb.control(option, Validators.required));
    this.editor.reset({
      label: data.label,
      fieldType: data.fieldType,
      helpText: data.helpText,
      options: data.options,
    });
    this.editor.controls.fieldType.enable({ emitEvent: false });
    this.editor.controls.options.enable({ emitEvent: false });
    if (field !== "new" && (field.answersCount > 0 || !field.editableType))
      this.editor.controls.fieldType.disable({ emitEvent: false });
    if (field !== "new" && !field.editableType) {
      this.editor.controls.options.disable({ emitEvent: false });
    }
    this.editorDirty.set(false);
    this.editorError.set(null);
    this.editing.set(field);
  }
  addOption(): void {
    this.editor.controls.options.push(this.fb.control("", Validators.required));
    this.editor.markAsDirty();
    this.editorDirty.set(true);
  }
  removeOption(index: number): void {
    this.editor.controls.options.removeAt(index);
    this.editor.markAsDirty();
    this.editorDirty.set(true);
  }
  get choiceEditor(): boolean {
    return ["select", "radio"].includes(this.editor.controls.fieldType.value);
  }
  async closeEditor(): Promise<void> {
    if (this.editorDirty() && !(await this.confirmDiscard()())) return;
    this.editing.set(null);
    this.editorDirty.set(false);
  }
  saveField(): void {
    const editing = this.editing();
    if (!editing) return;
    const data = this.editor.getRawValue();
    const options = this.choiceEditor
      ? data.options.map(o => o.trim())
      : editing !== "new" && !editing.editableType
        ? editing.options
        : [];
    if (!this.choiceEditor) this.editor.controls.options.clear();
    if (
      this.editor.invalid ||
      (this.choiceEditor &&
        (!options.length ||
          options.some(o => !o || o.includes("|")) ||
          new Set(options.map(o => o.toLocaleLowerCase())).size !== options.length))
    ) {
      this.editor.markAllAsTouched();
      this.editorError.set(
        "Заполните название и укажите неповторяющиеся варианты ответа без символа |.",
      );
      return;
    }
    const id = editing === "new" ? this.newId-- : editing.id;
    const field: ManagementFormField = {
      ...(editing === "new"
        ? {
            id,
            name: `local_${-id}`,
            answersCount: 0,
            editableType: true,
            isRequired: true,
            isVisible: true,
          }
        : editing),
      ...data,
      label: data.label.trim(),
      helpText: data.helpText.trim(),
      options,
    };
    this.fields.update(fields =>
      editing === "new" ? [...fields, field] : fields.map(f => (f.id === field.id ? field : f)),
    );
    this.editing.set(null);
    this.editorDirty.set(false);
  }
  deleteField(field: ManagementFormField): void {
    if (field.answersCount || field.standard || this.saving()) return;
    this.removed.set({ field, index: this.fields().findIndex(row => row.id === field.id) });
    this.fields.update(fields => fields.filter(f => f.id !== field.id));
  }
  undoDelete(): void {
    const removed = this.removed();
    if (!removed) return;
    this.fields.update(fields => [
      ...fields.slice(0, removed.index),
      removed.field,
      ...fields.slice(removed.index),
    ]);
    this.removed.set(null);
  }
  toggleSection(key: keyof ProjectSections): void {
    this.sections.update(sections => ({ ...sections, [key]: !sections[key] }));
  }
  updateTeam(key: "min" | "max", event: Event): void {
    const value = (event.target as HTMLInputElement).valueAsNumber;
    this.team.update(team => ({ ...team, [key]: Number.isFinite(value) ? value : null }));
  }
  toggleFieldVisibility(field: ManagementFormField): void {
    this.fields.update(fields =>
      fields.map(row =>
        row.id === field.id ? { ...row, isVisible: row.isVisible === false } : row,
      ),
    );
  }
  async save(): Promise<boolean> {
    if (!this.canSave()) return false;
    const { min, max } = this.team();
    if ([min, max].some(value => value !== null && (!Number.isSafeInteger(value) || value < 1))) {
      this.error.set("Укажите целое число участников от 1.");
      return false;
    }
    if (min !== null && max !== null && max < min) {
      this.error.set("Максимум участников не может быть меньше минимума.");
      return false;
    }
    this.saving.set(true);
    this.error.set(null);
    try {
      const data = await firstValueFrom(
        this.api
          .saveProjectForm(this.programId(), this.writeBody(undefined, true))
          .pipe(takeUntilDestroyed(this.destroyRef)),
      );
      this.snapshot.set(data);
      this.discard();
      this.snackbar.success("Кейсы и поля сохранены.");
      this.savedAt.emit(data.updatedAt);
      return true;
    } catch (error) {
      if (!this.destroyRef.destroyed && error instanceof HttpErrorResponse) {
        this.conflict.set(error.status === 409);
        this.error.set(this.errorText(error));
      }
      return false;
    } finally {
      this.saving.set(false);
    }
  }
  private requiredInForm(field: ManagementFormField): boolean {
    return (
      field.isRequired ||
      (field.editableType &&
        field.isVisible !== false &&
        (this.sections().programData || field.name === "project_description"))
    );
  }
  openPreview(): void {
    const fields: PartnerProgramFields[] = [
      ...(this.cases().length || this.snapshot()?.caseRequired
        ? [
            {
              id: -1,
              name: "case",
              label: this.snapshot()?.caseLabel || "Кейс",
              fieldType: "select" as const,
              isRequired: true,
              helpText: "",
              options: this.cases().map(c => c.name),
            },
          ]
        : []),
      ...this.fields()
        .filter(
          field =>
            field.isVisible !== false &&
            (this.sections().programData || field.name === "project_description"),
        )
        .map(field => ({ ...field, isRequired: this.requiredInForm(field) })),
    ];
    for (const name of Object.keys(this.previewForm.controls)) this.previewForm.removeControl(name);
    for (const field of fields) this.previewForm.addControl(field.name, programFieldControl(field));
    this.previewFields.set(fields);
    this.previewAttempt.set(0);
    this.previewMessage.set(null);
    this.previewOpen.set(true);
  }
  previewDraft(): void {
    this.previewAttempt.set(0);
    this.previewForm.markAsUntouched();
    this.previewInvalid.set(false);
    this.previewMessage.set(
      "Черновик сохранен в предпросмотре. Обязательные поля можно заполнить перед сдачей.",
    );
  }
  previewSubmit(): void {
    this.previewAttempt.update(n => n + 1);
    this.previewForm.markAllAsTouched();
    this.previewInvalid.set(this.previewForm.invalid);
    this.previewMessage.set(
      this.previewForm.invalid
        ? "Заполните отмеченные поля перед сдачей. Черновик и введенные значения сохранены в предпросмотре."
        : "Все поля заполнены. Форма готова к сдаче. Это предпросмотр — решение не отправлено.",
    );
  }
  private errorText(error: HttpErrorResponse): string {
    if (error.status === 403) return "У вас нет доступа к настройкам этой программы.";
    if (error.status === 401) return "Войдите в аккаунт, чтобы продолжить.";
    if (error.status === 409)
      return "Настройки уже изменены. Обновите данные и внесите изменения еще раз.";
    if (error.status === 400) {
      const detail =
        error.error?.team_min_size ??
        error.error?.team_max_size ??
        error.error?.fields ??
        error.error?.cases ??
        error.error?.detail;
      return (
        userErrorMessage(detail, "Проверьте название, тип и варианты ответа.") +
        " Изменения остались в форме."
      );
    }
    return "Не удалось загрузить или сохранить настройки. Проверьте соединение и повторите попытку.";
  }
}
