/** @format */

import { TestBed } from "@angular/core/testing";
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from "@angular/router";
import { HttpErrorResponse } from "@angular/common/http";
import { Observable, of, Subject, throwError } from "rxjs";
import { FileService } from "@corelib";
import { ProgramManagementHelpService } from "@api/program/program-management-help.service";
import { ProgramManagementMaterialsService } from "@api/program/program-management-materials.service";
import { ProgramLaunchUseCase } from "@api/program/use-cases/program-launch.use-case";
import { ProgramRegistrationUseCase } from "@api/program/use-cases/program-registration.use-case";
import { ProgramOrganizersUseCase } from "@api/program/use-cases/program-organizers.use-case";
import { ProgramProjectField } from "@domain/program/program-launch-settings.model";
import { RegistrationSettings } from "@domain/program/program-registration.model";
import { ManagementOrganizersComponent } from "./organizers/organizers.component";
import { By } from "@angular/platform-browser";
import { ProgramLaunchSettingsComponent } from "./launch-settings.component";
import { ManagementRegistrationComponent } from "./registration/registration.component";

describe("Program release settings", () => {
  const program = {
    id: 8,
    draft: true,
    name: "Новая программа",
    updatedAt: "program-version",
    datetimeStarted: "2030-07-01T10:15:40Z",
    datetimeFinished: null,
    legacyTeamMinSize: null,
    legacyTeamMaxSize: 5,
  };

  const answeredField = {
    id: 21,
    label: "Направление проекта",
    name: "project_direction",
    fieldType: "select",
    isRequired: true,
    helpText: "",
    options: ["Наука", "Технологии"],
    answersCount: 1,
  } satisfies ProgramProjectField;
  const emptyField: ProgramProjectField = { ...answeredField, id: 22, answersCount: 0 };

  function setup(tab: string, draft = true, fields: ProgramProjectField[] = [], focus?: string) {
    const api = {
      settings: vi.fn(() => of({ ...program, draft })),
      updateSettings: vi.fn(() => of({ ...program, updatedAt: "next-version" })),
      cases: vi.fn(() => of({ options: ["Текущий кейс"], updatedAt: "case-version" })),
      updateCases: vi.fn(() => of({ options: ["Новый кейс"], updatedAt: "next-case-version" })),
      projectFields: vi.fn(() => of({ fields })),
      createProjectField: vi.fn(() => of({ fields: [emptyField] })),
      updateProjectField: vi.fn(() => of({ fields: [answeredField] })),
      deleteProjectField: vi.fn(() => of({ fields: [] as ProgramProjectField[] })),
    };
    const materials = { list: vi.fn(() => of([])) };
    const registration = {
      settings: vi.fn(() =>
        of({
          draft: { mode: "external", fields: [] },
          revision: 2,
          published: null,
          answeredFieldIds: [],
        }),
      ),
      save: vi.fn<() => Observable<RegistrationSettings>>(),
    };
    const organizers = {
      list: vi.fn(() =>
        of({
          organizers: [
            {
              id: "member:1",
              userId: 1,
              name: "Организатор",
              email: "private@example.test",
              status: "joined",
              isSelf: true,
              canRemove: true,
            },
          ],
          revision: "organizers-version",
          organizerCount: 1,
        }),
      ),
      remove: vi.fn(() => of({ accessRemoved: true, programId: 8 })),
    };
    TestBed.configureTestingModule({
      imports: [ProgramLaunchSettingsComponent],
      providers: [
        provideRouter([]),
        { provide: ProgramManagementHelpService, useValue: {} },
        { provide: ProgramManagementMaterialsService, useValue: materials },
        { provide: FileService, useValue: {} },
        { provide: ProgramLaunchUseCase, useValue: api },
        { provide: ProgramOrganizersUseCase, useValue: organizers },
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: of(convertToParamMap({ programId: "8" })),
            queryParamMap: of(convertToParamMap({ tab, return: "launch", focus })),
          },
        },
      ],
    });
    TestBed.overrideComponent(ManagementRegistrationComponent, {
      set: { providers: [{ provide: ProgramRegistrationUseCase, useValue: registration }] },
    });
    const fixture = TestBed.createComponent(ProgramLaunchSettingsComponent);
    fixture.detectChanges();
    return {
      fixture,
      component: fixture.componentInstance,
      api,
      materials,
      organizers,
      registration,
    };
  }

  it("opens the materials tab through settings and hides the generic submit button", () => {
    const { fixture, materials } = setup("materials");
    const host = fixture.nativeElement as HTMLElement;
    expect(
      host.querySelector('nav[aria-label="Разделы настроек"] [aria-current]')?.textContent?.trim(),
    ).toBe("Материалы");
    expect(host.textContent).toContain("В программе пока нет материалов.");
    expect(host.querySelector("app-program-management-help button")?.textContent?.trim()).toBe(
      "Инструкции",
    );
    expect(host.querySelector('.settings__actions button[type="submit"]')).toBeNull();
    expect(materials.list).toHaveBeenCalledWith(8);
  });

  it("открывает список организаторов в настройках без общей кнопки сохранения", () => {
    const { fixture, component, organizers } = setup("organizers");
    const host = fixture.nativeElement as HTMLElement;
    expect(
      host.querySelector('nav[aria-label="Разделы настроек"] [aria-current]')?.textContent?.trim(),
    ).toBe("Организаторы");
    expect(host.querySelector('.settings__actions button[type="submit"]')).toBeNull();
    expect(host.textContent).toContain("private@example.test");
    expect(organizers.list).toHaveBeenCalledWith(8);
    const child = fixture.debugElement.query(By.directive(ManagementOrganizersComponent))
      .componentInstance as ManagementOrganizersComponent;
    child.open("invite");
    child.email.markAsDirty();
    child.email.setValue("new@example.test");
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    try {
      expect(component.canDeactivate()).toBe(false);
      expect(confirm).toHaveBeenCalledOnce();
    } finally {
      confirm.mockRestore();
    }
  });

  it.each([
    [true, "/office/program/all"],
    [false, "/office/program/8"],
  ])("после самовыхода из программы (черновик: %s) очищает список и открывает %s", (draft, url) => {
    const { fixture, component, organizers } = setup("organizers", draft);
    const navigate = vi.spyOn(TestBed.inject(Router), "navigateByUrl").mockResolvedValue(true);
    const child = fixture.debugElement.query(By.directive(ManagementOrganizersComponent))
      .componentInstance as ManagementOrganizersComponent;
    child.selectedId.set("member:1");
    child.remove();
    fixture.detectChanges();
    expect(organizers.remove).toHaveBeenCalledWith(8, 1, "organizers-version");
    expect(child.snapshot()).toBeNull();
    expect(component.program()).toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain("private@example.test");
    expect(navigate).toHaveBeenCalledWith(url, { replaceUrl: true });
  });

  it("saves only edited dates, interpreting entered times in Moscow and preserving other dates", () => {
    const { component, api } = setup("dates");
    expect(component.dates.controls.datetimeStarted.value).toBe("2030-07-01T13:15");
    const control = component.dates.controls.datetimeFinished;
    control.setValue("2030-07-04T20:30");
    control.markAsDirty();
    component.save();
    expect(api.updateSettings).toHaveBeenCalledWith(8, "dates", {
      expectedUpdatedAt: "program-version",
      datetimeFinished: "2030-07-04T17:30:00.000Z",
    });
  });

  it("rejects other registration protocols and keeps the editor contents after a conflicted save", () => {
    const { component, api } = setup("registration");
    const link = component.registration.controls.registrationLink;
    link.setValue("ftp://event.example/register");
    link.markAsDirty();
    component.save();
    expect(api.updateSettings).not.toHaveBeenCalled();
    api.updateSettings.mockReturnValueOnce(
      throwError(() => new HttpErrorResponse({ status: 409 })),
    );
    link.setValue("https://event.example/register");
    component.save();
    expect(api.updateSettings).toHaveBeenCalledWith(8, "basic", {
      expectedUpdatedAt: "program-version",
      registrationLink: "https://event.example/register",
    });
    expect(component.saveError()).toBeTruthy();
    expect(link.value).toBe("https://event.example/register");
    expect(link.dirty).toBe(true);
  });

  it("открывает редактор анкеты в существующей вкладке и сохраняет ссылку отдельно", () => {
    const { fixture, registration, api } = setup("registration");
    const host = fixture.nativeElement as HTMLElement;
    expect(host.textContent).toContain("Способ регистрации");
    expect(host.textContent).toContain("Сохранить ссылку");
    expect(host.textContent).toContain("Опубликовать внешний способ");
    expect(registration.settings).toHaveBeenCalledExactlyOnceWith(8);
    expect(api.updateSettings).not.toHaveBeenCalled();

    const editor = fixture.debugElement.query(By.directive(ManagementRegistrationComponent))
      .componentInstance as ManagementRegistrationComponent;
    editor.setMode("native");
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    try {
      expect(fixture.componentInstance.canDeactivate()).toBe(false);
      expect(confirm).toHaveBeenCalledOnce();
    } finally {
      confirm.mockRestore();
    }
  });

  function click(host: HTMLElement, name: string) {
    const button = [...host.querySelectorAll("button")].find(
      item => (item.getAttribute("aria-label") ?? item.textContent?.trim()) === name,
    );
    expect(button).toBeDefined();
    button?.click();
  }

  function input(host: HTMLElement, control: string, value: string) {
    const element = host.querySelector<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(
      `[formcontrolname="${control}"]`,
    );
    expect(element).not.toBeNull();
    if (!element) return;
    element.value = value;
    element.dispatchEvent(new Event(element.tagName === "SELECT" ? "change" : "input"));
  }

  it("создаёт поле с вариантами, блокирует переход на время записи и обновляет список", async () => {
    const { fixture, component, api } = setup("project-fields");
    const host = fixture.nativeElement as HTMLElement;
    expect(
      host.querySelector('nav[aria-label="Разделы настроек"] [aria-current]')?.textContent?.trim(),
    ).toBe("Дополнительные поля проектов");
    expect(host.querySelector('.settings__actions button[type="submit"]')).toBeNull();
    expect(api.projectFields).toHaveBeenCalledExactlyOnceWith(8);
    expect(api.cases).not.toHaveBeenCalled();
    click(host, "Добавить поле");
    fixture.detectChanges();
    input(host, "label", " Направление проекта ");
    input(host, "fieldType", "select");
    fixture.detectChanges();
    click(host, "Сохранить поле");
    fixture.detectChanges();
    expect(host.querySelector('[role="alert"]')?.textContent).toContain("хотя бы один вариант");
    expect(api.createProjectField).not.toHaveBeenCalled();

    input(host, "options", " Наука \n\n Технологии ");
    const response = new Subject<{ fields: ProgramProjectField[] }>();
    api.createProjectField.mockReturnValueOnce(
      response as ReturnType<typeof of<{ fields: ProgramProjectField[] }>>,
    );
    click(host, "Сохранить поле");
    expect(api.createProjectField).toHaveBeenCalledExactlyOnceWith(8, {
      fieldType: "select",
      label: "Направление проекта",
      helpText: "",
      isRequired: true,
      options: ["Наука", "Технологии"],
    });
    expect(component.canDeactivate()).toBe(false);
    response.next({ fields: [emptyField] });
    response.complete();
    fixture.detectChanges();
    expect(host.textContent).toContain("Поле добавлено.");
    expect(host.textContent).toContain("Направление проекта");
    expect(component.canDeactivate()).toBe(true);
  });

  it("даёт сохранить новое видимое поле необязательным по явному выбору", () => {
    const { fixture, api } = setup("project-fields");
    const host = fixture.nativeElement as HTMLElement;
    click(host, "Добавить поле");
    fixture.detectChanges();
    input(host, "label", "Комментарий");
    const required = host.querySelector<HTMLInputElement>('[formcontrolname="isRequired"]');
    expect(required?.checked).toBe(true);
    required!.click();
    click(host, "Сохранить поле");
    expect(api.createProjectField).toHaveBeenCalledWith(
      8,
      expect.objectContaining({ label: "Комментарий", isRequired: false }),
    );
  });

  it("защищает поле с ответами и сохраняет черновик после ошибки сервера", () => {
    const { fixture, component, api } = setup("project-fields", true, [answeredField]);
    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('[aria-label^="Удалить поле"]')).toBeNull();
    click(host, "Изменить поле «Направление проекта»");
    fixture.detectChanges();
    expect(host.querySelector<HTMLSelectElement>("select")?.disabled).toBe(true);
    input(host, "label", "Тематика");
    input(host, "options", "Технологии");
    api.updateProjectField.mockReturnValueOnce(
      throwError(
        () =>
          new HttpErrorResponse({ status: 409, error: { detail: "Вариант «Наука» уже выбран." } }),
      ),
    );
    click(host, "Сохранить поле");
    fixture.detectChanges();
    expect(host.querySelector('[role="alert"]')?.textContent).toContain(
      "Вариант «Наука» уже выбран.",
    );
    expect(host.querySelector<HTMLTextAreaElement>('[formcontrolname="options"]')?.value).toBe(
      "Технологии",
    );

    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    try {
      expect(component.canDeactivate()).toBe(false);
      expect(confirm).toHaveBeenCalledOnce();
    } finally {
      confirm.mockRestore();
    }

    input(host, "options", answeredField.options.join("\n"));
    click(host, "Сохранить поле");
    expect(api.updateProjectField).toHaveBeenLastCalledWith(8, answeredField.id, {
      label: "Тематика",
    });
  });

  it("скрывает недоступные типы для новых полей и сохраняет старые поля", () => {
    const { fixture, api } = setup("project-fields", true, [
      { ...emptyField, label: "Презентация", fieldType: "file", isRequired: false, options: [] },
    ]);
    const host = fixture.nativeElement as HTMLElement;
    click(host, "Добавить поле");
    fixture.detectChanges();
    const available = () =>
      Array.from(
        host.querySelectorAll<HTMLOptionElement>('select[formcontrolname="fieldType"] option'),
      ).map(option => option.value);
    expect(available()).toEqual(["text", "textarea", "checkbox", "select"]);
    click(host, "Отмена");
    fixture.detectChanges();

    click(host, "Изменить поле «Презентация»");
    fixture.detectChanges();
    expect(available()).toContain("file");
    expect(host.querySelector('[formcontrolname="isRequired"]')).toBeNull();
    input(host, "label", "Имя презентации");
    click(host, "Сохранить поле");
    expect(api.updateProjectField).toHaveBeenLastCalledWith(8, emptyField.id, {
      label: "Имя презентации",
    });
  });

  it("удаляет поле без ответов после подтверждения", () => {
    const { fixture, api } = setup("project-fields", true, [emptyField]);
    const host = fixture.nativeElement as HTMLElement;
    const confirm = vi
      .spyOn(window, "confirm")
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(true);
    try {
      click(host, "Удалить поле «Направление проекта»");
      expect(api.deleteProjectField).not.toHaveBeenCalled();
      click(host, "Удалить поле «Направление проекта»");
      expect(api.deleteProjectField).toHaveBeenCalledExactlyOnceWith(8, emptyField.id);
      fixture.detectChanges();
      expect(host.textContent).toContain("Поле удалено.");
      expect(host.textContent).toContain("В программе пока нет дополнительных полей проектов.");
    } finally {
      confirm.mockRestore();
    }
  });

  it("проверяет границы размера команды и сохраняет изменённую границу числом", () => {
    const { fixture, component, api } = setup("basic");
    const host = fixture.nativeElement as HTMLElement;
    expect(component.basic.controls.legacyTeamMinSize.value).toBe("");
    expect(component.basic.controls.legacyTeamMaxSize.value).toBe("5");
    input(host, "legacyTeamMinSize", "2.5");
    component.save();
    expect(component.saveError()).toBe("Укажите целое число участников от 1.");
    expect(api.updateSettings).not.toHaveBeenCalled();
    input(host, "legacyTeamMinSize", "6");
    component.save();
    expect(component.saveError()).toBe("Максимум участников не может быть меньше минимума.");
    expect(api.updateSettings).not.toHaveBeenCalled();
    input(host, "legacyTeamMinSize", "2");
    component.save();
    expect(api.updateSettings).toHaveBeenCalledExactlyOnceWith(8, "basic", {
      expectedUpdatedAt: "program-version",
      legacyTeamMinSize: 2,
    });
  });

  it("очищает выбранную границу размера команды, сохраняя null", () => {
    const { fixture, component, api } = setup("basic");
    input(fixture.nativeElement as HTMLElement, "legacyTeamMaxSize", "");
    component.save();
    expect(api.updateSettings).toHaveBeenCalledExactlyOnceWith(8, "basic", {
      expectedUpdatedAt: "program-version",
      legacyTeamMaxSize: null,
    });
  });

  it("сохраняет черновик регистрации перед переходом к материалам, не публикуя его", () => {
    const { fixture, component, registration, api } = setup("registration");
    const host = fixture.nativeElement as HTMLElement;
    const editor = component.registrationEditor()!;
    const navigate = vi.spyOn(TestBed.inject(Router), "navigate").mockResolvedValue(true);
    editor.setMode("native");
    fixture.detectChanges();

    const label = "Сохранить черновик и перейти к материалам";
    const failure = new Subject<RegistrationSettings>();
    registration.save.mockReturnValueOnce(failure);
    click(host, label);
    expect(component.canDeactivate()).toBe(false);
    expect(navigate).not.toHaveBeenCalled();
    failure.error(new HttpErrorResponse({ status: 409 }));
    fixture.detectChanges();
    expect(navigate).not.toHaveBeenCalled();
    expect(editor.error()).toBeTruthy();
    expect(editor.dirty()).toBe(true);
    expect(editor.draft().mode).toBe("native");

    const saved = new Subject<RegistrationSettings>();
    registration.save.mockReturnValueOnce(saved);
    click(host, label);
    const draft = editor.draft();
    expect(registration.save).toHaveBeenLastCalledWith(8, 2, draft, false, false);
    expect(api.updateSettings).not.toHaveBeenCalled();
    saved.next({ ...editor.snapshot()!, draft, revision: 3 });
    saved.complete();
    expect(navigate).toHaveBeenCalledExactlyOnceWith(
      [],
      expect.objectContaining({ queryParams: { tab: "materials", return: "launch" } }),
    );
    expect(editor.hasUnsavedChanges()).toBe(false);
    expect(component.canDeactivate()).toBe(true);
  });

  it("переходит к материалам только после успешного сохранения кейсов", () => {
    const { fixture, component, api } = setup("cases");
    const host = fixture.nativeElement as HTMLElement;
    const navigate = vi.spyOn(TestBed.inject(Router), "navigate").mockResolvedValue(true);
    const control = component.caseForm.controls.options;
    input(host, "options", " Новый кейс ");
    fixture.detectChanges();
    api.updateCases.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 409 })));
    click(host, "Сохранить и перейти к материалам");
    fixture.detectChanges();
    expect(navigate).not.toHaveBeenCalled();
    expect(component.saveError()).toBeTruthy();
    expect(control.value).toBe(" Новый кейс ");
    expect(control.dirty).toBe(true);

    const response = new Subject<{ options: string[]; updatedAt: string }>();
    api.updateCases.mockReturnValueOnce(response);
    click(host, "Сохранить и перейти к материалам");
    expect(navigate).not.toHaveBeenCalled();
    response.next({ options: ["Новый кейс"], updatedAt: "next-case-version" });
    response.complete();
    expect(navigate).toHaveBeenCalledExactlyOnceWith(
      [],
      expect.objectContaining({ queryParams: { tab: "materials", return: "launch" } }),
    );
    expect(control.pristine).toBe(true);
    expect(component.saving()).toBe(false);
  });

  it("ставит фокус в редактор названий кейсов при переходе из чеклиста", () => {
    const { fixture } = setup("cases", true, [], "cases");
    const options = (fixture.nativeElement as HTMLElement).querySelector(
      'textarea[formcontrolname="options"]',
    );
    expect(document.activeElement).toBe(options);
  });

  it("opens legacy cases from the checklist tab and sends their independent revision", () => {
    const { component, api } = setup("project-form");
    expect(component.tab()).toBe("cases");
    const control = component.caseForm.controls.options;
    expect(control.value).toBe("Текущий кейс");
    control.setValue(" Новый кейс ");
    control.markAsDirty();
    component.save();
    expect(api.updateCases).toHaveBeenCalledWith(8, ["Новый кейс"], "case-version");
    expect(api.updateSettings).not.toHaveBeenCalled();
    expect(control.value).toBe("Новый кейс");
    expect(control.pristine).toBe(true);
  });
});
