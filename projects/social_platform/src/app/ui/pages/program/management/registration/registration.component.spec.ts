/** @format */
import { TestBed } from "@angular/core/testing";
import { of, throwError } from "rxjs";
import { HttpErrorResponse } from "@angular/common/http";
import { ProgramRegistrationUseCase } from "@api/program/use-cases/program-registration.use-case";
import {
  RegistrationField,
  RegistrationSettings,
} from "@domain/program/program-registration.model";
import { SnackbarService } from "@domain/shared/snackbar.service";
import { ManagementRegistrationComponent } from "./registration.component";
const field: RegistrationField = {
  id: "f" + "a".repeat(32),
  label: "Вуз",
  type: "select",
  helpText: "",
  required: true,
  source: "own",
  options: ["Первый"],
  allowOther: false,
};
const snapshot: RegistrationSettings = {
  draft: { mode: "native", fields: [field] },
  published: null,
  revision: 2,
  publishedVersion: 0,
  publishedAt: null,
  externalStatus: "not_connected",
  externalUrl: "",
  connectionComment: "",
  connectionWebsiteUrl: "",
  connectionContact: "",
  answeredFieldIds: [],
  link: null,
};
function setup(answered = false) {
  const data = structuredClone(snapshot);
  if (answered) data.answeredFieldIds = [field.id];
  const api = {
    settings: vi.fn(() => of(data)),
    save: vi.fn(() => of(data)),
    importOptions: vi.fn(),
    connect: vi.fn(),
  };
  TestBed.configureTestingModule({ imports: [ManagementRegistrationComponent] });
  TestBed.overrideComponent(ManagementRegistrationComponent, {
    set: { providers: [{ provide: ProgramRegistrationUseCase, useValue: api }] },
  });
  const fixture = TestBed.createComponent(ManagementRegistrationComponent);
  fixture.componentRef.setInput("programId", 42);
  fixture.componentRef.setInput("confirmDiscard", () => Promise.resolve(true));
  fixture.detectChanges();
  return { fixture, component: fixture.componentInstance, api };
}
describe("Редактор анкеты регистрации", () => {
  it("крестик убирает поле без ответов только из черновика", () => {
    const { component } = setup();
    component.remove(field);
    expect(component.draft().fields).toHaveLength(0);
    expect(component.snapshot()?.draft.fields).toHaveLength(1);
    expect(component.dirty()).toBe(true);
  });
  it("поле с ответами сначала предлагает архивирование", () => {
    const { component } = setup(true);
    component.remove(field);
    expect(component.dialog()).toBe("archive");
    expect(component.draft().fields).toHaveLength(1);
    component.removeNow();
    expect(component.draft().fields).toHaveLength(0);
  });
  it("отмена изменений восстанавливает поле", () => {
    const { component } = setup();
    component.remove(field);
    component.discard();
    expect(component.draft().fields).toHaveLength(1);
    expect(component.dirty()).toBe(false);
  });
  it("предпросмотр отключает поля и закрывается одним крестиком без публикации", async () => {
    const { component, api, fixture } = setup();
    const trigger = Array.from(
      fixture.nativeElement.querySelectorAll("button") as NodeListOf<HTMLButtonElement>,
    ).find(button => button.textContent?.trim() === "Предпросмотр")!;
    const focus = vi.spyOn(trigger, "focus");
    component.preview({ currentTarget: trigger } as unknown as Event);
    await fixture.whenStable();
    await new Promise(resolve => setTimeout(resolve, 0));
    fixture.detectChanges();
    expect(component.previewGroup.disabled).toBe(false);
    const dialog = document.querySelector("#registration-dialog-heading")?.closest("section");
    expect(dialog).toBeTruthy();
    expect(dialog?.querySelector("app-dialog-header")).toBeTruthy();
    expect(dialog?.querySelector("footer")).toBeNull();
    const close = dialog?.querySelector('button[aria-label="Закрыть"]') as HTMLButtonElement;
    expect(close).toBeTruthy();
    close.click();
    await fixture.whenStable();
    expect(component.dialog()).toBeNull();
    expect(focus).toHaveBeenCalled();
    expect(api.save).not.toHaveBeenCalled();
  });
  it("общий крестик сохраняет блокировку занятости и отказ от потери изменений поля", async () => {
    const { component, fixture, api } = setup();
    const confirm = vi.fn(() => Promise.resolve(false));
    fixture.componentRef.setInput("confirmDiscard", confirm);
    component.edit(field);
    await fixture.whenStable();
    await new Promise(resolve => setTimeout(resolve, 0));
    fixture.detectChanges();
    component.editor.controls.label.setValue("Новое название");
    component.editor.markAsDirty();
    component.busy.set(true);
    fixture.detectChanges();
    const dialog = document.querySelector("#registration-dialog-heading")?.closest("section");
    const close = dialog?.querySelector('button[aria-label="Закрыть"]') as HTMLButtonElement;
    expect(close.disabled).toBe(true);
    close.click();
    expect(component.dialog()).toBe("field");
    expect(confirm).not.toHaveBeenCalled();
    component.busy.set(false);
    fixture.detectChanges();
    close.click();
    await fixture.whenStable();
    expect(confirm).toHaveBeenCalledOnce();
    expect(component.dialog()).toBe("field");
    expect(component.editor.controls.label.value).toBe("Новое название");
    expect(api.save).not.toHaveBeenCalled();
  });
  it("запрос принимает сайт без необязательных деталей и передаёт контакт отдельно", () => {
    const { component, api } = setup();
    const success = vi.spyOn(TestBed.inject(SnackbarService), "success");
    component.setMode("external");
    component.open("connection");
    component.connection.controls.url.setValue("https://event.example.test");
    expect(component.connection.valid).toBe(true);
    component.connection.controls.contact.setValue("@event_organizer");
    api.connect.mockReturnValue(of({ ...snapshot, externalStatus: "requested" }));
    component.requestConnection();
    expect(api.connect).toHaveBeenCalledWith(
      42,
      "https://event.example.test",
      "",
      "@event_organizer",
    );
    expect(success).toHaveBeenCalledExactlyOnceWith(
      "Запрос отправлен администратору. Мы свяжемся с вами в ближайшее время.",
    );
    expect(component.dialog()).toBeNull();
  });
  it("ошибка импорта сохраняет старые варианты", () => {
    const { component, api } = setup();
    component.edit(field);
    api.importOptions.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 400, error: ["Неверный файл"] })),
    );
    component.upload({
      target: { files: [new File(["bad"], "bad.xlsx")], value: "" },
    } as unknown as Event);
    expect(component.editor.controls.options.value).toBe("Первый");
    expect(component.dialogError()).toBeTruthy();
  });
  it("список проверяется до применения и удаляет пустые строки и повторы", () => {
    const { component } = setup();
    component.edit(field);
    component.editor.controls.options.setValue("Первый\n\nПервый\nВторой");
    component.pastePreview();
    expect(component.importResult()).toEqual({
      options: ["Первый", "Второй"],
      blanks: 1,
      duplicates: 1,
    });
    component.applyImport();
    expect(component.editor.controls.options.value).toBe("Первый\nВторой");
  });
  it("поддерживает порядок полей и не отправляет устаревшую ревизию неявно", () => {
    const { component, api } = setup();
    component.edit(null);
    component.editor.patchValue({ label: "Телефон", position: 1 });
    component.saveField();
    expect(component.draft().fields[0].label).toBe("Телефон");
    component.save(true);
    expect(api.save).toHaveBeenCalledWith(42, 2, expect.objectContaining({ mode: "native" }), true);
  });
});
