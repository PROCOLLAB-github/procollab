/** @format */

import { ChangeDetectionStrategy, Component, effect, inject, input, signal } from "@angular/core";
import { FileService } from "@core/lib/services/file/file.service";
import { ChatFile } from "@domain/chat/chat-message.model";

const mimeByExtension: Record<string, string> = {
  avif: "image/avif",
  bmp: "image/bmp",
  gif: "image/gif",
  jpeg: "image/jpeg",
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

export function imageMime(file: ChatFile): string | undefined {
  if (!file.mimeType || file.mimeType === "application/octet-stream") {
    return mimeByExtension[file.extension?.toLowerCase()];
  }
  return Object.values(mimeByExtension).includes(file.mimeType) ? file.mimeType : undefined;
}

export function publicAttachmentUrl(file: ChatFile): string | undefined {
  try {
    const url = new URL(file.link);
    if (["https:", "http:"].includes(url.protocol) && !url.username && !url.password) {
      return url.href;
    }
  } catch {
    return undefined;
  }
  return undefined;
}

export function attachmentName(file: ChatFile): string {
  return file.extension ? file.name + "." + file.extension : file.name;
}

@Component({
  selector: "app-chat-direct-image",
  template: `
    @if (source(); as url) {
      <img [src]="url" [alt]="name()" (error)="failed.set(true)" [hidden]="failed()" />
    }
    @if (failed()) {
      <span>Изображение недоступно</span>
    } @else if (!source()) {
      <span role="status">Загрузка изображения…</span>
    }
  `,
  styles: `
    :host {
      display: grid;
      place-items: center;
      width: 100%;
      height: 100%;
      min-width: 0;
      overflow: hidden;
      color: var(--ui-text);
      background: var(--ui-message-surface);
    }

    img {
      width: 100%;
      height: 100%;
      max-height: 65dvh;
      object-fit: cover;
    }

    :host(.gallery-image) img {
      width: auto;
      max-width: 100%;
      height: auto;
      object-fit: contain;
    }

    span {
      padding: var(--ui-space-xs);
      overflow-wrap: anywhere;
      text-align: center;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatDirectImageComponent {
  private readonly files = inject(FileService);
  readonly file = input.required<ChatFile>();
  protected readonly source = signal<string | undefined>(undefined);
  protected readonly failed = signal(false);

  constructor() {
    effect(onCleanup => {
      const file = this.file();
      const mime = imageMime(file);
      this.source.set(undefined);
      this.failed.set(false);
      if (!mime) {
        this.failed.set(true);
        return;
      }

      if (!this.files.isChatAttachmentLink(file.link)) {
        const url = publicAttachmentUrl(file);
        this.source.set(url);
        this.failed.set(!url);
        return;
      }

      let objectUrl: string | undefined;
      const request = this.files.downloadChatAttachment(file.link).subscribe({
        next: blob => {
          objectUrl = URL.createObjectURL(blob.slice(0, blob.size, mime));
          this.source.set(objectUrl);
        },
        error: () => this.failed.set(true),
      });
      onCleanup(() => {
        request.unsubscribe();
        if (objectUrl) URL.revokeObjectURL(objectUrl);
      });
    });
  }

  protected name(): string {
    return attachmentName(this.file());
  }
}
