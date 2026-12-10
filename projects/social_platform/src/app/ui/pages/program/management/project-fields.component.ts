/** @format */

import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  signal,
  viewChild,
} from "@angular/core";
import { HttpErrorResponse } from "@angular/common/http";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { FormBuilder, ReactiveFormsModule, Validators } from "@angular/forms";
import { finalize, Observable } from "rxjs";
import { AlertDirective, ButtonDirective, ChoiceDirective, FieldDirective } from "@uilib";
import { ProgramLaunchUseCase } from "@api/program/use-cases/program-launch.use-case";
import {
  ProgramProjectField,
  ProgramProjectFields,
  ProgramProjectFieldWrite,
} from "@domain/program/program-launch-settings.model";
import { evaluationError } from "@utils/evaluation-workspace";

const FIELD_TYPE_LABELS = {
  text: "Короткий текст",
  textarea: "Развёрнутый текст",
  checkbox: "Флажок",
  select: "Выбор из списка",
  radio: "Один вариант",
  file: "Файл",
} satisfies Record<ProgramProjectField["fieldType"], string>;

const CREATABLE_FIELD_TYPES = ["text", "textarea", "checkbox", "select"] as const;

@Component({
  selector: "app-management-project-fields",
  imports: [ReactiveFormsModule, AlertDirective, ButtonDirective, ChoiceDirective, FieldDirective],
  templateUrl: "./project-fields.component.html",
  styleUrl: "./project-fields.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ManagementProjectFieldsComponent {
  readonly programId = input.required<number>();
  private readonly api = inject(ProgramLaunchUseCase);
  private readonly destroy = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly refresh = signal(0);
  private readonly labelInput = viewChild<ElementRef<HTMLInputElement>>("labelInput");
  private readonly addButton = viewChild<ElementRef<HTMLButtonElement>>("addButton");
  private trigger: HTMLButtonElement | null = null;

  readonly fieldTypes = CREATABLE_FIELD_TYPES;
  readonly typeLabels = FIELD_TYPE_LABELS;
  readonly fields = signal<ProgramProjectField[] | null>(null);
  readonly edit = signal<ProgramProjectField | "new" | null>(null);
  readonly loading = signal(true);
  readonly busy = signal(false);
  readonly loadError = signal<string | null>(null);
  readonly actionError = signal<string | null>(null);
  readonly message = signal<string | null>(null);
  readonly form = this.fb.group({
    label: ["", [Validators.required, Validators.pattern(/\S/), Validators.maxLength(256)]],
    fieldType: this.fb.control<ProgramProjectField["fieldType"]>("text"),
    helpText: ["", Validators.maxLength(4000)],
    isRequired: [false],
    options: [""],
  });

  constructor() {
    effect(onCleanup => {
      const programId = this.programId();
      this.refresh();
      this.fields.set(null);
      this.loading.set(true);
      this.loadError.set(null);
      this.actionError.set(null);
      this.message.set(null);
      const request = this.api
        .projectFields(programId)
        .pipe(finalize(() => this.loading.set(false)))
        .subscribe({
          next: ({ fields }) => this.fields.set(fields),
          error: error => this.loadError.set(this.errorText(error)),
        });
      onCleanup(() => request.unsubscribe());
    });
  }

  hasUnsavedChanges(): boolean {
    return !!this.edit() && this.form.dirty;
  }

  reload(): void {
    this.refresh.update(value => value + 1);
  }

  open(field: ProgramProjectField | "new", trigger: HTMLButtonElement): void {
    if (this.busy() || this.edit()) return;
    this.trigger = trigger;
    this.actionError.set(null);
    this.message.set(null);
    this.form.reset(
      field === "new"
        ? { fieldType: "text", isRequired: true }
        : {
            label: field.label,
            fieldType: field.fieldType,
            helpText: field.helpText,
            isRequired: field.isRequired,
            options: field.options.join("\n"),
          },
    );
    if (field !== "new" && field.answersCount) this.form.controls.fieldType.disable();
    else this.form.controls.fieldType.enable();
    this.edit.set(field);
    afterNextRender(() => this.labelInput()?.nativeElement.focus(), { injector: this.injector });
  }

  cancel(): void {
    if (this.busy()) return;
    if (this.hasUnsavedChanges() && !window.confirm("Закрыть редактор поля без сохранения?"))
      return;
    this.closeEditor();
  }

  isLegacyType(type: ProgramProjectField["fieldType"]): boolean {
    return type === "file" || type === "radio";
  }

  usesOptions(type: ProgramProjectField["fieldType"]): boolean {
    return type === "checkbox" || type === "select";
  }

  save(): void {
    const field = this.edit();
    if (!field || this.busy()) return;
    this.actionError.set(null);
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.actionError.set(
        this.form.controls.label.invalid
          ? "Укажите название поля длиной до 256 символов."
          : "Сократите подсказку к полю до 4000 символов.",
      );
      return;
    }

    const values = this.form.getRawValue();
    const changesType = field === "new" || field.fieldType !== values.fieldType;
    if (this.isLegacyType(values.fieldType)) {
      if (changesType) {
        this.actionError.set("Этот тип пока недоступен для заполнения в кабинете участника.");
        return;
      }
      if (values.isRequired && !field.isRequired) {
        this.actionError.set("Этот тип поля пока нельзя сделать обязательным.");
        return;
      }
    }
    const changesOptions =
      changesType ||
      (this.form.controls.options.dirty && field.options.join("\n") !== values.options);
    const body: ProgramProjectFieldWrite = {
      ...values,
      label: values.label.trim(),
      helpText: values.helpText.trim(),
      options: this.usesOptions(values.fieldType)
        ? values.options
            .split(/\r?\n/)
            .map(option => option.trim())
            .filter(Boolean)
        : [],
    };
    if (changesOptions) {
      const problem = this.optionsError(body);
      if (problem) {
        this.actionError.set(problem);
        return;
      }
    }

    const id = this.programId();
    if (field === "new") {
      this.write(this.api.createProjectField(id, body), "Поле добавлено.", () =>
        this.closeEditor(),
      );
      return;
    }

    const patch: Partial<ProgramProjectFieldWrite> = {};
    if (changesType) patch.fieldType = body.fieldType;
    if (changesOptions) patch.options = body.options;
    if (this.form.controls.label.dirty && field.label !== body.label) patch.label = body.label;
    if (this.form.controls.helpText.dirty) patch.helpText = body.helpText;
    if (field.isRequired !== body.isRequired) patch.isRequired = body.isRequired;
    if (!Object.keys(patch).length) {
      this.closeEditor();
      return;
    }
    this.write(this.api.updateProjectField(id, field.id, patch), "Поле сохранено.", () =>
      this.closeEditor(),
    );
  }

  remove(field: ProgramProjectField): void {
    if (this.busy() || this.edit() || field.answersCount) return;
    if (!window.confirm(`Удалить поле «${field.label}»?`)) return;
    this.write(this.api.deleteProjectField(this.programId(), field.id), "Поле удалено.", () =>
      afterNextRender(() => this.addButton()?.nativeElement.focus(), { injector: this.injector }),
    );
  }

  private optionsError({ fieldType, options }: ProgramProjectFieldWrite): string | null {
    if (fieldType === "select" && !options.length) return "Укажите хотя бы один вариант ответа.";
    if (options.length > 200) return "Укажите не больше 200 вариантов ответа.";
    if (options.some(option => option.length > 1000 || option.includes("|")))
      return "Вариант ответа должен содержать не больше 1000 символов. Символ «|» недопустим.";
    if (new Set(options.map(option => option.toLowerCase())).size !== options.length)
      return "Удалите повторяющиеся варианты ответа.";
    return null;
  }

  private closeEditor(): void {
    this.edit.set(null);
    this.actionError.set(null);
    const trigger = this.trigger;
    this.trigger = null;
    afterNextRender(() => trigger?.focus(), { injector: this.injector });
  }

  private write(
    response: Observable<ProgramProjectFields>,
    message: string,
    onSuccess: () => void,
  ): void {
    this.busy.set(true);
    this.actionError.set(null);
    this.message.set(null);
    response
      .pipe(
        takeUntilDestroyed(this.destroy),
        finalize(() => this.busy.set(false)),
      )
      .subscribe({
        next: ({ fields }) => {
          this.fields.set(fields);
          onSuccess();
          this.message.set(message);
        },
        error: error => this.actionError.set(this.errorText(error)),
      });
  }

  private errorText(error: unknown): string {
    if (error instanceof HttpErrorResponse && error.status === 404) {
      const detail: unknown = error.error?.detail;
      return typeof detail === "string" ? detail : "Программа или поле не найдены.";
    }
    return evaluationError(error);
  }
}
