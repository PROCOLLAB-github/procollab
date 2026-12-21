/** @format */
import { HttpErrorResponse, HttpParams } from "@angular/common/http";
import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { ActivatedRoute, convertToParamMap, provideRouter } from "@angular/router";
import { ProgramDetailMainUIInfoService } from "@api/program/facades/detail/ui/program-detail-main-ui-info.service";
import { GetProjectRatingsUseCase } from "@api/program/use-cases/get-project-ratings.use-case";
import { RateProjectUseCase } from "@api/program/use-cases/rate-project.use-case";
import { ProjectRate } from "@domain/project/project-rate";
import { fail, ok } from "@domain/shared/result.type";
import { of } from "rxjs";
import { evaluationCriteriaForm } from "@utils/evaluation-criterion-control";
import { AssessmentFormComponent } from "./assessment-form/assessment-form.component";
import { ProjectAssessmentComponent } from "./project-assessment.component";

const project: ProjectRate = {
  id: 17,
  programLinkId: 911,
  criteriaRevision: "criteria-revision",
  canRate: true,
  name: "Оценка проекта",
  description: "",
  leader: 32,
  industry: 0,
  region: "",
  viewsCount: 0,
  imageAddress: "",
  presentationAddress: "",
  scored: false,
  ratedExperts: [],
  ratedCount: 0,
  maxRates: 2,
  criterias: [
    {
      id: 1,
      name: "Балл",
      description: "",
      type: "int",
      minValue: 0,
      maxValue: 10,
      value: "",
      expertId: 9,
    },
    {
      id: 2,
      name: "Подходит",
      description: "",
      type: "bool",
      minValue: null,
      maxValue: null,
      value: "",
      expertId: 9,
    },
  ],
};

it("показывает комментарии после оценок и переводит фокус на первую ошибку по порядку формы", () => {
  const [score, choice] = project.criterias;
  const text = {
    ...choice,
    type: "str" as const,
    id: 3,
    name: "Комментарий",
    value: "я".repeat(1001),
  };
  const criteria = [text, score, { ...text, id: 4, name: "Пояснение", value: "" }, choice];
  const form = evaluationCriteriaForm(criteria);
  const fixture = TestBed.createComponent(AssessmentFormComponent);
  fixture.componentRef.setInput("criteria", criteria);
  fixture.componentRef.setInput("form", form);
  fixture.detectChanges();

  const root: HTMLElement = fixture.nativeElement;
  expect([...root.querySelectorAll("h3")].map(node => node.textContent?.trim())).toEqual([
    "Балл",
    "Подходит",
    "Комментарий",
    "Пояснение",
  ]);
  expect(criteria.map(c => c.id)).toEqual([3, 1, 4, 2]);
  expect(root.querySelector("textarea")?.value).toBe(text.value);
  expect(fixture.componentInstance.validateAndFocus()).toBe(false);
  expect(document.activeElement).toBe(root.querySelector("input[type=number]"));
});

function setup(error?: HttpErrorResponse) {
  const params = convertToParamMap({ programId: 12, projectId: project.id });
  const query = convertToParamMap({ returnUrl: "/office/evaluation?program=12" });
  const completed = {
    ...project,
    scored: true,
    criterias: project.criterias.map(c => ({ ...c, value: c.type === "int" ? "0" : "False" })),
  };
  const page = (row: ProjectRate) => ok({ results: [row], count: 1, previous: null, next: null });
  const get = vi
    .fn()
    .mockReturnValueOnce(of(page(project)))
    .mockReturnValue(of(page(completed)));
  const rate = vi
    .fn()
    .mockReturnValue(
      error ? of(fail({ kind: "rate_project_error", cause: error })) : of(ok(undefined)),
    );
  TestBed.configureTestingModule({
    imports: [ProjectAssessmentComponent],
    providers: [
      provideRouter([]),
      {
        provide: ActivatedRoute,
        useValue: {
          paramMap: of(params),
          snapshot: { paramMap: params, queryParamMap: query },
          queryParamMap: of(query),
          parent: { paramMap: of(params), snapshot: { paramMap: params } },
        },
      },
      {
        provide: ProgramDetailMainUIInfoService,
        useValue: { evaluationDateExpired: signal(false) },
      },
      { provide: GetProjectRatingsUseCase, useValue: { execute: get } },
      { provide: RateProjectUseCase, useValue: { execute: rate } },
    ],
  });
  const fixture = TestBed.createComponent(ProjectAssessmentComponent);
  fixture.detectChanges();
  const element: HTMLElement = fixture.nativeElement;
  const click = (text: string) => {
    const button = [...element.querySelectorAll("button")].find(
      b => b.textContent?.trim() === text,
    );
    expect(button).toBeDefined();
    button!.click();
    fixture.detectChanges();
  };
  const fill = () => {
    const input = element.querySelector<HTMLInputElement>("input[type=number]")!;
    input.value = "0";
    input.dispatchEvent(new Event("input"));
    click("Нет");
  };
  return { fixture, element, get, rate, click, fill };
}

describe("Оценка назначенного проекта", () => {
  it("использует ID проекта, сохраняет 0 и Нет с ревизией и показывает повторно загруженную оценку", () => {
    const { fixture, element, get, rate, click, fill } = setup();
    expect(fixture.componentInstance.canLeave()).toBe(true);
    expect(get).toHaveBeenCalledWith(12, expect.any(HttpParams));
    const query: HttpParams = get.mock.calls[0][1];
    expect(query.get("assigned_only")).toBe("1");
    expect(query.get("project_id")).toBe("17");
    fill();
    click("Сохранить оценку");
    expect(rate).toHaveBeenCalledExactlyOnceWith(
      17,
      project.criterias,
      { 1: 0, 2: false },
      "criteria-revision",
    );
    expect(get).toHaveBeenCalledTimes(2);
    expect(element.textContent).toContain("Сохранённая оценка");
    expect(element.querySelector("input")?.value).toBe("0");
    expect(element.querySelector("button[aria-pressed=true]")?.textContent?.trim()).toBe("Нет");
  });

  it.each([
    [{ error: "evaluation_deadline_passed" }, "Срок оценивания завершился."],
    [{ code: "stale_criteria" }, "Критерии изменились."],
  ])("показывает причину конфликта %j и не повторяет запись", (error, message) => {
    const { element, get, rate, click, fill } = setup(
      new HttpErrorResponse({ status: 409, error }),
    );
    fill();
    click("Сохранить оценку");
    expect(element.textContent).toContain(message);
    expect(rate).toHaveBeenCalledOnce();
    expect(get).toHaveBeenCalledOnce();
  });
});
