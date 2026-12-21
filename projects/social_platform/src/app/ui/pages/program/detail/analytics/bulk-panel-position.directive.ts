/** @format */

import { afterNextRender, DestroyRef, Directive, inject, input, signal } from "@angular/core";

@Directive({
  selector: "[appBulkPanelPosition]",
  host: {
    "[style.left.px]": "position()?.center",
    "[style.width.px]": "position()?.width",
  },
})
export class BulkPanelPositionDirective {
  readonly appBulkPanelPosition = input.required<HTMLElement>();
  protected readonly position = signal<{ center: number; width: number } | null>(null);

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const layout = this.appBulkPanelPosition();
      const update = () => {
        const { left, width } = layout.getBoundingClientRect();
        if (width > 0) {
          this.position.set({
            center: left + width / 2,
            width: Math.min(704, width, window.innerWidth - 32),
          });
        }
      };
      const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
      observer?.observe(layout);
      window.addEventListener("resize", update);
      update();
      destroyRef.onDestroy(() => {
        observer?.disconnect();
        window.removeEventListener("resize", update);
      });
    });
  }
}
