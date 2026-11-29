/** @format */

import { DatePipe } from "@angular/common";
import { HttpErrorResponse } from "@angular/common/http";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  linkedSignal,
  signal,
  ViewEncapsulation,
} from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute, RouterLink } from "@angular/router";
import { AppRoutes } from "@api/paths/app-routes";
import { ProgramDetailMainUIInfoService } from "@api/program/facades/detail/ui/program-detail-main-ui-info.service";
import {
  ProgramManagementParticipantAnswers,
  ProgramManagementParticipantsPage,
  ProgramManagementParticipantsService,
} from "@api/program/program-management-participants.service";
import { AsyncState, failure, initial, loading, success } from "@domain/shared/async-state";
import { ButtonDirective, FieldDirective, PaginationComponent, StateComponent } from "@uilib";
import { map } from "rxjs";

@Component({
  selector: "app-program-management-participants",
  imports: [
    ButtonDirective,
    DatePipe,
    FieldDirective,
    PaginationComponent,
    RouterLink,
    StateComponent,
  ],
  templateUrl: "./participants.component.html",
  styleUrl: "./participants.component.scss",
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProgramManagementParticipantsComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly program = inject(ProgramDetailMainUIInfoService).program;
  private readonly participants = inject(ProgramManagementParticipantsService);
  private readonly routeProgramId = toSignal(
    this.route.parent!.paramMap.pipe(
      map(params => {
        const id = Number(params.get("programId"));
        return Number.isInteger(id) && id > 0 ? id : null;
      }),
    ),
    { initialValue: null },
  );
  protected readonly managerProgramId = computed(() => {
    const program = this.program();
    return program?.isUserManager && program.id === this.routeProgramId() ? program.id : null;
  });
  protected readonly analyticsPath = AppRoutes.program.analytics;
  protected readonly accessError = computed(() => {
    const program = this.program();
    const id = this.routeProgramId();
    if (id === null || (program && !program.id)) return "Программа не найдена.";
    if (program?.id === id && !program.isUserManager) {
      return "Список участников доступен только организаторам программы.";
    }
    return null;
  });

  protected readonly pageSize = 25;
  protected readonly searchInput = linkedSignal({
    source: this.routeProgramId,
    computation: () => "",
  });
  protected readonly query = linkedSignal({
    source: this.routeProgramId,
    computation: () => ({ limit: this.pageSize, offset: 0, search: "" }),
  });
  protected readonly selectedRegistration = linkedSignal({
    source: () => ({ programId: this.managerProgramId(), query: this.query() }),
    computation: (): number | null => null,
  });
  private readonly answerRefresh = signal(0);
  protected readonly pageState = signal<AsyncState<ProgramManagementParticipantsPage>>(initial());
  protected readonly answerState =
    signal<AsyncState<ProgramManagementParticipantAnswers>>(initial());

  protected readonly range = computed(() => {
    const page = this.pageState();
    if (page.status !== "success" || !page.data.results.length) return "0";
    const { offset } = this.query();
    return `${offset + 1}–${offset + page.data.results.length} из ${page.data.count}`;
  });

  constructor() {
    effect(onCleanup => {
      const programId = this.managerProgramId();
      const query = this.query();
      this.pageState.set(initial());
      if (programId === null) return;

      this.pageState.set(loading());
      const request = this.participants.list(programId, query).subscribe({
        next: page => this.pageState.set(success(page)),
        error: error => this.pageState.set(failure(this.requestError(error, "список участников"))),
      });
      onCleanup(() => request.unsubscribe());
    });

    effect(onCleanup => {
      const programId = this.managerProgramId();
      const registrationId = this.selectedRegistration();
      this.answerRefresh();
      this.answerState.set(initial());
      if (programId === null || registrationId === null) return;

      this.answerState.set(loading());
      const request = this.participants.answers(programId, registrationId).subscribe({
        next: answers => this.answerState.set(success(answers)),
        error: error => this.answerState.set(failure(this.requestError(error, "ответы анкеты"))),
      });
      onCleanup(() => request.unsubscribe());
    });
  }

  protected search(event: Event): void {
    event.preventDefault();
    const search = this.searchInput().trim();
    this.searchInput.set(search);
    this.query.set({ limit: this.pageSize, offset: 0, search });
  }

  protected clearSearch(): void {
    this.searchInput.set("");
    if (this.query().search) this.query.set({ limit: this.pageSize, offset: 0, search: "" });
  }

  protected changePage(step: -1 | 1): void {
    this.query.update(query => ({
      ...query,
      offset: Math.max(0, query.offset + step * this.pageSize),
    }));
  }

  protected retryPage(): void {
    this.query.update(query => ({ ...query }));
  }

  protected toggleAnswers(registrationId: number): void {
    this.selectedRegistration.update(selected =>
      selected === registrationId ? null : registrationId,
    );
  }

  protected retryAnswers(): void {
    this.answerRefresh.update(value => value + 1);
  }

  private requestError(error: unknown, subject: string): string {
    const status = error instanceof HttpErrorResponse ? error.status : 0;
    if (status === 401) return "Войдите снова, чтобы продолжить.";
    if (status === 403) return "Доступ есть только у организаторов программы.";
    return `Не удалось загрузить ${subject}.`;
  }
}
