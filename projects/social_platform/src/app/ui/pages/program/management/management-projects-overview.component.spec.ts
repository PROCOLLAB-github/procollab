/** @format */

import { Component, input, NO_ERRORS_SCHEMA, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { ActivatedRoute, convertToParamMap } from "@angular/router";
import { By } from "@angular/platform-browser";
import { of } from "rxjs";
import { ProgramDetailMainUIInfoService } from "@api/program/facades/detail/ui/program-detail-main-ui-info.service";
import { programDeadlines, ProgramScheduleDates } from "@utils/program-deadlines";
import { ProgramManagementProjectsOverviewComponent } from "./management-projects-overview.component";

@Component({ selector: "app-solution-analytics", template: "" })
class TestSolutionOverview {
  readonly programId = input.required<number>();
  readonly dates = input<ProgramScheduleDates | null>(null);
}

describe("Календарь в обзоре отдельных заявок", () => {
  function setup() {
    const program = signal({
      id: 29,
      name: "Программа",
      isUserManager: true,
      solutionStorageMode: "solution",
      datetimeRegistrationEnds: "2027-01-20T12:00:00.000Z",
      datetimeProjectSubmissionEnds: "2027-01-24T12:00:00.000Z",
      datetimeEvaluationEnds: "2027-01-29T12:00:00.000Z",
    });
    TestBed.configureTestingModule({
      imports: [ProgramManagementProjectsOverviewComponent],
      providers: [
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({ managementPage: "analytics" }),
            paramMap: of(convertToParamMap({ programId: "29" })),
          },
        },
        { provide: ProgramDetailMainUIInfoService, useValue: { program } },
      ],
    }).overrideComponent(ProgramManagementProjectsOverviewComponent, {
      set: { imports: [TestSolutionOverview], schemas: [NO_ERRORS_SCHEMA] },
    });
    const fixture = TestBed.createComponent(ProgramManagementProjectsOverviewComponent);
    const overview = (): TestSolutionOverview | undefined => {
      fixture.detectChanges();
      return fixture.debugElement.query(By.directive(TestSolutionOverview))?.componentInstance;
    };
    return { program, overview };
  }

  it("передает все три срока и обновляет их при изменении программы", () => {
    const { program, overview } = setup();
    const deadlines = () =>
      programDeadlines(overview()!.dates(), true, new Date("2027-01-16")).map(d => d.datetime);
    expect(overview()!.programId()).toBe(29);
    expect(deadlines()).toEqual([
      program().datetimeRegistrationEnds,
      program().datetimeProjectSubmissionEnds,
      program().datetimeEvaluationEnds,
    ]);
    program.update(p => ({ ...p, datetimeProjectSubmissionEnds: "" }));
    expect(deadlines()[1]).toBe(program().datetimeRegistrationEnds);
    program.update(p => ({ ...p, datetimeRegistrationEnds: "", datetimeEvaluationEnds: "" }));
    expect(deadlines()).toEqual([]);
  });

  it("не показывает обзор чужой программы и скрывает его при потере доступа", () => {
    const { program, overview } = setup();
    expect(overview()).toBeDefined();
    program.update(p => ({ ...p, id: 30 }));
    expect(overview()).toBeUndefined();
    program.update(p => ({ ...p, id: 29, isUserManager: false }));
    expect(overview()).toBeUndefined();
  });
});
