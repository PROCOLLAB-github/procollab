/** @format */

import { TestBed } from "@angular/core/testing";
import { ActivatedRouteSnapshot, RouterStateSnapshot } from "@angular/router";
import { GetProgramUseCase } from "@api/program/use-cases/get-program.use-case";
import { ProgramDetailMainUIInfoService } from "@api/program/facades/detail/ui/program-detail-main-ui-info.service";
import { Program } from "@domain/program/program.model";
import { fail, ok } from "@domain/shared/result.type";
import { firstValueFrom, Observable, of, throwError } from "rxjs";
import { ProgramLaunchUseCase } from "@api/program/use-cases/program-launch.use-case";
import { ProgramDetailResolver, ProgramManagementResolver } from "./detail.resolver";

describe("ProgramDetailResolver", () => {
  const program = { ...Program.default(), id: 7 };
  let getProgram: { execute: ReturnType<typeof vi.fn> };
  let ui: ProgramDetailMainUIInfoService;
  let settings: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    settings = vi.fn().mockReturnValue(of({ id: 7 }));
    getProgram = { execute: vi.fn().mockReturnValue(of(ok(program))) };
    TestBed.configureTestingModule({
      providers: [
        ProgramDetailMainUIInfoService,
        { provide: ProgramLaunchUseCase, useValue: { settings } },
        { provide: GetProgramUseCase, useValue: getProgram },
      ],
    });
    ui = TestBed.inject(ProgramDetailMainUIInfoService);
  });

  function resolve(programId: unknown, resolver = ProgramDetailResolver) {
    return firstValueFrom(
      TestBed.runInInjectionContext(() =>
        resolver(
          { params: { programId } } as unknown as ActivatedRouteSnapshot,
          {} as RouterStateSnapshot,
        ),
      ) as Observable<Program>,
    );
  }

  it("converts the actual string route parameter to a number before the use case", async () => {
    expect(await resolve("7")).toBe(program);
    expect(getProgram.execute).toHaveBeenCalledExactlyOnceWith(7);
    expect(typeof getProgram.execute.mock.calls[0][0]).toBe("number");
    expect(ui.program()).toBe(program);
  });

  it.each(["abc", "NaN", "0", "-7", "1.5", "Infinity", "", undefined])(
    "invalid route %s uses the existing Program fallback without a request",
    async programId => {
      const result = await resolve(programId);
      expect(getProgram.execute).not.toHaveBeenCalled();
      expect(result).toBeInstanceOf(Program);
      expect(result).toEqual(new Program());
      expect(ui.program()).toBe(result);
      expect(ui.registeredProgramModal()).toBeFalsy();
    },
  );

  it("uses the management grant only in management and never mutates the public program", async () => {
    const admin = { ...program, isUserManager: false, canManageProgram: true };
    getProgram.execute.mockReturnValue(of(ok(admin)));
    expect((await resolve("7", ProgramManagementResolver)).isUserManager).toBe(true);
    expect(ui.program()?.isUserManager).toBe(true);
    expect(admin.isUserManager).toBe(false);
    expect((await resolve("7")).isUserManager).toBe(false);
    expect(settings).not.toHaveBeenCalled();
  });

  it("honours an explicit denial even when direct membership is present", async () => {
    getProgram.execute.mockReturnValue(
      of(ok({ ...program, isUserManager: true, canManageProgram: false })),
    );
    expect((await resolve("7", ProgramManagementResolver)).isUserManager).toBe(false);
    expect(settings).not.toHaveBeenCalled();
  });

  it("confirms legacy administrator access via the same protected program", async () => {
    expect((await resolve("7", ProgramManagementResolver)).isUserManager).toBe(true);
    expect(settings).toHaveBeenCalledExactlyOnceWith(7);
    expect(program.isUserManager).toBe(false);
  });

  it("does not fetch settings for a direct manager on a legacy API", async () => {
    getProgram.execute.mockReturnValue(of(ok({ ...program, isUserManager: true })));
    expect((await resolve("7", ProgramManagementResolver)).isUserManager).toBe(true);
    expect(settings).not.toHaveBeenCalled();
  });

  it.each([401, 403, 404, 500, 0])("denies fallback on status %s", async status => {
    settings.mockReturnValue(throwError(() => ({ status })));
    expect((await resolve("7", ProgramManagementResolver)).isUserManager).toBe(false);
    expect(ui.program()?.isUserManager).toBe(false);
  });

  it("rejects mismatched settings and never uses a program from another route", async () => {
    settings.mockReturnValue(of({ id: 19 }));
    expect((await resolve("7", ProgramManagementResolver)).isUserManager).toBe(false);
    getProgram.execute.mockReturnValue(of(ok({ ...program, id: 19, canManageProgram: true })));
    expect(await resolve("7", ProgramManagementResolver)).toEqual(new Program());
    expect(settings).toHaveBeenCalledTimes(1);
  });

  it("preserves the existing fallback on get_program_error", async () => {
    getProgram.execute.mockReturnValue(of(fail({ kind: "get_program_error" })));
    expect(await resolve("7")).toEqual(new Program());
    expect(getProgram.execute).toHaveBeenCalledExactlyOnceWith(7);
  });
});
