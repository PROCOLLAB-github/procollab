/** @format */

import { TestBed } from "@angular/core/testing";
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from "@angular/router";
import { HttpErrorResponse } from "@angular/common/http";
import { of, throwError } from "rxjs";
import { FileService } from "@corelib";
import { ProgramManagementHelpService } from "@api/program/program-management-help.service";
import { ProgramManagementMaterialsService } from "@api/program/program-management-materials.service";
import { ProgramLaunchUseCase } from "@api/program/use-cases/program-launch.use-case";
import { ProgramRegistrationUseCase } from "@api/program/use-cases/program-registration.use-case";
import { ProgramOrganizersUseCase } from "@api/program/use-cases/program-organizers.use-case";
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
  };

  function setup(tab: string, draft = true) {
    const api = {
      settings: vi.fn(() => of({ ...program, draft })),
      updateSettings: vi.fn(() => of({ ...program, updatedAt: "next-version" })),
      cases: vi.fn(() => of({ options: ["Текущий кейс"], updatedAt: "case-version" })),
      updateCases: vi.fn(() => of({ options: ["Новый кейс"], updatedAt: "next-case-version" })),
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
            queryParamMap: of(convertToParamMap({ tab, return: "launch" })),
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
