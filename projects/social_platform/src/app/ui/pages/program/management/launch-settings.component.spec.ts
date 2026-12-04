/** @format */

import { TestBed } from "@angular/core/testing";
import { ActivatedRoute, convertToParamMap, provideRouter } from "@angular/router";
import { HttpErrorResponse } from "@angular/common/http";
import { of, throwError } from "rxjs";
import { FileService } from "@corelib";
import { ProgramManagementMaterialsService } from "@api/program/program-management-materials.service";
import { ProgramLaunchUseCase } from "@api/program/use-cases/program-launch.use-case";
import { ProgramLaunchSettingsComponent } from "./launch-settings.component";

describe("Program release settings", () => {
  const program = {
    id: 8,
    draft: true,
    name: "Новая программа",
    updatedAt: "program-version",
    datetimeStarted: "2030-07-01T10:15:40Z",
    datetimeFinished: null,
  };

  function setup(tab: string) {
    const api = {
      settings: vi.fn(() => of(program)),
      updateSettings: vi.fn(() => of({ ...program, updatedAt: "next-version" })),
      cases: vi.fn(() => of({ options: ["Текущий кейс"], updatedAt: "case-version" })),
      updateCases: vi.fn(() => of({ options: ["Новый кейс"], updatedAt: "next-case-version" })),
    };
    const materials = { list: vi.fn(() => of([])) };
    TestBed.configureTestingModule({
      imports: [ProgramLaunchSettingsComponent],
      providers: [
        provideRouter([]),
        { provide: ProgramManagementMaterialsService, useValue: materials },
        { provide: FileService, useValue: {} },
        { provide: ProgramLaunchUseCase, useValue: api },
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: of(convertToParamMap({ programId: "8" })),
            queryParamMap: of(convertToParamMap({ tab, return: "launch" })),
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(ProgramLaunchSettingsComponent);
    fixture.detectChanges();
    return { fixture, component: fixture.componentInstance, api, materials };
  }

  it("opens the materials tab through settings and hides the generic submit button", () => {
    const { fixture, materials } = setup("materials");
    const host = fixture.nativeElement as HTMLElement;
    expect(
      host.querySelector('nav[aria-label="Разделы настроек"] [aria-current]')?.textContent?.trim(),
    ).toBe("Материалы");
    expect(host.textContent).toContain("В программе пока нет материалов.");
    expect(host.querySelector('.settings__actions button[type="submit"]')).toBeNull();
    expect(materials.list).toHaveBeenCalledWith(8);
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
