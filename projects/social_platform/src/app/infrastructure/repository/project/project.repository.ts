/** @format */

import { inject, Injectable } from "@angular/core";
import { BehaviorSubject, catchError, map, Observable, tap, throwError } from "rxjs";
import { Project, ProjectCount, ProjectCountLoadState } from "@domain/project/project.model";
import { ProjectHttpAdapter } from "../../adapters/project/project-http.adapter";
import { ApiPagination } from "@domain/other/api-pagination.model";
import { HttpParams } from "@angular/common/http";
import { plainToInstance } from "class-transformer";
import { ProjectDto } from "../../adapters/project/dto/project.dto";
import { ProjectRepositoryPort } from "@domain/project/ports/project.repository.port";
import { EventBus } from "@domain/shared/event-bus";
import { ProjectCreated } from "@domain/project/events/project-created.event";
import { ProjectDeleted } from "@domain/project/events/project-deleted.event";
import { ProjectSubscribed } from "@domain/project/events/project-subscribed.event";
import { ProjectUnSubscribed } from "@domain/project/events/project-unsubsribed.event";
import { RemoveProjectCollaborator } from "@domain/project/events/remove-project-collaborator.event";
import { SendVacancyResponse } from "@domain/vacancy/events/send-vacancy-response.event";
import { AcceptVacancyResponse } from "@domain/vacancy/events/accept-vacancy-response.event";
import { RejectVacancyResponse } from "@domain/vacancy/events/reject-vacancy-response.event";
import { EntityCache } from "@domain/shared/entity-cache";
import { AcceptInvite } from "@domain/invite/events/accept-invite.event";
import { LoggedOut } from "@domain/auth/events/logged-out.event";
import { ProjectCoverReset } from "@domain/project/project-cover.model";
import { defer, finalize } from "rxjs";

/** Репозиторий проектов с локальным кешем деталей, инвалидируемым по доменным событиям. */
@Injectable({ providedIn: "root" })
export class ProjectRepository implements ProjectRepositoryPort {
  private readonly entityCache = new EntityCache<Project>();
  readonly count$ = new BehaviorSubject<ProjectCount>({
    my: 0,
    all: 0,
    subs: 0,
    myLeader: 0,
    myInProgram: 0,
    mySubmitted: 0,
  });
  readonly countState$ = new BehaviorSubject<ProjectCountLoadState>("idle");

  private readonly projectAdapter = inject(ProjectHttpAdapter);
  private readonly eventBus = inject(EventBus);

  constructor() {
    this.initializeEventListeners();
  }

  private initializeEventListeners(): void {
    // Изменения состава проектов требуют повторной authoritative-агрегации на backend.
    this.eventBus.on<ProjectCreated>("ProjectCreated").subscribe(() => {
      this.refreshCountAfterProjectChange();
    });

    this.eventBus.on<ProjectDeleted>("ProjectDeleted").subscribe(event => {
      this.entityCache.invalidate(event.payload.projectId);
      this.refreshCountAfterProjectChange();
    });

    this.eventBus.on<ProjectSubscribed>("ProjectSubscribed").subscribe({
      next: () => {
        this.count$.next({
          ...this.count$.getValue(),
          subs: this.count$.getValue().subs + 1,
        });
      },
    });

    this.eventBus.on<ProjectUnSubscribed>("ProjectUnSubscribed").subscribe({
      next: event => {
        this.entityCache.invalidate(event.payload.projectId);
        this.count$.next({
          ...this.count$.getValue(),
          subs: Math.max(0, this.count$.getValue().subs - 1),
        });
      },
    });

    this.eventBus.on<RemoveProjectCollaborator>("RemoveProjectCollaborator").subscribe({
      next: event => {
        this.entityCache.invalidate(event.payload.projectId);
      },
    });

    this.eventBus.on<AcceptInvite>("AcceptInvite").subscribe({
      next: event => {
        this.entityCache.invalidate(event.payload.projectId);
        this.refreshCountAfterProjectChange();
      },
    });

    // Слушание событий вакансий - инвалидация кэша проекта
    this.eventBus.on<SendVacancyResponse>("SendVacancyResponse").subscribe({
      next: event => {
        this.entityCache.invalidate(event.payload.projectId);
      },
    });

    this.eventBus.on<AcceptVacancyResponse>("AcceptVacancyResponse").subscribe({
      next: event => {
        this.entityCache.invalidate(event.payload.projectId);
      },
    });

    this.eventBus.on<RejectVacancyResponse>("RejectVacancyResponse").subscribe({
      next: event => {
        this.entityCache.invalidate(event.payload.projectId);
      },
    });

    this.eventBus.on<LoggedOut>("LoggedOut").subscribe({
      next: () => {
        this.entityCache.clear();
      },
    });
  }

  getAll(params?: HttpParams): Observable<ApiPagination<Project>> {
    return this.projectAdapter
      .fetchAll(params)
      .pipe(map(page => ({ ...page, results: plainToInstance(Project, page.results) })));
  }

  getOne(id: number, programLinkId?: number): Observable<Project> {
    if (programLinkId !== undefined) {
      return this.projectAdapter
        .fetchOne(id, programLinkId)
        .pipe(map(dto => plainToInstance(Project, dto)));
    }
    return this.entityCache.getOrFetch(id, () =>
      this.projectAdapter.fetchOne(id).pipe(map(dto => plainToInstance(Project, dto))),
    );
  }

  refreshCount(): Observable<ProjectCount> {
    return defer(() => {
      this.countState$.next("loading");

      return this.projectAdapter.fetchCount().pipe(
        map(dto => plainToInstance(ProjectCount, dto)),
        tap(count => {
          this.count$.next({ ...this.count$.getValue(), ...count });
          this.countState$.next("loaded");
        }),
        catchError(error => {
          this.countState$.next("error");
          return throwError(() => error);
        }),
      );
    });
  }

  /** После доменного изменения перечитывает все взаимосвязанные метрики одним запросом. */
  private refreshCountAfterProjectChange(): void {
    this.refreshCount().subscribe({ error: () => undefined });
  }

  update(id: number, data: Partial<Project>): Observable<Project> {
    return this.projectAdapter.putUpdate(id, data as Partial<ProjectDto>).pipe(
      map(project => plainToInstance(Project, project)),
      tap(() => this.entityCache.invalidate(id)),
    );
  }

  getMy(params?: HttpParams): Observable<ApiPagination<Project>> {
    return this.projectAdapter
      .fetchMy(params)
      .pipe(map(page => ({ ...page, results: plainToInstance(Project, page.results) })));
  }

  postOne(): Observable<Project> {
    return this.projectAdapter.postCreate().pipe(map(dto => plainToInstance(Project, dto)));
  }

  deleteOne(id: number): Observable<void> {
    return this.projectAdapter.deleteOne(id);
  }

  /**
   * Инвалидирует detail при завершении и отмене: сервер мог сохранить сброс,
   * даже если редактор закрылся до получения ответа или сеть оборвалась.
   */
  resetCover(id: number): Observable<ProjectCoverReset> {
    return defer(() => {
      this.entityCache.invalidate(id);
      return this.projectAdapter
        .resetCover(id)
        .pipe(finalize(() => this.entityCache.invalidate(id)));
    });
  }
}
