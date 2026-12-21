/** @format */
import { provideZonelessChangeDetection } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { HttpErrorResponse } from "@angular/common/http";
import { of, Subject, throwError } from "rxjs";
import { EvaluationUseCase } from "@api/program/use-cases/evaluation.use-case";
import { ManagementCriteria } from "@domain/program/program-criteria.model";
import { ManagementCriteriaComponent } from "./criteria.component";

const initial = (): ManagementCriteria => ({
  updatedAt: "2026-10-18T00:00:00Z",
  revision: "first",
  locked: false,
  supportedTypes: ["int", "bool", "str"],
  criteria: [
    {
      id: 1,
      name: "Качество",
      description: "Насколько продумано решение",
      type: "int",
      minValue: 0,
      maxValue: 10,
    },
  ],
});
describe("Organizer evaluation criteria", () => {
  const api = { criteria: vi.fn(), saveCriteria: vi.fn() };
  async function setup() {
    const pending = new Subject<ManagementCriteria>();
    api.criteria.mockReset().mockReturnValue(pending);
    api.saveCriteria.mockReset();
    await TestBed.configureTestingModule({
      imports: [ManagementCriteriaComponent],
      providers: [provideZonelessChangeDetection(), { provide: EvaluationUseCase, useValue: api }],
    }).compileComponents();
    const fixture = TestBed.createComponent(ManagementCriteriaComponent);
    fixture.componentRef.setInput("programId", 8);
    fixture.componentRef.setInput("confirmDiscard", () => Promise.resolve(true));
    await fixture.whenStable();
    pending.next(initial());
    await fixture.whenStable();
    return { fixture, component: fixture.componentInstance, pending };
  }
  it("applies centered editor locally, then explicitly saves the complete revision", async () => {
    const { component } = await setup();
    component.edit();
    component.editor.patchValue({ name: "Соответствует кейсу", type: "bool" });
    component.apply();
    expect(component.criteria()[1]).toMatchObject({ type: "bool", minValue: null, maxValue: null });
    expect(api.saveCriteria).not.toHaveBeenCalled();
    api.saveCriteria.mockReturnValue(
      of({ ...initial(), revision: "second", criteria: component.criteria() }),
    );
    component.save();
    expect(api.saveCriteria).toHaveBeenCalledWith(
      8,
      expect.objectContaining({
        expectedRevision: "first",
        criteria: [expect.anything(), expect.objectContaining({ id: null })],
      }),
    );
    expect(component.dirty()).toBe(false);
  });
  it("rejects invalid integer range and keeps editor inputs", async () => {
    const { component } = await setup();
    component.edit();
    component.editor.patchValue({ name: "Шкала", minValue: 4, maxValue: 2 });
    component.apply();
    expect(component.editorError()).toBeTruthy();
    expect(component.editing()).toBe("new");
    component.editor.patchValue({ minValue: 0.5, maxValue: 10 });
    component.apply();
    expect(component.criteria().length).toBe(1);
  });
  it("first score conflict keeps draft and freezes all mutations", async () => {
    const { component } = await setup();
    component.edit();
    component.editor.controls.name.setValue("Новый");
    component.apply();
    api.saveCriteria.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 409, error: { code: "criteria_locked" } })),
    );
    component.save();
    expect(component.locked()).toBe(true);
    expect(component.criteria().length).toBe(2);
    expect(component.conflictOpen()).toBe(true);
    component.edit();
    expect(component.editing()).toBeNull();
    component.discard();
    expect(component.locked()).toBe(true);
  });
  it("показывает комментарии после оценок без изменения порядка в редакторе и записи ответов", async () => {
    const { component, fixture } = await setup();
    component.edit();
    component.editor.patchValue({
      name: "Комментарий",
      description: "Что стоит улучшить",
      type: "str",
    });
    component.apply();
    component.edit();
    component.editor.patchValue({ name: "Есть прототип", type: "bool" });
    component.apply();
    component.openPreview();
    await fixture.whenStable();
    await new Promise(resolve => setTimeout(resolve, 0));
    fixture.detectChanges();
    const preview = document.querySelector("app-assessment-form")!;
    expect([...preview.querySelectorAll("h4")].map(node => node.textContent?.trim())).toEqual([
      "Качество",
      "Есть прототип",
      "Комментарий",
    ]);
    expect(component.criteria().map(c => c.name)).toEqual([
      "Качество",
      "Комментарий",
      "Есть прототип",
    ]);
    const score = preview.querySelector<HTMLInputElement>("input[type=number]")!;
    expect(score.getAttribute("placeholder")).toBe("Введите баллы");
    expect(score.min).toBe("0");
    expect(score.max).toBe("10");
    score.value = "0";
    score.dispatchEvent(new Event("input", { bubbles: true }));
    expect(component.previewControl().controls[1].value).toBe(0);

    const comment = preview.querySelector<HTMLTextAreaElement>("textarea")!;
    expect(comment.rows).toBe(6);
    expect(comment.placeholder).toBe("Впечатления и рекомендации эксперта");
    expect(comment.closest("section")?.textContent).toContain("Что стоит улучшить");
    comment.value = "Пробный ответ";
    comment.dispatchEvent(new Event("input", { bubbles: true }));
    const commentId = component.previewCriteria().find(c => c.type === "str")!.id;
    expect(component.previewControl().controls[commentId].value).toBe("Пробный ответ");

    expect(preview.querySelector("[role=radiogroup]")?.getAttribute("aria-label")).toBe(
      "Есть прототип",
    );
    const choices = preview.querySelectorAll<HTMLInputElement>("input[type=radio]");
    expect(choices).toHaveLength(2);
    const id = component.previewCriteria().find(c => c.type === "bool")!.id;
    choices[0].click();
    expect(component.previewControl().controls[id].value).toBe(true);
    choices[1].click();
    expect(component.previewControl().controls[id].value).toBe(false);
    expect(choices[0].checked).toBe(false);
    expect(api.saveCriteria).not.toHaveBeenCalled();
  });
  it("locked snapshot stays readable; preview makes no API writes", async () => {
    const { fixture, component, pending } = await setup();
    pending.next({ ...initial(), locked: true });
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain("Критерии зафиксированы");
    expect(fixture.nativeElement.querySelector(".criteria__row button")).toBeNull();
    component.openPreview();
    expect(component.previewCriteria()[0].name).toBe("Качество");
    expect(api.saveCriteria).not.toHaveBeenCalled();
  });
});
