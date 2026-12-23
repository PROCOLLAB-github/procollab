/** @format */

import { Dialog, DialogModule, DialogRef } from "@angular/cdk/dialog";
import { Overlay } from "@angular/cdk/overlay";
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  signal,
  ViewContainerRef,
} from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { NavigationEnd, PRIMARY_OUTLET, Router, RouterOutlet } from "@angular/router";
import { ButtonDirective, IconComponent } from "@uilib";
import { filter, map, distinctUntilChanged, startWith } from "rxjs";
import { ReportAssistantPanelComponent } from "./report-assistant-panel.component";
import { ReportAssistantSession } from "./report-assistant.session";

@Component({
  imports: [RouterOutlet, DialogModule, ButtonDirective, IconComponent],
  providers: [ReportAssistantSession],
  template: `
    <router-outlet></router-outlet>
    @if (session.programs().length) {
      <button
        appButton="primary"
        class="reports-launcher"
        type="button"
        aria-haspopup="dialog"
        [attr.aria-expanded]="opened()"
        (click)="open()"
      >
        <i appIcon icon="chats" appSquare="18" aria-hidden="true"></i>
        Отчеты
      </button>
    }
  `,
  styleUrl: "./report-assistant-shell.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReportAssistantShellComponent {
  protected readonly session = inject(ReportAssistantSession);
  protected readonly opened = signal(false);
  private readonly dialog = inject(Dialog);
  private readonly overlay = inject(Overlay);
  private readonly router = inject(Router);
  private readonly view = inject(ViewContainerRef);
  private readonly destroy = inject(DestroyRef);
  private panel?: DialogRef<unknown, ReportAssistantPanelComponent>;

  constructor() {
    this.destroy.onDestroy(() => this.panel?.close());
    this.router.events
      .pipe(
        filter(event => event instanceof NavigationEnd),
        startWith(null),
        map(
          () =>
            this.router
              .parseUrl(this.router.url)
              .root.children[PRIMARY_OUTLET]?.segments.map(segment => segment.path) ?? [],
        ),
        distinctUntilChanged((previous, next) => previous.join("/") === next.join("/")),
        takeUntilDestroyed(this.destroy),
      )
      .subscribe(segments => {
        this.panel?.close();
        const page =
          segments[0] === "office" && segments[1] === "program" ? segments[2] : undefined;
        if (page === "all" || page === "managed") {
          this.session.setPage(null);
        } else if (page && /^[1-9]\d*$/.test(page) && Number.isSafeInteger(Number(page))) {
          this.session.setPage(Number(page));
        } else {
          this.session.leavePage();
        }
      });
  }

  protected open(): void {
    if (this.panel || !this.session.programs().length) return;
    if (this.session.turns().length || this.session.draft()) this.session.loadPrograms();
    const positionStrategy = this.overlay.position().global().right().top();
    this.panel = this.dialog.open(ReportAssistantPanelComponent, {
      viewContainerRef: this.view,
      positionStrategy,
      scrollStrategy: this.overlay.scrollStrategies.block(),
      maxWidth: "100vw",
      ariaLabelledBy: "report-assistant-title",
      ariaModal: true,
      autoFocus: "first-heading",
    });
    this.opened.set(true);
    this.panel.closed.pipe(takeUntilDestroyed(this.destroy)).subscribe(() => {
      this.panel = undefined;
      this.opened.set(false);
    });
  }
}
