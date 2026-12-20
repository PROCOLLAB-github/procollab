/** @format */

import { OverlayContainer } from "@angular/cdk/overlay";
import { HttpErrorResponse } from "@angular/common/http";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { ApplyProjectToProgramUseCase } from "@api/program/use-cases/apply-project-to-program.use-case";
import { AssignProjectProgramUseCase } from "@api/program/use-cases/assign-project-program";
import { ProjectRepositoryPort } from "@domain/project/ports/project.repository.port";
import { fail, ok } from "@domain/shared/result.type";
import { of, Subject } from "rxjs";
import { ProjectEntryComponent } from "./project-entry.component";

describe("ProjectEntryComponent", () => {
  let fixture: ComponentFixture<ProjectEntryComponent>;
  const getMy = vi.fn();
  const assign = vi.fn();
  const apply = vi.fn();

  beforeEach(async () => {
    getMy.mockReset();
    assign.mockReset();
    apply.mockReset();
    getMy.mockReturnValue(of({ results: [{ id: 88, name: "Мой проект" }] }));
    await TestBed.configureTestingModule({
      imports: [ProjectEntryComponent],
      providers: [
        provideRouter([]),
        { provide: ProjectRepositoryPort, useValue: { getMy } },
        { provide: AssignProjectProgramUseCase, useValue: { execute: assign } },
        { provide: ApplyProjectToProgramUseCase, useValue: { execute: apply } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(ProjectEntryComponent);
    fixture.componentRef.setInput("programId", 12);
  });

  async function dialog(): Promise<HTMLElement> {
    fixture.detectChanges();
    await fixture.whenStable();
    const overlay = TestBed.inject(OverlayContainer).getContainerElement();
    // The modal attaches its portal on the next timer after view initialization.
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(overlay.querySelector('[role="dialog"]')).not.toBeNull();
    });
    return overlay;
  }

  it("запрашивает исходники без записи и закрывается по отмене", async () => {
    const close = vi.fn();
    fixture.componentInstance.close.subscribe(close);
    const overlay = await dialog();
    expect(getMy.mock.calls[0][0].get("application_sources")).toBe("true");
    expect(overlay.querySelector("fieldset label")?.textContent).toContain("Мой проект");
    const cancel = Array.from(overlay.querySelectorAll("button")).find(
      button => button.textContent?.trim() === "Отмена",
    );
    cancel?.click();
    expect(close).toHaveBeenCalledOnce();
    expect(assign).not.toHaveBeenCalled();
    expect(apply).not.toHaveBeenCalled();
  });

  it("создаёт по названию без ответов и игнорирует повторную отправку до ответа", async () => {
    const response = new Subject();
    apply.mockReturnValue(response);
    const navigate = vi.spyOn(TestBed.inject(Router), "navigate").mockResolvedValue(true);
    await dialog();
    const widget = fixture.componentInstance;
    widget.creating.set(true);
    widget.name.setValue("  Новый проект  ");
    const first = widget.submit();
    await widget.submit();
    expect(apply).toHaveBeenCalledExactlyOnceWith(12, {
      project: { name: "Новый проект" },
      programFieldValues: [],
    });
    response.next(ok({ projectId: 55, programLinkId: 700 }));
    await first;
    expect(navigate).toHaveBeenCalledExactlyOnceWith(["/office/projects/55/edit"], {
      queryParams: { editingStep: "additional", fromProgram: true, programLinkId: 700 },
    });
  });

  it("выбирает существующий исходник и открывает конкурсную копию", async () => {
    assign.mockReturnValue(of(ok({ newProjectId: 415, programLinkId: 214 })));
    const navigate = vi.spyOn(TestBed.inject(Router), "navigate").mockResolvedValue(true);
    await dialog();
    fixture.componentInstance.selection.set(88);
    await fixture.componentInstance.submit();
    expect(assign).toHaveBeenCalledExactlyOnceWith(88, 12);
    expect(navigate).toHaveBeenCalledExactlyOnceWith(["/office/projects/415/edit"], {
      queryParams: { editingStep: "additional", fromProgram: true, programLinkId: 214 },
    });
    expect(apply).not.toHaveBeenCalled();
  });

  it("после сдачи в другой вкладке открывает тот же проект для чтения", async () => {
    apply.mockReturnValue(
      of(
        fail({
          kind: "apply_project_to_program_error",
          cause: new HttpErrorResponse({
            status: 400,
            error: { project_id: 55, program_link_id: 700, submitted: true },
          }),
        }),
      ),
    );
    const navigate = vi.spyOn(TestBed.inject(Router), "navigate").mockResolvedValue(true);
    await dialog();
    fixture.componentInstance.creating.set(true);
    fixture.componentInstance.name.setValue("Вторая вкладка");
    await fixture.componentInstance.submit();
    expect(navigate).toHaveBeenCalledExactlyOnceWith(["/office/projects/55"], {
      queryParams: { programLinkId: 700 },
    });
  });
});
