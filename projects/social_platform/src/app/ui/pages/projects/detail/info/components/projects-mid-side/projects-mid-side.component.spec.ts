/** @format */

import {
  buildProjectDescriptionPreview,
  ProjectsMidSideComponent,
} from "./projects-mid-side.component";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { ProjectsDetailService } from "@api/project/facades/detail/projects-detail.service";
import { NewsInfoService } from "@api/news/news-info.service";
import { ProjectsDetailUIInfoService } from "@api/project/facades/detail/ui/projects-detail-ui.service";
import { ProfileInfoService } from "@api/profile/facades/profile-info.service";
import { signal } from "@angular/core";
import { ActivatedRoute, convertToParamMap } from "@angular/router";
import { BehaviorSubject } from "rxjs";
import { Project } from "@domain/project/project.model";

describe("buildProjectDescriptionPreview", () => {
  it("не обрезает короткое описание", () => {
    expect(buildProjectDescriptionPreview("Короткое описание.", 100)).toBe("Короткое описание.");
  });

  it("обрезает длинное описание по границе целого предложения", () => {
    const description =
      "Первое законченное предложение. Второе законченное предложение. Третье предложение продолжается.";

    expect(buildProjectDescriptionPreview(description, 70)).toBe(
      "Первое законченное предложение. Второе законченное предложение.",
    );
  });

  it("использует границу слова и многоточие, если законченного предложения нет", () => {
    expect(buildProjectDescriptionPreview("Очень длинное описание без знаков завершения", 28)).toBe(
      "Очень длинное описание без…",
    );
  });
});

describe("ProjectsMidSideComponent", () => {
  let fixture: ComponentFixture<ProjectsMidSideComponent>;
  const queryParamMap = new BehaviorSubject(convertToParamMap({}));

  beforeEach(async () => {
    queryParamMap.next(convertToParamMap({}));
    await TestBed.configureTestingModule({
      imports: [ProjectsMidSideComponent],
      providers: [
        { provide: ActivatedRoute, useValue: { queryParamMap } },
        { provide: NewsInfoService, useValue: { news: signal([]) } },
        { provide: ProjectsDetailUIInfoService, useValue: { directions: signal([]) } },
        { provide: ProfileInfoService, useValue: { profile: signal(undefined) } },
      ],
    })
      .overrideComponent(ProjectsMidSideComponent, {
        remove: { providers: [ProjectsDetailService] },
        add: { providers: [{ provide: ProjectsDetailService, useValue: {} }] },
      })
      .compileComponents();

    fixture = TestBed.createComponent(ProjectsMidSideComponent);
  });

  it("shows the complete project description after expansion", () => {
    const tail = "УНИКАЛЬНЫЙ ФИНАЛ ОПИСАНИЯ";
    const description = `${"Длинное описание проекта без завершения. ".repeat(20)}${tail}`;
    fixture.componentRef.setInput("project", { id: 1, description } as Project);
    fixture.detectChanges();

    const paragraph = fixture.nativeElement.querySelector(".about__text p") as HTMLElement;
    const button = fixture.nativeElement.querySelector(".read-more") as HTMLButtonElement;
    expect(paragraph.textContent).not.toContain(tail);
    expect(button.textContent).toContain("Подробнее");

    button.click();
    fixture.detectChanges();

    expect(paragraph.textContent).toContain(tail);
    expect(button.textContent).toContain("Скрыть");

    button.click();
    fixture.detectChanges();
    expect(paragraph.textContent).not.toContain(tail);
    expect(button.textContent).toContain("Подробнее");
  });
  it("shows links for saved answers only inside their explicit relation", () => {
    const project = Project.default();
    project.partnerProgram = {
      id: 12,
      programId: 5,
      programLinkId: 700,
      isSubmitted: true,
      canSubmit: false,
      programFields: [
        {
          id: 1,
          name: "website",
          label: "Сайт",
          fieldType: "url",
          isRequired: false,
          helpText: "",
          options: [],
        },
        {
          id: 2,
          name: "attachment",
          label: "Файл",
          fieldType: "file",
          isRequired: false,
          helpText: "",
          options: [],
        },
      ],
      programFieldValues: [
        { fieldName: "website", value: "https://example.test/work" },
        { fieldName: "attachment", value: "старый текстовый ответ" },
      ],
    };
    fixture.componentRef.setInput("project", project);
    queryParamMap.next(convertToParamMap({ programLinkId: "900" }));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector(".program-answers")).toBeNull();

    queryParamMap.next(convertToParamMap({ programLinkId: "700" }));
    fixture.detectChanges();
    const answers = fixture.nativeElement.querySelector(".program-answers") as HTMLElement;
    expect(answers.querySelector("a")?.getAttribute("href")).toBe("https://example.test/work");
    expect(answers.textContent).toContain("старый текстовый ответ");
    expect(answers.querySelectorAll("a")).toHaveLength(1);

    queryParamMap.next(convertToParamMap({}));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector(".program-answers")).toBeNull();

    fixture.componentRef.setInput("project", {
      ...project,
      partnerProgram: { ...project.partnerProgram, programLinkCount: 1 },
    });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector(".program-answers a")?.getAttribute("href")).toBe(
      "https://example.test/work",
    );
  });
});
