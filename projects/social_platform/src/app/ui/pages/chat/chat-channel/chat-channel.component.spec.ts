/** @format */

import { HttpErrorResponse } from "@angular/common/http";
import { signal } from "@angular/core";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import {
  ChannelComposerCache,
  ChannelDraft,
  ChannelPublication,
  ProgramChannel,
  ProgramChannelService,
} from "@api/chat/program-channel.service";
import { ChatUnreadStateService } from "@api/chat/chat-unread-state.service";
import { ProfileInfoService } from "@api/profile/facades/profile-info.service";
import { FileService } from "@core/lib/services/file/file.service";
import { SnackbarService } from "@domain/shared/snackbar.service";
import { User } from "@domain/auth/user.model";
import { Subject, of, throwError } from "rxjs";
import { ChatChannelComponent } from "./chat-channel.component";

describe("ChatChannelComponent", () => {
  let fixture: ComponentFixture<ChatChannelComponent>;
  let view: HTMLElement;
  const channel: ProgramChannel = {
    id: 10,
    name: "Канал программы",
    imageAddress: null,
    canPublish: false,
    unreadCount: 0,
    firstUnreadMessageId: null,
    lastMessage: null,
    hasDraft: false,
  };
  const message = (id: number, text = "План программы"): ChannelPublication => ({
    id,
    author: null,
    text,
    createdAt: "2026-11-29T08:00:00Z",
    isEdited: false,
    clientMessageId: null,
    files: [],
  });
  const api = {
    changed: new Subject<void>(),
    updates: new Subject<{ channelId: number }>(),
    detail: vi.fn(),
    latest: vi.fn(),
    context: vi.fn(),
    changes: vi.fn(),
    read: vi.fn(),
    publish: vi.fn(),
    draft: vi.fn(),
    saveDraft: vi.fn(),
    recipients: vi.fn(),
    notifications: vi.fn(),
    setNotifications: vi.fn(),
    search: vi.fn(),
    files: vi.fn(),
    edit: vi.fn(),
    delete: vi.fn(),
  };
  const files = {
    uploadChatFile: vi.fn(),
    isChatAttachmentLink: (link: string) =>
      /^\/chats\/channels\/\d+\/messages\/\d+\/files\/[\w-]+\/download\/$/.test(link),
  };
  const cache = new ChannelComposerCache();

  const create = () => {
    fixture = TestBed.createComponent(ChatChannelComponent);
    fixture.componentRef.setInput("channelId", 10);
    fixture.detectChanges();
    view = fixture.nativeElement;
  };

  const type = (text: string) => {
    const input = view.querySelector("textarea")!;
    input.value = text;
    input.dispatchEvent(new Event("input"));
    fixture.detectChanges();
  };

  const submit = () => {
    view.querySelector("form")!.dispatchEvent(new Event("submit", { cancelable: true }));
    fixture.detectChanges();
  };

  beforeEach(async () => {
    vi.resetAllMocks();
    cache.entries.clear();
    api.detail.mockReturnValue(of(channel));
    api.latest.mockReturnValue(of({ results: [message(1)], olderThan: null, newerThan: null }));
    api.draft.mockReturnValue(of({ text: "", revision: 0 }));
    api.saveDraft.mockImplementation((_id: number, draft: ChannelDraft) =>
      of({ ...draft, revision: draft.revision + 1 }),
    );
    api.read.mockImplementation((_id: number, id: number) => of({ lastMessageId: id }));

    await TestBed.configureTestingModule({
      imports: [ChatChannelComponent],
      providers: [
        provideRouter([]),
        { provide: ProgramChannelService, useValue: api },
        { provide: ChannelComposerCache, useValue: cache },
        { provide: FileService, useValue: files },
        { provide: ChatUnreadStateService, useValue: { refresh: vi.fn() } },
        { provide: ProfileInfoService, useValue: { profile: signal({ id: 7 }) } },
        { provide: SnackbarService, useValue: { error: vi.fn() } },
      ],
    }).compileComponents();
  });

  it("renders the participant history without a composer or draft request", () => {
    create();
    expect(view.textContent).toContain("План программы");
    expect(view.querySelector("form")).toBeNull();
    expect(api.draft).not.toHaveBeenCalled();
  });

  it("applies live edits and deletions through the channel's history cursor", () => {
    api.latest.mockReturnValue(
      of({
        results: [message(1), message(2)],
        olderThan: null,
        newerThan: null,
        syncCursor: 12,
      }),
    );
    api.changes.mockReturnValue(
      of({
        results: [
          { type: "upsert", messageId: 1, message: message(1, "Обновленный план") },
          { type: "delete", messageId: 2 },
        ],
        nextCursor: 14,
        hasMore: false,
      }),
    );
    create();
    api.updates.next({ channelId: 11 });
    expect(api.changes).not.toHaveBeenCalled();
    api.updates.next({ channelId: 10 });
    fixture.detectChanges();
    expect(api.changes).toHaveBeenCalledWith(10, 12);
    expect(view.querySelector('[data-publication-id="1"]')?.textContent).toContain(
      "Обновленный план",
    );
    expect(view.querySelector('[data-publication-id="2"]')).toBeNull();
  });

  it("opens at the unread context, marks only the displayed publications and loads older history", () => {
    api.detail.mockReturnValue(of({ ...channel, firstUnreadMessageId: 2, unreadCount: 2 }));
    api.context
      .mockReturnValueOnce(of({ results: [message(2), message(3)], olderThan: 2, newerThan: 3 }))
      .mockReturnValueOnce(of({ results: [message(1)], olderThan: null, newerThan: 1 }));
    create();
    const viewport = view.querySelector<HTMLElement>('[aria-label="Публикации канала"]')!;
    const rect = (y: number, height: number) => new DOMRect(0, y, 200, height);
    vi.spyOn(viewport, "getBoundingClientRect").mockReturnValue(rect(0, 100));
    vi.spyOn(
      view.querySelector('[data-publication-id="2"]')!,
      "getBoundingClientRect",
    ).mockReturnValue(rect(20, 60));
    vi.spyOn(
      view.querySelector('[data-publication-id="3"]')!,
      "getBoundingClientRect",
    ).mockReturnValue(rect(120, 60));
    viewport.dispatchEvent(new Event("scroll"));
    expect(api.context).toHaveBeenNthCalledWith(1, 10, 2, "around");
    expect(api.read).toHaveBeenCalledExactlyOnceWith(10, 2);
    expect(view.textContent).toContain("Непрочитанные публикации");
    const older = [...view.querySelectorAll("button")].find(button =>
      button.textContent?.includes("предыдущие"),
    )!;
    older.click();
    fixture.detectChanges();
    expect(api.context).toHaveBeenNthCalledWith(2, 10, 2, "older");
    expect(view.querySelector('[data-publication-id="1"]')).toBeTruthy();
  });

  it("publishes staged chat attachments and reuses the UUID after an ambiguous failure", () => {
    api.detail.mockReturnValue(of({ ...channel, canPublish: true }));
    api.publish
      .mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 503 })))
      .mockReturnValueOnce(of(message(2, "Публикация")));
    files.uploadChatFile.mockReturnValue(of({ url: "private-chat-file-ref" }));
    create();
    const attachment = new File(["agenda"], "Расписание.pdf", { type: "application/pdf" });
    const input = view.querySelector<HTMLInputElement>('input[type="file"]')!;
    Object.defineProperty(input, "files", { value: [attachment] });
    input.dispatchEvent(new Event("change"));
    type("Публикация");
    submit();
    expect(view.textContent).toContain("Не удалось опубликовать");
    expect(view.querySelector("textarea")?.value).toBe("Публикация");
    submit();
    const payload = api.publish.mock.calls[0][1];
    expect(files.uploadChatFile).toHaveBeenCalledExactlyOnceWith(attachment);
    expect(payload).toEqual({
      text: "Публикация",
      fileUrls: ["private-chat-file-ref"],
      clientMessageId: expect.stringMatching(/^[a-f0-9-]{36}$/),
    });
    expect(api.publish).toHaveBeenNthCalledWith(2, 10, payload);
    expect(view.querySelector("textarea")?.value).toBe("");
    expect(view.querySelector('[data-publication-id="2"]')?.textContent).toContain("Публикация");
  });

  it("uses real recipient IDs to publish a mention", () => {
    api.detail.mockReturnValue(of({ ...channel, canPublish: true }));
    api.recipients.mockReturnValue(
      of({ results: [{ id: 27, firstName: "Ирина", lastName: "Тестова" }], next: null }),
    );
    api.publish.mockReturnValue(of(message(4)));
    create();
    const mentions = [...view.querySelectorAll("button")].find(button =>
      button.textContent?.includes("Упомянуть участника"),
    )!;
    mentions.click();
    fixture.detectChanges();
    expect(api.recipients).toHaveBeenCalledWith(10, 0);
    expect(view.textContent).toContain("Ирина Тестова");
    view.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click();
    type("Готово");
    submit();
    expect(api.publish).toHaveBeenCalledWith(
      10,
      expect.objectContaining({ mentionedUserIds: [27] }),
    );
  });

  it("allows participants to mute a channel without a composer", () => {
    api.notifications.mockReturnValue(of({ mode: "all", mutedUntil: null }));
    api.setNotifications.mockReturnValue(
      of({ mode: "mute_8h", mutedUntil: "2026-11-29T16:00:00Z" }),
    );
    create();
    view.querySelector<HTMLButtonElement>('[aria-label="Действия канала"]')!.click();
    fixture.detectChanges();
    const menuItems = [...document.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')];
    menuItems.find(item => item.textContent?.trim() === "Уведомления")!.click();
    fixture.detectChanges();
    const mode = [...view.querySelectorAll("button")].find(btn =>
      btn.textContent?.includes("Без звука на 8 часов"),
    )!;
    mode.click();
    fixture.detectChanges();
    expect(api.setNotifications).toHaveBeenCalledWith(10, "mute_8h");
    expect(mode.getAttribute("aria-pressed")).toBe("true");
    expect(view.querySelector(".composer")).toBeNull();
  });

  it("opens a search result in its publication context and keeps the query available", () => {
    api.search.mockReturnValue(of({ results: [message(19, "Расписание занятий")], next: null }));
    api.context.mockReturnValue(
      of({ results: [message(19, "Расписание занятий")], olderThan: 19, newerThan: 19 }),
    );
    create();
    view.querySelector<HTMLButtonElement>('[aria-label="Действия канала"]')!.click();
    fixture.detectChanges();
    [...document.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')]
      .find(item => item.textContent?.trim() === "Поиск в канале")!
      .click();
    fixture.detectChanges();
    const query = view.querySelector<HTMLInputElement>('input[type="search"]')!;
    query.value = "расписание";
    query.closest("form")!.dispatchEvent(new Event("submit", { cancelable: true }));
    fixture.detectChanges();
    expect(api.search).toHaveBeenCalledWith(
      10,
      { query: "расписание", authorId: "", scope: "all" },
      0,
    );
    view.querySelector<HTMLButtonElement>(".tools__result")!.click();
    fixture.detectChanges();
    expect(api.context).toHaveBeenCalledWith(10, 19, "around");
    expect(view.querySelector('.publication--target[data-publication-id="19"]')).toBeTruthy();
    expect(view.querySelector<HTMLInputElement>('input[type="search"]')?.value).toBe("расписание");
  });

  it("offers downloads only for protected files within the chosen channel", () => {
    api.files.mockReturnValue(
      of({
        results: [
          {
            name: "Расписание",
            extension: "pdf",
            size: 125,
            link: "/chats/channels/10/messages/1/files/key/download/",
          },
          {
            name: "Чужой файл",
            extension: "pdf",
            size: 125,
            link: "/chats/channels/11/messages/1/files/key/download/",
          },
        ],
        next: null,
      }),
    );
    create();
    view.querySelector<HTMLButtonElement>('[aria-label="Действия канала"]')!.click();
    fixture.detectChanges();
    [...document.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')]
      .find(item => item.textContent?.trim() === "Файлы")!
      .click();
    fixture.detectChanges();
    expect(api.files).toHaveBeenCalledWith(10, 0);
    const attachments = view.querySelectorAll("app-chat-attachment");
    expect(attachments[0].querySelector("button")?.textContent).toContain("Расписание");
    expect(attachments[1].textContent).toContain("файл недоступен");
    expect(attachments[1].querySelector("button")).toBeNull();
  });

  it("shows publication actions only for the author's own posts and confirms delete", () => {
    const mine = { ...message(1), author: { id: 7 } as User };
    const theirs = { ...message(2), author: { id: 8 } as User };
    api.detail.mockReturnValue(of({ ...channel, canPublish: true }));
    api.latest.mockReturnValue(of({ results: [mine, theirs], olderThan: null, newerThan: null }));
    api.delete.mockReturnValue(of(undefined));
    create();
    const triggers = view.querySelectorAll<HTMLButtonElement>(
      '[aria-label="Действия с публикацией"]',
    );
    expect(triggers).toHaveLength(1);
    expect(triggers[0].closest("article")?.getAttribute("data-publication-id")).toBe("1");
    triggers[0].click();
    fixture.detectChanges();
    [...document.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')]
      .find(item => item.textContent?.trim() === "Удалить")!
      .click();
    fixture.detectChanges();
    expect(api.delete).not.toHaveBeenCalled();
    const confirm = view.querySelector<HTMLFormElement>(".publication__action")!;
    confirm.dispatchEvent(new Event("submit", { cancelable: true }));
    fixture.detectChanges();
    expect(api.delete).toHaveBeenCalledWith(10, 1);
    expect(view.querySelector('[data-publication-id="1"]')).toBeNull();
    expect(view.querySelector('[data-publication-id="2"]')).toBeTruthy();
  });

  it("preserves an unsaved draft on navigation and asks before replacing a newer remote draft", () => {
    api.detail.mockReturnValue(of({ ...channel, canPublish: true }));
    api.draft
      .mockReturnValueOnce(of({ text: "Старый текст", revision: 5 }))
      .mockReturnValueOnce(of({ text: "Текст с другого устройства", revision: 6 }));
    create();
    type("Мой текст");
    fixture.destroy();
    create();
    expect(view.querySelector("textarea")?.value).toBe("Мой текст");
    expect(view.textContent).toContain("Черновик изменился");
    expect(view.querySelector<HTMLButtonElement>('button[type="submit"]')?.disabled).toBe(true);
    const keep = [...view.querySelectorAll("button")].find(button =>
      button.textContent?.includes("Оставить мой текст"),
    )!;
    keep.click();
    expect(api.saveDraft).toHaveBeenCalledWith(10, { text: "Мой текст", revision: 6 });
  });

  it("reports unavailable channels without loading their publications", () => {
    api.detail.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
    create();
    expect(view.querySelector('[role="alert"]')?.textContent).toContain("Канал недоступен");
    expect(api.latest).not.toHaveBeenCalled();
    expect(view.querySelector("form")).toBeNull();
  });
});
