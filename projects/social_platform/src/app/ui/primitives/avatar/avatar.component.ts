/** @format */

import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from "@angular/core";
import {
  AvatarComponent as CanonicalAvatar,
  DesktopLayoutService,
  ImageFraming,
  ImageFramingDirective,
} from "@uilib";

/** Legacy desktop presentation with the canonical avatar inputs and mobile view. */
@Component({
  selector: "app-avatar",
  templateUrl: "./avatar.component.html",
  styleUrl: "./avatar.component.scss",
  imports: [ImageFramingDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AvatarComponent extends CanonicalAvatar {
  protected readonly desktopLayout = inject(DesktopLayoutService).desktop;
  // Отсутствие параметра сохраняет обычный аватар, null означает кадр без масштабирования.
  readonly imageFraming = input<ImageFraming | null>();
  protected readonly failedImage = signal<string | undefined>(undefined);
  protected readonly imageFailed = computed(() => !this.url() || this.failedImage() === this.url());
}
