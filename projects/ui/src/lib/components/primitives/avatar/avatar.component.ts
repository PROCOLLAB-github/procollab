/** @format */

import { inject as injectReleaseLayout } from "@angular/core";
import { DesktopLayoutService as ReleaseDesktopLayoutService } from "../../../services/desktop-layout.service";

import { ChangeDetectionStrategy, Component, computed, input, signal } from "@angular/core";

/**
 * Компонент для отображения аватара пользователя.
 * Поддерживает различные размеры, индикатор онлайн статуса и прогресс-бар.
 *
 * Входящие параметры:
 * - url: URL изображения аватара (обязательный)
 * - size: размер аватара в пикселях (по умолчанию 50)
 * - hasBorder: отображать рамку вокруг аватара
 * - isOnline: показывать индикатор онлайн статуса
 * - progress: значение прогресса для отображения кольца прогресса
 * - onlineBadgeSize: размер индикатора онлайн статуса (по умолчанию 16)
 * - onlineBadgeBorder: толщина рамки индикатора (по умолчанию 3)
 * - onlineBadgeOffset: смещение индикатора от края (по умолчанию 0)
 *
 * Функциональность:
 * - Автоматическая подстановка placeholder при отсутствии изображения
 * - Индикатор онлайн статуса в правом нижнем углу
 * - Кольцо прогресса вокруг аватара
 */
@Component({
  selector: "app-avatar",
  templateUrl: "./avatar.component.html",
  styleUrl: "./avatar.component.scss",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AvatarComponent {
  protected readonly releaseDesktop = injectReleaseLayout(ReleaseDesktopLayoutService).desktop;

  /** URL изображения аватара */
  url = input.required<string | undefined>();
  readonly fallbackLabel = input<string>();
  private readonly failedUrl = signal<string | undefined>(undefined);
  protected readonly imageFailed = computed(() => !this.url() || this.failedUrl() === this.url());
  protected readonly imageUrl = computed(() =>
    this.imageFailed() ? this.placeholderUrl : this.url(),
  );
  protected readonly showInitials = computed(() => !!this.fallbackLabel() && this.imageFailed());

  protected showFallback(): void {
    this.failedUrl.set(this.url());
  }

  /** Размер аватара в пикселях */
  size = input(50);

  /** Отображать рамку */
  hasBorder = input(false);

  borderColor = input<"dark-grey" | "white" | "black" | "accent">("white");

  /** Показывать индикатор онлайн статуса */
  isOnline = input(false);

  /** Значение прогресса (0-100) */
  progress = input<number>();

  /** Размер индикатора онлайн статуса */
  onlineBadgeSize = input(16);

  /** Толщина рамки индикатора */
  onlineBadgeBorder = input(3);

  /** Смещение индикатора от края */
  onlineBadgeOffset = input(0);

  /** URL placeholder изображения по умолчанию */
  readonly placeholderUrl = "/assets/images/shared/avatar-placeholder.svg";
}
