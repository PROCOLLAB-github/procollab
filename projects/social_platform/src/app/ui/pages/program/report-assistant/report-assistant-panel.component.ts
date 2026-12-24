/** @format */

import { DialogRef } from "@angular/cdk/dialog";
import { CdkMenuModule } from "@angular/cdk/menu";
import { DOCUMENT } from "@angular/common";
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  Injector,
  signal,
  viewChild,
} from "@angular/core";
import { ProgramReport } from "@api/program/program-report-assistant-api.service";
import { ButtonDirective, DialogHeaderComponent, IconComponent, TableDirective } from "@uilib";
import { ReportAssistantSession } from "./report-assistant.session";

type DraftDecision = { programId: number } | "new";

@Component({
  imports: [ButtonDirective, CdkMenuModule, DialogHeaderComponent, IconComponent, TableDirective],
  templateUrl: "./report-assistant-panel.component.html",
  styleUrl: "./report-assistant-panel.component.scss",
  host: {
    "(window:focus)": "recheckAccess()",
    "(document:visibilitychange)": "recheckAccess()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReportAssistantPanelComponent {
  protected readonly session = inject(ReportAssistantSession);
  protected readonly dialog = inject(DialogRef);
  protected readonly confirmation = signal<DraftDecision | null>(null);
  protected readonly moreExamples = signal(false);
  protected readonly canStartOver = computed(
    () =>
      !!this.session.selected() &&
      (!!this.session.turns().length ||
        !!this.session.draft().trim() ||
        !!this.session.action() ||
        !!this.session.issue()),
  );
  protected readonly now = signal(Date.now());
  protected readonly percent = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 });
  private readonly injector = inject(Injector);
  private readonly document = inject(DOCUMENT);
  private readonly header = viewChild.required(DialogHeaderComponent);
  private readonly log = viewChild.required<ElementRef<HTMLElement>>("log");
  private readonly program = viewChild<ElementRef<HTMLButtonElement>>("program");
  private readonly composer = viewChild<ElementRef<HTMLTextAreaElement>>("composer");
  private readonly keepDraft = viewChild<ElementRef<HTMLButtonElement>>("keepDraft");

  constructor() {
    effect(onCleanup => {
      const now = this.now();
      const deadlines = this.session
        .turns()
        .map(turn => Date.parse(turn.answer.report?.expiresAt ?? ""));
      const next = Math.min(...deadlines.filter(time => time > now));
      if (!Number.isFinite(next)) return;
      const timer = setTimeout(
        () => this.now.set(Date.now()),
        Math.min(2147483647, Math.max(0, next - Date.now())),
      );
      onCleanup(() => clearTimeout(timer));
    });
    const shown = new Set<string>();
    effect(() => {
      if (this.session.checkingAccess()) return;
      const reports = this.session.turns().map(turn => turn.answer.report?.id);
      afterNextRender(
        () => {
          if (this.session.checkingAccess()) return;
          for (const id of reports) {
            if (!id || shown.has(id)) continue;
            if (!this.session.turns().some(turn => turn.answer.report?.id === id)) continue;
            shown.add(id);
            this.session.shown(id);
          }
        },
        { injector: this.injector },
      );
    });
    let responses = this.session.turns().length;
    effect(() => {
      const count = this.session.turns().length;
      if (count > responses) this.scrollToLatest();
      responses = count;
    });
    effect(() => {
      if (this.session.accessRevoked()) {
        this.confirmation.set(null);
        afterNextRender(() => this.header().focusTitle(), { injector: this.injector });
      }
    });
    effect(() => {
      if (!this.session.checkingAccess()) {
        afterNextRender(() => (this.log().nativeElement.scrollTop = this.session.scrollPosition), {
          injector: this.injector,
        });
      }
    });
  }

  protected recheckAccess(): void {
    if (this.document.visibilityState === "visible") this.session.loadPrograms();
  }

  protected recordScroll(): void {
    if (!this.session.checkingAccess()) {
      this.session.scrollPosition = this.log().nativeElement.scrollTop;
    }
  }

  protected selectProgram(programId: number): void {
    if (!this.session.checkingAccess() && programId !== this.session.selected()?.id) {
      this.requestReset({ programId });
    }
  }

  protected expiredAt(value: string): boolean {
    return Date.parse(value) <= this.now();
  }

  protected answerParts(report: ProgramReport): { lead: string; value: string } | null {
    if (!report.answerText || !report.countLabel) return null;
    const start = report.answerText.lastIndexOf(report.countLabel);
    if (start < 0) return null;
    return { lead: report.answerText.slice(0, start), value: report.answerText.slice(start) };
  }

  protected calculationNotes(report: ProgramReport): string[] {
    const warnings = report.warnings;
    return warnings
      ? report.notes.filter(
          note =>
            !warnings.includes(note) && !report.filters.includes(note) && note !== report.period,
        )
      : [];
  }

  protected requestReset(decision: DraftDecision): void {
    if (this.session.draft().trim()) {
      this.confirmation.set(decision);
      afterNextRender(() => this.keepDraft()?.nativeElement.focus(), { injector: this.injector });
    } else {
      this.applyReset(decision);
    }
  }

  protected cancelReset(): void {
    const decision = this.confirmation();
    this.confirmation.set(null);
    if (decision && decision !== "new") {
      this.program()?.nativeElement.focus();
    } else {
      this.composer()?.nativeElement.focus();
    }
  }

  protected applyReset(decision: DraftDecision): void {
    this.confirmation.set(null);
    this.moreExamples.set(false);
    if (decision === "new") {
      this.session.reset();
    } else {
      this.session.changeProgram(decision.programId);
    }
    afterNextRender(
      () => {
        this.log().nativeElement.scrollTop = 0;
        this.composer()?.nativeElement.focus();
      },
      { injector: this.injector },
    );
  }

  protected fillExample(value: string): void {
    this.session.draft.set(value);
    this.composer()?.nativeElement.focus();
  }

  protected submit(event?: Event, choice?: string): void {
    event?.preventDefault();
    if (this.confirmation()) return;
    this.session.send(choice);
    this.composer()?.nativeElement.focus();
    this.scrollToLatest();
  }

  protected composerKeydown(event: KeyboardEvent): void {
    if (event.key === "Enter" && !event.shiftKey && !event.isComposing) this.submit(event);
  }

  protected retry(): void {
    this.session.retry();
    this.composer()?.nativeElement.focus();
    this.scrollToLatest();
  }

  private scrollToLatest(): void {
    afterNextRender(
      () => {
        const element = this.log().nativeElement;
        element.scrollTop = element.scrollHeight;
      },
      { injector: this.injector },
    );
  }
}
