/** @format */

import { TestBed } from "@angular/core/testing";
import { of } from "rxjs";
import {
  HTTP_INTERCEPTORS,
  HttpClient,
  HttpParams,
  provideHttpClient,
  withInterceptorsFromDi,
} from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { ApiService, CamelcaseInterceptor, LoggerService } from "@corelib";
import { ProgramHttpAdapter } from "./program-http.adapter";
import { Program, ProgramDataSchema } from "@domain/program/program.model";
import { ProgramCreate } from "@domain/program/program-create.model";
import { Project } from "@domain/project/project.model";
import { ProjectAdditionalFields } from "@domain/project/project-additional-fields.model";
import { PartnerProgramFields } from "@domain/program/partner-program-fields.model";
import { ProgramAnalyticsOverview } from "@domain/program/program-analytics.model";

describe("ProgramHttpAdapter", () => {
  let adapter: ProgramHttpAdapter;
  let api: any;

  function setup(): void {
    api = { get: vi.fn(), post: vi.fn(), getFile: vi.fn(), postFile: vi.fn() };
    TestBed.configureTestingModule({
      providers: [ProgramHttpAdapter, { provide: ApiService, useValue: api }],
    });
    adapter = TestBed.inject(ProgramHttpAdapter);
  }

  const pagination = <T>(): { count: number; results: T[]; next: string; previous: string } => ({
    count: 0,
    results: [],
    next: "",
    previous: "",
  });

  it("attention preview keeps full selection, export posts a Blob query, send uses reviewed token", () => {
    setup();
    api.post.mockReturnValue(of({}));
    api.postFile.mockReturnValue(of(new Blob()));
    const query = {
      search: "Анна",
      selection: { mode: "all" as const, ids: [], excludedIds: [7] },
    };
    adapter.previewAttentionReminder(12, "participants-without-team", query).subscribe();
    expect(api.post).toHaveBeenLastCalledWith(
      "/programs/12/project-analytics/attention/participants-without-team/reminder-preview/",
      query,
    );
    adapter.exportAttention(12, "participants-without-team", query).subscribe();
    expect(api.postFile).toHaveBeenCalledExactlyOnceWith(
      "/programs/12/project-analytics/attention/participants-without-team/export/",
      query,
    );
    adapter.sendAttentionReminder(12, "participants-without-team", "reviewed-token").subscribe();
    expect(api.post).toHaveBeenLastCalledWith(
      "/programs/12/project-analytics/attention/participants-without-team/reminders/",
      { token: "reviewed-token" },
    );
    adapter
      .sendAttentionReminder(12, "participants-without-visit", "signed-selection", [123])
      .subscribe();
    expect(api.post).toHaveBeenLastCalledWith(
      "/programs/12/project-analytics/attention/participants-without-visit/reminders/",
      { token: "signed-selection", excludedRecipientIds: [123] },
    );
  });

  it("case list передаёт exact option, opt-in, поиск и страницу", () => {
    setup();
    api.get.mockReturnValue(of({}));
    adapter
      .getCaseProjects(12, {
        selection: { scope: "selected", caseName: " Кейс & A " },
        search: "  Проект ",
        limit: 25,
        offset: 50,
      })
      .subscribe();
    const [url, params] = api.get.mock.lastCall;
    expect(url).toBe("/programs/12/projects/");
    expect(Object.fromEntries(params.keys().map((key: string) => [key, params.get(key)]))).toEqual({
      view: "case_analytics",
      case_scope: "selected",
      case_name: " Кейс & A ",
      search: "Проект",
      limit: "25",
      offset: "50",
    });
  });

  it.each(["all", "without_case", "selected"] as const)(
    "case XLSX %s без фильтров сохраняет прежний отбор",
    scope => {
      setup();
      api.getFile.mockReturnValue(of(new Blob()));
      const selection =
        scope === "selected" ? { scope, caseName: "Без выбранного кейса" } : { scope };
      adapter.exportCaseProjects(12, selection).subscribe();
      const [url, params] = api.getFile.mock.lastCall;
      expect(url).toBe("/programs/12/export-projects/");
      expect(params.keys().sort()).toEqual(
        scope === "selected" ? ["case_name", "case_scope", "view"] : ["case_scope", "view"],
      );
      expect(params.get("view")).toBe("case_analytics");
      expect(params.get("case_scope")).toBe(scope);
      expect(params.get("case_name")).toBe(scope === "selected" ? "Без выбранного кейса" : null);
    },
  );

  it("list and export encode identical combined filters; export omits pagination", () => {
    setup();
    api.get.mockReturnValue(of({}));
    api.getFile.mockReturnValue(of(new Blob()));
    const selection = { scope: "selected", caseName: "Кейс & A" } as const;
    const filters = {
      search: "  Проект  ",
      submission: "submitted",
      presentation: "missing",
    } as const;
    adapter.getCaseProjects(12, { selection, ...filters, limit: 25, offset: 50 }).subscribe();
    adapter.exportCaseProjects(12, selection, filters).subscribe();
    const list = api.get.mock.lastCall[1] as HttpParams;
    const file = api.getFile.mock.lastCall[1] as HttpParams;
    expect(file.get("search")).toBe("Проект");
    expect(file.get("submission")).toBe("submitted");
    expect(file.get("presentation")).toBe("missing");
    expect(file.has("limit") || file.has("offset")).toBe(false);
    for (const key of file.keys()) expect(file.get(key)).toBe(list.get(key));
  });
  it("getAll идет в GET /programs/ c limit/offset и дополнительными фильтрами", () => {
    setup();
    api.get.mockReturnValue(of(pagination<Program>()));

    const extra = new HttpParams().set("status", "open");
    adapter.getAll(20, 10, extra).subscribe();

    const [url, params] = api.get.mock.lastCall;
    expect(url).toBe("/programs/");
    expect(params?.get("limit")).toBe("10");
    expect(params?.get("offset")).toBe("20");
    expect(params?.get("status")).toBe("open");
  });

  it("getOne идет в GET /programs/:id/", () => {
    setup();
    api.get.mockReturnValue(of({} as Program));

    adapter.getOne(5).subscribe();

    expect(api.get).toHaveBeenCalledExactlyOnceWith("/programs/5/");
  });

  it.each([true, false])(
    "передаёт флаги, кадрирование и приглашение из ответа API (черновик %s)",
    draft => {
      TestBed.configureTestingModule({
        providers: [
          ProgramHttpAdapter,
          provideHttpClient(withInterceptorsFromDi()),
          provideHttpClientTesting(),
          { provide: HTTP_INTERCEPTORS, multi: true, useClass: CamelcaseInterceptor },
          { provide: LoggerService, useValue: { warn: vi.fn() } },
          { provide: ApiService, useExisting: HttpClient },
        ],
      });
      const request = TestBed.inject(HttpTestingController);
      const response = vi.fn();
      TestBed.inject(ProgramHttpAdapter).getOne(5).subscribe(response);
      request.expectOne("/programs/5/").flush({
        id: 5,
        draft,
        is_competitive: !draft,
        is_user_expert: false,
        can_manage_program: true,
        image_framing: { mobile_cover: { x: 25, y: 30, zoom: 1.5 } },
        pending_expert_invitation_id: 17,
      });
      expect(response).toHaveBeenCalledExactlyOnceWith({
        id: 5,
        draft,
        isCompetitive: !draft,
        isUserExpert: false,
        canManageProgram: true,
        imageFraming: { mobileCover: { x: 25, y: 30, zoom: 1.5 } },
        pendingExpertInvitationId: 17,
      });
      request.verify();
    },
  );

  it.each(["all", "completed", "pending"] as const)(
    "назначения: scope=%s передаётся query-параметром",
    scope => {
      setup();
      api.get.mockReturnValue(of([]));
      adapter.getManagerAssignments(12, scope).subscribe();
      expect(api.get.mock.lastCall[0]).toBe("/programs/12/project-analytics/assignments/");
      expect(api.get.mock.lastCall[1].toString()).toBe(`scope=${scope}`);
    },
  );

  it("запрашивает критерии назначения внутри программы", () => {
    setup();
    api.get.mockReturnValue(of({}));
    adapter.getManagerAssignmentScores(12, 17).subscribe();
    expect(api.get).toHaveBeenCalledExactlyOnceWith(
      "/programs/12/project-analytics/assignments/17/scores/",
    );
  });

  it("getManagerOverview идёт в production project analytics программы", () => {
    setup();
    api.get.mockReturnValue(of({} as ProgramAnalyticsOverview));

    adapter.getManagerOverview(5).subscribe();

    expect(api.get).toHaveBeenCalledExactlyOnceWith("/programs/5/project-analytics/");
    expect(api.get.mock.calls.flat().join(" ")).not.toContain("manager-overview");
  });

  it("create идет в POST /programs/ с телом", () => {
    setup();
    api.post.mockReturnValue(of({} as Program));
    const body = {} as ProgramCreate;

    adapter.create(body).subscribe();

    expect(api.post).toHaveBeenCalledExactlyOnceWith("/programs/", body);
  });

  it("getDataSchema идет в GET /programs/:id/schema/", () => {
    setup();
    api.get.mockReturnValue(of({ dataSchema: {} as ProgramDataSchema }));

    adapter.getDataSchema(5).subscribe();

    expect(api.get).toHaveBeenCalledExactlyOnceWith("/programs/5/schema/");
  });

  it("register идет в POST /programs/:id/register/ c additionalData", () => {
    setup();
    api.post.mockReturnValue(of({} as ProgramDataSchema));

    adapter.register(5, { foo: "bar" }).subscribe();

    expect(api.post).toHaveBeenCalledExactlyOnceWith("/programs/5/register/", { foo: "bar" });
  });

  it("подтверждает приветствие в конкретной программе", () => {
    setup();
    api.post.mockReturnValue(of({ welcomeAcknowledgedAt: "2026-08-24T10:00:00Z" }));

    adapter.acknowledgeWelcome(5).subscribe();

    expect(api.post).toHaveBeenCalledExactlyOnceWith("/programs/5/acknowledge-welcome/", {});
  });

  it("getAllProjects идет в GET /programs/:id/projects", () => {
    setup();
    api.get.mockReturnValue(of(pagination<Project>()));
    const params = new HttpParams().set("q", "x");

    adapter.getAllProjects(5, params).subscribe();

    expect(api.get).toHaveBeenCalledExactlyOnceWith("/programs/5/projects/", params);
  });

  it("getAllMembers идет в GET /auth/public-users/ c partner_program", () => {
    setup();
    api.get.mockReturnValue(of(pagination<unknown>()));

    adapter.getAllMembers(5, 20, 10).subscribe();

    const [url, params] = api.get.mock.lastCall;
    expect(url).toBe("/auth/public-users/");
    expect(params?.get("partner_program")).toBe("5");
    expect(params?.get("limit")).toBe("10");
    expect(params?.get("offset")).toBe("20");
  });

  it("getProgramFilters идет в GET /programs/:id/filters/", () => {
    setup();
    api.get.mockReturnValue(of([] as PartnerProgramFields[]));

    adapter.getProgramFilters(5).subscribe();

    expect(api.get).toHaveBeenCalledExactlyOnceWith("/programs/5/filters/");
  });

  it("getProgramProjectAdditionalFields идет в GET /programs/:id/projects/apply/", () => {
    setup();
    api.get.mockReturnValue(of({} as ProjectAdditionalFields));

    adapter.getProgramProjectAdditionalFields(5).subscribe();

    expect(api.get).toHaveBeenCalledExactlyOnceWith("/programs/5/projects/apply/");
  });

  it("applyProjectToProgram идет в POST /programs/:id/projects/apply/ c трансформированным телом", () => {
    setup();
    api.post.mockReturnValue(of({ projectId: 1, programLinkId: 2 }));
    const dto = { project: { id: 42 } as Project, programFieldValues: [] };

    adapter.applyProjectToProgram(5, dto).subscribe();

    expect(api.post).toHaveBeenCalledExactlyOnceWith("/programs/5/projects/apply/", {
      project: dto.project,
      program_field_values: [],
    });
  });

  it("createProgramFilters идет в POST /programs/:id/projects/filter/ с query и body", () => {
    setup();
    api.post.mockReturnValue(of(pagination<Project>()));
    const params = new HttpParams().set("limit", "10");

    adapter.createProgramFilters(5, { status: ["open"] }, params).subscribe();

    expect(api.post).toHaveBeenCalledExactlyOnceWith("/programs/5/projects/filter/?limit=10", {
      filters: { status: ["open"] },
    });
  });

  it("submitCompettetiveProject идет в POST /programs/partner-program-projects/:id/submit/", () => {
    setup();
    api.post.mockReturnValue(of({} as Project));

    adapter.submitCompettetiveProject(99).subscribe();

    expect(api.post).toHaveBeenCalledExactlyOnceWith(
      "/programs/partner-program-projects/99/submit/",
      {},
    );
  });
});
