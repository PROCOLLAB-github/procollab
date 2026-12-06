/** @format */

import { OverlayContainer } from "@angular/cdk/overlay";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { ApiService } from "@corelib";
import { of, Subject, throwError } from "rxjs";
import { ProgramManagementHelpComponent } from "./program-management-help.component";

const path = "/programs/42/management/help-state/";
const guides = [
  { id: "launch-v1", title: "Запуск", steps: [{ title: "Подготовка", body: "Проверьте сроки." }] },
  {
    id: "settings-v1",
    title: "Настройки",
    steps: [{ title: "Даты", body: "Укажите даты программы." }],
  },
];

describe("ProgramManagementHelpComponent", () => {
  let fixture: ComponentFixture<ProgramManagementHelpComponent>;
  let overlay: HTMLElement;
  const get = vi.fn();
  const post = vi.fn();

  beforeEach(() => {
    get.mockReset().mockReturnValue(of({ guides, seen: [] }));
    post.mockReset().mockReturnValue(of({ guides, seen: ["settings-v1"] }));
    TestBed.configureTestingModule({
      imports: [ProgramManagementHelpComponent],
      providers: [{ provide: ApiService, useValue: { get, post } }],
    });
    fixture = TestBed.createComponent(ProgramManagementHelpComponent);
    fixture.componentRef.setInput("programId", 42);
    fixture.componentRef.setInput("preferredGuide", "settings-v1");
    fixture.detectChanges();
    overlay = TestBed.inject(OverlayContainer).getContainerElement();
  });

  function dialogButton(text: string): HTMLButtonElement {
    const button = Array.from(overlay.querySelectorAll("button")).find(
      element => element.textContent?.trim() === text,
    );
    expect(button).toBeDefined();
    return button!;
  }

  async function renderOverlay(): Promise<void> {
    fixture.detectChanges();
    await new Promise(resolve => setTimeout(resolve, 0));
    fixture.detectChanges();
  }

  async function open(): Promise<void> {
    const trigger: HTMLButtonElement = fixture.nativeElement.querySelector("button");
    trigger.click();
    await renderOverlay();
  }

  it("loads the contextual guide on demand and reopens a read guide", async () => {
    const request = new Subject<{ guides: typeof guides; seen: string[] }>();
    get.mockReturnValueOnce(request);
    expect(get).not.toHaveBeenCalled();

    await open();
    expect(get).toHaveBeenCalledWith(path);
    expect(overlay.querySelector('[role="status"]')?.textContent).toContain("Загружаем");
    request.next({ guides, seen: ["settings-v1"] });
    fixture.detectChanges();
    expect(overlay.querySelector('[role="dialog"]')?.getAttribute("aria-labelledby")).toBe(
      "program-management-help-title",
    );
    const topic = overlay.querySelector("select")!;
    expect(topic.value).toBe("settings-v1");
    expect(overlay.textContent).toContain("Укажите даты программы.");
    expect(dialogButton("Прочитано").getAttribute("aria-disabled")).toBe("true");
    topic.value = "launch-v1";
    topic.dispatchEvent(new Event("change"));
    fixture.detectChanges();
    expect(overlay.textContent).toContain("Проверьте сроки.");

    overlay
      .querySelector('[role="dialog"]')!
      .dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await renderOverlay();
    expect(overlay.querySelector('[role="dialog"]')).toBeNull();

    get.mockReturnValueOnce(of({ guides, seen: ["settings-v1"] }));
    await open();
    expect(overlay.textContent).toContain("Укажите даты программы.");
    expect(dialogButton("Прочитано").getAttribute("aria-disabled")).toBe("true");
    expect(get).toHaveBeenCalledTimes(2);
    expect(post).not.toHaveBeenCalled();
  });

  it("posts once on explicit marking and applies the returned read state", async () => {
    const request = new Subject<{ guides: typeof guides; seen: string[] }>();
    post.mockReturnValueOnce(request);
    await open();

    dialogButton("Отметить как прочитанное").click();
    fixture.detectChanges();
    dialogButton("Сохраняем отметку…").click();
    expect(post).toHaveBeenCalledExactlyOnceWith(path, { guide: "settings-v1" });

    request.next({ guides, seen: ["settings-v1"] });
    fixture.detectChanges();
    const read = dialogButton("Прочитано");
    expect(read.getAttribute("aria-disabled")).toBe("true");
    read.click();
    expect(post).toHaveBeenCalledTimes(1);
  });

  it("retries loading and marking after errors without losing the selected guide", async () => {
    get.mockReturnValueOnce(throwError(() => new Error()));
    post.mockReturnValueOnce(throwError(() => new Error()));
    await open();
    expect(overlay.querySelector('[role="alert"]')?.textContent).toContain("загрузить");

    dialogButton("Повторить загрузку").click();
    fixture.detectChanges();
    expect(overlay.querySelector("select")?.value).toBe("settings-v1");
    dialogButton("Отметить как прочитанное").click();
    fixture.detectChanges();
    expect(overlay.querySelector('[role="alert"]')?.textContent).toContain("сохранить отметку");
    expect(overlay.textContent).toContain("Укажите даты программы.");

    dialogButton("Отметить как прочитанное").click();
    fixture.detectChanges();
    expect(overlay.querySelector('[role="alert"]')).toBeNull();
    expect(dialogButton("Прочитано")).toBeDefined();
    expect(get).toHaveBeenCalledTimes(2);
    expect(post).toHaveBeenCalledTimes(2);
  });

  it("cancels a previous program request and loads the newly selected program", async () => {
    const oldRequest = new Subject<{ guides: typeof guides; seen: string[] }>();
    get.mockReturnValueOnce(oldRequest);
    await open();
    expect(oldRequest.observed).toBe(true);

    fixture.componentRef.setInput("programId", 84);
    await renderOverlay();
    expect(oldRequest.observed).toBe(false);
    expect(overlay.querySelector('[role="dialog"]')).toBeNull();

    await open();
    expect(get).toHaveBeenLastCalledWith("/programs/84/management/help-state/");
    expect(overlay.textContent).toContain("Укажите даты программы.");
  });
});
