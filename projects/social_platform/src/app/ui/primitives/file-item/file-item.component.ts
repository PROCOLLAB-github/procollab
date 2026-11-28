/** @format */

import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  Input,
  input,
  output,
} from "@angular/core";
import { FileTypePipe } from "@ui/pipes/file-type.pipe";
import { UpperCasePipe } from "@angular/common";
import { FileService } from "@core/lib/services/file/file.service";
import { FormatedFileSizePipe } from "@corelib";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { saveAs } from "file-saver";
import { ButtonDirective } from "@uilib";
import { SnackbarService } from "@domain/shared/snackbar.service";
import { IconComponent } from "../icon/icon.component";

/**
 * Компонент для отображения информации о файле.
 * Показывает тип файла, название, размер и предоставляет возможность скачивания.
 *
 * Входящие параметры:
 * - type: MIME-тип файла (по умолчанию "file")
 * - name: название файла
 * - size: размер файла в байтах
 * - link: ссылка для скачивания файла
 *
 * Функциональность:
 * - Отображение иконки файла по типу
 * - Форматированный вывод размера файла
 * - Автоматическое скачивание файла по клику
 */
@Component({
  selector: "app-file-item",
  templateUrl: "./file-item.component.html",
  styleUrl: "./file-item.component.scss",
  imports: [ButtonDirective, IconComponent, FileTypePipe, UpperCasePipe, FormatedFileSizePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FileItemComponent {
  private readonly fileService = inject(FileService);
  private readonly snackbar = inject(SnackbarService);
  private readonly destroyRef = inject(DestroyRef);

  canDelete = input(false);

  /** Режим отображения: 'default' — скачивание + удаление через сервис, 'preview' — только просмотр + удаление через Output */
  mode = input<"default" | "preview">("default");

  /** Событие удаления файла (используется в режиме preview) */
  deleted = output<void>();

  /** MIME-тип файла */
  type = input<string>("file");

  /** Название файла */
  @Input() name = "";

  /** Размер файла в байтах */
  size = input(0);

  /** Ссылка для скачивания */
  @Input() link: string | null = "";

  get isProtectedChatAttachment(): boolean {
    return !!this.link && this.fileService.isChatAttachmentLink(this.link);
  }

  /** Функция скачивания файла через создание временной ссылки */
  onDownloadFile(): void {
    const link = document.createElement("a");

    if (!this.link) return;
    if (this.isProtectedChatAttachment) {
      const filename =
        this.type() && !this.type().includes("/") ? this.name + "." + this.type() : this.name;
      this.fileService
        .downloadChatAttachment(this.link)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: file => saveAs(file, filename),
          error: () => this.snackbar.error("Не удалось скачать файл. Попробуйте еще раз."),
        });
      return;
    }

    link.setAttribute("href", this.link);
    link.setAttribute("download", this.name);

    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  /**
   * Удаление файла
   * В режиме preview — эмитит событие наружу
   * В режиме default — удаляет через FileService
   */
  onDeleteFile(): void {
    if (!this.link) return;

    if (this.mode() === "preview") {
      this.deleted.emit();
      return;
    }

    this.fileService
      .deleteFile(this.link)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.link = "";
        this.name = "";
      });
  }
}
