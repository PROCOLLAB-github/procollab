/** @format */
import { Injectable } from "@angular/core";

/** In-memory position only; assessment values are never persisted here. */
@Injectable({ providedIn: "root" })
export class EvaluationNavigationService {
  private readonly positions = new Map<string, { top: number; windowTop: number }>();
  remember(url: string): void {
    this.positions.set(url, {
      top: document.querySelector(".office__body")?.scrollTop ?? 0,
      windowTop: window.scrollY,
    });
  }
  restore(url: string): void {
    const position = this.positions.get(url);
    if (!position) return;
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        document.querySelector(".office__body")?.scrollTo({ top: position.top });
        window.scrollTo({ top: position.windowTop });
      }),
    );
  }
}
