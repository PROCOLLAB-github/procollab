/** @format */

import { HTTP_INTERCEPTORS, provideHttpClient, withInterceptorsFromDi } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { firstValueFrom } from "rxjs";
import { CamelcaseInterceptor } from "@core/lib/interceptors/camelcase.interceptor";
import { API_URL } from "@core/lib/providers";
import { LoggerService } from "@core/lib/services/logger/logger.service";
import { GetCabinetApplicationsUseCase } from "./use-cases/get-cabinet-applications.use-case";

const url = "https://local.test/evaluation/applications/";

describe("Проектные работы в кабинете эксперта", () => {
  beforeEach(() =>
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptorsFromDi()),
        provideHttpClientTesting(),
        { provide: API_URL, useValue: "https://local.test" },
        { provide: HTTP_INTERCEPTORS, useClass: CamelcaseInterceptor, multi: true },
        { provide: LoggerService, useValue: { warn: vi.fn() } },
      ],
    }),
  );

  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it("сохраняет поиск, фильтры, счётчики и обе ссылки на проект", async () => {
    const filters = JSON.stringify({ city: ["Москва"] });
    const result = firstValueFrom(
      TestBed.inject(GetCabinetApplicationsUseCase).execute({
        status: "pending",
        q: "Проект",
        programId: 7,
        filters,
        limit: 20,
        offset: 0,
      }),
    );
    const request = TestBed.inject(HttpTestingController).expectOne(req => req.url === url);
    expect(request.request.method).toBe("GET");
    expect(
      Object.fromEntries(
        request.request.params.keys().map(key => [key, request.request.params.get(key)]),
      ),
    ).toEqual({
      status: "pending",
      q: "Проект",
      program_id: "7",
      filters,
      limit: "20",
      offset: "0",
    });
    const program = { id: 7, name: "Программа" };
    const counts = { count: 1, limit: 20, offset: 0, pending: 1, completed: 2, unavailable: 3 };
    request.flush({
      ...counts,
      results: [
        {
          application: {
            kind: "legacy_project",
            name: "Проект",
            program_id: 7,
            project_id: 42,
            program_link_id: 97,
          },
          assignment_id: 15,
          program,
          deadline: null,
          case_name: "Кейс",
          is_completed: false,
          can_rate: true,
          blocked_reason: null,
        },
      ],
    });
    expect(await result).toEqual({
      ok: true,
      value: {
        ...counts,
        results: [
          {
            application: {
              kind: "legacy_project",
              name: "Проект",
              programId: 7,
              projectId: 42,
              programLinkId: 97,
            },
            assignmentId: 15,
            program,
            deadline: null,
            caseName: "Кейс",
            isCompleted: false,
            canRate: true,
            blockedReason: null,
          },
        ],
      },
    });
  });

  it.each([
    [401, "unauthorized"],
    [403, "forbidden"],
  ])("возвращает ошибку прав при ответе %s", async (status, code) => {
    const result = firstValueFrom(TestBed.inject(GetCabinetApplicationsUseCase).execute());
    TestBed.inject(HttpTestingController).expectOne(url).flush(null, { status, statusText: code });
    expect(await result).toEqual({
      ok: false,
      error: {
        code,
        detail: expect.any(String),
        errors: [],
        meta: {},
      },
    });
  });
});
