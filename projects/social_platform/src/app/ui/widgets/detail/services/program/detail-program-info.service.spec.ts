/** @format */

import { TestBed } from "@angular/core/testing";
import { Router } from "@angular/router";
import { ProgramDetailMainUIInfoService } from "@api/program/facades/detail/ui/program-detail-main-ui-info.service";
import { GetSolutionContextUseCase } from "@api/solution/use-cases/solution.use-cases";
import { LoggerService } from "@core/lib/services/logger/logger.service";
import { Program, ProgramCurrentApplication } from "@domain/program/program.model";
import { ok } from "@domain/shared/result.type";
import { of } from "rxjs";
import { DetailProgramInfoService } from "./detail-program-info.service";

describe("DetailProgramInfoService", () => {
  let service: DetailProgramInfoService;
  let programUI: ProgramDetailMainUIInfoService;
  let router: { navigate: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    router = { navigate: vi.fn(() => Promise.resolve(true)) };
    TestBed.configureTestingModule({
      providers: [
        DetailProgramInfoService,
        { provide: Router, useValue: router },
        { provide: LoggerService, useValue: { debug: vi.fn() } },
        { provide: GetSolutionContextUseCase, useValue: { execute: vi.fn() } },
        ProgramDetailMainUIInfoService,
      ],
    });
    service = TestBed.inject(DetailProgramInfoService);
    programUI = TestBed.inject(ProgramDetailMainUIInfoService);
    programUI.program.set(program({ id: 12, isUserMember: true }));
  });

  function program(overrides: Partial<Program> = {}): Program {
    return Object.assign(Program.default(), overrides);
  }

  function clickEvent(): Event {
    return { preventDefault: vi.fn(), stopPropagation: vi.fn() } as unknown as Event;
  }

  function setCurrentApplication(currentProjectApplication: ProgramCurrentApplication): void {
    programUI.program.set(program({ id: 12, isUserMember: true, currentProjectApplication }));
  }

  it("предлагает выбор проекта, не создавая черновик до подтверждения", () => {
    expect(service.applicationLabel()).toBe("Подать проект");
    service.addNewProject(12);
    expect(service.legacyEntryProgramId()).toBe(12);
    expect(service.application()).toBeNull();
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it("продолжает существующий черновик по точной связи с программой", () => {
    setCurrentApplication({ projectId: 10, programLinkId: 44, submitted: false });
    expect(service.applicationLabel()).toBe("Продолжить черновик");
    service.addNewProject(12);
    expect(service.legacyEntryProgramId()).toBeNull();
    expect(router.navigate).toHaveBeenCalledExactlyOnceWith(["/office/projects/10/edit"], {
      queryParams: { editingStep: "additional", fromProgram: true, programLinkId: 44 },
    });
  });

  it("открывает сданный проект для чтения", () => {
    setCurrentApplication({ projectId: 10, programLinkId: 44, submitted: true });
    expect(service.applicationLabel()).toBe("Открыть сданный проект");
    service.addNewProject(12);
    expect(router.navigate).toHaveBeenCalledExactlyOnceWith(["/office/projects/10"], {
      queryParams: { programLinkId: 44 },
    });
  });

  it("в режиме отдельных решений сохраняет переход к созданию решения", () => {
    const execute = TestBed.inject(GetSolutionContextUseCase).execute;
    vi.mocked(execute).mockReturnValue(
      of(
        ok({
          programId: 12,
          storageMode: "solution",
          isRegistered: true,
          isCompetitive: true,
          submissionOpen: true,
          submissionDeadline: null,
          canCreate: true,
          currentApplication: null,
          blockedReason: null,
        }),
      ),
    );
    programUI.program.set(program({ id: 12, isUserMember: true, solutionStorageMode: "solution" }));
    service.addNewProject(12);
    expect(execute).toHaveBeenCalledExactlyOnceWith(12);
    expect(service.legacyEntryProgramId()).toBeNull();
    expect(router.navigate).toHaveBeenCalledExactlyOnceWith(["/office/program/12/solutions/new"]);
  });

  it.each([
    { preview: true },
    { isUserMember: false },
    { hasSubmittedTeamProject: true },
    { datetimeProjectSubmissionEnds: "2020-01-01T10:00:00Z" },
    { id: 13 },
  ])("не открывает создание при недоступном действии (%o)", overrides => {
    programUI.program.set(program({ id: 12, isUserMember: true, ...overrides }));
    service.addNewProject(12);
    expect(service.legacyEntryProgramId()).toBeNull();
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it("возвращает внешнюю ссылку регистрации программы", () => {
    const registrationLink = "https://example.test/register";

    expect(service.getRegistrationLink(program({ registrationLink }))).toBe(registrationLink);
  });

  it("показывает кнопку внешней регистрации до завершения разрешённых сроков", () => {
    const registrationLink = "https://example.test/register";
    const past = new Date(Date.now() - 1_000).toISOString();
    expect(service.getOpenRegistrationLink(program({ registrationLink }))).toBe(registrationLink);
    expect(
      service.getOpenRegistrationLink(
        program({ registrationLink, datetimeRegistrationEnds: past }),
      ),
    ).toBeNull();
    expect(
      service.getOpenRegistrationLink(
        program({ registrationLink, datetimeProjectSubmissionEnds: past }),
      ),
    ).toBeNull();
  });

  it("не предлагает встроенную регистрацию без внешней ссылки", () => {
    expect(service.getRegistrationLink(program({ registrationLink: null }))).toBeNull();
  });

  it.each([null, "  "])(
    "не возвращает старую форму MIR при управляемой регистрации без ссылки (%s)",
    registrationLink => {
      const managed = program({
        name: "Кейс-чемпионат MIR",
        registrationManaged: true,
        registrationLink,
      });
      expect(service.getRegistrationLink(managed)).toBeNull();
      expect(service.getOpenRegistrationLink(managed)).toBeNull();
    },
  );

  it("сохраняет опубликованную ссылку управляемой регистрации MIR", () => {
    const registrationLink = "https://example.test/program-registration/29";
    expect(
      service.getRegistrationLink(
        program({
          name: "Кейс-чемпионат MIR",
          registrationManaged: true,
          registrationLink,
        }),
      ),
    ).toBe(registrationLink);
  });

  it("сохраняет специальную ссылку регистрации программы MIR", () => {
    const target = service.getRegistrationLink(
      program({ name: "Кейс-чемпионат MIR", registrationLink: null }),
    );

    expect(target).toBe("https://case-champ.ru/corporate#rec1176757836");
  });

  it.each([
    "https://event.test/register?campaign=mir#form",
    "https://procollab.ru/program-registration/12",
  ])("разрешает штатный переход по активной ссылке (%s)", registrationLink => {
    const event = clickEvent();
    const active = program({ name: "Кейс-чемпионат MIR", registrationLink });
    expect(service.getOpenRegistrationLink(active)).toBe(registrationLink);
    service.checkPrograRegistrationEnded(event, active);
    expect(event.preventDefault).not.toHaveBeenCalled();
    expect(event.stopPropagation).not.toHaveBeenCalled();
  });

  it.each(["javascript:alert(1)", "data:text/html,test", "file:///test", "//example.test"])(
    "блокирует небезопасную или неполную ссылку (%s)",
    registrationLink => {
      const event = clickEvent();
      const unsafe = program({ name: "Кейс-чемпионат MIR", registrationLink });
      expect(service.getOpenRegistrationLink(unsafe)).toBeNull();
      service.checkPrograRegistrationEnded(event, unsafe);
      expect(event.preventDefault).toHaveBeenCalledOnce();
    },
  );

  it("отмечает analytics как активную внутреннюю вкладку", () => {
    service.applyUpdateStage("analytics", true);

    expect(service.isAnalyticsPage()).toBe(true);

    service.applyUpdateStage("analytics", false);
    expect(service.isAnalyticsPage()).toBe(false);
  });

  it("блокирует внешнюю ссылку и показывает модалку после окончания регистрации", () => {
    const event = clickEvent();
    const past = new Date(Date.now() - 60_000).toISOString();

    service.checkPrograRegistrationEnded(event, program({ datetimeRegistrationEnds: past }));

    expect(event.preventDefault).toHaveBeenCalledOnce();
    expect(event.stopPropagation).toHaveBeenCalledOnce();
    expect(service.isProgramEndedModalOpen()).toBe(true);
  });

  it("блокирует внешнюю ссылку после окончания подачи проектов", () => {
    const event = clickEvent();
    const future = new Date(Date.now() + 60_000).toISOString();
    const past = new Date(Date.now() - 60_000).toISOString();

    service.checkPrograRegistrationEnded(
      event,
      program({ datetimeRegistrationEnds: future, datetimeProjectSubmissionEnds: past }),
    );

    expect(event.preventDefault).toHaveBeenCalledOnce();
    expect(event.stopPropagation).toHaveBeenCalledOnce();
    expect(service.isProgramSubmissionProjectsEndedModalOpen()).toBe(true);
  });
});
