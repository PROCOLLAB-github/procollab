/** @format */

import { afterEveryRender, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { ProjectStepService } from "@api/project/project-step.service";
import { EditStep } from "@core/lib/models/edit-step";
import { DesktopLayoutService } from "@uilib";
import { ProjectNavigationComponent } from "./project-navigation.component";

vi.mock("@angular/core", async importOriginal => ({
  ...(await importOriginal<typeof import("@angular/core")>()),
  afterEveryRender: vi.fn(),
}));

describe("ProjectNavigationComponent", () => {
  it("brings the active mobile step into view without changing focus", async () => {
    const activeStep = signal<EditStep>("additional");
    await TestBed.configureTestingModule({
      imports: [ProjectNavigationComponent],
      providers: [
        provideRouter([]),
        { provide: DesktopLayoutService, useValue: { desktop: signal(false) } },
        { provide: ProjectStepService, useValue: { currentStep: activeStep } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(ProjectNavigationComponent);
    fixture.componentRef.setInput("navItems", [
      { step: "main", label: "Основные данные", src: "" },
      { step: "additional", label: "Данные для конкурсов", src: "" },
    ]);
    fixture.detectChanges();
    const render: unknown = vi.mocked(afterEveryRender).mock.calls[0]?.[0];
    if (typeof render !== "function") throw new Error("Missing render callback");

    const host: HTMLElement = fixture.nativeElement;
    const navigation = host.querySelector("nav")!;
    const [mainTab, additionalTab] = navigation.querySelectorAll("button");
    Object.defineProperty(navigation, "clientWidth", { value: 358 });
    vi.spyOn(navigation, "getBoundingClientRect").mockReturnValue(new DOMRect(16, 0, 358, 44));
    vi.spyOn(mainTab, "getBoundingClientRect").mockImplementation(
      () => new DOMRect(16 - navigation.scrollLeft, 0, 180, 44),
    );
    vi.spyOn(additionalTab, "getBoundingClientRect").mockImplementation(
      () => new DOMRect(854 - navigation.scrollLeft, 0, 224, 44),
    );

    const originalFocus = document.activeElement;
    render();
    expect(navigation.scrollLeft).toBe(704);
    expect(document.activeElement).toBe(originalFocus);

    activeStep.set("main");
    fixture.detectChanges();
    render();
    expect(navigation.scrollLeft).toBe(0);
    expect(document.activeElement).toBe(originalFocus);
  });
});
