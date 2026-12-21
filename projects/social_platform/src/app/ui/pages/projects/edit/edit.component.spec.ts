/** @format */

import { ComponentFixture, TestBed } from "@angular/core/testing";
import { ProjectEditComponent } from "./edit.component";
import { ProjectNavigationComponent } from "./components/project-navigation/project-navigation.component";
import { DesktopLayoutService } from "@uilib";
import { provideRouter } from "@angular/router";
import { ReactiveFormsModule, FormBuilder } from "@angular/forms";
import { provideNgxMask } from "ngx-mask";
import { signal } from "@angular/core";
import { ProjectFormService } from "@api/project/facades/edit/project-form.service";
import { ProjectVacancyService } from "@api/project/facades/edit/project-vacancy.service";
import { ProjectVacancyUIService } from "@api/project/facades/edit/ui/project-vacancy-ui.service";
import { ProjectTeamService } from "@api/project/facades/edit/project-team.service";
import { ProjectTeamUIService } from "@api/project/facades/edit/ui/project-team-ui.service";
import { ProjectAdditionalService } from "@api/project/facades/edit/project-additional.service";
import { ProjectGoalService } from "@api/project/facades/edit/project-goals.service";
import { ProjectAchievementsService } from "@api/project/facades/edit/project-achievements.service";
import { ProjectPartnerService } from "@api/project/facades/edit/project-partner.service";
import { ProjectResourceService } from "@api/project/facades/edit/project-resources.service";
import { ProjectsEditInfoService } from "@api/project/facades/edit/projects-edit-info.service";
import { ProjectsEditUIInfoService } from "@api/project/facades/edit/ui/projects-edit-ui-info.service";
import { TooltipInfoService } from "@api/tooltip/tooltip-info.service";
import { ToggleFieldsInfoService } from "@api/toggle-fields/toggle-fields-info.service";
import { ProjectStepService } from "@api/project/project-step.service";
import { ProjectCoverResetService } from "@api/project/facades/edit/project-cover-reset.service";

describe("ProjectEditComponent", () => {
  let component: ProjectEditComponent;
  let fixture: ComponentFixture<ProjectEditComponent>;

  beforeEach(async () => {
    const fb = new FormBuilder();
    const projectsEditInfoServiceSpy = {
      initializationEditInfo: vi.fn(),
      loadProgramTagsAndProject: vi.fn(),
      destroy: vi.fn(),
      deleteProject: vi.fn(),
      saveProjectAsPublished: vi.fn(),
      saveProjectAsDraft: vi.fn(),
      submitProjectForm: vi.fn(),
      closeSendingDescisionModal: vi.fn(),
      projectForm: fb.group({ name: [""] }),
      additionalForm: fb.group({}),
      profileId: signal(0),
      projSubmitInitiated: signal(false),
      projFormIsSubmittingAsPublished: signal(false),
      projFormIsSubmittingAsDraft: signal(false),
      isCompetitive: signal(false),
      submitted: signal(false),
      isStepVisible: vi.fn(() => true),
      programFieldsInMain: signal(false),
      additionalUploading: signal(false),
      projectLinkQuery: signal({}),
      activeProgramLinkId: signal<number | null>(null),
    };

    const projectsEditUIInfoServiceSpy = {
      fromProgram: signal(false),
      fromProgramOpen: signal(false),
      isProjectAssignToProgram: signal(false),
      isProjectBoundToProgram: signal(false),
      isCompleted: signal(false),
      isSendDescisionLate: signal(false),
      isSendDescisionToPartnerProgramProject: signal(false),
      errorModalMessage: signal(""),
      onEditClicked: signal(false),
      warningModalSeen: signal(false),
      applyCloseWarningModal: vi.fn(),
    };

    const projectStepServiceSpy = {
      currentStep: signal(0),
      navigateToStep: vi.fn(),
    };

    const projectVacancyUIServiceSpy = {
      vacancyForm: fb.group({}),
    };

    const projectGoalServiceSpy = {
      reset: vi.fn(),
    };

    const emptySpy = { execute: vi.fn() };

    await TestBed.configureTestingModule({
      imports: [ReactiveFormsModule, ProjectEditComponent],
      providers: [provideNgxMask(), provideRouter([])],
    })
      .overrideComponent(ProjectEditComponent, {
        remove: {
          providers: [
            ProjectCoverResetService,
            ProjectsEditInfoService,
            ProjectsEditUIInfoService,
            ProjectStepService,
            ProjectVacancyUIService,
            ProjectGoalService,
            ProjectFormService,
            ProjectVacancyService,
            ProjectTeamService,
            ProjectTeamUIService,
            ProjectAdditionalService,
            ProjectAchievementsService,
            ProjectPartnerService,
            ProjectResourceService,
            TooltipInfoService,
            ToggleFieldsInfoService,
          ],
        },
        add: {
          providers: [
            { provide: ProjectCoverResetService, useValue: { pending: signal(false) } },
            {
              provide: ProjectsEditInfoService,
              useValue: projectsEditInfoServiceSpy,
            },
            {
              provide: ProjectsEditUIInfoService,
              useValue: projectsEditUIInfoServiceSpy,
            },
            {
              provide: ProjectStepService,
              useValue: projectStepServiceSpy,
            },
            {
              provide: ProjectVacancyUIService,
              useValue: projectVacancyUIServiceSpy,
            },
            {
              provide: ProjectGoalService,
              useValue: projectGoalServiceSpy,
            },
            { provide: ProjectFormService, useValue: emptySpy },
            { provide: ProjectVacancyService, useValue: emptySpy },
            { provide: ProjectTeamService, useValue: emptySpy },
            { provide: ProjectTeamUIService, useValue: emptySpy },
            { provide: ProjectAdditionalService, useValue: emptySpy },
            { provide: ProjectAchievementsService, useValue: emptySpy },
            { provide: ProjectPartnerService, useValue: emptySpy },
            { provide: ProjectResourceService, useValue: emptySpy },
            { provide: TooltipInfoService, useValue: emptySpy },
            { provide: ToggleFieldsInfoService, useValue: emptySpy },
          ],
        },
      })
      .compileComponents();
  });

  beforeEach(() => {
    fixture = TestBed.createComponent(ProjectEditComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it("should create", () => {
    expect(component).toBeTruthy();
    expect(fixture.nativeElement.querySelector("a.project__back[href]")).toBeTruthy();
  });

  it("включает оформление анкеты по проверенной связи даже без параметра в адресе", () => {
    const facade = fixture.debugElement.injector.get(ProjectsEditInfoService);
    expect(facade.projectLinkQuery()).toEqual({});
    expect(fixture.nativeElement.classList.contains("program-application-editor")).toBe(false);
    facade.activeProgramLinkId.set(905);
    fixture.detectChanges();
    expect(fixture.nativeElement.classList.contains("program-application-editor")).toBe(true);
    facade.activeProgramLinkId.set(null);
    fixture.detectChanges();
    expect(fixture.nativeElement.classList.contains("program-application-editor")).toBe(false);
  });

  it("на любом шаге блокирует сохранение старой обложки во время reset", () => {
    fixture.debugElement.injector.get(ProjectCoverResetService).pending.set(true);
    fixture.detectChanges();
    const buttons = fixture.nativeElement.querySelectorAll(
      ".project__save button:not(.button--red)",
    );
    expect(buttons).toHaveLength(2);
    expect([...buttons].every((button: HTMLButtonElement) => button.disabled)).toBe(true);
  });

  it("делает кнопку черновика заявки недоступной во время сохранения", () => {
    const facade = fixture.debugElement.injector.get(ProjectsEditInfoService);
    const savingDraft = facade.projFormIsSubmittingAsDraft as ReturnType<typeof signal<boolean>>;
    facade.activeProgramLinkId.set(905);
    fixture.detectChanges();
    const button = fixture.nativeElement.querySelector(
      ".project__save button.button--outline",
    ) as HTMLButtonElement;
    expect(button.disabled).toBe(false);

    savingDraft.set(true);
    fixture.detectChanges();
    expect(button.disabled).toBe(true);
    expect(button.getAttribute("aria-busy")).toBe("true");

    savingDraft.set(false);
    fixture.detectChanges();
    expect(button.disabled).toBe(false);
  });

  it("uses canonical competition/submitted state for the primary action label", () => {
    const facade = fixture.debugElement.injector.get(ProjectsEditInfoService);
    // Mutable test signals stand in for the facade's canonical readonly signals.
    (facade.isCompetitive as ReturnType<typeof signal<boolean>>).set(true);
    fixture.detectChanges();
    expect(
      fixture.nativeElement.querySelector(".project__save .button--inline:not(.button--red)")
        .textContent,
    ).toContain("сдать проект");
    (facade.submitted as ReturnType<typeof signal<boolean>>).set(true);
    fixture.detectChanges();
    expect(
      fixture.nativeElement
        .querySelector(".project__save .button--inline:not(.button--red)")
        .textContent.trim(),
    ).toBe("сохранить");
  });
});

describe("Шаги редактирования проекта", () => {
  it("выводит доступные с клавиатуры кнопки без отправки формы и отмечает текущий шаг", () => {
    const currentStep = signal("main");
    TestBed.configureTestingModule({
      imports: [ProjectNavigationComponent],
      providers: [
        { provide: DesktopLayoutService, useValue: { desktop: signal(true) } },
        { provide: ProjectStepService, useValue: { currentStep } },
      ],
    });
    const fixture = TestBed.createComponent(ProjectNavigationComponent);
    fixture.componentRef.setInput("navItems", [
      { step: "main", label: "основные данные", src: "settings" },
      { step: "team", label: "команда", src: "users" },
    ]);
    fixture.componentInstance.stepChange.subscribe(step => currentStep.set(step));
    fixture.detectChanges();
    const buttons = fixture.nativeElement.querySelectorAll("nav button[type=button]");
    expect(buttons).toHaveLength(2);
    expect(buttons[0].getAttribute("aria-current")).toBe("step");
    buttons[1].click();
    fixture.detectChanges();
    expect(currentStep()).toBe("team");
    expect(buttons[0].hasAttribute("aria-current")).toBe(false);
    expect(buttons[1].getAttribute("aria-current")).toBe("step");
  });
});
