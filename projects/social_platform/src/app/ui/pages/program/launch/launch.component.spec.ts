/** @format */
import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { ActivatedRoute, convertToParamMap, provideRouter } from "@angular/router";
import { BehaviorSubject, of, Subject } from "rxjs";
import { ProgramLaunchUseCase } from "@api/program/use-cases/program-launch.use-case";
import { ProgramLaunch } from "@domain/program/program-launch.model";
import { ApiService } from "@corelib";
import { ProgramLaunchComponent } from "./launch.component";
import { ProgramDetailMainUIInfoService } from "@api/program/facades/detail/ui/program-detail-main-ui-info.service";
import { ProgramRegistrationUseCase } from "@api/program/use-cases/program-registration.use-case";
import { ProgramPreviewToolbarComponent } from "./preview-toolbar.component";

describe("Предпросмотр анкеты со страницы предпросмотра программы", () => {
  it("загружает черновик и принимает пробный ответ без отправки", async () => {
    const field = {
      id: "field_1",
      label: "Название вуза",
      type: "text",
      source: "own",
      options: [],
      required: true,
    };
    const settings = vi.fn(() => of({ draft: { mode: "native", fields: [field] } }));
    const save = vi.fn();
    TestBed.configureTestingModule({
      imports: [ProgramPreviewToolbarComponent],
      providers: [
        provideRouter([]),
        { provide: ProgramDetailMainUIInfoService, useValue: { program: signal({ id: 8 }) } },
      ],
    });
    TestBed.overrideComponent(ProgramPreviewToolbarComponent, {
      set: { providers: [{ provide: ProgramRegistrationUseCase, useValue: { settings, save } }] },
    });
    const fixture = TestBed.createComponent(ProgramPreviewToolbarComponent);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    host.querySelector<HTMLButtonElement>(".preview-toolbar button")!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    await new Promise(resolve => setTimeout(resolve, 0));
    fixture.detectChanges();
    const modal = document.querySelector("#launch-preview-title")?.closest("section");
    const input = modal?.querySelector<HTMLInputElement>("app-registration-fields input");
    expect(input?.disabled).toBe(false);
    input!.value = "МГУ";
    input!.dispatchEvent(new Event("input"));
    expect(fixture.componentInstance.group.getRawValue()).toEqual({ [field.id]: "МГУ" });
    expect(settings).toHaveBeenCalledExactlyOnceWith(8);
    expect(save).not.toHaveBeenCalled();
  });
});

describe("Подготовка программы к запуску", () => {
  const initial = {
    program: { id: 1, name: "Программа", draft: true },
    revision: "version",
    checks: [
      {
        code: "page",
        title: "Страница программы",
        ready: true,
        detail: "Страница заполнена.",
        section: "basic",
      },
      {
        code: "dates",
        title: "Сроки",
        ready: false,
        detail: "Укажите начало и окончание программы.",
        section: "dates",
      },
      {
        code: "registration",
        title: "Регистрация",
        ready: false,
        detail: "Укажите ссылку на регистрацию.",
        section: "registration",
      },
    ],
    blockers: [],
    warnings: [],
    canPublish: false,
    links: { program: "/program/1", registration: null },
  } as ProgramLaunch;

  it("показывает реальные причины и равноправные действия, не позволяя опубликовать черновик раньше времени", () => {
    const params = convertToParamMap({ programId: "1" });
    const query = convertToParamMap({});
    const readiness = new BehaviorSubject(initial);
    TestBed.configureTestingModule({
      imports: [ProgramLaunchComponent],
      providers: [
        provideRouter([]),
        { provide: ApiService, useValue: { get: () => of({ seen: [] }) } },
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: of(params),
            queryParamMap: of(query),
            snapshot: { queryParamMap: query },
          },
        },
        { provide: ProgramLaunchUseCase, useValue: { readiness: () => readiness } },
      ],
    });
    const fixture = TestBed.createComponent(ProgramLaunchComponent);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    expect(host.textContent).toContain("1 из 3 готово");
    expect(
      host.querySelector("app-program-management-header header button")?.textContent?.trim(),
    ).toBe("Помощь по программе");
    expect(host.textContent).toContain("Укажите начало и окончание программы.");
    expect(host.textContent).toContain("Укажите ссылку на регистрацию.");
    const actions = host.querySelectorAll<HTMLAnchorElement>(".launch__check-action a");
    expect(actions).toHaveLength(3);
    expect([...actions].every(action => action.classList.contains("ui-button--secondary"))).toBe(
      true,
    );
    expect(host.querySelector(".launch__actions a")).toBeNull();
    const publish = [...host.querySelectorAll<HTMLButtonElement>(".launch__actions button")].find(
      button => button.textContent?.includes("Опубликовать программу"),
    )!;
    expect(publish.disabled).toBe(true);

    readiness.next({
      ...initial,
      checks: initial.checks.map(check => ({ ...check, ready: true })),
      canPublish: true,
    });
    fixture.detectChanges();
    expect(host.textContent).toContain("3 из 3 готово");
    expect(publish.disabled).toBe(false);

    const ready = fixture.componentInstance.state()!;
    const caseCheck = {
      code: "cases",
      title: "Кейсы программы",
      ready: false,
      detail: "Добавьте и сохраните хотя бы один кейс.",
      section: "project-form",
    } as const;
    const blocked: ProgramLaunch = {
      ...ready,
      program: { ...ready.program, programFormat: "case_championship" },
      checks: [...ready.checks, caseCheck],
      blockers: [caseCheck],
      canPublish: false,
    };
    readiness.next(blocked);
    fixture.detectChanges();
    const caseLink = host.querySelector<HTMLAnchorElement>(
      '[aria-label="Добавить кейсы программы"]',
    )!;
    const queryParams = new URL(caseLink.href).searchParams;
    expect(queryParams.get("tab")).toBe("project-form");
    expect(queryParams.get("focus")).toBe("cases");
    expect(queryParams.get("return")).toBe("launch");
    expect(caseLink.closest(".launch__check")?.querySelector("h3")?.textContent).toBe(
      caseCheck.title,
    );
    expect(host.textContent).toContain(caseCheck.detail);
    expect(host.textContent).toContain("3 из 4 готово");
    expect(publish.disabled).toBe(true);

    readiness.next({
      ...blocked,
      checks: [...ready.checks, { ...caseCheck, ready: true }],
      blockers: [],
      canPublish: true,
    });
    fixture.detectChanges();
    expect(host.textContent).toContain("4 из 4 готово");
    expect(host.querySelector('[aria-label="Изменить: Кейсы программы"]')).not.toBeNull();
    expect(publish.disabled).toBe(false);
  });

  it("не заменяет свежие данные подготовки ответом устаревшего запроса", () => {
    const first = new Subject<ProgramLaunch>();
    const second = new Subject<ProgramLaunch>();
    const readiness = vi.fn().mockReturnValueOnce(first).mockReturnValueOnce(second);
    const params = convertToParamMap({ programId: "1" });
    const query = convertToParamMap({});
    TestBed.configureTestingModule({
      imports: [ProgramLaunchComponent],
      providers: [
        provideRouter([]),
        { provide: ApiService, useValue: { get: () => of({ seen: [] }) } },
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: of(params),
            queryParamMap: of(query),
            snapshot: { queryParamMap: query },
          },
        },
        { provide: ProgramLaunchUseCase, useValue: { readiness } },
      ],
    });
    const fixture = TestBed.createComponent(ProgramLaunchComponent);
    fixture.detectChanges();
    fixture.componentInstance.reload();
    second.next(initial);
    first.next({ ...initial, program: { ...initial.program, name: "Устаревшие данные" } });
    expect(fixture.componentInstance.state()?.program.name).toBe("Программа");
  });
});
