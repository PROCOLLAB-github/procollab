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
import { toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute } from "@angular/router";
import { map } from "rxjs";
import { ProgramManagementHeaderComponent } from "@ui/pages/program/management/management-header.component";
import { ProgramDetailMainUIInfoService } from "@api/program/facades/detail/ui/program-detail-main-ui-info.service";
import { ManagementCertificatesComponent } from "@ui/pages/program/management/certificates/certificates.component";
import { StateComponent } from "@uilib";

@Component({
  selector: "app-program-certificates-page",
  imports: [ProgramManagementHeaderComponent, ManagementCertificatesComponent, StateComponent],
  template: `
    <main #layout aria-label="Сертификаты">
      @if (program(); as program) {
        <app-program-management-header
          [programId]="program.id"
          [name]="program.name"
          [draft]="program.draft === true"
          [status]="program.draft ? '' : 'Опубликована'"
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
  `,
  styles: `
    main {
      display: grid;
      gap: var(--ui-space-md);
      min-width: 0;
      padding: clamp(16px, 3vw, 32px);
    }
  `,
  host: { "(window:beforeunload)": "onBeforeUnload($event)" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProgramCertificatesPageComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly currentProgram = inject(ProgramDetailMainUIInfoService).program;
  private readonly routeProgramId = toSignal(
    this.route.parent!.paramMap.pipe(map(params => Number(params.get("programId")))),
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
  protected readonly confirmDiscard = async () =>
    window.confirm("Выйти без сохранения изменений сертификата?");

  constructor() {
    const destroy = inject(DestroyRef);
    afterNextRender(() => {
      if (typeof ResizeObserver === "undefined") return;
      const layout = this.layout().nativeElement;
      const observer = new ResizeObserver(() => {
        const { left, width } = layout.getBoundingClientRect();
        if (width > 0) {
          this.floatingPosition.set({
            center: left + width / 2,
            width: Math.min(704, width, window.innerWidth - 32),
          });
        }
      });
      observer.observe(layout);
      destroy.onDestroy(() => observer.disconnect());
    });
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
