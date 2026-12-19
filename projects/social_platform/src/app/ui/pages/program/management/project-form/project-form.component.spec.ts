/** @format */
import { provideZonelessChangeDetection } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { HttpErrorResponse } from "@angular/common/http";
import { of, Subject, throwError } from "rxjs";
import { ProjectFormService } from "./project-form.service";
import { ManagementProjectForm } from "@domain/program/program-project-form.model";
import { SnackbarService } from "@domain/shared/snackbar.service";
import { ManagementProjectFormComponent } from "./project-form.component";

const initial = (): ManagementProjectForm => ({
  updatedAt: "2026-10-17T10:00:00Z",
  revision: "original",
  hasProjects: true,
  cases: [{ name: "Кейс А", projectsCount: 2 }],
  fields: [],
  supportedTypes: ["text", "textarea", "select", "checkbox"],
  teamMinSize: null,
  teamMaxSize: null,
});
describe("Organizer cases and common fields", () => {
  const api = { projectForm: vi.fn(), saveProjectForm: vi.fn() };
  async function setup() {
    const pending = new Subject<ManagementProjectForm>();
    api.projectForm.mockReset().mockReturnValue(pending);
    api.saveProjectForm.mockReset();
    await TestBed.configureTestingModule({
      imports: [ManagementProjectFormComponent],
      providers: [provideZonelessChangeDetection(), { provide: ProjectFormService, useValue: api }],
    }).compileComponents();
    const fixture = TestBed.createComponent(ManagementProjectFormComponent);
    fixture.componentRef.setInput("programId", 8);
    fixture.componentRef.setInput("confirmDiscard", () => Promise.resolve(true));
    await fixture.whenStable();
    return { fixture, component: fixture.componentInstance, pending };
  }
  it("loads asynchronously, protects used case and saves the entire explicit draft", async () => {
    const { fixture, component, pending } = await setup();
    expect(fixture.nativeElement.textContent).toContain("Загружаем кейсы");
    pending.next(initial());
    await fixture.whenStable();
    component.casesOpen.set(true);
    await fixture.whenStable();
    const remove = Array.from(
      fixture.nativeElement.querySelectorAll("button") as NodeListOf<HTMLButtonElement>,
    ).find(button => button.textContent?.trim() === "Удалить");
    expect(remove?.disabled).toBe(true);
    component.editCase();
    await fixture.whenStable();
    const input = fixture.nativeElement.querySelector("#case-name");
    input.value = "Кейс Б";
    input.dispatchEvent(new Event("input"));
    const event = new Event("submit", { bubbles: true, cancelable: true });
    fixture.nativeElement.querySelector(".project-form__case-editor").dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(component.cases().map(c => c.name)).toEqual(["Кейс А", "Кейс Б"]);
    component.editField("new");
    component.editor.controls.label.setValue("Прототип");
    component.saveField();
    expect(component.dirty()).toBe(true);
    expect(api.saveProjectForm).not.toHaveBeenCalled();
    const saved = {
      ...initial(),
      updatedAt: "2026-10-17T12:00:00Z",
      revision: "new",
      cases: component.cases(),
      fields: component.fields().map(f => ({ ...f, id: 11, name: "server_name" })),
    };
    api.saveProjectForm.mockReturnValue(of(saved));
    const success = vi.spyOn(TestBed.inject(SnackbarService), "success");
    expect(await component.save()).toBe(true);
    expect(api.saveProjectForm).toHaveBeenCalledWith(
      8,
      expect.objectContaining({
        expectedRevision: "original",
        cases: ["Кейс А", "Кейс Б"],
        fields: [expect.objectContaining({ id: null, isRequired: true, fieldType: "text" })],
      }),
    );
    expect(component.dirty()).toBe(false);
    expect(success).toHaveBeenCalledExactlyOnceWith("Кейсы и поля сохранены.");
  });
  it("retains draft after conflict; cancelled refresh does not overwrite it", async () => {
    const { fixture, component, pending } = await setup();
    pending.next(initial());
    await fixture.whenStable();
    component.editCase();
    component.caseName.setValue("Новый");
    component.saveCase();
    api.saveProjectForm.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 409 })));
    expect(await component.save()).toBe(false);
    expect(component.conflict()).toBe(true);
    expect(component.cases().length).toBe(2);
    fixture.componentRef.setInput("confirmDiscard", () => Promise.resolve(false));
    await component.reload();
    expect(api.projectForm).toHaveBeenCalledTimes(1);
    expect(component.dirty()).toBe(true);
  });
  it("preview uses the same required controls; an empty draft succeeds locally", async () => {
    const { fixture, component, pending } = await setup();
    pending.next(initial());
    await fixture.whenStable();
    const preview = fixture.nativeElement.querySelector(
      'section[aria-labelledby="application-heading"] button[sectionHeaderAction]',
    );
    preview.click();
    expect(component.previewOpen()).toBe(true);
    const dialog = '[aria-labelledby="project-form-preview-title"]';
    await fixture.whenStable();
    await vi.waitFor(() =>
      expect(document.querySelector(`${dialog} select[aria-required="true"]`)).toBeTruthy(),
    );
    component.previewSubmit();
    expect(component.previewInvalid()).toBe(true);
    const caseControl = component.previewForm.controls["case"];
    expect(caseControl.hasError("required")).toBe(true);
    expect(component.previewError("case", caseControl)).toBe("Выберите кейс.");
    await fixture.whenStable();
    expect(document.querySelector(`${dialog} select`)?.getAttribute("aria-invalid")).toBe("true");
    component.previewDraft();
    expect(component.previewInvalid()).toBe(false);
    expect(component.previewMessage()).toContain("Черновик сохранен");
    expect(api.saveProjectForm).not.toHaveBeenCalled();
    component.previewForm.get("case")?.setValue("Кейс А");
    component.previewSubmit();
    expect(component.previewInvalid()).toBe(false);
  });
  it("saves team limits without sections and retains existing field requirements", async () => {
    const { fixture, component, pending } = await setup();
    const data = initial();
    const field = {
      id: 11,
      name: "prototype",
      label: "Прототип",
      fieldType: "text" as const,
      isRequired: false,
      helpText: "",
      options: [],
      answersCount: 2,
      editableType: true,
    };
    data.fields = [field];
    pending.next(data);
    await fixture.whenStable();
    const sections = fixture.nativeElement.querySelector(
      'section[aria-labelledby="sections-heading"]',
    );
    expect(sections.querySelectorAll("input:disabled")).toHaveLength(4);
    component.openPreview();
    expect(component.previewForm.get("prototype")?.hasError("required")).toBe(false);
    expect(component.dirty()).toBe(false);
    component.team.set({ min: 2, max: 5 });
    api.saveProjectForm.mockReturnValue(of({ ...data, teamMinSize: 2, teamMaxSize: 5 }));
    expect(await component.save()).toBe(true);
    const [, body] = api.saveProjectForm.mock.calls[0];
    expect(body.teamMinSize).toBe(2);
    expect(body.teamMaxSize).toBe(5);
    expect(body.sections).toBeUndefined();
    expect(body.fields).toEqual([
      {
        id: 11,
        label: "Прототип",
        fieldType: "text",
        isRequired: false,
        helpText: "",
        options: [],
      },
    ]);
  });
  it("shows links and files in the Dev template and keeps hidden fields with answers", async () => {
    const { fixture, component, pending } = await setup();
    const data: ManagementProjectForm = {
      ...initial(),
      sections: { partners: false, achievements: false, vacancies: false, programData: true },
      supportedTypes: ["text", "textarea", "select", "checkbox", "file", "url"],
      fields: [
        {
          id: 11,
          name: "prototype",
          label: "Ссылка на прототип",
          fieldType: "url",
          isRequired: false,
          isVisible: true,
          canDelete: false,
          helpText: "",
          options: [],
          answersCount: 1,
          editableType: true,
        },
      ],
    };
    pending.next(data);
    await fixture.whenStable();
    expect(component.fieldTypes()).toEqual(["text", "textarea", "select", "file", "url"]);
    component.deleteField(component.fields()[0]);
    expect(component.fields()).toHaveLength(1);
    component.openPreview();
    const link = component.previewForm.controls["prototype"];
    expect(link.hasError("required")).toBe(true);
    link.setValue("ftp://event.example");
    component.previewSubmit();
    expect(link.hasError("url")).toBe(true);
    component.previewOpen.set(false);
    component.toggleFieldVisibility(component.fields()[0]);
    component.toggleSection("partners");
    component.openPreview();
    expect(component.previewForm.get("prototype")).toBeNull();
    api.saveProjectForm.mockReturnValue(of(data));
    expect(await component.save()).toBe(true);
    expect(api.saveProjectForm).toHaveBeenCalledWith(
      8,
      expect.objectContaining({
        sections: { ...data.sections, partners: true },
        fields: [expect.objectContaining({ id: 11, isVisible: false, isRequired: false })],
      }),
    );
  });

  it("keeps the minimum and maximum in the form when the range is reversed", async () => {
    const { fixture, component, pending } = await setup();
    pending.next({
      ...initial(),
      sections: { partners: true, achievements: true, vacancies: true, programData: true },
    });
    await fixture.whenStable();
    component.team.set({ min: 67, max: 5 });
    expect(await component.save()).toBe(false);
    expect(component.error()).toBe("Максимум участников не может быть меньше минимума.");
    expect(component.team()).toEqual({ min: 67, max: 5 });
    expect(api.saveProjectForm).not.toHaveBeenCalled();
  });
  it("rejects duplicate case names and preserves special legacy settings", async () => {
    const { fixture, component, pending } = await setup();
    const data = initial();
    data.fields = [
      {
        id: 5,
        name: "legacy",
        label: "Выбор",
        fieldType: "radio",
        isRequired: true,
        helpText: "",
        options: ["Один", "Два"],
        answersCount: 1,
        editableType: false,
      },
    ];
    pending.next(data);
    await fixture.whenStable();
    component.editCase();
    component.caseName.setValue("КЕЙС А");
    component.saveCase();
    expect(component.caseError()).toBeTruthy();
    component.caseIndex.set(null);
    component.editField(data.fields[0]);
    expect(component.editor.controls.fieldType.disabled).toBe(true);
    component.editor.controls.label.setValue("Новая подпись");
    component.saveField();
    expect(component.fields()[0]).toMatchObject({
      name: "legacy",
      fieldType: "radio",
      options: ["Один", "Два"],
      label: "Новая подпись",
    });
  });
  it("preserves legacy and checkbox options in the aggregate save", async () => {
    const { fixture, component, pending } = await setup();
    const data = initial();
    const radio = {
      id: 5,
      name: "legacy_radio",
      label: "Выбор",
      fieldType: "radio" as const,
      isRequired: false,
      helpText: "",
      options: [" Один ", "Два"],
      answersCount: 1,
      editableType: false,
    };
    const file = {
      ...radio,
      id: 6,
      name: "legacy_file",
      fieldType: "file" as const,
      options: ["Архив"],
    };
    const checkbox = {
      ...radio,
      id: 7,
      name: "consent",
      fieldType: "checkbox" as const,
      editableType: true,
      options: ["Да", "Нет"],
    };
    data.fields = [radio, file, checkbox];
    pending.next(data);
    await fixture.whenStable();
    for (const field of data.fields) {
      component.editField(field);
      expect(component.editor.controls.fieldType.disabled).toBe(true);
      component.editor.controls.label.setValue("Новая подпись");
      component.saveField();
    }
    api.saveProjectForm.mockReturnValue(of(data));
    expect(await component.save()).toBe(true);
    const [, body] = api.saveProjectForm.mock.calls[0];
    expect(body.fields).toEqual(
      data.fields.map(field => ({
        id: field.id,
        label: "Новая подпись",
        fieldType: field.fieldType,
        options: field.options,
        isRequired: false,
        helpText: "",
      })),
    );
  });
});
