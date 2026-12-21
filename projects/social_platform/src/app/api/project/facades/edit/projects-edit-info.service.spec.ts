/** @format */

import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { FormBuilder, FormControl, Validators } from "@angular/forms";
import { ActivatedRoute, provideRouter, Router } from "@angular/router";
import { BehaviorSubject, of, Subject, throwError } from "rxjs";
import { HttpErrorResponse } from "@angular/common/http";
import { stripNullish } from "@utils/stripNull";
import { NavService } from "@api/shared/nav.service";
import { SearchesService } from "@api/searches/searches.service";
import { ProjectStepService } from "@api/project/project-step.service";
import { LoggerService } from "@core/lib/services/logger/logger.service";
import { SnackbarService } from "@domain/shared/snackbar.service";
import { SkillsRepositoryPort } from "@domain/skills/ports/skills.repository.port";
import { IndustryRepositoryPort } from "@domain/industry/ports/industry.repository.port";
import { ProgramRepositoryPort } from "@domain/program/ports/program.repository.port";
import { ProjectProgramRepositoryPort } from "@domain/project/ports/project-program.repository.port";
import { programLinkFields } from "@domain/project/program-link-fields.fixture";
import { ProgramLinkFields } from "@domain/project/program-link-fields.model";
import { Project } from "@domain/project/project.model";
import { fail, ok } from "@domain/shared/result.type";
import { AssignProjectProgramUseCase } from "@api/program/use-cases/assign-project-program";
import { DeleteProjectUseCase } from "../../use-cases/delete-project.use-case";
import { UpdateFormUseCase } from "../../use-cases/update-form.use-case";
import { ProjectAdditionalService } from "./project-additional.service";
import { ProjectFormService } from "./project-form.service";
import { ProjectGoalService } from "./project-goals.service";
import { ProjectPartnerService } from "./project-partner.service";
import { ProjectResourceService } from "./project-resources.service";
import { ProjectAchievementsService } from "./project-achievements.service";
import { ProjectContactsService } from "./project-contacts.service";
import { ProjectVacancyService } from "./project-vacancy.service";
import { ProjectsEditUIInfoService } from "./ui/projects-edit-ui-info.service";
import { ProjectVacancyUIService } from "./ui/project-vacancy-ui.service";
import { ProjectTeamUIService } from "./ui/project-team-ui.service";
import { ProjectsEditInfoService } from "./projects-edit-info.service";

describe("ProjectsEditInfoService canonical relation integration", () => {
  let service: ProjectsEditInfoService;
  let additional: ProjectAdditionalService;
  let params: BehaviorSubject<{ projectId: string }>;
  let query: BehaviorSubject<Record<string, unknown>>;
  let data: BehaviorSubject<Record<string, unknown>>;
  const repo = { getProgramLinkFields: vi.fn(), updateProgramLinkFields: vi.fn() };
  const programRepo = { submitCompettetiveProject: vi.fn() };
  const update = { execute: vi.fn() };
  const assign = { execute: vi.fn() };
  const step = { currentStep: signal("additional"), setStepFromRoute: vi.fn() };
  const ui = {
    leaderId: signal(1),
    isProjectAssignToProgram: signal(false),
    fromProgram: signal(""),
    fromProgramOpen: signal(false),
    hasSeenFromProgramModal: vi.fn(() => false),
    markSeenFromProgramModal: vi.fn(),
    applySendDescision: vi.fn(),
    applyCloseSendDescisionModal: vi.fn(),
    applyOpenSendDescisionLateModal: vi.fn(),
    applyOpenAssignProjectModal: vi.fn(),
  };

  it("не сохраняет прежний URL обложки параллельно серверному сбросу", () => {
    TestBed.inject(ProjectFormService).coverResetPending = true;
    service.saveProjectAsDraft();
    service.saveProjectAsPublished();
    service.submitProjectForm();
    expect(update.execute).not.toHaveBeenCalled();
    expect(repo.updateProgramLinkFields).not.toHaveBeenCalled();
    expect(programRepo.submitCompettetiveProject).not.toHaveBeenCalled();
  });
  function project(id = 55): Project {
    // The embedded legacy program is deliberately B. Explicit route link A is authoritative.
    return {
      id,
      partnerProgram: {
        programId: 99,
        programLinkId: 900,
        canSubmit: false,
        programFields: [{ name: "legacy", options: ["WRONG PROGRAM"] }],
        programFieldValues: [{ fieldName: "case", value: "WRONG PROGRAM" }],
      },
      collaborators: [],
      vacancies: [],
    } as unknown as Project;
  }

  beforeEach(() => {
    const fb = new FormBuilder();
    const form = fb.group({ draft: [true], name: ["Project"], partnerProgramId: [99] });
    params = new BehaviorSubject({ projectId: "55" });
    query = new BehaviorSubject<Record<string, unknown>>({
      programLinkId: "700",
      fromProgram: true,
    });
    data = new BehaviorSubject<Record<string, unknown>>({ data: [project(), [], [], [], []] });
    repo.getProgramLinkFields.mockReset().mockReturnValue(of(programLinkFields()));
    repo.updateProgramLinkFields.mockReset().mockReturnValue(of(undefined));
    programRepo.submitCompettetiveProject.mockReset().mockReturnValue(of({}));
    update.execute.mockReset().mockReturnValue(of(ok(project())));
    assign.execute.mockReset().mockReturnValue(of(ok({ newProjectId: 55 })));
    ui.applySendDescision.mockClear();
    ui.applyCloseSendDescisionModal.mockClear();
    ui.applyOpenSendDescisionLateModal.mockClear();
    ui.applyOpenAssignProjectModal.mockClear();
    step.setStepFromRoute.mockClear();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        ProjectsEditInfoService,
        ProjectAdditionalService,
        {
          provide: ActivatedRoute,
          useValue: {
            params,
            queryParams: query,
            data,
            snapshot: {
              params: { projectId: "55" },
              paramMap: { get: () => "55" },
              queryParams: query.value,
            },
          },
        },
        { provide: NavService, useValue: { setNavTitle: vi.fn() } },
        { provide: SearchesService, useValue: { inlineSkills: signal([]) } },
        { provide: ProjectStepService, useValue: step },
        { provide: LoggerService, useValue: { error: vi.fn() } },
        { provide: SnackbarService, useValue: { error: vi.fn(), success: vi.fn() } },
        { provide: IndustryRepositoryPort, useValue: { industries: signal([]) } },
        { provide: SkillsRepositoryPort, useValue: { getSkillsNested: () => of([]) } },
        {
          provide: ProjectFormService,
          useValue: {
            getForm: () => form,
            getFormValue: () => form.value,
            achievements: fb.array([]),
            links: fb.array([]),
            initializeProjectData: vi.fn(),
            clearAllValidationErrors: vi.fn(),
          },
        },
        {
          provide: ProjectAchievementsService,
          useValue: { syncAchievementsItems: vi.fn(), clearAllAchievementsErrors: vi.fn() },
        },
        { provide: ProjectContactsService, useValue: { syncLinksItems: vi.fn() } },
        {
          provide: ProjectGoalService,
          useValue: { goals: fb.array([]), initializeGoalsFromProject: vi.fn() },
        },
        {
          provide: ProjectPartnerService,
          useValue: { partners: fb.array([]), initializePartnerFromProject: vi.fn() },
        },
        {
          provide: ProjectResourceService,
          useValue: { resources: fb.array([]), initializeResourcesFromProject: vi.fn() },
        },
        {
          provide: ProjectTeamUIService,
          useValue: {
            applySetInvites: vi.fn(),
            applySetCollaborators: vi.fn(),
            applyCloseInviteModal: vi.fn(),
          },
        },
        {
          provide: ProjectVacancyUIService,
          useValue: {
            applySetVacancies: vi.fn(),
            isDirty: () => false,
            applyValidateForm: () => false,
          },
        },
        { provide: ProjectVacancyService, useValue: {} },
        { provide: ProjectsEditUIInfoService, useValue: ui },
        { provide: AssignProjectProgramUseCase, useValue: assign },
        { provide: DeleteProjectUseCase, useValue: {} },
        { provide: UpdateFormUseCase, useValue: update },
        { provide: ProjectProgramRepositoryPort, useValue: repo },
        { provide: ProgramRepositoryPort, useValue: programRepo },
      ],
    });
    vi.spyOn(TestBed.inject(Router), "navigateByUrl").mockResolvedValue(true);
    service = TestBed.inject(ProjectsEditInfoService);
    additional = TestBed.inject(ProjectAdditionalService);
  });

  it("keeps hidden project sections out of writes and preserves their saved form values", () => {
    const sections = { partners: false, achievements: false, vacancies: false, programData: false };
    repo.getProgramLinkFields.mockReturnValue(of(programLinkFields({ fields: [], sections })));
    service.projectForm.addControl("achievements", service.achievements);
    service.achievements.push(new FormControl("", Validators.required));
    service.loadProgramTagsAndProject();

    expect(service.isStepVisible("contacts")).toBe(false);
    expect(service.isStepVisible("achievements")).toBe(false);
    expect(service.isStepVisible("vacancies")).toBe(false);
    expect(service.isStepVisible("additional")).toBe(false);
    service.saveProjectAsDraft();

    expect(update.execute).toHaveBeenCalledExactlyOnceWith({
      id: 55,
      data: { name: "Project", draft: true },
    });
    expect(service.achievements.getRawValue()).toEqual([""]);
  });

  it("keeps the active case accessible on the main step when the program data tab is hidden", () => {
    const snapshot = programLinkFields();
    repo.getProgramLinkFields.mockReturnValue(
      of(
        programLinkFields({
          fields: [snapshot.fields[0]],
          sections: { partners: true, achievements: true, vacancies: true, programData: false },
        }),
      ),
    );
    service.loadProgramTagsAndProject();
    expect(service.isStepVisible("additional")).toBe(false);
    expect(service.programFieldsInMain()).toBe(true);
    expect(service.additionalForm.get("case")?.hasError("required")).toBe(true);
    service.saveProjectAsPublished();
    expect(step.setStepFromRoute).toHaveBeenLastCalledWith("main");
  });

  it("does not save any program answers from a shared project's generic editor", () => {
    const shared = project();
    shared.partnerProgram!.programLinkCount = 2;
    query.next({});
    data.next({ data: [shared, [], [], [], []] });
    service.loadProgramTagsAndProject();

    expect(service.isStepVisible("additional")).toBe(false);
    expect(service.isStepVisible("achievements")).toBe(true);
    service.saveProjectAsDraft();
    expect(repo.getProgramLinkFields).not.toHaveBeenCalled();
    expect(repo.updateProgramLinkFields).not.toHaveBeenCalled();
    expect(update.execute).toHaveBeenCalledExactlyOnceWith({
      id: 55,
      data: { name: "Project", draft: true },
    });
  });

  it("открывает заявку без общей подсказки, сохраняя возврат и подсказку для старого входа", () => {
    ui.markSeenFromProgramModal.mockClear();
    service.initializationEditInfo();
    expect(ui.fromProgram()).toBeTruthy();
    expect(ui.fromProgramOpen()).toBe(false);
    expect(ui.markSeenFromProgramModal).not.toHaveBeenCalled();
    query.next({ fromProgram: true, editingStep: "additional" });
    expect(ui.fromProgramOpen()).toBe(true);
    expect(ui.markSeenFromProgramModal).toHaveBeenCalledTimes(1);
  });

  it("initializes from GET A, not embedded B, and fromProgram reload never chooses a case", () => {
    service.loadProgramTagsAndProject();
    expect(repo.getProgramLinkFields).toHaveBeenCalledExactlyOnceWith(700);
    expect(service.additionalForm).toBe(additional.getAdditionalForm());
    expect(service.additionalForm.get("case")?.value).toBe("");
    expect(service.additionalForm.get("legacy")).toBeNull();
    query.next({ ...query.value, editingStep: "main" });
    expect(repo.getProgramLinkFields).toHaveBeenCalledTimes(1);
  });

  it("draft without case PUTs only A and continues project save", () => {
    service.loadProgramTagsAndProject();
    service.saveProjectAsDraft();
    expect(repo.updateProgramLinkFields.mock.calls[0][0]).toBe(700);
    expect(
      repo.updateProgramLinkFields.mock.calls[0][1].some(
        (value: { fieldId: number }) => value.fieldId === 5,
      ),
    ).toBe(false);
    expect(update.execute).toHaveBeenCalledOnce();
    expect(update.execute).toHaveBeenCalledWith({ id: 55, data: { name: "Project", draft: true } });
    expect(service.projectForm.get("partnerProgramId")?.value).toBe(99);
    expect(programRepo.submitCompettetiveProject).not.toHaveBeenCalled();
  });

  it("черновик передаёт обе явные очистки одним запросом", () => {
    service.loadProgramTagsAndProject();
    service.projectForm.addControl("presentationAddress", new FormControl(""));
    service.projectForm.addControl("coverImageAddress", new FormControl(""));
    service.saveProjectAsDraft();
    expect(update.execute).toHaveBeenCalledExactlyOnceWith({
      id: 55,
      data: { name: "Project", draft: true, presentationAddress: "", coverImageAddress: "" },
    });
  });

  it("публикация ждёт подтверждения очистки, затем не отправляет запрещённые backend пустые поля", () => {
    service.loadProgramTagsAndProject();
    service.additionalForm.get("case")!.setValue("B");
    service.projectForm.addControl("presentationAddress", new FormControl(""));
    service.projectForm.addControl("coverImageAddress", new FormControl("new-cover.png"));
    service.projectForm.get("draft")!.setValue(false);
    const cleanup = new Subject<ReturnType<typeof ok<Project>>>();
    update.execute.mockReturnValueOnce(cleanup);
    service.submitProjectForm();
    expect(update.execute).toHaveBeenCalledExactlyOnceWith({
      id: 55,
      data: { presentationAddress: "", draft: true },
    });
    expect(TestBed.inject(SnackbarService).success).not.toHaveBeenCalled();
    cleanup.next(ok(project()));
    cleanup.complete();
    expect(update.execute).toHaveBeenNthCalledWith(2, {
      id: 55,
      data: { name: "Project", draft: false, coverImageAddress: "new-cover.png" },
    });
    expect(service.projectForm.get("presentationAddress")!.value).toBe("");
    expect(TestBed.inject(SnackbarService).success).toHaveBeenCalledOnce();
  });

  it.each(["network", "unknown"])(
    "ошибка очистки %s прерывает публикацию без ложного успеха",
    kind => {
      service.loadProgramTagsAndProject();
      service.additionalForm.get("case")!.setValue("B");
      service.projectForm.addControl("presentationAddress", new FormControl(""));
      service.projectForm.addControl("coverImageAddress", new FormControl(""));
      service.projectForm.get("draft")!.setValue(false);
      update.execute.mockReturnValueOnce(of(fail({ kind, status: 0 })));
      service.submitProjectForm();
      expect(update.execute).toHaveBeenCalledExactlyOnceWith({
        id: 55,
        data: { presentationAddress: "", coverImageAddress: "", draft: true },
      });
      expect(service.projFormIsSubmitting$().status).toBe("failure");
      expect(TestBed.inject(SnackbarService).success).not.toHaveBeenCalled();
      expect(TestBed.inject(SnackbarService).error).toHaveBeenCalledOnce();
    },
  );

  it("уничтожение редактора во время очистки отменяет последующую публикацию", () => {
    service.loadProgramTagsAndProject();
    service.additionalForm.get("case")!.setValue("B");
    service.projectForm.addControl("presentationAddress", new FormControl(""));
    service.projectForm.get("draft")!.setValue(false);
    const cleanup = new Subject<ReturnType<typeof ok<Project>>>();
    update.execute.mockReturnValueOnce(cleanup);
    service.submitProjectForm();
    TestBed.resetTestingModule();
    cleanup.next(ok(project()));
    expect(update.execute).toHaveBeenCalledOnce();
  });

  it("empty case blocks publish; selected case PUT/submit both use A", () => {
    service.loadProgramTagsAndProject();
    service.saveProjectAsPublished();
    expect(service.additionalForm.get("case")?.touched).toBe(true);
    expect(repo.updateProgramLinkFields).not.toHaveBeenCalled();
    expect(programRepo.submitCompettetiveProject).not.toHaveBeenCalled();
    service.additionalForm.get("case")?.setValue("B");
    service.saveProjectAsPublished();
    expect(ui.applySendDescision).toHaveBeenCalledOnce();
    service.closeSendingDescisionModal();
    expect(repo.updateProgramLinkFields.mock.calls[0][0]).toBe(700);
    expect(programRepo.submitCompettetiveProject).toHaveBeenCalledExactlyOnceWith(700);
    expect(update.execute).toHaveBeenCalledOnce();
    expect(service.isCompetitive()).toBe(true);
    expect(update.execute).toHaveBeenCalledWith({
      id: 55,
      data: { name: "Project", draft: true },
    });
  });

  it("дожидается сохранения проекта и не отправляет заявку при ошибке, повтор возможен", () => {
    const pending = new Subject<ReturnType<typeof ok<Project>> | ReturnType<typeof fail>>();
    update.execute.mockReturnValueOnce(pending);
    service.loadProgramTagsAndProject();
    service.additionalForm.get("case")!.setValue("B");
    service.saveProjectAsPublished();
    service.closeSendingDescisionModal();
    expect(update.execute).toHaveBeenCalledOnce();
    expect(programRepo.submitCompettetiveProject).not.toHaveBeenCalled();
    expect(repo.updateProgramLinkFields).not.toHaveBeenCalled();
    pending.next(fail({ kind: "unknown", cause: new Error("Сохранение недоступно") }));
    pending.complete();
    expect(programRepo.submitCompettetiveProject).not.toHaveBeenCalled();
    expect(additional.submitted()).toBe(false);
    expect(service.projFormIsSubmittingAsPublished()).toBe(false);
    expect(TestBed.inject(SnackbarService).success).not.toHaveBeenCalled();
    service.saveProjectAsPublished();
    service.closeSendingDescisionModal();
    expect(update.execute).toHaveBeenCalledTimes(2);
    expect(programRepo.submitCompettetiveProject).toHaveBeenCalledExactlyOnceWith(700);
    expect(additional.submitted()).toBe(true);
  });

  it("смена ссылки во время записи проекта отменяет сдачу старой заявки", () => {
    const pending = new Subject<ReturnType<typeof ok<Project>>>();
    update.execute.mockReturnValueOnce(pending);
    service.loadProgramTagsAndProject();
    service.additionalForm.get("case")!.setValue("B");
    service.saveProjectAsPublished();
    service.closeSendingDescisionModal();
    expect(update.execute).toHaveBeenCalledOnce();
    query.next({ programLinkId: "900" });
    pending.next(ok(project()));
    pending.complete();
    expect(repo.updateProgramLinkFields).not.toHaveBeenCalled();
    expect(programRepo.submitCompettetiveProject).not.toHaveBeenCalled();
    expect(TestBed.inject(SnackbarService).success).not.toHaveBeenCalled();
  });

  it("не перезаписывает описание и презентацию из анкеты скрытыми общими полями", () => {
    service.loadProgramTagsAndProject();
    service.projectForm.addControl("description", new FormControl("Старое описание"));
    service.projectForm.addControl("presentationAddress", new FormControl("old.pdf"));
    service.additionalForm.addControl("project_description", new FormControl("Новый ответ"));
    service.additionalForm.addControl("project_presentation", new FormControl("new.pdf"));
    service.additionalForm.get("case")!.setValue("B");
    service.saveProjectAsPublished();
    service.closeSendingDescisionModal();
    expect(update.execute).toHaveBeenCalledExactlyOnceWith({
      id: 55,
      data: { name: "Project", draft: true },
    });
    expect(programRepo.submitCompettetiveProject).toHaveBeenCalledExactlyOnceWith(700);
  });

  it("проверяет видимое описание анкеты вместо скрытого в неконкурсной программе", () => {
    repo.getProgramLinkFields.mockReturnValue(of(programLinkFields({ isCompetitive: false })));
    service.loadProgramTagsAndProject();
    const description = new FormControl("", Validators.required);
    service.projectForm.addControl("description", description);
    const answer = new FormControl("", Validators.required);
    service.additionalForm.addControl("project_description", answer);
    service.additionalForm.get("case")!.setValue("B");
    service.saveProjectAsPublished();
    expect(answer.hasError("required")).toBe(true);
    expect(repo.updateProgramLinkFields).not.toHaveBeenCalled();
    answer.setValue("Ответ команды");
    service.saveProjectAsPublished();
    expect(description.valid).toBe(true);
    expect(repo.updateProgramLinkFields).toHaveBeenCalledOnce();
    expect(update.execute).toHaveBeenCalledOnce();
    expect(update.execute.mock.calls[0][0].data).not.toHaveProperty("description");
    expect(programRepo.submitCompettetiveProject).not.toHaveBeenCalled();
    service.additionalForm.removeControl("project_description");
    data.next({ data: [{ ...project(), partnerProgram: null }, [], [], [], []] });
    query.next({});
    service.saveProjectAsPublished();
    expect(description.hasError("required")).toBe(true);
    expect(update.execute).toHaveBeenCalledOnce();
  });

  it("проверяет анкету конкретной заявки и возвращает общие требования вне программы", () => {
    const region = new FormControl("", Validators.required);
    service.projectForm.addControl("region", region);
    service.loadProgramTagsAndProject();
    service.additionalForm.get("case")!.setValue("B");
    service.saveProjectAsPublished();
    expect(region.valid).toBe(true);
    expect(ui.applySendDescision).toHaveBeenCalledOnce();
    repo.getProgramLinkFields.mockReturnValue(
      of(programLinkFields({ programLinkId: 900, isCompetitive: false })),
    );
    query.next({ programLinkId: "900" });
    service.saveProjectAsPublished();
    expect(region.valid).toBe(true);
    data.next({ data: [{ ...project(), partnerProgram: null }, [], [], [], []] });
    query.next({});
    service.saveProjectAsPublished();
    expect(region.hasError("required")).toBe(true);
  });

  it("сохраняет неконкурсную заявку без пустых общих полей, но проверяет длину ответа", () => {
    repo.getProgramLinkFields.mockReturnValue(of(programLinkFields({ isCompetitive: false })));
    service.loadProgramTagsAndProject();
    // У новой заявки обложки ещё не было. Пустое поле не является командой удалить файл.
    vi.spyOn(TestBed.inject(ProjectFormService), "getFormValue").mockImplementation(() =>
      stripNullish(service.projectForm.value),
    );
    for (const key of ["region", "industryId", "coverImageAddress", "targetAudience", "problem"]) {
      service.projectForm.addControl(key, new FormControl("", Validators.required));
    }
    service.additionalForm.get("case")!.setValue("B");
    const problem = service.projectForm.get("problem")!;
    problem.addValidators(Validators.maxLength(400));
    problem.setValue("x".repeat(401));
    service.saveProjectAsPublished();
    expect(problem.hasError("maxlength")).toBe(true);
    expect(repo.updateProgramLinkFields).not.toHaveBeenCalled();
    expect(update.execute).not.toHaveBeenCalled();
    problem.setValue("");
    service.saveProjectAsPublished();
    expect(repo.updateProgramLinkFields).toHaveBeenCalledOnce();
    expect(update.execute).toHaveBeenCalledExactlyOnceWith({
      id: 55,
      data: { name: "Project", draft: false },
    });
    expect(programRepo.submitCompettetiveProject).not.toHaveBeenCalled();
  });

  it("mismatched GET project blocks draft PUT and main save", () => {
    repo.getProgramLinkFields.mockReturnValue(of(programLinkFields({ projectId: 99 })));
    service.loadProgramTagsAndProject();
    service.saveProjectAsDraft();
    expect(additional.loadFailed()).toBe(true);
    expect(repo.updateProgramLinkFields).not.toHaveBeenCalled();
    expect(update.execute).not.toHaveBeenCalled();
  });

  it("после конкурсной сдачи не пишет в зафиксированный проект или его поля", () => {
    const snapshot = programLinkFields({ submitted: true });
    snapshot.fields[0].value = "B";
    repo.getProgramLinkFields.mockReturnValue(of(snapshot));
    service.loadProgramTagsAndProject();
    service.saveProjectAsPublished();
    expect(service.additionalForm.disabled).toBe(true);
    expect(repo.updateProgramLinkFields).not.toHaveBeenCalled();
    expect(programRepo.submitCompettetiveProject).not.toHaveBeenCalled();
    service.saveProjectAsDraft();
    expect(update.execute).not.toHaveBeenCalled();
  });

  it("query-only relation change cancels old GET and uses exact new link", () => {
    const old = new Subject<ProgramLinkFields>();
    repo.getProgramLinkFields
      .mockReturnValueOnce(old)
      .mockReturnValue(of(programLinkFields({ programLinkId: 800, fields: [] })));
    service.loadProgramTagsAndProject();
    query.next({ programLinkId: "800" });
    expect(old.observed).toBe(false);
    old.next(programLinkFields());
    expect(repo.getProgramLinkFields.mock.calls).toEqual([[700], [800]]);
    expect(service.activeProgramLinkId()).toBe(800);
    expect(additional.partnerProgramFields()).toEqual([]);
  });

  it("route project change waits for matching resolver data and cancels old GET immediately", () => {
    const old = new Subject<ProgramLinkFields>();
    repo.getProgramLinkFields
      .mockReturnValueOnce(old)
      .mockReturnValue(of(programLinkFields({ projectId: 56 })));
    service.loadProgramTagsAndProject();
    expect(service.invitationProject()?.id).toBe(55);
    expect(service.invitationProject()?.partnerProgram.programId).toBe(99);
    params.next({ projectId: "56" });
    expect(service.invitationProject()).toBeNull();
    expect(TestBed.inject(ProjectTeamUIService).applyCloseInviteModal).toHaveBeenCalledOnce();
    expect(old.observed).toBe(false);
    expect(service.activeProgramLinkId()).toBeNull();
    expect(repo.getProgramLinkFields).toHaveBeenCalledTimes(1);
    data.next({ data: [project(56), [], [], [], []] });
    expect(service.invitationProject()?.id).toBe(56);
    expect(repo.getProgramLinkFields).toHaveBeenCalledTimes(2);
    expect(service.activeProgramLinkId()).toBe(700);
  });

  function legacyBAllowsSubmission(): void {
    const legacy = project();
    legacy.partnerProgram.canSubmit = true;
    data.next({ data: [legacy, [], [], [], []] });
  }

  it("closed canonical A does not publish or send any fields even if legacy B allows submission", () => {
    legacyBAllowsSubmission();
    repo.getProgramLinkFields.mockReturnValue(
      of(programLinkFields({ submissionOpen: false, canSubmit: false })),
    );
    service.loadProgramTagsAndProject();
    service.additionalForm.get("case")?.setValue("B");
    service.saveProjectAsPublished();
    expect(service.isCompetitive()).toBe(true);
    expect(ui.applyOpenSendDescisionLateModal).toHaveBeenCalledOnce();
    expect(ui.applySendDescision).not.toHaveBeenCalled();
    expect(repo.updateProgramLinkFields).not.toHaveBeenCalled();
    expect(programRepo.submitCompettetiveProject).not.toHaveBeenCalled();
    expect(update.execute).not.toHaveBeenCalled();
    expect(TestBed.inject(SnackbarService).success).not.toHaveBeenCalled();
    expect(service.projectForm.get("draft")?.value).toBe(true);
  });

  it("noncompetitive canonical A saves normally without submit despite legacy B", () => {
    legacyBAllowsSubmission();
    repo.getProgramLinkFields.mockReturnValue(
      of(programLinkFields({ isCompetitive: false, canSubmit: false })),
    );
    service.loadProgramTagsAndProject();
    service.additionalForm.get("case")?.setValue("B");
    service.saveProjectAsPublished();
    expect(service.isCompetitive()).toBe(false);
    expect(ui.applySendDescision).not.toHaveBeenCalled();
    expect(repo.updateProgramLinkFields).toHaveBeenCalledExactlyOnceWith(700, [
      { fieldId: 5, valueText: "B" },
      { fieldId: 6, valueText: "Y" },
      { fieldId: 7, valueText: "" },
      { fieldId: 8, valueText: "false" },
    ]);
    expect(programRepo.submitCompettetiveProject).not.toHaveBeenCalled();
    expect(update.execute).toHaveBeenCalledExactlyOnceWith({
      id: 55,
      data: { name: "Project", draft: false },
    });
  });

  it("single-link happy path: validation, confirmation, PUT, submit, main save and success exactly once", () => {
    const single = project();
    single.partnerProgram.programId = 12;
    single.partnerProgram.programLinkId = 700;
    data.next({ data: [single, [], [], [], []] });
    query.next({}); // Exercise the single-link backward-compatible ID fallback.
    service.projectForm.get("partnerProgramId")?.setValue(12);
    const put = new Subject<void>();
    const submission = new Subject<unknown>();
    repo.updateProgramLinkFields.mockReturnValue(put);
    programRepo.submitCompettetiveProject.mockReturnValue(submission);
    service.loadProgramTagsAndProject();
    service.additionalForm.get("case")?.setValue("B");
    service.saveProjectAsPublished();
    expect(ui.applySendDescision).toHaveBeenCalledOnce();
    expect(repo.updateProgramLinkFields).not.toHaveBeenCalled();
    service.closeSendingDescisionModal();
    expect(repo.updateProgramLinkFields).toHaveBeenCalledTimes(1);
    expect(repo.updateProgramLinkFields.mock.calls[0][0]).toBe(700);
    expect(programRepo.submitCompettetiveProject).not.toHaveBeenCalled();
    expect(update.execute).toHaveBeenCalledOnce();
    expect(update.execute.mock.invocationCallOrder[0]).toBeLessThan(
      repo.updateProgramLinkFields.mock.invocationCallOrder[0],
    );
    put.next();
    put.complete();
    expect(programRepo.submitCompettetiveProject).toHaveBeenCalledExactlyOnceWith(700);
    expect(update.execute.mock.invocationCallOrder[0]).toBeLessThan(
      programRepo.submitCompettetiveProject.mock.invocationCallOrder[0],
    );
    submission.next({});
    submission.complete();
    expect(update.execute).toHaveBeenCalledExactlyOnceWith({
      id: 55,
      data: { name: "Project", draft: true },
    });
    expect(service.projectForm.get("partnerProgramId")?.value).toBe(12);
    expect(additional.submitted()).toBe(true);
    expect(additional.canSubmit()).toBe(false);
    expect(TestBed.inject(SnackbarService).success).toHaveBeenCalledExactlyOnceWith(
      "данные успешно сохранены",
    );
    expect(TestBed.inject(Router).navigateByUrl).toHaveBeenCalledOnce();
  });

  it("excludes binding from a new ordinary payload without mutating the raw value or control", () => {
    service.loadProgramTagsAndProject();
    const raw = Object.freeze({ name: "Project", draft: true, partnerProgramId: 99 });
    vi.spyOn(TestBed.inject(ProjectFormService), "getFormValue").mockReturnValue(raw);
    service.saveProjectAsDraft();
    expect(update.execute).toHaveBeenCalledExactlyOnceWith({
      id: 55,
      data: { name: "Project", draft: true },
    });
    expect(raw.partnerProgramId).toBe(99);
    expect(service.projectForm.get("partnerProgramId")?.value).toBe(99);
  });

  it("preserves ordinary payload semantics without canonical context", () => {
    data.next({ data: [{ ...project(), partnerProgram: null }, [], [], [], []] });
    query.next({});
    service.loadProgramTagsAndProject();
    service.saveProjectAsDraft();
    expect(additional.activeProgramLinkId()).toBeNull();
    expect(repo.getProgramLinkFields).not.toHaveBeenCalled();
    expect(update.execute).toHaveBeenCalledExactlyOnceWith({
      id: 55,
      data: { name: "Project", draft: true, partnerProgramId: 99 },
    });
  });

  it("invalid ordinary publication explains the error and allows saving after correction", () => {
    data.next({ data: [{ ...project(), partnerProgram: null }, [], [], [], []] });
    query.next({});
    service.loadProgramTagsAndProject();
    const name = service.projectForm.get("name")!;
    name.addValidators(Validators.required);
    name.setValue("");

    service.saveProjectAsPublished();

    expect(name.touched).toBe(true);
    expect(service.projSubmitInitiated()).toBe(true);
    expect(service.projFormIsSubmittingAsPublished()).toBe(false);
    expect(service.submitMode()).toBeNull();
    expect(TestBed.inject(SnackbarService).error).toHaveBeenCalledWith(
      "Проверьте обязательные поля и исправьте ошибки перед сохранением.",
    );
    expect(update.execute).not.toHaveBeenCalled();

    name.setValue("Completed project");
    const save = new Subject<ReturnType<typeof ok<Project>>>();
    update.execute.mockReturnValue(save);
    service.saveProjectAsPublished();
    expect(service.projFormIsSubmittingAsPublished()).toBe(true);
    service.saveProjectAsPublished();
    expect(update.execute).toHaveBeenCalledExactlyOnceWith({
      id: 55,
      data: { name: "Completed project", draft: false, partnerProgramId: 99 },
    });
    save.next(ok(project()));
    save.complete();
    expect(service.projFormIsSubmittingAsPublished()).toBe(false);
    expect(TestBed.inject(SnackbarService).success).toHaveBeenCalledOnce();
  });

  it("validates the main form before sending noncompetitive program fields", () => {
    repo.getProgramLinkFields.mockReturnValue(
      of(programLinkFields({ isCompetitive: false, canSubmit: false })),
    );
    service.loadProgramTagsAndProject();
    service.additionalForm.get("case")!.setValue("B");
    const name = service.projectForm.get("name")!;
    name.addValidators(Validators.required);
    name.setValue("");
    service.saveProjectAsPublished();
    expect(repo.updateProgramLinkFields).not.toHaveBeenCalled();
    expect(update.execute).not.toHaveBeenCalled();
    expect(service.projFormIsSubmittingAsPublished()).toBe(false);
    name.setValue("Completed project");
    service.saveProjectAsPublished();
    expect(repo.updateProgramLinkFields).toHaveBeenCalledOnce();
    expect(update.execute).toHaveBeenCalledOnce();
  });

  it("invalid vacancy releases draft loading and can be corrected before retry", () => {
    service.loadProgramTagsAndProject();
    const vacancy = TestBed.inject(ProjectVacancyUIService);
    const validation = vi.spyOn(vacancy, "applyValidateForm").mockReturnValue(true);
    service.saveProjectAsDraft();
    expect(service.projFormIsSubmittingAsDraft()).toBe(false);
    expect(service.projSubmitInitiated()).toBe(false);
    expect(service.submitMode()).toBeNull();
    expect(step.setStepFromRoute).toHaveBeenCalledWith("vacancies");
    expect(repo.updateProgramLinkFields).not.toHaveBeenCalled();
    expect(update.execute).not.toHaveBeenCalled();
    validation.mockReturnValue(false);
    service.saveProjectAsDraft();
    expect(update.execute).toHaveBeenCalledOnce();
    expect(TestBed.inject(SnackbarService).success).toHaveBeenCalledOnce();
  });

  it("revalidates after asynchronous fields save without leaving publication loading", () => {
    repo.getProgramLinkFields.mockReturnValue(
      of(programLinkFields({ isCompetitive: false, canSubmit: false })),
    );
    service.loadProgramTagsAndProject();
    service.additionalForm.get("case")!.setValue("B");
    const name = service.projectForm.get("name")!;
    name.addValidators(Validators.required);
    const fields = new Subject<void>();
    repo.updateProgramLinkFields.mockReturnValueOnce(fields);
    service.saveProjectAsPublished();
    expect(service.projFormIsSubmittingAsPublished()).toBe(true);
    name.setValue("");
    fields.next();
    fields.complete();
    expect(service.projFormIsSubmittingAsPublished()).toBe(false);
    expect(service.projSubmitInitiated()).toBe(true);
    expect(update.execute).not.toHaveBeenCalled();
    name.setValue("Completed project");
    service.saveProjectAsPublished();
    expect(update.execute).toHaveBeenCalledOnce();
  });

  it("rechecks main fields before confirming a competitive submission", () => {
    service.loadProgramTagsAndProject();
    service.additionalForm.get("case")!.setValue("B");
    const name = service.projectForm.get("name")!;
    name.addValidators(Validators.required);
    service.saveProjectAsPublished();
    expect(ui.applySendDescision).toHaveBeenCalledOnce();
    name.setValue("");
    service.closeSendingDescisionModal();
    expect(repo.updateProgramLinkFields).not.toHaveBeenCalled();
    expect(programRepo.submitCompettetiveProject).not.toHaveBeenCalled();
    expect(service.projFormIsSubmittingAsPublished()).toBe(false);
    expect(service.projSubmitInitiated()).toBe(true);
    name.setValue("Completed project");
    service.saveProjectAsPublished();
    service.closeSendingDescisionModal();
    expect(programRepo.submitCompettetiveProject).toHaveBeenCalledOnce();
    expect(update.execute).toHaveBeenCalledOnce();
  });

  it("preserves the explicit dedicated assignment action and its selected program ID", () => {
    service.loadProgramTagsAndProject();
    vi.spyOn(TestBed.inject(Router), "navigate").mockResolvedValue(true);
    service.assignProjectToProgram();
    expect(assign.execute).toHaveBeenCalledExactlyOnceWith(55, 99);
    expect(ui.applyOpenAssignProjectModal).toHaveBeenCalledOnce();
    expect(update.execute).not.toHaveBeenCalled();
  });

  it("backend deadline race keeps late modal, refreshes metadata and blocks another submission", () => {
    service.loadProgramTagsAndProject();
    service.additionalForm.get("case")?.setValue("B");
    service.additionalForm.get("note")?.setValue("local note");
    const reload = new Subject<ProgramLinkFields>();
    repo.getProgramLinkFields.mockReturnValue(reload);
    programRepo.submitCompettetiveProject.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 400,
            error: { detail: "Срок подачи проектов в программу завершён." },
          }),
      ),
    );
    service.saveProjectAsPublished();
    service.closeSendingDescisionModal();
    expect(repo.updateProgramLinkFields).toHaveBeenCalledOnce();
    expect(programRepo.submitCompettetiveProject).toHaveBeenCalledExactlyOnceWith(700);
    expect(ui.applyOpenSendDescisionLateModal).toHaveBeenCalledOnce();
    expect(update.execute).toHaveBeenCalledExactlyOnceWith({
      id: 55,
      data: { name: "Project", draft: true },
    });
    expect(TestBed.inject(SnackbarService).success).not.toHaveBeenCalled();
    expect(service.projFormIsSubmitting$().status).toBe("failure");
    expect(repo.getProgramLinkFields.mock.calls).toEqual([[700], [700]]);
    expect(additional.activeProgramLinkId()).toBeNull();
    service.saveProjectAsPublished(); // A pending canonical refresh cannot submit either.
    reload.next(programLinkFields({ submissionOpen: false, canSubmit: false }));
    reload.complete();
    expect(additional.submissionOpen()).toBe(false);
    expect(additional.canSubmit()).toBe(false);
    expect(service.additionalForm.get("case")?.value).toBe("B");
    expect(service.additionalForm.get("note")?.value).toBe("local note");
    service.saveProjectAsPublished();
    expect(ui.applyOpenSendDescisionLateModal).toHaveBeenCalledTimes(2);
    expect(ui.applySendDescision).toHaveBeenCalledOnce();
    expect(repo.updateProgramLinkFields).toHaveBeenCalledOnce();
    expect(programRepo.submitCompettetiveProject).toHaveBeenCalledExactlyOnceWith(700);
    expect(update.execute).toHaveBeenCalledOnce();
    expect(TestBed.inject(SnackbarService).success).not.toHaveBeenCalled();
  });

  it.each([
    ["submit", "Проект уже был сдан на проверку."],
    ["put", "Нельзя изменять значения полей программы после сдачи проекта на проверку."],
  ])(
    "already-submitted %s race refreshes read-only state without main save or success",
    (source, detail) => {
      service.loadProgramTagsAndProject();
      service.additionalForm.get("case")?.setValue("B");
      const frozen = programLinkFields({ submitted: true, canSubmit: false });
      frozen.fields[0].value = "B";
      repo.getProgramLinkFields.mockReturnValue(of(frozen));
      (source === "put"
        ? repo.updateProgramLinkFields
        : programRepo.submitCompettetiveProject
      ).mockReturnValue(
        throwError(
          () =>
            new HttpErrorResponse({
              status: 400,
              error: { detail },
            }),
        ),
      );
      service.saveProjectAsPublished();
      service.closeSendingDescisionModal();
      expect(repo.getProgramLinkFields.mock.calls).toEqual([[700], [700]]);
      expect(service.additionalForm.disabled).toBe(true);
      expect(additional.submitted()).toBe(true);
      expect(update.execute).toHaveBeenCalledExactlyOnceWith({
        id: 55,
        data: { name: "Project", draft: true },
      });
      expect(TestBed.inject(SnackbarService).success).not.toHaveBeenCalled();
      expect(service.projFormIsSubmitting$().status).toBe("failure");
      expect(repo.updateProgramLinkFields).toHaveBeenCalledOnce();
      expect(programRepo.submitCompettetiveProject).toHaveBeenCalledTimes(source === "put" ? 0 : 1);
    },
  );
});
