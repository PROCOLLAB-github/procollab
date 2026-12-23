/** @format */

import { DialogRef } from "@angular/cdk/dialog";
import { DOCUMENT } from "@angular/common";
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  effect,
  ElementRef,
  inject,
  Injector,
  signal,
  viewChild,
} from "@angular/core";
import { ButtonDirective, DialogHeaderComponent, IconComponent } from "@uilib";
import { ReportAssistantSession } from "./report-assistant.session";

type DraftDecision = { programId: number } | "new";

@Component({
  imports: [ButtonDirective, DialogHeaderComponent, IconComponent],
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
  private readonly injector = inject(Injector);
  private readonly document = inject(DOCUMENT);
  private readonly header = viewChild.required(DialogHeaderComponent);
  private readonly log = viewChild.required<ElementRef<HTMLElement>>("log");
  private readonly program = viewChild<ElementRef<HTMLSelectElement>>("program");
  private readonly composer = viewChild<ElementRef<HTMLTextAreaElement>>("composer");
  private readonly keepDraft = viewChild<ElementRef<HTMLButtonElement>>("keepDraft");

  constructor() {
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

  protected isNumber(value: string | number): boolean {
    return typeof value === "number";
  }

  protected selectProgram(select: HTMLSelectElement): void {
    const programId = Number(select.value);
    select.value = this.session.selected()?.id.toString() ?? "";
    this.requestReset({ programId });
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
    if (decision === "new") {
      this.session.reset();
    } else {
      this.session.changeProgram(decision.programId);
      // Reassign after confirmation even when the select kept its previous Angular binding.
      const select = this.program()?.nativeElement;
      if (select) select.value = this.session.selected()?.id.toString() ?? "";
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
