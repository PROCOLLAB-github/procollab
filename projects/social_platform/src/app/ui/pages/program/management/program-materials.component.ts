/** @format */

import { NgTemplateOutlet } from "@angular/common";
import { HttpErrorResponse } from "@angular/common/http";
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  input,
  OnInit,
  signal,
  viewChild,
} from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { FormBuilder, ReactiveFormsModule, Validators } from "@angular/forms";
import { FileService } from "@corelib";
import {
  AlertDirective,
  ButtonDirective,
  ChoiceDirective,
  DialogHeaderComponent,
  FieldDirective,
  SectionHeaderComponent,
  StateComponent,
} from "@uilib";
import {
  ProgramManagementMaterialsService,
  ProgramMaterial,
} from "@api/program/program-management-materials.service";
import { ModalComponent } from "@ui/primitives/modal/modal.component";
import { RowAction, RowActionsComponent } from "@ui/primitives/row-actions/row-actions.component";
import { evaluationError } from "@utils/evaluation-workspace";
import { finalize, Observable } from "rxjs";

function materialError(error: unknown): string {
  if (error instanceof HttpErrorResponse && error.status === 404) {
    return "Материал или программа не найдены.";
  }
  return evaluationError(error);
}

@Component({
  selector: "app-program-materials",
  imports: [
    AlertDirective,
    ButtonDirective,
    ChoiceDirective,
    DialogHeaderComponent,
    FieldDirective,
    ModalComponent,
    NgTemplateOutlet,
    ReactiveFormsModule,
    RowActionsComponent,
    SectionHeaderComponent,
    StateComponent,
  ],
  templateUrl: "./program-materials.component.html",
  styleUrl: "./program-materials.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProgramMaterialsComponent implements OnInit {
  private readonly api = inject(ProgramManagementMaterialsService);
  private readonly files = inject(FileService);
  private readonly destroy = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly stayButton = viewChild<ElementRef<HTMLButtonElement>>("stayButton");
  private discardTrigger: HTMLElement | null = null;

  readonly programId = input.required<number>();
  protected readonly materialActions: readonly RowAction[] = [
    { id: "edit", label: "Изменить" },
    { id: "delete", label: "Удалить", destructive: true },
  ];
  readonly materials = signal<ProgramMaterial[] | null>(null);
  readonly loading = signal(false);
  readonly loadError = signal<string | null>(null);
  readonly editing = signal<ProgramMaterial | "new" | null>(null);
  readonly deleting = signal<ProgramMaterial | null>(null);
  readonly saving = signal(false);
  readonly uploading = signal<string | null>(null);
  readonly busy = computed(() => this.saving() || this.uploading() !== null);
  readonly fileName = signal("");
  readonly dragActive = signal(false);
  readonly confirmingDiscard = signal(false);
  readonly actionError = signal<string | null>(null);
  readonly stale = signal(false);
  readonly savedMessage = signal<string | null>(null);
  readonly form = this.fb.group({
    title: ["", [Validators.required, Validators.pattern(/\S/), Validators.maxLength(255)]],
    mode: this.fb.control<"link" | "file">("link"),
    url: [""],
    file: [""],
  });

  readonly currentMaterial = computed(() => {
    const target = this.editing() ?? this.deleting();
    return target && target !== "new"
      ? this.materials()?.find(material => material.id === target.id)
      : undefined;
  });

  ngOnInit(): void {
    this.reload();
  }

  hasUnsavedChanges(): boolean {
    return this.editing() !== null && this.form.dirty;
  }

  reload(): void {
    if (this.loading()) return;
    this.loading.set(true);
    this.loadError.set(null);
    this.api
      .list(this.programId())
      .pipe(
        takeUntilDestroyed(this.destroy),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: materials => this.materials.set(materials),
        error: error => this.loadError.set(materialError(error)),
      });
  }

  protected materialAction(material: ProgramMaterial, action: string): void {
    if (action === "edit") this.openEditor(material);
    else if (action === "delete") this.openDelete(material);
  }

  openEditor(material: ProgramMaterial | "new"): void {
    this.resetFeedback();
    const current = material === "new" ? null : material;
    this.form.reset({
      title: current?.title ?? "",
      mode: current?.file ? "file" : "link",
      url: current?.url ?? "",
      file: current?.file?.id ?? "",
    });
    this.fileName.set(current?.file ? this.sourceLabel(current) : "");
    this.editing.set(material);
  }

  dismissDialog(): void {
    if (this.deleting()) this.closeDelete();
    else if (this.confirmingDiscard()) this.resolveDiscard(false);
    else this.closeEditor();
  }

  closeEditor(): void {
    if (this.busy() || this.confirmingDiscard()) return;
    this.dragActive.set(false);
    if (this.hasUnsavedChanges()) {
      this.discardTrigger =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      this.confirmingDiscard.set(true);
      afterNextRender(() => this.stayButton()?.nativeElement.focus(), { injector: this.injector });
      return;
    }
    this.discardEditor();
  }

  resolveDiscard(discard: boolean): void {
    this.confirmingDiscard.set(false);
    const trigger = this.discardTrigger;
    this.discardTrigger = null;
    if (discard) this.discardEditor();
    else afterNextRender(() => trigger?.focus(), { injector: this.injector });
  }

  private discardEditor(): void {
    this.editing.set(null);
    this.form.markAsPristine();
    this.resetFeedback();
  }

  sourceLabel(material: ProgramMaterial): string {
    const file = material.file;
    if (!file) return material.url ?? "";
    return file.extension ? file.name + "." + file.extension : file.name;
  }

  selectFile(input: HTMLInputElement): void {
    const file = input.files?.[0];
    input.value = "";
    if (file) this.uploadFile(file);
  }

  allowDrop(event: DragEvent): void {
    if (!event.dataTransfer?.types.includes("Files")) return;
    event.preventDefault();
    this.dragActive.set(!this.busy());
    event.dataTransfer.dropEffect = this.busy() ? "none" : "copy";
  }

  leaveDropzone(event: DragEvent): void {
    const zone = event.currentTarget as HTMLElement;
    if (!(event.relatedTarget instanceof Node) || !zone.contains(event.relatedTarget)) {
      this.dragActive.set(false);
    }
  }

  dropFile(event: DragEvent): void {
    event.preventDefault();
    this.dragActive.set(false);
    if (this.busy()) return;
    const files = event.dataTransfer?.files;
    if (files?.length === 1) this.uploadFile(files[0]);
    else if (files?.length) this.actionError.set("Выберите один файл.");
  }

  private uploadFile(file: File): void {
    if (this.busy()) return;
    this.uploading.set(file.name);
    if (!this.stale()) this.actionError.set(null);
    this.files
      .uploadFile(file)
      .pipe(
        takeUntilDestroyed(this.destroy),
        finalize(() => this.uploading.set(null)),
      )
      .subscribe({
        next: ({ url }) => {
          // На сервере ссылка загруженного файла служит его идентификатором.
          this.form.controls.file.setValue(url);
          this.form.controls.file.markAsDirty();
          this.fileName.set(file.name);
        },
        error: error =>
          this.actionError.set(
            error instanceof HttpErrorResponse && error.status === 413
              ? "Файл слишком большой. Выберите файл меньшего размера."
              : "Не удалось загрузить файл. Выберите файл ещё раз.",
          ),
      });
  }

  save(): void {
    const target = this.editing();
    if (!target || this.busy() || this.stale() || this.confirmingDiscard()) return;
    const { title, mode, url, file } = this.form.getRawValue();
    const link = url.trim();
    const missingSource = mode === "link" ? !link : !file;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.actionError.set(
        missingSource ? "Укажите название и файл или ссылку." : "Укажите название материала.",
      );
      return;
    }
    if (missingSource) {
      this.actionError.set(mode === "file" ? "Загрузите файл." : "Укажите ссылку.");
      return;
    }
    if (mode === "link" && !/^https?:\/\/[^\s]+$/i.test(link)) {
      this.actionError.set("Укажите ссылку, которая начинается с http:// или https://.");
      return;
    }

    const body = {
      title: title.trim(),
      url: mode === "link" ? link : null,
      file: mode === "file" ? file : null,
    };
    const request =
      target === "new"
        ? this.api.create(this.programId(), body)
        : this.api.update(this.programId(), target, body);
    this.mutate(request, material => {
      this.materials.update(items =>
        [...(items ?? []).filter(item => item.id !== material.id), material].sort(
          (a, b) => a.id - b.id,
        ),
      );
      this.editing.set(null);
      this.savedMessage.set("Материал сохранён.");
    });
  }

  openDelete(material: ProgramMaterial): void {
    this.resetFeedback();
    this.deleting.set(material);
    afterNextRender(() => this.stayButton()?.nativeElement.focus(), { injector: this.injector });
  }

  closeDelete(): void {
    if (this.busy()) return;
    this.deleting.set(null);
    this.resetFeedback();
  }

  delete(): void {
    const target = this.deleting();
    if (!target || this.busy() || this.stale()) return;
    this.mutate(this.api.delete(this.programId(), target), () => {
      this.materials.update(items => (items ?? []).filter(item => item.id !== target.id));
      this.deleting.set(null);
      this.savedMessage.set("Материал удалён.");
    });
  }

  acceptCurrentVersion(material: ProgramMaterial): void {
    if (this.editing()) {
      const { title, mode, url, file } = this.form.controls;
      if (!title.dirty) title.setValue(material.title);
      if (!mode.dirty && !url.dirty && !file.dirty) {
        this.form.patchValue({
          mode: material.file ? "file" : "link",
          url: material.url ?? "",
          file: material.file?.id ?? "",
        });
        this.fileName.set(material.file ? this.sourceLabel(material) : "");
      }
      this.editing.set(material);
    } else {
      this.deleting.set(material);
    }
    this.resetFeedback();
  }

  private resetFeedback(): void {
    this.actionError.set(null);
    this.stale.set(false);
    this.savedMessage.set(null);
  }

  private mutate<T>(request: Observable<T>, apply: (result: T) => void): void {
    this.resetFeedback();
    this.saving.set(true);
    request
      .pipe(
        takeUntilDestroyed(this.destroy),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: result => {
          apply(result);
          this.reload();
        },
        error: error => {
          this.actionError.set(materialError(error));
          if (
            error instanceof HttpErrorResponse &&
            error.status === 409 &&
            error.error?.code === "stale_material"
          ) {
            this.stale.set(true);
            this.reload();
          }
        },
      });
  }
}
