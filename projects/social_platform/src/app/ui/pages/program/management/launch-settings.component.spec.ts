/** @format */

import { InteractivityChecker } from "@angular/cdk/a11y";
import { TestBed } from "@angular/core/testing";
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from "@angular/router";
import { HttpErrorResponse } from "@angular/common/http";
import { Observable, of, Subject, throwError } from "rxjs";
import { ApiService, FileService } from "@corelib";
import { ProgramManagementMaterialsService } from "@api/program/program-management-materials.service";
import { ProgramLaunchUseCase } from "@api/program/use-cases/program-launch.use-case";
import { ProgramRegistrationUseCase } from "@api/program/use-cases/program-registration.use-case";
import { ProgramOrganizersUseCase } from "@api/program/use-cases/program-organizers.use-case";
import { ManagementProjectForm } from "@domain/program/program-project-form.model";
import { RegistrationSettings } from "@domain/program/program-registration.model";
import { ManagementOrganizersComponent } from "./organizers/organizers.component";
import { By } from "@angular/platform-browser";
import { ProgramLaunchSettingsComponent } from "./launch-settings.component";
import { ManagementProjectFormComponent } from "./project-form/project-form.component";
import { ProjectFormService } from "./project-form/project-form.service";
import { ManagementRegistrationComponent } from "./registration/registration.component";

describe("Program release settings", () => {
  const program = {
    id: 8,
    draft: true,
    isCompetitive: true,
    name: "Новая программа",
    updatedAt: "program-version",
    datetimeStarted: "2030-07-01T10:15:40Z",
    datetimeFinished: null,
    legacyTeamMinSize: null,
    legacyTeamMaxSize: 5,
  };

  const projectForm = {
    fields: [],
    cases: [{ name: "Текущий кейс", projectsCount: 0 }],
    revision: "field-version",
    updatedAt: "program-version",
    teamMinSize: null,
    teamMaxSize: 5,
    supportedTypes: ["text", "textarea", "select", "checkbox"],
  };

  function setup(tab: string, draft = true, focus?: string) {
    const api = {
      settings: vi.fn(() => of({ ...program, draft })),
      updateSettings: vi.fn(() => of({ ...program, updatedAt: "next-version" })),
      returnToDraft: vi.fn(() => of(program)),
    };
    const transport = {
      get: vi.fn((path: string) => of(path.endsWith("project-form/") ? projectForm : { seen: [] })),
    };
    const projectFormApi = {
      projectForm: vi.fn(() => of(projectForm)),
      saveProjectForm: vi.fn<() => Observable<ManagementProjectForm>>(),
    };
    const files = { uploadFile: vi.fn(() => of({ url: "https://event.example/new.png" })) };
    const materials = { list: vi.fn(() => of([])) };
    const registration = {
      settings: vi.fn(() =>
        of({
          draft: { mode: "external", fields: [] },
          revision: 2,
          programDraft: draft,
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
        { provide: ApiService, useValue: transport },
        { provide: ProjectFormService, useValue: projectFormApi },
        { provide: ProgramManagementMaterialsService, useValue: materials },
        { provide: FileService, useValue: files },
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
      files,
      materials,
      organizers,
      projectFormApi,
      registration,
      transport,
    };
  }

  it("при закрытии редактора предлагает остаться или выйти без сохранения", async () => {
    const { component } = setup("registration");
    const stay = component.confirmDiscardChanges();
    expect(component.confirmText()).toBe("При выходе изменения будут потеряны.");
    component.resolveConfirm("stay");
    expect(await stay).toBe(false);

    const discard = component.confirmDiscardChanges();
    component.resolveConfirm("discard");
    expect(await discard).toBe(true);
    expect(component.confirmText()).toBeNull();
  });

  it.each(["basic", "dates"])("показывает действия только в активной форме %s", tab => {
    const { fixture } = setup(tab);
    const root: HTMLElement = fixture.nativeElement;
    const actions = root.querySelectorAll<HTMLButtonElement>(".settings__form-actions button");
    expect(Array.from(actions, button => button.textContent?.trim())).toEqual([
      "Сохранить изменения",
      "Отменить",
    ]);
    expect(actions[0].form?.id).toBe("program-" + tab);
    expect(actions[0].disabled).toBe(true);
    expect(actions[1].type).toBe("button");
    expect(root.querySelector(".settings__tabs [aria-current=page]")?.textContent?.trim()).toBe(
      tab === "basic" ? "Страница" : "Сроки",
    );
    expect(root.textContent).not.toContain("К подготовке программы");
  });

  it("подтверждает отмену сроков после восстановления исходной даты", async () => {
    const { api, component, fixture } = setup("dates");
    vi.spyOn(TestBed.inject(InteractivityChecker), "isFocusable").mockReturnValue(true);
    const root: HTMLElement = fixture.nativeElement;
    const start = root.querySelector<HTMLInputElement>("#datetimeStarted")!;
    const original = start.value;
    for (const value of ["2030-07-02T13:15", original]) {
      start.value = value;
      start.dispatchEvent(new Event("input", { bubbles: true }));
    }
    fixture.detectChanges();

    const cancel = root.querySelector<HTMLButtonElement>(
      ".settings__form-actions button[type=button]",
    )!;
    cancel.focus();
    cancel.click();
    fixture.detectChanges();

    const dialog = () =>
      document.querySelector<HTMLElement>('[aria-labelledby="program-discard-title"]');
    await vi.waitFor(() =>
      expect(dialog()?.textContent).toContain("При выходе изменения будут потеряны."),
    );
    const stay = dialog()?.querySelector<HTMLButtonElement>("[cdkFocusInitial]");
    await vi.waitFor(() => expect(document.activeElement).toBe(stay));
    stay?.click();
    fixture.detectChanges();
    await vi.waitFor(() => expect(dialog()).toBeNull());
    expect(document.activeElement).toBe(cancel);
    expect(component.dates.dirty).toBe(true);
    expect(start.value).toBe(original);
    expect(api.settings).toHaveBeenCalledTimes(1);

    cancel.click();
    fixture.detectChanges();
    await vi.waitFor(() => expect(dialog()).toBeTruthy());
    const discard = [...dialog()!.querySelectorAll<HTMLButtonElement>("button")].find(
      button => button.textContent?.trim() === "Выйти без сохранения",
    );
    discard?.click();
    await vi.waitFor(() => expect(api.settings).toHaveBeenCalledTimes(2));
    fixture.detectChanges();
    expect(component.dates.dirty).toBe(false);
    expect(root.querySelector<HTMLInputElement>("#datetimeStarted")?.value).toBe(original);
    expect(api.updateSettings).not.toHaveBeenCalled();
  });

  it("подтверждает повторное открытие только срока сдачи с исходной версией настроек", () => {
    const { component, fixture, api } = setup("dates", false);
    const deadline = component.dates.controls.datetimeProjectSubmissionEnds;
    deadline.setValue("2030-07-14T20:00");
    deadline.markAsDirty();
    api.updateSettings.mockReturnValueOnce(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 400,
            error: { code: "reopen_confirmation_required" },
          }),
      ),
    );

    component.save();
    fixture.detectChanges();
    expect(component.confirmReopen()).toMatchObject({ submissionOnly: true });

    component.reopenStages();
    expect(api.updateSettings).toHaveBeenNthCalledWith(2, 8, "dates", {
      datetimeProjectSubmissionEnds: "2030-07-14T17:00:00.000Z",
      expectedUpdatedAt: "program-version",
      confirmReopen: true,
    });
    expect(component.confirmReopen()).toBeNull();
  });

  it("не возвращает программу в черновик по подтверждению для устаревшей версии", () => {
    const { component, api } = setup("basic", false);
    component.askReturnToDraft();
    expect(component.publicationConfirm()?.updatedAt).toBe("program-version");
    component.updateVersion("changed-version");
    component.returnToDraft();
    expect(api.returnToDraft).not.toHaveBeenCalled();
  });

  it("opens the materials tab through settings and hides the generic submit button", () => {
    const { fixture, materials } = setup("materials");
    const host = fixture.nativeElement as HTMLElement;
    expect(
      host.querySelector('nav[aria-label="Разделы настроек"] [aria-current]')?.textContent?.trim(),
    ).toBe("Материалы");
    expect(host.textContent).toContain("В программе пока нет материалов");
    expect(
      host.querySelector("app-program-management-header header button")?.textContent?.trim(),
    ).toBe("Помощь по программе");
    expect(host.querySelector('.settings__actions button[type="submit"]')).toBeNull();
    expect(materials.list).toHaveBeenCalledWith(8);
  });

  it("защищает несохранённое приглашение организатора", async () => {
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
    const leaving = component.canDeactivate();
    expect(component.confirmText()).toBe("При выходе изменения будут потеряны.");
    component.resolveConfirm("stay");
    expect(await leaving).toBe(false);
    expect(child.email.value).toBe("new@example.test");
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

  it("uploads a staged image only on explicit save and keeps edits to other fields", async () => {
    const { component, fixture, api, files } = setup("basic");
    const input = fixture.nativeElement.querySelector("input[type=file]") as HTMLInputElement;
    const file = new File(["image"], "banner.png", { type: "image/png" });
    Object.defineProperty(input, "files", { configurable: true, value: [file] });
    const objectUrl = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:program-cover");
    const releaseUrl = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    try {
      input.dispatchEvent(new Event("change"));
      expect(objectUrl).toHaveBeenCalledWith(file);
      expect(files.uploadFile).not.toHaveBeenCalled();
      expect(api.updateSettings).not.toHaveBeenCalled();
      component.closeCrop();
      expect(releaseUrl).toHaveBeenCalledWith("blob:program-cover");
      expect(component.crop()).toBeNull();

      input.dispatchEvent(new Event("change"));
      component.cropReady.set(true);
      component.cropFrame.set({ x: 70, y: 30, zoom: 2 });
      component.basic.controls.name.setValue("Несохранённое название");
      component.basic.controls.name.markAsDirty();
      api.updateSettings
        .mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 409 })))
        .mockReturnValueOnce(
          of({
            ...program,
            updatedAt: "next-version",
            coverImageAddress: "https://event.example/new.png",
            imageFraming: { cover: { x: 70, y: 30, zoom: 2 } },
          }),
        );
      await component.saveBrandAsset();
      expect(component.brandError()).toBeTruthy();
      expect(component.crop()?.source).toBe("blob:program-cover");
      await component.saveBrandAsset();
      expect(files.uploadFile).toHaveBeenCalledExactlyOnceWith(file);
      expect(api.updateSettings).toHaveBeenLastCalledWith(8, "basic", {
        expectedUpdatedAt: "program-version",
        coverImageAddress: "https://event.example/new.png",
        imageFraming: {
          cover: { x: 70, y: 30, zoom: 2 },
          mobileCover: { x: 50, y: 50, zoom: 1 },
          logo: { x: 50, y: 50, zoom: 1 },
        },
      });
      expect(component.basic.controls.name.value).toBe("Несохранённое название");
      expect(component.basic.controls.name.dirty).toBe(true);
      expect(component.basic.controls.coverImageAddress.value).toBe(
        "https://event.example/new.png",
      );
      expect(component.crop()).toBeNull();
    } finally {
      objectUrl.mockRestore();
      releaseUrl.mockRestore();
    }
  });

  it.each([0, 1, 2])("сохраняет кадр изображения %i и остальные настройки", async index => {
    const { component, api } = setup("basic");
    const asset = component.brandAssets[index];
    const old = {
      cover: { x: 1, y: 2, zoom: 1 },
      mobileCover: { x: 36, y: 60, zoom: 1.1 },
      logo: { x: 30, y: 45, zoom: 2 },
    };
    const url = "https://event.example/image.png";
    const next = { x: 61, y: 29, zoom: 1.5 };
    component.program.set({ ...component.program()!, imageFraming: old });
    component.basic.controls[asset.key].setValue(url);
    component.basic.controls.imageFraming.setValue(old);
    component.openCrop(asset);
    component.cropReady.set(true);
    component.cropFrame.set(next);
    await component.saveBrandAsset();
    expect(api.updateSettings).toHaveBeenCalledExactlyOnceWith(8, "basic", {
      expectedUpdatedAt: "program-version",
      [asset.key]: url,
      imageFraming: { ...old, [asset.frame!]: next },
    });
    expect(old[asset.frame!]).not.toEqual(next);
  });

  it.each([true, false])(
    "при удалении обложки учитывает отдельную мобильную версию (%s)",
    async separate => {
      const { component, api } = setup("basic");
      const mobileCover = { x: 13, y: 56, zoom: 1.3 };
      const center = { x: 50, y: 50, zoom: 1 };
      component.program.set({
        ...component.program()!,
        mobileCoverImageAddress: separate ? "https://event.example/mobile.png" : null,
        imageFraming: { mobileCover },
      });
      component.basic.controls.coverImageAddress.setValue("https://event.example/cover.png");
      component.openCrop(component.brandAssets[0]);
      await component.saveBrandAsset(true);
      expect(api.updateSettings).toHaveBeenCalledExactlyOnceWith(8, "basic", {
        expectedUpdatedAt: "program-version",
        coverImageAddress: null,
        imageFraming: { cover: center, mobileCover: separate ? mobileCover : center, logo: center },
      });
    },
  );

  it("сохраняет баннер регистрации без изменения кадров", async () => {
    const { component, api } = setup("basic");
    const url = "https://event.example/banner.png";
    component.basic.controls.advertisementImageAddress.setValue(url);
    component.openCrop(component.brandAssets[3]);
    component.cropReady.set(true);
    await component.saveBrandAsset();
    expect(api.updateSettings).toHaveBeenCalledExactlyOnceWith(8, "basic", {
      expectedUpdatedAt: "program-version",
      advertisementImageAddress: url,
    });
  });

  it("открывает редактор обложки в одном диалоге и закрывает его без пустого окна", async () => {
    const { component, fixture } = setup("basic");
    component.basic.controls.coverImageAddress.setValue("https://event.example/cover.png");
    component.openCrop(component.brandAssets[0]);
    fixture.detectChanges();

    const dialogs = () => document.querySelectorAll('[role="dialog"]');
    await vi.waitFor(() => expect(dialogs()).toHaveLength(1));
    expect(dialogs()[0].getAttribute("aria-labelledby")).toBe("program-crop-title");
    expect(dialogs()[0].classList.contains("program-crop-modal")).toBe(true);

    component.closeCrop();
    fixture.detectChanges();
    await vi.waitFor(() => expect(dialogs()).toHaveLength(0));
  });

  it("предупреждает об обновлении страницы только после изменения кадра", () => {
    const { component } = setup("basic");
    component.basic.controls.coverImageAddress.setValue("https://event.example/cover.png");
    component.openCrop(component.brandAssets[0]);
    const unload = () => window.dispatchEvent(new Event("beforeunload", { cancelable: true }));

    expect(unload()).toBe(true);
    component.cropFrame.set({ x: 70, y: 30, zoom: 2 });
    expect(unload()).toBe(false);
    component.closeCrop();
    expect(unload()).toBe(true);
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

  it("показывает ссылку во внешнем режиме и защищает изменения анкеты", async () => {
    const { fixture, registration, api } = setup("registration");
    const host = fixture.nativeElement as HTMLElement;
    expect(host.textContent).toContain("Способ регистрации");
    expect(host.textContent).toContain("Сохранить ссылку");
    expect(host.textContent).toContain("Сохранить анкету");
    expect(host.textContent).not.toContain("Опубликована версия");
    expect(host.querySelector("app-management-registration details")?.hasAttribute("open")).toBe(
      false,
    );
    expect(registration.settings).toHaveBeenCalledExactlyOnceWith(8);
    expect(api.updateSettings).not.toHaveBeenCalled();

    const editor = fixture.debugElement.query(By.directive(ManagementRegistrationComponent))
      .componentInstance as ManagementRegistrationComponent;
    editor.setMode("native");
    const component = fixture.componentInstance;
    const leaving = component.canDeactivate();
    expect(component.confirmText()).toBe("При выходе изменения будут потеряны.");
    component.resolveConfirm("stay");
    expect(await leaving).toBe(false);
  });

  it("сопоставляет старые ссылки на кейсы и поля с редактором заявки", () => {
    const { fixture, component } = setup("cases", true, "cases");
    const host = fixture.nativeElement as HTMLElement;
    expect(component.tab()).toBe("project-form");
    expect(component.focusCases()).toBe(true);
    expect(host.querySelector("app-management-project-form")).not.toBeNull();
    expect(TestBed.inject(ProjectFormService).projectForm).toHaveBeenCalledWith(8);
  });

  it("переходит к материалам сразу после сохранения заявки и сохраняет возврат к запуску", async () => {
    const { fixture, component, projectFormApi } = setup("project-form");
    const editor = fixture.debugElement.query(By.directive(ManagementProjectFormComponent))
      .componentInstance as ManagementProjectFormComponent;
    const saved = new Subject<ManagementProjectForm>();
    projectFormApi.saveProjectForm.mockReturnValueOnce(saved);
    const guard = vi.fn(() => component.canDeactivate());
    const navigate = vi.spyOn(TestBed.inject(Router), "navigate").mockImplementation(guard);

    editor.team.update(team => ({ ...team, max: 6 }));
    const transition = component.materialsRequested();
    expect(component.confirmSaveAndMove()).toBe(true);
    component.resolveConfirm("save");
    await Promise.resolve();
    fixture.detectChanges();

    expect(await component.canDeactivate()).toBe(false);
    expect(projectFormApi.saveProjectForm).toHaveBeenCalledExactlyOnceWith(
      8,
      expect.objectContaining({ expectedRevision: "field-version", teamMaxSize: 6 }),
    );
    expect(navigate).not.toHaveBeenCalled();

    saved.next({ ...editor.snapshot()!, updatedAt: "next-version", teamMaxSize: 6 });
    saved.complete();
    await transition;
    expect(navigate).toHaveBeenCalledExactlyOnceWith(
      [],
      expect.objectContaining({ queryParams: { tab: "materials", return: "launch" } }),
    );
    expect(await guard.mock.results[0].value).toBe(true);
  });

  it("переходит к материалам только после успешного сохранения черновика анкеты", async () => {
    const { fixture, component, registration, api } = setup("registration");
    const editor = component.registrationEditor()!;
    const navigate = vi.spyOn(TestBed.inject(Router), "navigate").mockResolvedValue(true);
    editor.setMode("native");
    fixture.detectChanges();

    const failure = new Subject<RegistrationSettings>();
    registration.save.mockReturnValueOnce(failure);
    let transition = component.materialsRequested();
    expect(component.confirmSaveAndMove()).toBe(true);
    component.resolveConfirm("save");
    await transition;
    expect(await component.canDeactivate()).toBe(false);
    failure.error(new HttpErrorResponse({ status: 409 }));
    fixture.detectChanges();
    expect(navigate).not.toHaveBeenCalled();
    expect(editor.error()).toBeTruthy();
    expect(editor.dirty()).toBe(true);

    const saved = new Subject<RegistrationSettings>();
    registration.save.mockReturnValueOnce(saved);
    transition = component.materialsRequested();
    component.resolveConfirm("save");
    await transition;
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
    expect(await component.canDeactivate()).toBe(true);
  });
});
