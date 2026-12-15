/** @format */
import { InteractivityChecker } from "@angular/cdk/a11y";
import { TestBed } from "@angular/core/testing";
import { By } from "@angular/platform-browser";
import { ActivatedRoute, convertToParamMap, provideRouter } from "@angular/router";
import { BehaviorSubject, NEVER, of } from "rxjs";
import { ApiService } from "@corelib";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ProgramDetailMainUIInfoService } from "@api/program/facades/detail/ui/program-detail-main-ui-info.service";
import { ProgramCertificatesUseCase } from "@api/program/use-cases/program-certificates.use-case";
import { Program } from "@domain/program/program.model";
import { ManagementCertificatesComponent } from "@ui/pages/program/management/certificates/certificates.component";
import { ProgramCertificatesPageComponent } from "./certificates-page.component";

async function setup(role: Partial<Program>) {
  const settings = vi.fn(() => NEVER);
  const routeParams = new BehaviorSubject(convertToParamMap({ programId: 12 }));
  await TestBed.configureTestingModule({
    imports: [ProgramCertificatesPageComponent],
    providers: [
      provideRouter([]),
      ProgramDetailMainUIInfoService,
      { provide: ApiService, useValue: { get: () => of({ seen: [] }) } },
      {
        provide: ActivatedRoute,
        useValue: { paramMap: routeParams },
      },
    ],
  })
    .overrideComponent(ManagementCertificatesComponent, {
      set: { providers: [{ provide: ProgramCertificatesUseCase, useValue: { settings } }] },
    })
    .compileComponents();
  const program = TestBed.inject(ProgramDetailMainUIInfoService).program;
  program.set({ ...Program.default(), id: 12, ...role });
  const fixture = TestBed.createComponent(ProgramCertificatesPageComponent);
  fixture.detectChanges();
  return { fixture, settings, routeParams, program };
}

describe("Program certificates page", () => {
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
  });

  it("only requests settings for the manager of the program in the URL", async () => {
    const { fixture, settings, routeParams, program } = await setup({ isUserManager: true });
    expect(settings).toHaveBeenCalledExactlyOnceWith(12);
    const host = fixture.nativeElement as HTMLElement;
    expect(
      host
        .querySelector("app-program-management-header [aria-current='page']")
        ?.textContent?.trim(),
    ).toBe("Участники");

    routeParams.next(convertToParamMap({ programId: 24 }));
    fixture.detectChanges();
    expect(settings).toHaveBeenCalledTimes(1);
    expect(fixture.debugElement.query(By.directive(ManagementCertificatesComponent))).toBeNull();
    expect(host.querySelector("app-program-management-header")).toBeNull();

    program.set({ ...Program.default(), id: 24, isUserMember: true, isUserExpert: true });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain(
      "Сертификаты доступны организаторам программы.",
    );
    expect(settings).toHaveBeenCalledTimes(1);
  });

  it("blocks navigation while saving and asks before discarding the editor changes", async () => {
    const { fixture } = await setup({ isUserManager: true });
    // jsdom has no layout metrics for the focus trap to read.
    vi.spyOn(TestBed.inject(InteractivityChecker), "isFocusable").mockReturnValue(true);
    const editor = fixture.debugElement.query(By.directive(ManagementCertificatesComponent))
      .componentInstance as ManagementCertificatesComponent;
    vi.spyOn(editor, "dirty").mockReturnValue(true);
    editor.busy.set(true);
    expect(await fixture.componentInstance.canLeave()).toBe(false);
    const dialog = () =>
      document.querySelector<HTMLElement>('[aria-labelledby="certificate-discard-heading"]');
    expect(dialog()).toBeNull();

    editor.busy.set(false);
    const stay = fixture.componentInstance.canLeave();
    fixture.detectChanges();
    await vi.waitFor(() => {
      const stayButton = dialog()?.querySelector("button[cdkFocusInitial]");
      expect(stayButton?.textContent?.trim()).toBe("Остаться");
      expect(document.activeElement).toBe(stayButton);
    });
    dialog()?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(await stay).toBe(false);
    expect(editor.dirty()).toBe(true);

    const leave = fixture.componentInstance.canLeave();
    fixture.detectChanges();
    await vi.waitFor(() => {
      const button = Array.from(dialog()?.querySelectorAll("button") ?? []).find(
        item => item.textContent?.trim() === "Выйти без сохранения",
      );
      expect(button).toBeDefined();
      button?.click();
    });
    expect(await leave).toBe(true);
  });
});
