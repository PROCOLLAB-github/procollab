/** @format */
import { TestBed } from "@angular/core/testing";
import { of, throwError } from "rxjs";
import { HttpErrorResponse } from "@angular/common/http";
import { ProgramRegistrationUseCase } from "@api/program/use-cases/program-registration.use-case";
import {
  RegistrationConnection,
  RegistrationField,
  RegistrationSettings,
} from "@domain/program/program-registration.model";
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
  connection: null,
  answeredFieldIds: [],
  link: null,
};
function setup(answered = false, settings = snapshot) {
  const data = structuredClone(settings);
  if (answered) data.answeredFieldIds = [field.id];
  const api = {
    settings: vi.fn(() => of(data)),
    save: vi.fn(() => of(data)),
    requestConnection: vi.fn(() => of(data)),
    importOptions: vi.fn(),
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
const pendingConnection: RegistrationConnection = {
  id: 8,
  status: "requested",
  websiteUrl: "https://event.test/site",
  comment: "Нужна интеграция с формой.",
  contact: "organizer@example.test",
  createdAt: "2026-12-07T10:00:00Z",
  reviewedAt: null,
};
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
  it("предпросмотр принимает пробный ответ и закрывается одним крестиком без публикации", async () => {
    const { component, api, fixture } = setup();
    const trigger = Array.from(
      fixture.nativeElement.querySelectorAll("button") as NodeListOf<HTMLButtonElement>,
    ).find(button => button.textContent?.trim() === "Предпросмотр")!;
    const focus = vi.spyOn(trigger, "focus");
    component.preview({ currentTarget: trigger } as unknown as Event);
    await fixture.whenStable();
    await new Promise(resolve => setTimeout(resolve, 0));
    fixture.detectChanges();
    const dialog = document.querySelector("#registration-dialog-heading")?.closest("section");
    expect(dialog).toBeTruthy();
    const select = dialog?.querySelector<HTMLSelectElement>("app-registration-fields select");
    expect(select?.disabled).toBe(false);
    select!.value = "Первый";
    select!.dispatchEvent(new Event("change"));
    expect(component.previewGroup.getRawValue()).toEqual({ [field.id]: "Первый" });
    expect(component.dirty()).toBe(false);
    const register = Array.from(dialog!.querySelectorAll<HTMLButtonElement>("button")).find(
      button => button.textContent?.trim() === "Зарегистрироваться",
    );
    expect(register?.disabled).toBe(true);
    expect(dialog?.querySelector("app-dialog-header")).toBeTruthy();
    expect(dialog?.querySelector("footer")).toBeNull();
    const close = dialog?.querySelector('button[aria-label="Закрыть"]') as HTMLButtonElement;
    expect(close).toBeTruthy();
    close.click();
    await fixture.whenStable();
    expect(component.dialog()).toBeNull();
    expect(focus).toHaveBeenCalled();
    component.preview();
    expect(component.previewGroup.getRawValue()).toEqual({ [field.id]: "" });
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
    expect(confirm).toHaveBeenCalledWith();
    expect(component.dialog()).toBe("field");
    expect(component.editor.controls.label.value).toBe("Новое название");
    expect(api.save).not.toHaveBeenCalled();
  });
  it("публикует внешний способ после сохранения ссылки через настройки программы", () => {
    const { component, fixture, api } = setup();
    component.setMode("external");
    fixture.componentRef.setInput("externalLinkDirty", true);
    fixture.detectChanges();
    component.save(true);
    expect(api.save).not.toHaveBeenCalled();
    expect(component.error()).toBe("Сначала сохраните внешнюю ссылку.");

    const externalLink = "https://event.test/register?utm_source=card#form";
    fixture.componentRef.setInput("externalLinkDirty", false);
    fixture.componentRef.setInput("externalLink", externalLink);
    fixture.detectChanges();
    component.save(true);
    expect(api.save).toHaveBeenCalledExactlyOnceWith(
      42,
      2,
      expect.objectContaining({ mode: "external" }),
      true,
      false,
    );
    expect(component.activeLink()).toBe(externalLink);
  });
  it("отправляет заявку с экрана регистрации и сохраняет действующую ссылку и правки анкеты", async () => {
    const published = { mode: "external" as const, fields: [field] };
    const { component, api, fixture } = setup(false, { ...snapshot, published });
    const externalLink = "https://event.test/register";
    fixture.componentRef.setInput("externalLink", externalLink);
    fixture.detectChanges();
    component.remove(field);
    component.setMode("external");
    fixture.detectChanges();
    api.requestConnection.mockReturnValueOnce(of({ ...snapshot, connection: pendingConnection }));
    const requestButton = Array.from(
      fixture.nativeElement.querySelectorAll("button") as NodeListOf<HTMLButtonElement>,
    ).find(button => button.textContent?.trim() === "Запросить подключение")!;
    requestButton.click();
    fixture.detectChanges();
    await fixture.whenStable();
    await new Promise(resolve => setTimeout(resolve, 0));
    fixture.detectChanges();
    component.connectionForm.setValue({
      url: pendingConnection.websiteUrl,
      comment: pendingConnection.comment,
      contact: pendingConnection.contact,
    });
    const submit = document.querySelector<HTMLButtonElement>(
      'button[form="registration-connection-form"]',
    )!;
    submit.click();
    fixture.detectChanges();
    expect(api.requestConnection).toHaveBeenCalledExactlyOnceWith(42, {
      url: pendingConnection.websiteUrl,
      comment: pendingConnection.comment,
      contact: pendingConnection.contact,
    });
    expect(api.save).not.toHaveBeenCalled();
    expect(component.activeLink()).toBe(externalLink);
    expect(component.snapshot()?.published).toEqual(published);
    expect(component.draft()).toEqual({ mode: "external", fields: [] });
    expect(component.dirty()).toBe(true);
    expect(component.dialog()).toBeNull();
    expect(fixture.nativeElement.textContent).toContain("Запрос отправлен администратору");
  });
  it("сохраняет данные заявки при ошибке и даёт повторить отправку", () => {
    const { component, api, fixture } = setup(false, {
      ...snapshot,
      draft: { ...snapshot.draft, mode: "external" },
      connection: null,
    });
    const requestButton = Array.from(
      fixture.nativeElement.querySelectorAll("button") as NodeListOf<HTMLButtonElement>,
    ).find(button => button.textContent?.trim() === "Запросить подключение")!;
    requestButton.click();
    const { url } = component.connectionForm.controls;
    expect(url.value).toBe("");
    url.setValue("ftp://event.test");
    url.markAsDirty();
    component.requestConnection();
    expect(component.dialogError()).toContain("Укажите полный адрес");
    expect(api.requestConnection).not.toHaveBeenCalled();

    url.setValue("https://event.test/new");
    api.requestConnection.mockReturnValueOnce(
      throwError(
        () => new HttpErrorResponse({ status: 400, error: { url: ["Проверьте адрес."] } }),
      ),
    );
    component.requestConnection();
    expect(component.dialogError()).toBe("Проверьте адрес.");
    expect(url.value).toBe("https://event.test/new");
    expect(component.dialog()).toBe("connection");

    api.requestConnection.mockReturnValueOnce(
      of({
        ...snapshot,
        connection: { ...pendingConnection, id: 9, websiteUrl: url.value },
      }),
    );
    component.requestConnection();
    expect(api.requestConnection).toHaveBeenCalledTimes(2);
    expect(component.snapshot()?.connection?.id).toBe(9);
    expect(component.dialog()).toBeNull();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain("Запрос отправлен администратору");
    expect(fixture.nativeElement.textContent).not.toContain("Запросить подключение");
  });
  it("сохраняет настройки ссылки на старом API без поля заявки", () => {
    const { component, fixture } = setup(false, { ...snapshot, connection: undefined });
    fixture.componentRef.setInput("externalLink", "https://event.test/register");
    component.setMode("external");
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain("Внешняя форма регистрации");
    expect(component.activeLink()).toBe("https://event.test/register");
    expect(fixture.nativeElement.textContent).not.toContain("Запросить подключение");
  });
  it("показывает подключённую ссылку, которую подтвердил администратор", () => {
    const externalUrl = "https://event.test/approved-form";
    const { fixture } = setup(false, {
      ...snapshot,
      draft: { ...snapshot.draft, mode: "external" },
      externalStatus: "connected",
      externalUrl,
      connection: { ...pendingConnection, status: "connected" },
    });
    const status = fixture.nativeElement.querySelector(
      'section[aria-labelledby="registration-connection-title"] [role="status"]',
    ) as HTMLElement;
    expect(status.textContent).toContain("Форма подключена");
    expect(status.textContent).toContain(externalUrl);
    expect(status.textContent).not.toContain(pendingConnection.websiteUrl);
  });
  it("отдельно сохраняет черновик и публикует анкету черновой программы", () => {
    const { component, api, fixture } = setup(false, { ...snapshot, programDraft: true });
    const element = fixture.nativeElement as HTMLElement;
    expect(element.textContent).toContain("Сохранить анкету");
    expect(element.textContent).toContain("Регистрация откроется вместе с программой");
    expect(element.textContent).toContain("Сохраните анкету и проверьте ее в предпросмотре.");
    component.remove(field);
    const draft = { mode: "native" as const, fields: [] };
    api.save.mockReturnValueOnce(of({ ...snapshot, draft, revision: 3, programDraft: true }));
    component.save();
    expect(api.save).toHaveBeenNthCalledWith(1, 42, 2, draft, false, false);
    expect(component.snapshot()?.published).toBeNull();

    api.save.mockReturnValueOnce(
      of({
        ...snapshot,
        draft,
        revision: 4,
        published: draft,
        publishedVersion: 1,
        programDraft: true,
        link: "https://procollab.ru/program-registration/42",
      }),
    );
    component.save(true);
    expect(api.save).toHaveBeenNthCalledWith(2, 42, 3, draft, true, false);
    expect(component.snapshot()?.publishedVersion).toBe(1);
    expect(component.activeLink()).toBeNull();
  });

  it("подсказывает действие для внешнего способа без предпросмотра анкеты", () => {
    const { fixture } = setup(false, {
      ...snapshot,
      programDraft: true,
      draft: { ...snapshot.draft, mode: "external" },
    });
    const element = fixture.nativeElement as HTMLElement;
    expect(element.textContent).toContain("Сохраните анкету.");
    expect(element.textContent).toContain("Сохранить анкету");
    expect(element.textContent).not.toContain("Предпросмотр");
  });
  it("сохраняет общее название действия публикации для внешней формы", () => {
    const { fixture } = setup(false, {
      ...snapshot,
      programDraft: false,
      draft: { ...snapshot.draft, mode: "external" },
    });
    expect(fixture.nativeElement.textContent).toContain("Опубликовать форму");
    expect(fixture.nativeElement.textContent).not.toContain("Опубликовать способ регистрации");
  });
  it("переходит к материалам после подтверждённого сохранения черновика", () => {
    const { component, api } = setup();
    const toMaterials = vi.fn();
    component.materials.subscribe(toMaterials);
    component.remove(field);
    const draft = { mode: "native" as const, fields: [] };
    api.save.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 409 })));
    component.saveDraftAndContinue();
    expect(toMaterials).not.toHaveBeenCalled();
    expect(component.dirty()).toBe(true);

    api.save.mockReturnValueOnce(of({ ...snapshot, draft, revision: 3 }));
    component.saveDraftAndContinue();
    expect(api.save).toHaveBeenLastCalledWith(42, 2, draft, false, false);
    expect(toMaterials).toHaveBeenCalledOnce();
    expect(component.dirty()).toBe(false);
  });
  it("при отказе от сброса оставляет изменения анкеты и заявки", async () => {
    const { component, fixture, api } = setup();
    const confirm = vi.fn(() => Promise.resolve(false));
    fixture.componentRef.setInput("confirmDiscard", confirm);
    component.setMode("external");
    fixture.detectChanges();
    await component.reload();
    expect(api.settings).toHaveBeenCalledOnce();
    expect(component.draft().mode).toBe("external");

    const button = Array.from(
      fixture.nativeElement.querySelectorAll("button") as HTMLButtonElement[],
    ).find(button => button.textContent?.trim() === "Запросить подключение")!;
    button.click();
    component.connectionForm.controls.url.setValue("https://event.test/site");
    component.connectionForm.controls.url.markAsDirty();
    await component.close();
    expect(component.dialog()).toBe("connection");
    expect(component.connectionForm.controls.url.value).toBe("https://event.test/site");
    expect(api.requestConnection).not.toHaveBeenCalled();
  });
  it("сохраняет черновик при конфликте ревизии", () => {
    const { component, api } = setup();
    component.remove(field);
    api.save.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 409 })));
    component.save(true);

    expect(component.draft().fields).toEqual([]);
    expect(component.dirty()).toBe(true);
    expect(component.error()).toBeTruthy();
  });
  it("после ошибки сервера повторяет публикацию отвеченного поля только по подтверждению", () => {
    const { component, api } = setup();
    component.remove(field);
    api.save.mockReturnValueOnce(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 400,
            error: { confirm_archive: ["Подтвердите архивацию."] },
          }),
      ),
    );
    component.save(true);
    expect(component.dialog()).toBe("confirmArchive");
    expect(component.draft().fields).toEqual([]);
    expect(api.save).toHaveBeenCalledTimes(1);
    component.confirmArchive();
    expect(api.save).toHaveBeenNthCalledWith(2, 42, 2, { mode: "native", fields: [] }, true, true);
  });
  it("просит подтвердить удаление отвеченного поля из ранее сохранённого черновика", () => {
    const { component, api } = setup();
    component.snapshot.set({
      ...snapshot,
      draft: { mode: "native", fields: [] },
      published: snapshot.draft,
      answeredFieldIds: [field.id],
    });
    component.draft.set({ mode: "native", fields: [] });
    component.save(true);
    expect(component.dialog()).toBe("confirmArchive");
    expect(api.save).not.toHaveBeenCalled();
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
    expect(api.save).toHaveBeenCalledWith(
      42,
      2,
      expect.objectContaining({ mode: "native" }),
      true,
      false,
    );
  });
});
