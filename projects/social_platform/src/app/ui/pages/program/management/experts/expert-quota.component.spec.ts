/** @format */
import { TestBed } from "@angular/core/testing";
import { FormControl } from "@angular/forms";
import { ExpertQuotaComponent } from "./expert-quota.component";

it("сохраняет фокус в форме квоты после смены кнопок при предпросмотре", () => {
  const fixture = TestBed.createComponent(ExpertQuotaComponent);
  fixture.componentRef.setInput("label", "Экспертов на решение");
  fixture.componentRef.setInput("control", new FormControl(2));
  fixture.componentRef.setInput("changed", true);
  fixture.componentRef.setInput("busy", false);
  fixture.componentRef.setInput("previewReady", false);
  const preview = vi.fn();
  fixture.componentInstance.preview.subscribe(preview);
  fixture.detectChanges();

  const host = fixture.nativeElement as HTMLElement;
  const button = () => host.querySelector<HTMLButtonElement>(".quota__actions button:last-child")!;
  const label = host.querySelector<HTMLLabelElement>('label[for="evaluation-quota"]');
  button().focus();
  button().click();
  expect(preview).toHaveBeenCalledOnce();
  expect(document.activeElement).toBe(label);

  fixture.componentRef.setInput("busy", true);
  fixture.detectChanges();
  expect(button().disabled).toBe(true);
  fixture.componentRef.setInput("busy", false);
  fixture.componentRef.setInput("previewReady", true);
  fixture.detectChanges();
  expect(button().textContent?.trim()).toBe("Сохранить и пересчитать");
  expect(document.activeElement).toBe(label);
});
