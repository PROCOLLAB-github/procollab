/** @format */

import { InteractivityChecker } from "@angular/cdk/a11y";
import { HttpErrorResponse } from "@angular/common/http";
import { TestBed } from "@angular/core/testing";
import { FileService } from "@corelib";
import { ProgramManagementMaterialsService } from "@api/program/program-management-materials.service";
import { of, throwError } from "rxjs";
import { ProgramMaterialsComponent } from "./program-materials.component";

describe("Материалы программы", () => {
  const link = {
    id: 1,
    title: "Расписание",
    url: "https://example.test/plan",
    file: null,
    updatedAt: "first",
  };
  const doc = {
    id: 2,
    title: "Положение",
    url: null,
    file: {
      id: "https://files.test/rules.pdf",
      link: "https://files.test/rules.pdf",
      name: "rules",
      extension: "pdf",
      size: 1024,
    },
    updatedAt: "second",
  };

  function setup(materials = [link, doc]) {
    const api = {
      list: vi.fn(() => of(materials)),
      create: vi.fn(() => of(link)),
      update: vi.fn(() => of(doc)),
      delete: vi.fn(() => of(undefined)),
    };
    const uploadFile = vi.fn(() => of({ url: "https://files.test/new.pdf" }));
    TestBed.configureTestingModule({
      imports: [ProgramMaterialsComponent],
      providers: [
        { provide: ProgramManagementMaterialsService, useValue: api },
        { provide: FileService, useValue: { uploadFile } },
      ],
    });
    const fixture = TestBed.createComponent(ProgramMaterialsComponent);
    fixture.componentRef.setInput("programId", 42);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const findButton = (root: ParentNode, label: string) =>
      Array.from(root.querySelectorAll("button")).find(
        button => button.textContent?.trim() === label,
      )!;
    async function dialog() {
      fixture.detectChanges();
      await vi.waitFor(() => expect(document.querySelector('[role="dialog"]')).toBeTruthy());
      fixture.detectChanges();
      return document.querySelector<HTMLElement>('[role="dialog"]')!;
    }
    function fill(input: HTMLInputElement, value: string) {
      input.value = value;
      input.dispatchEvent(new Event("input", { bubbles: true }));
      fixture.detectChanges();
    }
    function chooseMaterialAction(title: string, action: string) {
      host.querySelector<HTMLButtonElement>(`[aria-label="Действия материала: ${title}"]`)!.click();
      fixture.detectChanges();
      const item = [...document.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')].find(
        button => button.textContent?.trim() === action,
      );
      expect(item).toBeDefined();
      item?.click();
    }
    return { api, uploadFile, fixture, host, findButton, dialog, fill, chooseMaterialAction };
  }

  it("explains how to add the first material", () => {
    const { host, findButton } = setup([]);
    expect(host.querySelector("app-state")?.textContent).toContain(
      "Добавьте файл или ссылку, чтобы участники могли открыть их со страницы программы.",
    );
    expect(findButton(host, "Добавить материал").disabled).toBe(false);
  });

  it("shows links and files and creates a link after validating its protocol", async () => {
    const { api, fixture, host, findButton, dialog, fill } = setup();
    expect(api.list).toHaveBeenCalledWith(42);
    expect([...host.querySelectorAll("h3 a")].map(anchor => anchor.getAttribute("href"))).toEqual([
      link.url,
    ]);
    const fileLink = host.querySelector(".materials__info p a");
    expect(fileLink?.getAttribute("href")).toBe(doc.file.link);
    expect(fileLink?.parentElement?.textContent?.replace(/\s+/g, " ").trim()).toBe(
      "Файл · rules.pdf",
    );
    findButton(host, "Добавить материал").click();
    const editor = await dialog();
    findButton(editor, "Сохранить материал").click();
    fixture.detectChanges();
    expect(api.create).not.toHaveBeenCalled();
    expect(editor.querySelector('[role="alert"]')?.textContent).toContain(
      "Укажите название и файл или ссылку.",
    );
    fill(editor.querySelector("#program-material-title")!, " Новое расписание ");
    const url = editor.querySelector<HTMLInputElement>("#program-material-link")!;
    fill(url, "ftp://example.test/plan");
    findButton(editor, "Сохранить материал").click();
    fixture.detectChanges();
    expect(api.create).not.toHaveBeenCalled();
    expect(editor.querySelector('[role="alert"]')?.textContent).toContain("http:// или https://");

    fill(url, "https://example.test/new");
    findButton(editor, "Сохранить материал").click();
    fixture.detectChanges();
    expect(api.create).toHaveBeenCalledWith(42, {
      title: "Новое расписание",
      url: "https://example.test/new",
      file: null,
    });
    expect(api.list).toHaveBeenCalledTimes(2);
    expect(host.querySelector('[role="status"]')?.textContent).toContain("Изменения сохранены.");
  });

  it("keeps the edited title and replacement file after a conflict and retries with the current revision", async () => {
    const { api, uploadFile, fixture, findButton, dialog, fill, chooseMaterialAction } = setup();
    const fresh = { ...doc, title: "Изменено в админке", updatedAt: "third" };
    api.update.mockReturnValueOnce(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 409,
            error: { code: "stale_material", detail: "Материал уже изменён." },
          }),
      ),
    );
    api.list.mockReturnValue(of([link, fresh]));
    chooseMaterialAction("Положение", "Изменить");
    const editor = await dialog();
    expect(editor.textContent).toContain("rules.pdf");
    fill(editor.querySelector("#program-material-title")!, "Моё название");
    const file = new File(["test"], "new.pdf", { type: "application/pdf" });
    const input = editor.querySelector<HTMLInputElement>('input[type="file"]')!;
    Object.defineProperty(input, "files", { configurable: true, value: [file] });
    input.dispatchEvent(new Event("change", { bubbles: true }));
    fixture.detectChanges();
    expect(uploadFile).toHaveBeenCalledWith(file);

    findButton(editor, "Сохранить материал").click();
    fixture.detectChanges();
    const write = { title: "Моё название", url: null, file: "https://files.test/new.pdf" };
    expect(api.update).toHaveBeenNthCalledWith(1, 42, doc, write);
    expect(editor.querySelector<HTMLInputElement>("#program-material-title")?.value).toBe(
      "Моё название",
    );
    expect(editor.textContent).toContain("new.pdf");
    expect(editor.textContent).toContain(fresh.title);
    expect(findButton(editor, "Сохранить материал").disabled).toBe(true);
    findButton(editor, "Продолжить редактирование").click();
    fixture.detectChanges();
    findButton(editor, "Сохранить материал").click();
    expect(api.update).toHaveBeenNthCalledWith(2, 42, fresh, write);
    expect(api.list).toHaveBeenCalledTimes(3);
  });

  it("keeps an edited material on cancel or Escape and discards it only after confirmation", async () => {
    const { api, fixture, host, findButton, dialog, fill } = setup();
    // jsdom has no layout metrics for the focus trap to read.
    vi.spyOn(TestBed.inject(InteractivityChecker), "isFocusable").mockReturnValue(true);
    findButton(host, "Добавить материал").click();
    const editor = await dialog();
    const title = editor.querySelector<HTMLInputElement>("#program-material-title")!;
    fill(title, "Новое расписание");
    const cancel = findButton(editor, "Отмена");
    const getConfirm = () =>
      document.querySelector<HTMLElement>('[aria-labelledby="program-material-discard-title"]');
    cancel.focus();
    cancel.click();
    fixture.detectChanges();
    await vi.waitFor(() => expect(getConfirm()).toBeTruthy());
    const confirmation = getConfirm()!;
    expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(1);
    expect(title.closest("form")?.hidden).toBe(true);
    const stay = findButton(confirmation, "Остаться");
    await vi.waitFor(() => expect(document.activeElement).toBe(stay));
    stay.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    fixture.detectChanges();
    await vi.waitFor(() => expect(getConfirm()).toBeNull());
    expect(title.closest("form")?.hidden).toBe(false);
    expect(title.value).toBe("Новое расписание");
    expect(document.activeElement).toBe(cancel);

    cancel.click();
    fixture.detectChanges();
    await vi.waitFor(() => expect(getConfirm()).toBeTruthy());
    findButton(getConfirm()!, "Закрыть без сохранения").click();
    fixture.detectChanges();
    await vi.waitFor(() => expect(document.querySelector('[role="dialog"]')).toBeNull());
    expect(api.create).not.toHaveBeenCalled();
  });

  it("requires a confirmation to delete, then refreshes the list without the deleted material", async () => {
    const { api, host, fixture, findButton, dialog, chooseMaterialAction } = setup();
    chooseMaterialAction("Положение", "Удалить");
    const confirmation = await dialog();
    expect(
      confirmation.querySelector("#program-material-delete-description")?.textContent?.trim(),
    ).toBe("«Положение» исчезнет из программы. Исходный файл сохранится.");
    expect(api.delete).not.toHaveBeenCalled();
    api.list.mockReturnValue(of([link]));
    findButton(confirmation, "Удалить материал").click();
    fixture.detectChanges();
    expect(api.delete).toHaveBeenCalledWith(42, doc);
    expect(api.list).toHaveBeenCalledTimes(2);
    expect(host.textContent).toContain("Материал удалён");
    expect(host.querySelectorAll("h3 a")).toHaveLength(1);
  });

  it("предупреждает об удалении ссылки и ставит фокус на отмену", async () => {
    const { api, fixture, findButton, dialog, chooseMaterialAction } = setup();
    vi.spyOn(TestBed.inject(InteractivityChecker), "isFocusable").mockReturnValue(true);
    chooseMaterialAction("Расписание", "Удалить");
    const confirmation = await dialog();
    const cancel = findButton(confirmation, "Отмена");
    const warning = confirmation.querySelector("#program-material-delete-description");
    expect(confirmation.getAttribute("aria-describedby")).toBe(warning?.id);
    expect(warning?.textContent).toContain("«Расписание» исчезнет из программы.");
    expect(warning?.textContent).not.toContain("Исходный файл");
    await vi.waitFor(() => expect(document.activeElement).toBe(cancel));
    cancel.click();
    fixture.detectChanges();
    await vi.waitFor(() => expect(document.querySelector('[role="dialog"]')).toBeNull());
    expect(api.delete).not.toHaveBeenCalled();
  });
});
