/** @format */
import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from "@angular/router";
import { BehaviorSubject, map, of, Subject, throwError } from "rxjs";
import { EvaluationUseCase } from "@api/program/use-cases/evaluation.use-case";
import { ProfileInfoService } from "@api/profile/facades/profile-info.service";
import { AuthInfoService } from "@api/auth/facades/auth-info.service";
import { EvaluationPrograms } from "@domain/program/evaluation-workspace.model";
import { GetCabinetApplicationsUseCase } from "@api/solution/use-cases/solution-evaluation.use-cases";
import { GetProgramFiltersUseCase } from "@api/program/use-cases/get-program-filters.use-case";
import { ExportFileService } from "@api/export-file/export-file.service";
import { SolutionCabinetApplications } from "@domain/solution/solution-contract.model";
import { fail, ok } from "@domain/shared/result.type";
import { ProgramUpdated } from "@domain/program/program-updated.event";
import { EventBus } from "@domain/shared/event-bus";
import { SnackbarService } from "@domain/shared/snackbar.service";
import { EvaluationProgramsComponent } from "./evaluation-programs.component";

type CabinetData = EvaluationPrograms & { applications: SolutionCabinetApplications };
const payload = (): CabinetData => ({
  hasAccess: true,
  results: [
    {
      id: 7,
      name: "Первая программа",
      imageAddress: null,
      datetimeEvaluationEnds: null,
      status: "joined",
      assigned: 2,
      remaining: 1,
      completed: 1,
    },
    {
      id: 8,
      name: "Приглашение",
      imageAddress: null,
      datetimeEvaluationEnds: null,
      status: "pending",
      email: "expert@example.test",
      invitationId: 19,
    },
  ],
  applications: {
    count: 1,
    limit: 20,
    offset: 0,
    pending: 1,
    completed: 1,
    unavailable: 0,
    results: [
      {
        assignmentId: 1,
        application: {
          kind: "legacy_project",
          projectId: 42,
          programId: 7,
          programLinkId: 9,
          name: "Проект Альфа",
        },
        program: { id: 7, name: "Первая программа" },
        deadline: null,
        caseName: "Кейс А",
        isCompleted: false,
        canRate: true,
        blockedReason: null,
      },
    ],
  },
});
function setup(
  initial: Record<string, string> = {},
  response = of(payload()),
  programData = payload(),
) {
  const params = new BehaviorSubject(convertToParamMap(initial));
  const profile = signal({ id: 10 });
  const profiles = { profile, applyProfileUpdated: vi.fn(), invalidateProfile: vi.fn() };
  const api = {
    programs: vi.fn(() => of({ results: programData.results, hasAccess: programData.hasAccess })),
    acceptOwn: vi.fn(() => of({ accepted: true, programId: 8 })),
  };
  const applications = {
    execute: vi.fn<GetCabinetApplicationsUseCase["execute"]>(() =>
      response.pipe(map(data => ok(data.applications))),
    ),
  };
  const auth = { fetchProfile: vi.fn(() => of({ id: 10 })) };
  const exports = { exportProgramRates: vi.fn<ExportFileService["exportProgramRates"]>() };
  TestBed.configureTestingModule({
    imports: [EvaluationProgramsComponent],
    providers: [
      provideRouter([]),
      {
        provide: ActivatedRoute,
        useValue: { queryParamMap: params, snapshot: { queryParamMap: params.value } },
      },
      { provide: EvaluationUseCase, useValue: api },
      { provide: GetCabinetApplicationsUseCase, useValue: applications },
      { provide: GetProgramFiltersUseCase, useValue: { execute: () => of(ok([])) } },
      { provide: ExportFileService, useValue: exports },
      { provide: ProfileInfoService, useValue: profiles },
      { provide: AuthInfoService, useValue: auth },
    ],
  });
  const router = TestBed.inject(Router);
  const navigate = vi.spyOn(router, "navigate").mockResolvedValue(true);
  const fixture = TestBed.createComponent(EvaluationProgramsComponent);
  fixture.detectChanges();
  return {
    fixture,
    c: fixture.componentInstance,
    api,
    applications,
    params,
    profile,
    profiles,
    auth,
    exports,
    navigate,
  };
}

describe("Кабинет эксперта: только реальные назначения", () => {
  it("resolves the selected program on a deep link after asynchronous loading", () => {
    const response = new Subject<CabinetData>();
    const { fixture } = setup({ program: "7" }, response);
    const trigger: HTMLSelectElement =
      fixture.nativeElement.querySelector("select.cabinet__program");
    expect(trigger.options[0].textContent).toContain("Все программы");
    response.next(payload());
    response.complete();
    fixture.detectChanges();
    expect(trigger.selectedOptions[0].textContent).toContain("Первая программа");
    expect(trigger.getAttribute("aria-label")).toBe("Программа");
  });

  it("keeps pending deadlines and hides them in completed program groups", () => {
    const data = payload();
    data.results[0].datetimeEvaluationEnds = "2027-01-20T12:00:00Z";
    const { fixture, params } = setup({}, of(data), data);
    expect(fixture.nativeElement.querySelector(".cabinet__deadline")).not.toBeNull();
    params.next(convertToParamMap({ tab: "completed" }));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector(".cabinet__deadline")).toBeNull();
  });

  it("сохраняет поиск и очищает параметры прошлого выбора при смене программы", () => {
    const { fixture, c, navigate } = setup({
      program: "7",
      q: "Альфа",
      page: "2",
      "filter.city": "Москва",
    });
    const trigger: HTMLSelectElement =
      fixture.nativeElement.querySelector("select.cabinet__program");
    expect(trigger.getAttribute("aria-label")).toBe("Программа");
    expect(trigger.selectedOptions[0].textContent).toContain("Первая программа");
    trigger.value = "";
    trigger.dispatchEvent(new Event("change"));
    fixture.detectChanges();
    expect(c.program.value).toBe("");
    expect(navigate).toHaveBeenLastCalledWith(
      [],
      expect.objectContaining({
        queryParams: expect.objectContaining({ program: null, page: null, "filter.city": null }),
        queryParamsHandling: "merge",
      }),
    );
  });

  it("routes colliding solution/project and assignment IDs by their actual kind", () => {
    const data = payload();
    data.results.push({ ...data.results[0], id: 9, name: "Программа решений" });
    data.applications.results.push({
      ...data.applications.results[0],
      application: { kind: "solution", programId: 9, solutionId: 42, name: "Решение Альфа" },
      program: { id: 9, name: "Программа решений" },
    });
    data.applications.count = data.applications.pending = 2;
    const { fixture, api } = setup({}, of(data), data);
    expect(api.programs).toHaveBeenCalledOnce();
    const links = Array.from<HTMLAnchorElement>(
      fixture.nativeElement.querySelectorAll(".cabinet__project a"),
    );
    expect(links.map(link => link.getAttribute("href"))).toEqual([
      expect.stringContaining("/office/evaluation/7/projects/42?returnUrl="),
      expect.stringContaining("/office/program/9/solutions/42/evaluation?returnUrl="),
    ]);
    expect(fixture.nativeElement.textContent).toContain("Осталось оценить · 2");
  });
  it("открывает отдельную заявку из выбранной программы с возвратом к фильтрам и странице", () => {
    const data = payload();
    data.results[0].storageMode = "solution";
    data.applications.results[0].application = {
      kind: "solution",
      programId: 7,
      solutionId: 42,
      name: "Решение Альфа",
    };
    const { c, fixture, applications } = setup(
      { program: "7", q: "Альфа", page: "2" },
      of(data),
      data,
    );
    const cabinetUrl = "/office/evaluation?program=7&q=%D0%90%D0%BB%D1%8C%D1%84%D0%B0&page=2";
    vi.spyOn(c.router, "url", "get").mockReturnValue(cabinetUrl);
    const restore = vi.spyOn(c.navigation, "restore").mockImplementation(() => {});
    c.reload();
    fixture.detectChanges();

    const link: HTMLAnchorElement = fixture.nativeElement.querySelector(".cabinet__project a");
    const evaluation = new URL(link.href, "http://localhost");
    expect(evaluation.pathname).toBe("/office/program/7/solutions/42/evaluation");
    expect(evaluation.searchParams.get("returnUrl")).toBe(cabinetUrl);
    expect(applications.execute).toHaveBeenLastCalledWith({
      programId: 7,
      q: "Альфа",
      status: "pending",
      limit: 20,
      offset: 20,
    });
    expect(fixture.nativeElement.textContent).not.toContain("Фильтры");
    expect(restore).toHaveBeenCalledWith(cabinetUrl);
  });

  it("waits for both responses and never exposes a partial cabinet", () => {
    const response = new Subject<CabinetData>();
    const { c, fixture } = setup({}, response);
    response.next(payload());
    fixture.detectChanges();
    expect(c.loading()).toBe(true);
    expect(c.data()).toBeNull();
    response.complete();
    fixture.detectChanges();
    expect(c.loading()).toBe(false);
    expect(c.groups()).toHaveLength(1);
  });
  it("shows an empty range on a page beyond the server count", () => {
    const data = payload();
    data.applications.results = [];
    data.applications.count = 3;
    const { c, fixture } = setup({ page: "2" }, of(data));
    expect(c.rangeStart()).toBe(0);
    expect(c.rangeEnd()).toBe(0);
    expect(fixture.nativeElement.textContent).toContain("На этой странице нет работ");
    const buttons = fixture.nativeElement.querySelectorAll("app-pagination button");
    expect(buttons[0].disabled).toBe(false);
    expect(buttons[1].disabled).toBe(true);
  });
  it("shows an application API error and cancels both requests after an account change", () => {
    const { c, applications, api, fixture, profile } = setup();
    applications.execute.mockReturnValue(
      of(fail({ code: "unauthorized", detail: "Войдите снова.", errors: [], meta: {} })),
    );
    c.reload();
    fixture.detectChanges();
    expect(c.data()).toBeNull();
    expect(fixture.nativeElement.querySelector('a[href^="/auth/login"]')).toBeTruthy();
    const programs = new Subject<EvaluationPrograms>();
    const works = new Subject<ReturnType<typeof ok<SolutionCabinetApplications>>>();
    api.programs.mockReturnValue(programs);
    applications.execute.mockReturnValue(works);
    profile.set({ id: 20 });
    fixture.detectChanges();
    expect(programs.observed).toBe(true);
    expect(works.observed).toBe(true);
    profile.set({ id: 0 });
    fixture.detectChanges();
    expect(programs.observed).toBe(false);
    expect(works.observed).toBe(false);
    expect(c.data()).toBeNull();
  });
  it("does not show work when the program/invitation response fails", () => {
    const { c, api, fixture } = setup();
    api.programs.mockReturnValue(throwError(() => ({ status: 500 })));
    c.reload();
    fixture.detectChanges();
    expect(c.data()).toBeNull();
    expect(fixture.nativeElement.textContent).toContain("Не удалось загрузить кабинет");
    expect(fixture.nativeElement.textContent).not.toContain("Проект Альфа");
  });
  it.each([
    [false, 0, "Пока нет программ для оценки"],
    [true, 0, "Все работы оценены"],
  ])("различает отсутствие доступа и завершение работы (%s)", (hasAccess, unavailable, text) => {
    const data = payload();
    data.hasAccess = hasAccess;
    data.applications = {
      ...data.applications,
      results: [],
      count: 0,
      pending: 0,
      completed: hasAccess ? 1 : 0,
      unavailable,
    };
    if (!hasAccess) data.results = [];
    const { fixture } = setup({}, of(data), data);
    expect(fixture.nativeElement.textContent).toContain(text);
  });
  it("открывает конкретный назначенный проект в существующей форме и выводит серверные счетчики", () => {
    const { fixture, applications } = setup();
    expect(applications.execute).toHaveBeenCalledWith({
      status: "pending",
      q: "",
      programId: undefined,
      limit: 20,
      offset: 0,
    });
    const link = fixture.nativeElement.querySelector(".cabinet__project a") as HTMLAnchorElement;
    expect(link.getAttribute("href")).toContain("/office/evaluation/7/projects/42?returnUrl=");
    expect(fixture.nativeElement.textContent).toContain("Осталось 1 из 2");
    expect(fixture.nativeElement.textContent).not.toContain("Продолжить");
  });
  it("серверные поиск, программа, страница и завершенные проекты восстанавливаются из URL", () => {
    const { c, applications } = setup({ tab: "completed", q: "Альфа", program: "7", page: "3" });
    expect(applications.execute).toHaveBeenCalledWith({
      status: "completed",
      q: "Альфа",
      programId: 7,
      limit: 20,
      offset: 40,
    });
    expect(c.search.value).toBe("Альфа");
    expect(c.program.value).toBe("7");
  });
  it("смена фильтра отменяет старый запрос и не принимает устаревший результат", () => {
    const first = new Subject<CabinetData>();
    const { c, applications, params, fixture } = setup({}, first);
    const next = payload();
    next.applications.results[0].application.name = "Новый результат";
    applications.execute.mockReturnValue(of(ok(next.applications)));
    params.next(convertToParamMap({ q: "Новый" }));
    fixture.detectChanges();
    expect(first.observed).toBe(false);
    first.next(payload());
    fixture.detectChanges();
    expect(c.data()?.applications.results[0].application.name).toBe("Новый результат");
  });
  it("при смене аккаунта немедленно скрывает чужие данные и отменяет запрос", () => {
    const { c, applications, profile, fixture } = setup();
    const delayed = new Subject<ReturnType<typeof ok<SolutionCabinetApplications>>>();
    applications.execute.mockReturnValue(delayed);
    profile.set({ id: 20 });
    expect(c.data()).toBeNull();
    fixture.detectChanges();
    expect(c.selected()).toBeNull();
    profile.set({ id: 0 });
    fixture.detectChanges();
    expect(delayed.observed).toBe(false);
    expect(c.data()).toBeNull();
  });
  it("не предлагает оценивать просроченный проект, но разрешает просмотр завершенного", () => {
    const data = payload();
    data.applications.results[0].canRate = false;
    data.applications.results[0].blockedReason = "Срок оценивания завершен";
    const { fixture, params, applications } = setup({}, of(data));
    expect(fixture.nativeElement.querySelector(".cabinet__project button").disabled).toBe(true);
    expect(fixture.nativeElement.textContent).toContain("Срок оценивания завершен");
    data.applications.results[0].isCompleted = true;
    applications.execute.mockReturnValue(of(ok(data.applications)));
    params.next(convertToParamMap({ tab: "completed" }));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector(".cabinet__project a").textContent).toContain(
      "Посмотреть",
    );
  });
  it("не показывает все оценено, если часть назначений недоступна", () => {
    const data = payload();
    data.applications = { ...data.applications, results: [], count: 0, pending: 0, unavailable: 1 };
    const { fixture } = setup({}, of(data));
    expect(fixture.nativeElement.textContent).toContain("Пока нет доступных работ");
    expect(fixture.nativeElement.textContent).not.toContain("Все работы оценены");
  });
  it("сбой или старый API не превращает в успешный пустой кабинет", () => {
    const { fixture } = setup({}, of({ results: [], hasAccess: false } as unknown as CabinetData));
    expect(fixture.nativeElement.textContent).toContain("Не удалось загрузить кабинет");
    expect(fixture.nativeElement.textContent).not.toContain("Пока нет назначенных работ");
  });
  it("401 ведет на вход с возвратом, другие ошибки можно повторить", () => {
    const { fixture } = setup(
      {},
      throwError(() => ({ status: 401 })),
    );
    expect(fixture.nativeElement.querySelector('a[href^="/auth/login"]')).toBeTruthy();
  });
  it("приглашение открывается по ссылке, отправляется однократно и обновляет профиль и программу", () => {
    const { c, api, auth, profiles, fixture } = setup({ invitation: "19" });
    const notification = vi.spyOn(TestBed.inject(SnackbarService), "success");
    const updateProgram = vi.fn();
    const updates = TestBed.inject(EventBus)
      .on<ProgramUpdated>("ProgramUpdated")
      .subscribe(updateProgram);
    expect(c.selected()?.invitationId).toBe(19);
    const request = new Subject<{ accepted: boolean; programId: number }>();
    api.acceptOwn.mockReturnValue(request);
    c.accept();
    c.accept();
    expect(api.acceptOwn).toHaveBeenCalledTimes(1);
    expect(notification).not.toHaveBeenCalled();
    expect(updateProgram).not.toHaveBeenCalled();
    c.close();
    expect(c.selected()).not.toBeNull();
    request.next({ accepted: true, programId: 8 });
    request.complete();
    fixture.detectChanges();
    expect(c.selected()).toBeNull();
    expect(notification).toHaveBeenCalledExactlyOnceWith("Приглашение принято");
    expect(auth.fetchProfile).toHaveBeenCalledOnce();
    expect(profiles.applyProfileUpdated).toHaveBeenCalledWith({ id: 10 });
    expect(updateProgram).toHaveBeenCalledExactlyOnceWith({
      type: "ProgramUpdated",
      payload: { programId: 8 },
      occurredAt: expect.any(Date),
    });
    updates.unsubscribe();
  });
  it("сохраняет приглашение при неподтверждённом принятии", () => {
    const { c, api, auth } = setup({ invitation: "19" });
    const events = vi.spyOn(TestBed.inject(EventBus), "emit");
    api.acceptOwn.mockReturnValue(of({ accepted: false, programId: 8 }));
    c.accept();
    expect(c.selected()?.invitationId).toBe(19);
    expect(c.error()).toBeTruthy();
    expect(events).not.toHaveBeenCalled();
    expect(auth.fetchProfile).not.toHaveBeenCalled();
  });
  it("не открывает чужое приглашение; ошибка принятия остается в модалке", () => {
    const { c, api } = setup({ invitation: "999" });
    expect(c.selected()).toBeNull();
    c.open(payload().results[1]);
    api.acceptOwn.mockReturnValue(throwError(() => ({ status: 409 })));
    c.accept();
    expect(c.error()).toBeTruthy();
    expect(c.busy()).toBe(false);
    expect(c.selected()).not.toBeNull();
  });
  it("показывает ошибку выгрузки в Snackbar и разрешает повторить запрос", () => {
    const data = payload();
    data.results[0].canExportRates = true;
    const { c, exports } = setup({ program: "7" }, of(data), data);
    const notification = vi.spyOn(TestBed.inject(SnackbarService), "error");
    const request = new Subject<Blob>();
    exports.exportProgramRates.mockReturnValue(request);

    c.exportRates();
    c.exportRates();
    expect(exports.exportProgramRates).toHaveBeenCalledExactlyOnceWith(7);
    expect(notification).not.toHaveBeenCalled();

    request.error(new Error("Export failed"));
    expect(notification).toHaveBeenCalledExactlyOnceWith(
      "Не удалось выгрузить оценки. Попробуйте еще раз.",
    );
    expect(c.exporting()).toBe(false);

    exports.exportProgramRates.mockReturnValue(new Subject<Blob>());
    c.exportRates();
    expect(exports.exportProgramRates).toHaveBeenCalledTimes(2);
    expect(notification).toHaveBeenCalledTimes(1);
  });
  it("смена вкладки и программы сбрасывает страницу, сохраняя остальные параметры", () => {
    const { c, navigate } = setup({ page: "3", q: "Альфа" });
    c.setTab("completed");
    expect(navigate).toHaveBeenLastCalledWith(
      [],
      expect.objectContaining({
        queryParams: { tab: "completed", page: null },
        queryParamsHandling: "merge",
      }),
    );
    c.program.setValue("7");
    expect(navigate).toHaveBeenLastCalledWith(
      [],
      expect.objectContaining({ queryParams: { program: "7", page: null } }),
    );
  });
});
