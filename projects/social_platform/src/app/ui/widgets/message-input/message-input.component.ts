/** @format */

import { ButtonDirective } from "@uilib";
/** @format */

import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  computed,
  DestroyRef,
  forwardRef,
  inject,
  Input,
  input,
  OnDestroy,
  OnInit,
  output,
} from "@angular/core";
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from "@angular/forms";
import { ChatMessage } from "@domain/chat/chat-message.model";
import { fromEvent } from "rxjs";
import { FileService } from "@core/lib/services/file/file.service";
import { FileTypePipe } from "@ui/pipes/file-type.pipe";
import { AutosizeModule } from "ngx-autosize";
import { NgxMaskDirective } from "ngx-mask";
import { IconComponent } from "@ui/primitives";
import { UpperCasePipe } from "@angular/common";
import { FormatedFileSizePipe } from "@corelib";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";

interface ComposerAttachment {
  source: File;
  name: string;
  size: string;
  type: string;
  link?: string;
  loading: boolean;
  failed?: boolean;
}

/** Компонент ввода сообщений для чата с поддержкой файлов, редактирования и ControlValueAccessor. */
@Component({
  selector: "app-message-input",
  templateUrl: "./message-input.component.html",
  styleUrl: "./message-input.component.scss",
  providers: [
    {
      // Регистрация как ControlValueAccessor для работы с формами
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => MessageInputComponent),
      multi: true,
    },
  ],
  imports: [
    ButtonDirective,
    IconComponent,
    NgxMaskDirective,
    AutosizeModule,
    FileTypePipe,
    FormatedFileSizePipe,
    UpperCasePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MessageInputComponent implements OnInit, OnDestroy, ControlValueAccessor {
  private readonly destroyRef = inject(DestroyRef);
  private readonly cdr = inject(ChangeDetectorRef);

  constructor(private readonly fileService: FileService) {}

  readonly placeholder = input("");
  readonly mask = input("");
  readonly directDialog = input(false);
  readonly compact = input(false);
  protected readonly accessibleComposer = computed(() => this.directDialog() || this.compact());
  readonly composerDisabled = input(false);

  /** Приватное поле для хранения редактируемого сообщения */
  private _editingMessage?: ChatMessage;

  @Input()
  set editingMessage(message: ChatMessage | undefined) {
    this._editingMessage = message;
    if (this.directDialog()) return;

    // Иммутабельно перезаписываем value и пропагируем в форму — иначе textarea (OnPush) не обновится,
    // и при submit форма будет пустая (форма не знает что мы подставили текст).
    const newText = message !== undefined ? message.text : "";
    this.value = { ...this.value, text: newText };
    this.onChange(this.value);
    this.cdr.markForCheck();
  }

  get editingMessage(): ChatMessage | undefined {
    return this._editingMessage;
  }

  readonly replyMessage = input<ChatMessage>();

  @Input()
  set appValue(value: MessageInputComponent["value"]) {
    this.value = value;
  }

  get appValue(): MessageInputComponent["value"] {
    return this.value;
  }

  readonly appValueChange = output<MessageInputComponent["value"]>();
  readonly submit = output();
  readonly resize = output();
  readonly cancel = output();

  ngOnInit(): void {
    // Обработчик события dragover для всего документа
    fromEvent<DragEvent>(document, "dragover")
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: e => {
          this.handleDragOver(e);
          this.cdr.markForCheck();
        },
      });

    // Обработчик события drop для всего документа
    fromEvent<DragEvent>(document, "drop")
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: e => {
          this.handleDrop(e);
          this.cdr.markForCheck();
        },
      });
  }

  ngOnDestroy(): void {}

  private handleDragOver(event: DragEvent): void {
    event.stopPropagation();
    event.preventDefault();
    this.showDropModal = !this.composerDisabled() && !this.editingMessage;
  }

  private handleDrop(event: DragEvent): void {
    event.stopPropagation();
    event.preventDefault();

    const files = event.dataTransfer?.files;
    if (!files || this.composerDisabled() || this.editingMessage) return;

    this.addFiles(files);
    this.showDropModal = false;
  }

  /** Флаг отображения модального окна для drag&drop */
  showDropModal = false;

  /** Значение компонента: текст и массив URL файлов */
  value: { text: string; filesUrl: string[] } = { text: "", filesUrl: [] };

  onInput(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    const newValue = { ...this.value, text: value };

    this.onChange(newValue);
    this.appValueChange.emit(newValue);
    this.value = newValue;
  }

  onBlur(): void {
    this.onTouch();
  }

  // Методы ControlValueAccessor
  writeValue(value: MessageInputComponent["value"]): void {
    setTimeout(() => {
      this.value = value;
      this.cdr.markForCheck();

      // Очистка списка файлов если нет URL файлов
      if (!value.filesUrl.length) {
        this.attachFiles = [];
      }

      // OnPush не перерисует textarea без явного markForCheck — без этого поле не очищается после submit
      this.cdr.markForCheck();
    });
  }

  /** Функция обратного вызова для уведомления об изменениях */
  // eslint-disable-next-line no-use-before-define
  onChange: (value: MessageInputComponent["value"]) => void = () => {};

  registerOnChange(fn: (v: MessageInputComponent["value"]) => void): void {
    this.onChange = fn;
  }

  /** Функция обратного вызова для уведомления о касании */
  onTouch: () => void = () => {};

  registerOnTouched(fn: () => void): void {
    this.onTouch = fn;
  }

  /** Флаг отключения компонента */
  disabled = false;

  setDisabledState(isDisabled: boolean) {
    this.disabled = isDisabled;
  }

  onTextareaKeydown(event: KeyboardEvent): void {
    if (
      event.key === "Enter" &&
      (!this.accessibleComposer() || (!event.shiftKey && !event.isComposing))
    ) {
      event.preventDefault();
      this.submit.emit();
    }
    if (!this.accessibleComposer() && event.key === "Tab") {
      event.preventDefault();
      const textarea = event.target as HTMLTextAreaElement;
      const start = textarea.selectionStart;
      const end = textarea.selectionEnd;

      // Вставка символа табуляции в позицию курсора
      textarea.value = textarea.value.substring(0, start) + "\t" + textarea.value.substring(end);
      textarea.selectionStart = textarea.selectionEnd = start + 1;
      this.onInput(event);
    }
  }

  attachFiles: ComposerAttachment[] = [];

  onUpload(event: Event): void {
    const input = event.currentTarget as HTMLInputElement;
    if (input.files?.length) this.addFiles(input.files);
    input.value = "";
  }

  get uploadsIncomplete(): boolean {
    return this.attachFiles.some(file => file.loading || file.failed);
  }

  get fileNames(): string[] {
    return this.attachFiles.filter(file => file.link).map(file => file.name);
  }

  clearAttachments(): void {
    this.attachFiles = [];
  }

  private addFiles(files: FileList): void {
    for (const source of Array.from(files)) {
      const attachment: ComposerAttachment = {
        source,
        name: source.name,
        size: source.size.toString(),
        type: source.type,
        loading: true,
      };
      this.attachFiles.push(attachment);
      this.upload(attachment);
    }
  }

  upload(attachment: ComposerAttachment): void {
    attachment.loading = true;
    attachment.failed = false;
    const upload = this.directDialog()
      ? this.fileService.uploadFile(attachment.source, true)
      : this.fileService.uploadFile(attachment.source);
    upload.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: ({ url }) => {
        attachment.link = url;
        attachment.loading = false;
        if (this.attachFiles.includes(attachment)) this.syncAttachmentValues();
        this.cdr.markForCheck();
      },
      error: () => {
        attachment.loading = false;
        attachment.failed = true;
        this.cdr.markForCheck();
      },
    });
  }

  onDeleteFile(idx: number): void {
    const attachment = this.attachFiles[idx];
    if (!attachment || attachment.loading) return;
    if (!attachment.link) {
      this.removeAttachment(attachment);
      return;
    }
    attachment.loading = true;
    this.fileService
      .deleteFile(attachment.link)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.removeAttachment(attachment),
        error: () => {
          attachment.loading = false;
          this.cdr.markForCheck();
        },
      });
  }

  private removeAttachment(attachment: ComposerAttachment): void {
    this.attachFiles = this.attachFiles.filter(file => file !== attachment);
    this.syncAttachmentValues();
    this.cdr.markForCheck();
  }

  private syncAttachmentValues(): void {
    this.value = {
      ...this.value,
      filesUrl: this.attachFiles.flatMap(file => (file.link ? [file.link] : [])),
    };
    this.onChange(this.value);
    this.appValueChange.emit(this.value);
  }
}
