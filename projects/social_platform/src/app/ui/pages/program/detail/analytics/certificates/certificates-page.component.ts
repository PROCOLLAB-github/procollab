/** @format */
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  signal,
  viewChild,
} from "@angular/core";
import { A11yModule } from "@angular/cdk/a11y";
import { toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute } from "@angular/router";
import { map } from "rxjs";
import { ProgramManagementHeaderComponent } from "@ui/pages/program/management/management-header.component";
import { ProgramDetailMainUIInfoService } from "@api/program/facades/detail/ui/program-detail-main-ui-info.service";
import { ManagementCertificatesComponent } from "@ui/pages/program/management/certificates/certificates.component";
import { ButtonDirective, DialogHeaderComponent, StateComponent } from "@uilib";
import { ModalComponent } from "@ui/primitives/modal/modal.component";

@Component({
  selector: "app-program-certificates-page",
  imports: [
    A11yModule,
    ButtonDirective,
    DialogHeaderComponent,
    ManagementCertificatesComponent,
    ModalComponent,
    ProgramManagementHeaderComponent,
    StateComponent,
  ],
  template: `
    <main #layout aria-label="Сертификаты">
      @if (program(); as program) {
        <app-program-management-header
          [programId]="program.id"
          [name]="program.name"
          [draft]="program.draft === true"
          [status]="registrationStatus()"
          active="participants"
        />
        <app-management-certificates
          [programId]="program.id"
          [programName]="program.name"
          [finishedAt]="program.datetimeFinished"
          [floatingPosition]="floatingPosition()"
          [confirmDiscard]="confirmDiscard"
        />
      } @else {
        <h1 class="text-heading-3">Сертификаты</h1>
        @if (accessError()) {
          <app-state kind="error" title="Сертификаты доступны организаторам программы." />
        } @else {
          <p role="status">Загружаем программу…</p>
        }
      }
    </main>
    <app-modal
      [open]="discardOpen()"
      labelledBy="certificate-discard-heading"
      describedBy="certificate-discard-description"
      (openChange)="!$event && resolveDiscard(false)"
    >
      <div class="discard">
        <app-dialog-header
          title="Есть несохраненные изменения"
          titleId="certificate-discard-heading"
          (closed)="resolveDiscard(false)"
        />
        <p id="certificate-discard-description">При выходе изменения будут потеряны.</p>
        <div class="discard__actions">
          <button type="button" appButton="primary" cdkFocusInitial (click)="resolveDiscard(false)">
            Остаться
          </button>
          <button type="button" appButton="secondary" (click)="resolveDiscard(true)">
            Выйти без сохранения
          </button>
        </div>
      </div>
    </app-modal>
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
    }

    main {
      max-width: 863px;
      min-width: 0;
      margin: 24px auto 48px;
    }

    .discard {
      --ui-dialog-header-margin-bottom: 0;

      display: grid;
      gap: var(--ui-space-sm);
      width: min(520px, calc(100vw - 72px));
      font-size: 14px;
      color: var(--black);
    }

    .discard > p {
      color: var(--ui-text-muted);
    }

    .discard__actions {
      display: flex;
      flex-wrap: wrap;
      gap: 12px;
      align-items: center;
      margin-top: var(--ui-space-sm);
    }

    @media (max-width: 999px) {
      main {
        margin: 24px 20px 40px;
      }
    }
  `,
  host: { "(window:beforeunload)": "onBeforeUnload($event)" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProgramCertificatesPageComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly currentProgram = inject(ProgramDetailMainUIInfoService).program;
  private readonly routeProgramId = toSignal(
    this.route.paramMap.pipe(map(params => Number(params.get("programId")))),
  );
  private readonly editor = viewChild(ManagementCertificatesComponent);
  private readonly layout = viewChild.required<ElementRef<HTMLElement>>("layout");
  protected readonly floatingPosition = signal<{ center: number; width: number } | null>(null);

  protected readonly program = computed(() => {
    const program = this.currentProgram();
    return program?.isUserManager && program.id === this.routeProgramId() ? program : null;
  });
  protected readonly accessError = computed(() => {
    const program = this.currentProgram();
    return (
      !!program && (!program.id || (program.id === this.routeProgramId() && !program.isUserManager))
    );
  });
  protected readonly registrationStatus = computed(() => {
    const program = this.program();
    if (!program || program.draft) return "";
    const now = Date.now();
    if (Date.parse(program.datetimeFinished) <= now) return "Завершена";
    return Date.parse(program.datetimeRegistrationEnds) > now
      ? "Регистрация открыта"
      : "Опубликована";
  });

  protected readonly discardOpen = signal(false);
  private pendingDiscard?: Promise<boolean>;
  private finishDiscard?: (discard: boolean) => void;

  protected readonly confirmDiscard = (): Promise<boolean> => {
    if (this.pendingDiscard) return this.pendingDiscard;
    this.pendingDiscard = new Promise(resolve => {
      this.finishDiscard = resolve;
    });
    this.discardOpen.set(true);
    return this.pendingDiscard;
  };

  protected resolveDiscard(discard: boolean): void {
    this.finishDiscard?.(discard);
    this.finishDiscard = undefined;
    this.pendingDiscard = undefined;
    this.discardOpen.set(false);
  }

  constructor() {
    const destroy = inject(DestroyRef);
    afterNextRender(() => {
      const layout = this.layout().nativeElement;
      const update = () => {
        const { left, width } = layout.getBoundingClientRect();
        if (width > 0) {
          this.floatingPosition.set({
            center: left + width / 2,
            width: Math.min(704, width, window.innerWidth - 32),
          });
        }
      };
      const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
      observer?.observe(layout);
      window.addEventListener("resize", update);
      update();
      destroy.onDestroy(() => {
        observer?.disconnect();
        window.removeEventListener("resize", update);
      });
    });
    destroy.onDestroy(() => this.resolveDiscard(false));
  }

  canLeave(): boolean | Promise<boolean> {
    const editor = this.editor();
    if (editor?.busy()) return false;
    return !editor?.dirty() || this.confirmDiscard();
  }

  protected onBeforeUnload(event: BeforeUnloadEvent): void {
    const editor = this.editor();
    if (editor?.busy() || editor?.dirty()) event.preventDefault();
  }
}
