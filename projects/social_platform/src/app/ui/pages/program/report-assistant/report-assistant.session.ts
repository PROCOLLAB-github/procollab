/** @format */

import { HttpErrorResponse } from "@angular/common/http";
import { computed, DestroyRef, inject, Injectable, signal } from "@angular/core";
import {
  ProgramReportAssistantApi,
  ReportAnswer,
  ReportProgram,
} from "@api/program/program-report-assistant-api.service";
import { saveAs } from "file-saver";
import { Subscription } from "rxjs";

export interface ReportTurn {
  question: string;
  answer: ReportAnswer;
  fileExpired?: boolean;
}

type ReportAction =
  | { kind: "query"; message: string; context?: string; requestId: string }
  | { kind: "refresh"; index: number; context: string; requestId: string }
  | { kind: "download"; index: number; reportId: string };

interface ReportIssue {
  message: string;
  retry?: ReportAction;
}

const COMMON_EXAMPLES = [
  "Сколько участников из Москвы и какая это доля?",
  "Сколько участников в программе?",
  "Покажи динамику регистраций",
  "Сколько участников без команды?",
  "Из каких городов участники?",
];

@Injectable()
export class ReportAssistantSession {
  private readonly api = inject(ProgramReportAssistantApi);
  private available = signal<ReportProgram[]>([]);
  private currentProgramId = signal<number | null>(null);
  private selectedId = signal<number | null>(null);
  private pendingPrograms?: Subscription;
  private pendingAction?: Subscription;

  readonly programs = computed(() => {
    const currentId = this.currentProgramId();
    const programs = this.available();
    return currentId && !programs.some(program => program.id === currentId) ? [] : programs;
  });
  readonly selected = computed(() =>
    this.programs().find(program => program.id === this.selectedId()),
  );
  readonly examples = computed(() =>
    this.selected()?.isCompetitive
      ? [COMMON_EXAMPLES[0], "Сколько решений по каждому кейсу?", ...COMMON_EXAMPLES.slice(1)]
      : COMMON_EXAMPLES,
  );
  readonly turns = signal<ReportTurn[]>([]);
  readonly draft = signal("");
  readonly loadingPrograms = signal(false);
  readonly listError = signal(false);
  readonly checkingAccess = computed(() => this.loadingPrograms() || this.listError());
  readonly mode = signal<"local" | "ai" | undefined>(undefined);
  readonly accessRevoked = signal(false);
  readonly action = signal<ReportAction | null>(null);
  readonly issue = signal<ReportIssue | null>(null);
  scrollPosition = 0;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.pendingPrograms?.unsubscribe();
      this.pendingAction?.unsubscribe();
    });
  }

  setPage(programId: number | null): void {
    this.leavePage();
    this.currentProgramId.set(programId);
    this.loadPrograms();
  }

  leavePage(): void {
    this.pendingPrograms?.unsubscribe();
    this.reset();
    this.available.set([]);
    this.currentProgramId.set(null);
    this.selectedId.set(null);
    this.accessRevoked.set(false);
    this.loadingPrograms.set(false);
    this.listError.set(false);
    this.mode.set(undefined);
  }

  loadPrograms(): void {
    if (this.loadingPrograms()) return;
    this.loadingPrograms.set(true);
    this.listError.set(false);
    this.pendingPrograms = this.api.programs().subscribe({
      next: ({ programs, mode }) => {
        this.mode.set(mode);
        this.available.set(programs);
        const accessible = this.programs();
        if (this.selectedId() !== null && !this.selected()) this.revokeAccess();
        if (!this.selected()) {
          this.selectedId.set(
            accessible.find(program => program.id === this.currentProgramId())?.id ??
              (accessible.length === 1 ? accessible[0].id : null),
          );
        }
        this.loadingPrograms.set(false);
      },
      error: (error: HttpErrorResponse) => {
        this.loadingPrograms.set(false);
        if (this.isAccessError(error)) {
          this.revokeAccess();
          this.available.set([]);
        } else {
          this.listError.set(true);
        }
      },
    });
  }

  changeProgram(programId: number): void {
    if (
      programId === this.selectedId() ||
      this.checkingAccess() ||
      !this.programs().some(program => program.id === programId)
    ) {
      return;
    }
    this.reset();
    this.selectedId.set(programId);
    this.accessRevoked.set(false);
  }

  reset(): void {
    this.pendingAction?.unsubscribe();
    this.action.set(null);
    this.turns.set([]);
    this.draft.set("");
    this.issue.set(null);
    this.scrollPosition = 0;
  }

  send(choice?: string): void {
    const message = (choice ?? this.draft()).trim();
    if (!message || this.action() || this.checkingAccess() || !this.selected()) return;

    const last = this.turns().at(-1)?.answer;
    const context = last?.context ?? undefined;
    if (choice === undefined) this.draft.set("");
    this.run({ kind: "query", message, context, requestId: crypto.randomUUID() });
  }

  refresh(index: number): void {
    const context = this.turns()[index]?.answer.context;
    if (context) this.run({ kind: "refresh", index, context, requestId: crypto.randomUUID() });
  }

  shown(reportId: string): void {
    const program = this.selected();
    if (!program) return;
    this.api.shown(program.id, reportId).subscribe({
      error: (error: HttpErrorResponse) => {
        if (this.selectedId() === program.id && this.isAccessError(error)) this.loadPrograms();
      },
    });
  }

  download(index: number): void {
    const turn = this.turns()[index];
    if (turn?.answer.report && !turn.fileExpired) {
      this.run({ kind: "download", index, reportId: turn.answer.report.id });
    }
  }

  retry(): void {
    const action = this.issue()?.retry;
    if (action) this.run(action, true);
  }

  private run(action: ReportAction, retry?: true): void {
    const program = this.selected();
    if (!program || this.action() || this.checkingAccess()) return;
    this.issue.set(null);
    this.action.set(action);

    const error = (response: HttpErrorResponse) => this.handleError(response, action, program.id);
    if (action.kind === "download") {
      this.pendingAction = this.api.excel(program.id, action.reportId).subscribe({
        next: blob => {
          saveAs(blob, "Отчет.xlsx");
          this.action.set(null);
        },
        error,
      });
      return;
    }

    const body =
      action.kind === "query"
        ? { message: action.message, ...(action.context ? { context: action.context } : {}) }
        : { refresh: true as const, context: action.context };
    this.pendingAction = this.api
      .query(program.id, { ...body, requestId: action.requestId, ...(retry ? { retry } : {}) })
      .subscribe({
        next: answer => {
          this.turns.update(turns =>
            action.kind === "query"
              ? [...turns, { question: action.message, answer }]
              : turns.map((turn, index) =>
                  index === action.index ? { question: turn.question, answer } : turn,
                ),
          );
          this.action.set(null);
        },
        error,
      });
  }

  private handleError(error: HttpErrorResponse, action: ReportAction, programId: number): void {
    this.action.set(null);
    if (this.isAccessError(error)) {
      this.revokeAccess();
      this.available.update(programs => programs.filter(program => program.id !== programId));
      this.pendingPrograms?.unsubscribe();
      this.loadingPrograms.set(false);
      this.loadPrograms();
      return;
    }
    if (error.status === 410) {
      if (action.kind === "download") {
        this.turns.update(turns =>
          turns.map((turn, index) =>
            index === action.index ? { ...turn, fileExpired: true } : turn,
          ),
        );
        this.issue.set({ message: "Срок хранения файла истек. Обновите отчет." });
      } else {
        this.issue.set({ message: "Срок действия запроса истек. Начните новый запрос." });
      }
      return;
    }
    const detail: unknown = error.error?.detail;
    if (error.status === 400) {
      if (action.kind === "query" && !this.draft()) this.draft.set(action.message);
      this.issue.set({
        message: typeof detail === "string" ? detail : "Проверьте запрос и отправьте его еще раз.",
      });
      return;
    }
    if (error.status === 429) {
      this.issue.set({
        message:
          typeof detail === "string"
            ? detail
            : "Лимит ИИ-запросов исчерпан. Готовые отчеты и обычные выгрузки доступны.",
      });
      return;
    }
    // A provider error ends this attempt. A lost network response may be replayed as-is.
    const retry =
      action.kind !== "download" && error.status >= 500
        ? { ...action, requestId: crypto.randomUUID() }
        : action;
    this.issue.set({
      message: "Не удалось выполнить запрос. Попробуйте еще раз.",
      retry,
    });
  }

  private isAccessError(error: HttpErrorResponse): boolean {
    return error.status === 401 || error.status === 403 || error.status === 404;
  }

  private revokeAccess(): void {
    this.reset();
    this.selectedId.set(null);
    this.accessRevoked.set(true);
  }
}
