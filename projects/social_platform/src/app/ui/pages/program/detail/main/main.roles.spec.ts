/** @format */

import { Component, input, output } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { ActivatedRoute, provideRouter } from "@angular/router";
import { By } from "@angular/platform-browser";
import { BehaviorSubject, of } from "rxjs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProgramDetailMainComponent } from "./main.component";
import { MyCertificateComponent } from "./my-certificate.component";
import { ProgramCertificatesUseCase } from "@api/program/use-cases/program-certificates.use-case";
import { ProgramRoleWidgetComponent } from "./role-widget/program-role-widget.component";
import { NewsFormComponent } from "@ui/widgets/news-form/news-form.component";
import { NewsCardComponent } from "@ui/widgets/news-card/news-card.component";
import { ProgramDetailMainService } from "@api/program/facades/detail/program-detail-main-info.service";
import { ProgramDetailMainUIInfoService } from "@api/program/facades/detail/ui/program-detail-main-ui-info.service";
import { NewsInfoService } from "@api/news/news-info.service";
import { ExpandService } from "@api/expand/expand.service";
import { ProjectAdditionalService } from "@api/project/facades/edit/project-additional.service";
import { LoadingService } from "@api/shared/loading.service";
import { FetchNewsUseCase } from "@api/program/use-cases/fetch-news.use-case";
import { AddNewsUseCase } from "@api/program/use-cases/add-news.use-case";
import { ReadNewsUseCase } from "@api/program/use-cases/read-news.use-case";
import { DeleteNewsUseCase } from "@api/program/use-cases/delete-news.use-case";
import { EditNewsUseCase } from "@api/program/use-cases/edit-news.use-case";
import { ToggleLikeUseCase } from "@api/program/use-cases/toggle-like.use-case";
import { AcknowledgeProgramWelcomeUseCase } from "@api/program/use-cases/acknowledge-program-welcome.use-case";
import { Program } from "@domain/program/program.model";
import { FeedNews } from "@domain/news/project-news.model";
import { ok } from "@domain/shared/result.type";
import { signal } from "@angular/core";

@Component({ selector: "app-news-form", template: "Форма новости" })
class NewsFormStub {
  pending = input(false);
  addNews = output<{ text: string; files: string[] }>();
}
@Component({ selector: "app-news-card", template: "{{ feedItem().text }}" })
class NewsCardStub {
  feedItem = input.required<FeedNews>();
  resourceLink = input<unknown>();
  isOwner = input(false);
  like = output<number>();
  edited = output<FeedNews>();
  delete = output<number>();
}
@Component({ selector: "app-program-role-widget", template: "Виджет" })
class WidgetStub {
  participantOnly = input(false);
}

describe("Program page: program-scoped news and role visibility", () => {
  const news = { ...FeedNews.default(), id: 1, text: "Существующая новость", files: [] };
  const added = { ...news, id: 2, text: "Созданная организатором новость" };
  const fetch = vi.fn(),
    add = vi.fn();
  const mine = vi.fn();
  const acknowledgeWelcome = vi.fn();
  let data: BehaviorSubject<{ data: Program }>;

  beforeEach(async () => {
    vi.useFakeTimers();
    data = new BehaviorSubject({ data: Program.default() });
    fetch.mockReset().mockReturnValue(of(ok({ count: 1, results: [news] })));
    add.mockReset().mockReturnValue(of(ok(added)));
    mine.mockReset().mockReturnValue(of([]));
    acknowledgeWelcome
      .mockReset()
      .mockReturnValue(of(ok({ welcomeAcknowledgedAt: "2026-11-29T09:00:00Z" })));
    vi.spyOn(ProgramDetailMainService.prototype, "initScroll").mockImplementation(() => {});
    await TestBed.configureTestingModule({
      imports: [ProgramDetailMainComponent],
      providers: [
        provideRouter([]),
        ProgramDetailMainUIInfoService,
        NewsInfoService,
        {
          provide: ActivatedRoute,
          useValue: {
            params: of({ programId: 12 }),
            queryParams: of({}),
            data,
            snapshot: { params: { programId: 12 } },
          },
        },
        { provide: LoadingService, useValue: { hide: vi.fn() } },
        { provide: FetchNewsUseCase, useValue: { execute: fetch } },
        { provide: AddNewsUseCase, useValue: { execute: add } },
        { provide: AcknowledgeProgramWelcomeUseCase, useValue: { execute: acknowledgeWelcome } },
        {
          provide: ProjectAdditionalService,
          useValue: {
            isSend$: signal({ status: "initial" }),
            errorAssignProjectToProgramModalMessage: signal(null),
          },
        },
        ...[ReadNewsUseCase, DeleteNewsUseCase, EditNewsUseCase, ToggleLikeUseCase].map(
          provide => ({ provide, useValue: {} }),
        ),
      ],
    })
      .overrideComponent(MyCertificateComponent, {
        set: { providers: [{ provide: ProgramCertificatesUseCase, useValue: { mine } }] },
      })
      .overrideComponent(ProgramDetailMainComponent, {
        remove: {
          imports: [NewsFormComponent, NewsCardComponent, ProgramRoleWidgetComponent],
          providers: [ExpandService],
        },
        add: {
          imports: [NewsFormStub, NewsCardStub, WidgetStub],
          providers: [
            {
              provide: ExpandService,
              useValue: {
                descriptionExpandable: signal(false),
                readFullDescription: signal(false),
                checkExpandable: vi.fn(),
              },
            },
          ],
        },
      })
      .compileComponents();
  });
  afterEach(() => {
    vi.runOnlyPendingTimers();
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });
  function render(role: Partial<Program>) {
    data.next({
      data: {
        ...Program.default(),
        id: 12,
        isUserMember: false,
        isUserManager: false,
        isUserExpert: false,
        welcomeAcknowledgedAt: "2026-09-01T00:00:00Z",
        ...role,
      },
    });
    const fixture = TestBed.createComponent(ProgramDetailMainComponent);
    fixture.componentInstance["appWidth"] = 1280;
    fixture.detectChanges();
    return fixture;
  }
  it("loads and shows both existing and newly created news for manager without member role", () => {
    const f = render({ isUserManager: true });
    expect(fetch).toHaveBeenCalledExactlyOnceWith(10, 0, 12);
    expect(f.nativeElement.textContent).toContain(news.text);
    const form = f.debugElement.query(By.directive(NewsFormStub));
    expect(form).toBeTruthy();
    form.componentInstance.addNews.emit({ text: added.text, files: [] });
    f.detectChanges();
    expect(add).toHaveBeenCalledExactlyOnceWith(12, { text: added.text, files: [] });
    expect(f.nativeElement.textContent).toContain(added.text);
    expect(f.nativeElement.querySelectorAll("app-news-card")).toHaveLength(2);
  });
  it("keeps member news without granting the creation form", () => {
    const f = render({ isUserMember: true });
    expect(fetch).toHaveBeenCalledOnce();
    expect(f.nativeElement.textContent).toContain(news.text);
    expect(f.nativeElement.querySelector("app-news-form")).toBeNull();
    expect(mine).toHaveBeenCalledExactlyOnceWith(12);
  });

  it("shows only the main role widget for an organizer who is also a participant", () => {
    const f = render({ isUserManager: true, isUserMember: true, isUserExpert: true });
    const widgets = f.debugElement.queryAll(By.directive(WidgetStub));
    expect(widgets).toHaveLength(1);
    expect(widgets[0].componentInstance.participantOnly()).toBe(false);
  });

  it("shows the participant widget for a registered expert without organizer access", () => {
    const f = render({ isUserExpert: true, isUserMember: true });
    const widgets = f.debugElement.queryAll(By.directive(WidgetStub));
    expect(widgets).toHaveLength(2);
    expect(widgets[1].componentInstance.participantOnly()).toBe(true);
  });

  it.each([
    ["legacy_project", "Подать проект"],
    ["solution", "Моё решение"],
  ] as const)(
    "shows the congratulatory welcome for %s and confirms it on click",
    (solutionStorageMode, action) => {
      const f = render({ isUserMember: true, welcomeAcknowledgedAt: null, solutionStorageMode });
      vi.advanceTimersByTime(1);
      f.detectChanges();

      const dialog = document.querySelector(
        '[role="dialog"][aria-labelledby="program-welcome-title"]',
      );
      expect(dialog?.textContent).toContain("Поздравляем с регистрацией на программу! 🎉");
      expect(dialog?.textContent).toContain("Контакты организаторов");
      expect(dialog?.textContent).toContain(action);
      expect(acknowledgeWelcome).not.toHaveBeenCalled();

      const confirm = Array.from(dialog?.querySelectorAll("button") ?? []).find(
        button => button.textContent?.trim() === "Спасибо, понятно",
      );
      expect(confirm).toBeDefined();
      confirm!.click();
      expect(acknowledgeWelcome).toHaveBeenCalledExactlyOnceWith(12);
      f.detectChanges();
      vi.advanceTimersByTime(1);
      expect(document.querySelector("#program-welcome-title")).toBeNull();
    },
  );
  it("shows expert widget without requesting or revealing member/manager news", () => {
    const f = render({ isUserExpert: true });
    TestBed.inject(NewsInfoService).applyAddNews(news);
    f.detectChanges();
    expect(f.nativeElement.querySelector("app-program-role-widget")).toBeTruthy();
    expect(f.nativeElement.querySelector(".program__about")).toBeTruthy();
    expect(f.nativeElement.querySelector("app-news-card,app-news-form")).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
    expect(mine).not.toHaveBeenCalled();
  });
  it("preserves advertisement and no internal content for an unrelated user", () => {
    const f = render({ advertisementImageAddress: "/advertisement.webp" });
    const page: HTMLElement = f.nativeElement;
    expect(page.querySelector(".program__advertisement img")?.getAttribute("src")).toBe(
      "/advertisement.webp",
    );
    expect(
      page.querySelector(".program__about,app-program-role-widget,app-news-card,app-news-form"),
    ).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });
  it("keeps public resources without an advertisement or internal about card", () => {
    const f = render({
      advertisementImageAddress: " ",
      presentationAddress: "https://example.org/rules.pdf",
      materials: [{ title: "Памятка участника", url: "https://example.org/guide" }],
    });
    const page: HTMLElement = f.nativeElement;
    expect(page.querySelector(".program__advertisement img")).toBeNull();
    expect(
      page.querySelector(".program__about,app-program-role-widget,app-news-card,app-news-form"),
    ).toBeNull();
    expect(page.querySelector('a[href="https://example.org/rules.pdf"]')?.textContent).toContain(
      "Положение",
    );
    expect(page.querySelector('a[href="https://example.org/guide"]')?.textContent).toContain(
      "Памятка участника",
    );
    expect(fetch).not.toHaveBeenCalled();
  });
});
