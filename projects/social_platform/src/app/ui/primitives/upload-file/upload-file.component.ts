/** @format */

import { inject as injectReleaseLayout } from "@angular/core";
import { DesktopLayoutService as ReleaseDesktopLayoutService } from "../../../../../../ui/src/lib/services/desktop-layout.service";

import { ButtonDirective } from "@uilib";

import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  forwardRef,
  inject,
  input,
  output,
} from "@angular/core";
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from "@angular/forms";
import { HttpErrorResponse } from "@angular/common/http";
import { FileService } from "@core/lib/services/file/file.service";
import { SnackbarService } from "@domain/shared/snackbar.service";
import { nanoid } from "nanoid";
import { LoaderComponent } from "../loader/loader.component";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { IconComponent } from "../icon/icon.component";

/**
 * Компонент для загрузки файлов с предварительным просмотром.
 * Реализует ControlValueAccessor для интеграции с Angular Forms.
 * Поддерживает ограничения по типу файлов и показывает состояние загрузки.
 *
 * Входящие параметры:
 * - accept: ограничения по типу файлов (MIME-типы)
 * - error: состояние ошибки для стилизации
 *
 * Возвращает:
 * - URL загруженного файла через ControlValueAccessor
 *
 * Функциональность:
 * - Drag & drop и выбор файлов через диалог
 * - Предварительный просмотр выбранного файла
 * - Индикатор загрузки
 * - Возможность удаления загруженного файла
 */
@Component({
  selector: "app-upload-file",
  templateUrl: "./upload-file.component.html",
  styleUrl: "./upload-file.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => UploadFileComponent),
      multi: true,
    },
  ],
  imports: [ButtonDirective, IconComponent, LoaderComponent],
})
export class UploadFileComponent implements ControlValueAccessor {
  protected readonly releaseDesktop = injectReleaseLayout(ReleaseDesktopLayoutService).desktop;

  private readonly fileService = inject(FileService);
  private readonly snackbarService = inject(SnackbarService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly cdr = inject(ChangeDetectorRef);

  /** Ограничения по типу файлов */
  accept = input("");

  /** Состояние ошибки */
  error = input(false);

  /** Режим: после загрузки сбросить в пустое состояние и не показывать "файл успешно загружен" */
  resetAfterUpload = input(false);

  /** Родитель может запретить физическое удаление, сохранив обычную загрузку. */
  removable = input(true);
  /** Позволяет убрать привязку, когда тот же файл нужен конкурсной копии. */
  detachIfUsedInApplication = input(false);
  /** Позволяет заменить заполненный файл без предварительного удаления прежнего. */
  replaceable = input(false);
  /** Предзаданный файл не считается пользовательской загрузкой; подпись не меняет URL control. */
  presetLabel = input<string | null>(null);
  /** Блокирует действия на время внешней операции родителя. */
  busy = input(false);

  /** Событие с данными загруженного файла (url + метаданные оригинального файла) */
  uploaded = output<{
    url: string;
    name: string;
    size: number;
    mimeType: string;
  }>();

  /** Уникальный ID для элемента input */
  controlId = nanoid(3);

  /** URL загруженного файла */
  value = "";
  private valueRevision = 0;

  /** Новое значение родительской формы отменяет применение результата прежнего DELETE к control. */
  writeValue(url: string) {
    this.valueRevision++;
    this.value = url;
    this.cdr.markForCheck();
  }

  onTouch: () => void = () => {};

  registerOnTouched(fn: any) {
    this.onTouch = fn;
  }

  onChange: (url: string) => void = () => {};

  registerOnChange(fn: any) {
    this.onChange = fn;
  }

  /** Состояние загрузки */
  loading = false;

  /** Обработчик загрузки файла */
  onUpdate(event: Event): void {
    if (this.loading || this.busy()) return;
    const input = event.currentTarget as HTMLInputElement;
    const files = input.files;
    if (!files?.length) {
      return;
    }

    const originalFile = files[0];
    this.loading = true;
    this.cdr.markForCheck();

    this.fileService
      .uploadFile(originalFile)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: res => {
          this.loading = false;

          this.value = res.url;
          this.onChange(res.url);
          this.cdr.markForCheck();
          this.uploaded.emit({
            url: res.url,
            name: originalFile.name,
            size: originalFile.size,
            mimeType: originalFile.type,
          });
        },
        error: (err: HttpErrorResponse) => {
          this.loading = false;
          this.cdr.markForCheck();

          if (err.status === 413) {
            this.snackbarService.error(
              "Файл превышает допустимый размер. Уменьшите или измените размер файла и попробуйте снова.",
            );
          } else {
            this.snackbarService.error("Ошибка загрузки файла. Попробуйте еще раз.");
          }
        },
      });
  }

  /**
   * Очищает control только после удаления или 404: отсутствующий файл уже удалён.
   * При сетевой/серверной ошибке сохраняет URL и показывает ошибку, чтобы форма
   * не записала ложную очистку и пользователь мог повторить действие.
   */
  onRemove(): void {
    if (!this.removable() || this.busy() || this.loading || !this.value) return;
    const removedUrl = this.value;
    const removedRevision = this.valueRevision;
    this.loading = true;
    this.cdr.markForCheck();
    this.fileService
      .deleteFile(removedUrl)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.completeRemoval(removedUrl, removedRevision);
        },
        error: (error: HttpErrorResponse) => {
          if (
            error.status === 404 ||
            (this.detachIfUsedInApplication() &&
              error.status === 409 &&
              error.error?.code === "project_application_file_in_use")
          ) {
            this.completeRemoval(removedUrl, removedRevision);
            return;
          }
          this.loading = false;
          this.snackbarService.error("Не удалось удалить файл. Попробуйте еще раз.");
          this.cdr.markForCheck();
        },
      });
  }

  private completeRemoval(removedUrl: string, removedRevision: number): void {
    this.loading = false;
    // Пока DELETE выполнялся, родитель мог открыть другой проект или заменить файл.
    // Версия защищает также новый контекст, в котором URL случайно совпадает.
    if (this.value === removedUrl && this.valueRevision === removedRevision) {
      this.value = "";
      this.onTouch();
      this.onChange("");
    }
    this.cdr.markForCheck();
  }
}
