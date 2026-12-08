/** @format */
import { provideZonelessChangeDetection } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { HttpErrorResponse } from "@angular/common/http";
import { of, Subject, throwError } from "rxjs";
import { FileService } from "@corelib";
import { ProgramManagementUseCase } from "@api/program/use-cases/program-management.use-case";
import { ManagementProjectForm } from "@domain/program/program-project-form.model";
import { SnackbarService } from "@domain/shared/snackbar.service";
import { ManagementProjectFormComponent } from "./project-form.component";

const initial = (): ManagementProjectForm => ({
  updatedAt: "2026-10-17T10:00:00Z",
  revision: "original",
  hasProjects: true,
  cases: [{ name: "Кейс А", projectsCount: 2 }],
  fields: [],
  supportedTypes: ["text", "textarea", "select", "file"],
});
describe("Organizer cases and common fields", () => {
  const api = { projectForm: vi.fn(), saveProjectForm: vi.fn() };
  async function setup() {
    const pending = new Subject<ManagementProjectForm>();
    api.projectForm.mockReset().mockReturnValue(pending);
    api.saveProjectForm.mockReset();
    await TestBed.configureTestingModule({
      imports: [ManagementProjectFormComponent],
      providers: [
        provideZonelessChangeDetection(),
        { provide: ProgramManagementUseCase, useValue: api },
        { provide: FileService, useValue: {} },
      ],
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
    component.previewSubmit();
    expect(component.previewInvalid()).toBe(true);
    expect(component.previewForm.get("case")?.hasError("required")).toBe(true);
    component.previewDraft();
    expect(component.previewInvalid()).toBe(false);
    expect(component.previewMessage()).toContain("Черновик сохранен");
    expect(api.saveProjectForm).not.toHaveBeenCalled();
    component.previewForm.get("case")?.setValue("Кейс А");
    component.previewSubmit();
    expect(component.previewInvalid()).toBe(false);
  });
  it("uses the same required status in preview and when saving older visible fields", async () => {
    const { fixture, component, pending } = await setup();
    const data = initial();
    const field = {
      id: 11,
      name: "prototype",
      label: "Прототип",
      fieldType: "url" as const,
      isRequired: false,
      helpText: "",
      options: [],
      answersCount: 2,
      editableType: true,
    };
    data.fields = [field, { ...field, id: 12, name: "old_link", isVisible: false }];
    pending.next(data);
    await fixture.whenStable();
    component.openPreview();
    expect(component.previewForm.get("prototype")?.hasError("required")).toBe(true);
    expect(component.previewForm.get("old_link")).toBeNull();
    expect(component.dirty()).toBe(false);
    api.saveProjectForm.mockReturnValue(
      of({ ...data, fields: [{ ...field, isRequired: true }, data.fields[1]] }),
    );
    expect(await component.save()).toBe(true);
    expect(api.saveProjectForm).toHaveBeenCalledWith(
      8,
      expect.objectContaining({
        fields: [
          expect.objectContaining({ id: 11, isRequired: true }),
          expect.objectContaining({ id: 12, isRequired: false }),
        ],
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
});
