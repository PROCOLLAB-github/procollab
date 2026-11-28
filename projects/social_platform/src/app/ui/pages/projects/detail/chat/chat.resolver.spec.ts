/** @format */

import { TestBed } from "@angular/core/testing";
import { ProjectChatResolver } from "./chat.resolver";
import {
  ActivatedRouteSnapshot,
  convertToParamMap,
  RouterStateSnapshot,
  provideRouter,
} from "@angular/router";
import { firstValueFrom, Observable, of } from "rxjs";
import { GetProjectUseCase } from "@api/project/use-cases/get-project.use-case";
import { ProjectsDetailUIInfoService } from "@api/project/facades/detail/ui/projects-detail-ui.service";
import { Project } from "@domain/project/project.model";

describe("ProjectChatResolver", () => {
  const load = vi.fn((id: number) => of({ ok: true, value: { id } }));
  const applySetProject = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: GetProjectUseCase,
          useValue: { execute: load },
        },
        {
          provide: ProjectsDetailUIInfoService,
          useValue: { applySetProject },
        },
      ],
    });
  });

  const resolve = (route: Partial<ActivatedRouteSnapshot>) =>
    firstValueFrom(
      TestBed.runInInjectionContext(() =>
        ProjectChatResolver(route as ActivatedRouteSnapshot, {} as RouterStateSnapshot),
      ) as Observable<Project>,
    );

  it("loads a project from the standalone chat's parent route", async () => {
    const project = await resolve({
      paramMap: convertToParamMap({}),
      parent: { paramMap: convertToParamMap({ projectId: 1 }) } as ActivatedRouteSnapshot,
    });
    expect(project.id).toBe(1);
    expect(applySetProject).toHaveBeenCalledWith(project);
  });

  it("loads an embedded project from its own route and keeps the detail page state", async () => {
    const project = await resolve({
      paramMap: convertToParamMap({ projectId: 2 }),
      data: { embeddedChat: true },
    });
    expect(project.id).toBe(2);
    expect(applySetProject).not.toHaveBeenCalled();
  });
});
