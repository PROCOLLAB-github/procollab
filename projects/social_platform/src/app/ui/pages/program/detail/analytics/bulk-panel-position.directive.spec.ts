/** @format */

import { Component } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { describe, expect, it, vi } from "vitest";
import { BulkPanelPositionDirective } from "./bulk-panel-position.directive";

@Component({
  imports: [BulkPanelPositionDirective],
  template: '<main #list><div [appBulkPanelPosition]="list"></div></main>',
})
class ListFixture {}

describe("Панель массовых действий", () => {
  it("выравнивается по списку и перестаёт следить за размером после закрытия", () => {
    const fixture = TestBed.createComponent(ListFixture);
    const list: HTMLElement = fixture.nativeElement.querySelector("main");
    const panel: HTMLElement = list.querySelector("div")!;
    const rect = vi.spyOn(list, "getBoundingClientRect");
    rect.mockReturnValue(new DOMRect(280, 0, 863, 600));
    fixture.detectChanges();
    window.dispatchEvent(new Event("resize"));
    fixture.detectChanges();
    expect(panel.style.left).toBe("711.5px");
    expect(panel.style.width).toBe("704px");
    rect.mockReturnValue(new DOMRect(20, 0, 350, 600));
    window.dispatchEvent(new Event("resize"));
    fixture.detectChanges();
    expect(panel.style.left).toBe("195px");
    expect(panel.style.width).toBe("350px");
    fixture.destroy();
    rect.mockClear();
    window.dispatchEvent(new Event("resize"));
    expect(rect).not.toHaveBeenCalled();
  });
});
