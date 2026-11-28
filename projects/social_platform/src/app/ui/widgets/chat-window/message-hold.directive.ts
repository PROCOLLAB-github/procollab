/** @format */

import { DestroyRef, Directive, ElementRef, inject, Renderer2 } from "@angular/core";

@Directive({
  selector: "[appMessageHold]",
  host: {
    "(pointerdown)": "start($event)",
    "(pointermove)": "move($event)",
    "(pointerup)": "release($event)",
    "(pointercancel)": "cancel()",
    "(pointerleave)": "cancel()",
  },
})
export class MessageHoldDirective {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private gesture?: PointerEvent;
  private pending?: PointerEvent;
  private startedAt = 0;
  private timeout?: ReturnType<typeof setTimeout>;
  private suppressClick = false;

  constructor() {
    const renderer = inject(Renderer2);
    const unlistenClick = renderer.listen(
      this.host,
      "click",
      (event: MouseEvent) => {
        if (event.detail && this.suppressClick) {
          this.suppressClick = false;
          event.preventDefault();
          event.stopImmediatePropagation();
          this.open();
        }
      },
      { capture: true },
    );
    const unlistenContext = renderer.listen(
      this.host,
      "contextmenu",
      (event: MouseEvent) => {
        if (this.gesture) {
          event.preventDefault();
          event.stopImmediatePropagation();
        }
      },
      { capture: true },
    );
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(this.timeout);
      unlistenClick();
      unlistenContext();
    });
  }

  protected start(event: PointerEvent): void {
    this.cancel();
    clearTimeout(this.timeout);
    this.pending = undefined;
    this.suppressClick = false;
    if (!event.isPrimary || event.pointerType !== "touch") return;

    this.gesture = event;
    this.startedAt = Date.now();
  }

  protected move(event: PointerEvent): void {
    if (
      this.gesture?.pointerId === event.pointerId &&
      Math.hypot(event.clientX - this.gesture.clientX, event.clientY - this.gesture.clientY) > 10
    ) {
      this.cancel();
    }
  }

  protected release(event: PointerEvent): void {
    const gesture = this.gesture;
    this.cancel();
    if (gesture?.pointerId !== event.pointerId || Date.now() - this.startedAt < 500) return;

    this.suppressClick = true;
    this.pending = gesture;
    // A touch can end without a click. In that case open after the release settles.
    this.timeout = setTimeout(() => this.open(), 100);
  }

  protected cancel(): void {
    this.gesture = undefined;
  }

  private open(): void {
    const position = this.pending;
    if (!position) return;
    this.pending = undefined;
    clearTimeout(this.timeout);
    this.host.dispatchEvent(
      new MouseEvent("contextmenu", {
        bubbles: true,
        cancelable: true,
        button: 2,
        clientX: position.clientX,
        clientY: position.clientY,
      }),
    );
  }
}
