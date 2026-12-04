/** @format */
import { TestBed } from "@angular/core/testing";
import { firstValueFrom, of } from "rxjs";
import { ProgramShellInfoService } from "@api/program/facades/program-shell-info.service";
import { ProgramOrganizersRepositoryPort } from "@domain/program/ports/program-organizers.repository.port";
import { ProgramRepositoryPort } from "@domain/program/ports/program.repository.port";
import { Program } from "@domain/program/program.model";
import { ProgramHttpAdapter } from "@infrastructure/adapters/program/program-http.adapter";
import { ProgramRepository } from "@infrastructure/repository/program/program.repository";
import { ProgramOrganizersUseCase } from "./program-organizers.use-case";

describe("Кеш прав организатора", () => {
  it("перечитывает права в каталоге и на странице после принятия и самовыхода", async () => {
    let isUserManager = false;
    const program = () => ({ ...Program.default(), id: 8, isUserManager });
    const api = {
      getOne: vi.fn(() => of(program())),
      getAll: vi.fn(() => of({ count: 1, results: [program()], next: "", previous: "" })),
    };
    const organizers = {
      accept: vi.fn(() => {
        isUserManager = true;
        return of({ programId: 8, accepted: true, draft: false });
      }),
      remove: vi.fn(() => {
        isUserManager = false;
        return of({ accessRemoved: true, programId: 8 });
      }),
      list: vi.fn(),
      invite: vi.fn(),
      invitationAction: vi.fn(),
      invitation: vi.fn(),
      resetPassword: vi.fn(),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: ProgramHttpAdapter, useValue: api },
        { provide: ProgramRepositoryPort, useExisting: ProgramRepository },
        { provide: ProgramOrganizersRepositoryPort, useValue: organizers },
      ],
    });
    const repository = TestBed.inject(ProgramRepository);
    const shell = TestBed.inject(ProgramShellInfoService);
    const useCase = TestBed.inject(ProgramOrganizersUseCase);
    shell.invalidatePrograms();
    try {
      expect((await firstValueFrom(repository.getOne(8))).isUserManager).toBe(false);
      await firstValueFrom(shell.ensureProgramsLoaded());
      expect(shell.programs()[0].isUserManager).toBe(false);

      await firstValueFrom(useCase.accept("organizer-token"));
      expect(shell.programs()).toEqual([]);
      expect((await firstValueFrom(repository.getOne(8))).isUserManager).toBe(true);
      await firstValueFrom(shell.ensureProgramsLoaded());
      expect(shell.programs()[0].isUserManager).toBe(true);

      await firstValueFrom(useCase.remove(8, 2, "current-revision"));
      expect((await firstValueFrom(repository.getOne(8))).isUserManager).toBe(false);
      expect(shell.programs()[0].isUserManager).toBe(false);
      expect(api.getOne).toHaveBeenCalledTimes(3);
      expect(api.getAll).toHaveBeenCalledTimes(3);
    } finally {
      shell.invalidatePrograms();
    }
  });
});
