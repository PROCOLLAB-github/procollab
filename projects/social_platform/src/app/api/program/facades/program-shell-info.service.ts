/** @format */

import { Injectable, computed, inject, signal } from "@angular/core";
import { Program } from "@domain/program/program.model";
import {
  AsyncState,
  failure,
  initial,
  isFailure,
  isLoading,
  isSuccess,
  loading,
  success,
} from "@domain/shared/async-state";
import { EventBus } from "@domain/shared/event-bus";
import { ProgramUpdated } from "@domain/program/program-updated.event";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { Observable, finalize, shareReplay, of, tap } from "rxjs";
import { clearCacheKey, readCache, writeCache } from "@utils/cache";
import { plainToInstance } from "class-transformer";
import { HttpParams } from "@angular/common/http";
import { ParticipatingProgramUseCase } from "../use-cases/participating-program.use-case";
import { Result, ok } from "@domain/shared/result.type";
import { ApiPagination } from "@domain/other/api-pagination.model";

const PROGRAM_CACHE_KEY = "programs";
const CACHE_VERSION = 1;
const CACHE_TTL = 24 * 60 * 60 * 1000; // 24h

/** Facade shell-страницы программ: список программ, актуальные, статус участия (с 24h TTL-кешем). */
@Injectable({
  providedIn: "root",
})
export class ProgramShellInfoService {
  private readonly participatingProgramUseCase = inject(ParticipatingProgramUseCase);

  private readonly programs$ = signal<AsyncState<Program[], unknown>>(initial());

  readonly programs = computed(() => {
    const state = this.programs$();
    if (isSuccess(state)) return state.data;
    if (isLoading(state)) return state.previous ?? [];
    if (isFailure(state)) return state.previous ?? [];
    return [];
  });

  readonly actualPrograms = computed(() => {
    return this.programs()
      .filter(p => Date.now() < Date.parse(p.datetimeRegistrationEnds))
      .slice(0, 3);
  });

  private allProgramsInflight: Observable<Result<ApiPagination<Program>, unknown>> | null = null;
  private filteredInflight: Observable<Result<ApiPagination<Program>, unknown>> | null = null;

  constructor() {
    inject(EventBus)
      .on<ProgramUpdated>("ProgramUpdated")
      .pipe(takeUntilDestroyed())
      .subscribe(({ payload }) => {
        if (this.programs().some(program => program.id === payload.programId)) {
          this.refreshPrograms();
        }
      });
  }

  ensureProgramsLoaded(filter?: HttpParams): Observable<Result<ApiPagination<Program>, unknown>> {
    const isFiltered = !!filter && filter.keys().length > 0;

    if (isFiltered) {
      if (this.filteredInflight) return this.filteredInflight;
      return this.fetchFilteredPrograms(filter);
    }

    if (isSuccess(this.programs$())) {
      const data = this.programs();
      return of(
        ok<ApiPagination<Program>>({ count: data.length, results: data, next: "", previous: "" }),
      );
    }

    const cached = readCache<Program[] | null>(
      PROGRAM_CACHE_KEY,
      CACHE_VERSION,
      CACHE_TTL,
      raw => plainToInstance(Program, raw as object[]) as Program[],
    );

    if (cached) {
      this.programs$.set(success(cached));
      this.fetchAllPrograms();
      return of(
        ok<ApiPagination<Program>>({
          count: cached.length,
          results: cached,
          next: "",
          previous: "",
        }),
      );
    }

    return this.fetchAllPrograms();
  }

  refreshPrograms(): void {
    this.allProgramsInflight = null;
    this.fetchAllPrograms();
  }

  invalidatePrograms(): void {
    this.allProgramsInflight = null;
    this.filteredInflight = null;
    this.programs$.set(initial());
    clearCacheKey(PROGRAM_CACHE_KEY, CACHE_VERSION);
  }

  private fetchAllPrograms(): Observable<Result<ApiPagination<Program>, unknown>> {
    if (this.allProgramsInflight) return this.allProgramsInflight;

    const state = this.programs$();
    const prev = isSuccess(state) ? state.data : undefined;
    this.programs$.set(loading(prev));

    const source$ = this.participatingProgramUseCase.execute();

    const request$ = source$.pipe(
      tap(result => {
        if (this.allProgramsInflight !== request$ || !result.ok) return;
        this.programs$.set(success(result.value.results));
        try {
          writeCache(PROGRAM_CACHE_KEY, CACHE_VERSION, result.value.results);
        } catch {}
      }),
      finalize(() => {
        if (this.allProgramsInflight === request$) this.allProgramsInflight = null;
      }),
      shareReplay({ bufferSize: 1, refCount: true }),
    );

    this.allProgramsInflight = request$;

    request$.subscribe({
      error: error => {
        if (this.allProgramsInflight === request$) this.programs$.set(failure(error, prev));
      },
    });

    return request$;
  }

  private fetchFilteredPrograms(
    filter: HttpParams,
  ): Observable<Result<ApiPagination<Program>, unknown>> {
    const source$ = this.participatingProgramUseCase.execute(filter);

    const request$ = source$.pipe(
      finalize(() => (this.filteredInflight = null)),
      shareReplay({ bufferSize: 1, refCount: true }),
    );

    this.filteredInflight = request$;

    request$.subscribe();

    return request$;
  }
}
