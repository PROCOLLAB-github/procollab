/** @format */

import {
  ButtonDirective,
  DialogHeaderComponent,
  FieldDirective,
  TableDirective,
  FormLayoutDirective,
  PaginationComponent,
  StateComponent,
} from "@uilib";
/** @format */
import { A11yModule, CdkTrapFocus } from "@angular/cdk/a11y";
import { CdkMenuModule, CdkMenuTrigger } from "@angular/cdk/menu";
import { MatTooltipModule } from "@angular/material/tooltip";
import { ProgramCaseProjectsService } from "@api/program/facades/detail/program-case-projects.service";
import { ProgramCaseSelection } from "@domain/program/program-case-analytics.model";
import { ProgramAnalyticsCaseMetrics } from "@domain/program/program-analytics.model";
import { ButtonComponent, IconComponent, LoaderComponent } from "@ui/primitives";
import { caseErrorMessage, presentationHref } from "@utils/program-case-analytics";
import {
  AfterViewInit,
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  signal,
  untracked,
  ViewChild,
  ViewContainerRef,
  ViewEncapsulation,
} from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { DatePipe, NgTemplateOutlet } from "@angular/common";
import { RouterLink } from "@angular/router";
import {
  AnalyticsAttentionView,
  ProgramAnalyticsDrilldownService,
} from "@api/program/facades/detail/program-analytics-drilldown.service";
import {
  ProgramAnalyticsAssignmentScope,
  ProgramAnalyticsAssignmentStatus,
  ProgramAnalyticsDelayedExperts,
} from "@domain/program/program-analytics.model";
import { ModalComponent } from "@ui/primitives/modal/modal.component";
import { AvatarComponent } from "@ui/primitives/avatar/avatar.component";
import {
  analyticsRequestError,
  assignmentCriterionValue,
  assignmentStatusLabels,
  formatAssignmentWaiting,
} from "@utils/program-analytics-assignment";

@Component({
  selector: "app-analytics-drilldown",
  templateUrl: "./analytics-drilldown.component.html",
  styleUrls: [
    "../analytics-table.scss",
    "../analytics-dialog.scss",
    "./analytics-drilldown.component.scss",
    "./analytics-attention.scss",
  ],
  imports: [
    StateComponent,
    PaginationComponent,
    ButtonDirective,
    DialogHeaderComponent,
    FieldDirective,
    TableDirective,
    FormLayoutDirective,
    A11yModule,
    CdkMenuModule,
    MatTooltipModule,
    ModalComponent,
    AvatarComponent,
    NgTemplateOutlet,
    DatePipe,
    RouterLink,
    ButtonComponent,
    IconComponent,
    LoaderComponent,
  ],
  providers: [ProgramAnalyticsDrilldownService, ProgramCaseProjectsService],
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
})
export class AnalyticsDrilldownComponent implements AfterViewInit {
  readonly programId = input<number | null>(null);
  readonly programName = input("program");
  readonly awaitingTitle = input("Работы ожидают оценивания");
  readonly notSubmittedApplicable = input(false);
  readonly delayedExperts = input<ProgramAnalyticsDelayedExperts>({ total: 0, items: [] });
  protected readonly state = inject(ProgramAnalyticsDrilldownService);
  protected readonly cases = this.state.cases;
  protected readonly caseErrorMessage = caseErrorMessage;
  protected readonly presentationHref = presentationHref;
  private readonly destroyRef = inject(DestroyRef);
  private trigger: HTMLElement | null = null;
  private focusedView = this.state.view();
  private focusedPreview = false;
  private previousProgramId: number | null = null;
  protected readonly attached = signal(false);

  @ViewChild(ModalComponent) private modal!: ModalComponent;
  @ViewChild(ModalComponent, { read: ViewContainerRef }) private modalContainer!: ViewContainerRef;
  @ViewChild(CdkTrapFocus) private trap!: CdkTrapFocus;
  @ViewChild(CdkMenuTrigger) private exportMenu?: CdkMenuTrigger;
  @ViewChild(DialogHeaderComponent) private dialogHeader!: DialogHeaderComponent;

  protected readonly statusLabel = (status: ProgramAnalyticsAssignmentStatus): string =>
    assignmentStatusLabels[status];
  protected readonly waiting = formatAssignmentWaiting;
  protected readonly criterionValue = assignmentCriterionValue;
  protected readonly requestError = analyticsRequestError;
  protected readonly attentionReasonLabel = (label: string): string =>
    label.replace(/ё/g, "е").replace(/Ё/g, "Е");
  protected readonly title = computed(() => {
    if (this.state.preview()) return "Отправить напоминание";
    switch (this.state.view()) {
      case "case": {
        const selection = this.cases.selection();
        return selection?.scope === "selected"
          ? `Кейс: ${selection.caseName}`
          : "Без выбранного кейса";
      }
      case "participants-without-team":
        return "Участники без команды";
      case "participants-without-visit":
        return "Участники еще не заходили на платформу";
      case "projects-awaiting-evaluation":
        return this.awaitingTitle();
      case "projects-not-submitted":
        return "Проекты не сдали решение";
      case "scores":
        return "Оценка проекта";
      case "delayed":
        return "Задержки экспертов";
      case "backlog":
        return this.state.selectedExpert()?.fullName || "Ожидающие назначения";
      default:
        return {
          all: "Все назначения экспертов",
          completed: "Выполненные назначения",
          pending: "Ожидают оценки",
        }[this.state.scope()];
    }
  });
  protected readonly emptyMessage = computed(
    () =>
      ({
        all: "Назначений экспертов пока нет",
        completed: "Завершенных оценок пока нет",
        pending: "Все назначения выполнены",
      })[this.state.scope()],
  );
  protected readonly attentionEmptyMessage = computed(() => {
    if (
      this.state.view() === "projects-not-submitted" &&
      this.state.notSubmittedPage()?.applicable === false
    )
      return "Для этой программы сдача решения не требуется.";
    if (this.state.appliedSearch()) return "По вашему запросу ничего не найдено.";
    if (this.state.view() === "projects-not-submitted") return "Все проекты программы уже сданы.";
    if (this.state.view() === "participants-without-visit")
      return "Все зарегистрированные участники уже заходили на платформу.";
    return this.state.view() === "participants-without-team"
      ? "Все зарегистрированные участники уже состоят в командах."
      : "Нет работ, ожидающих оценивания.";
  });
  protected readonly attentionRequestError = computed(() => {
    const error = this.state.attentionError();
    if (error?.kind === "forbidden") return "Нет доступа к данным этой программы.";
    if (error?.kind === "not_found") return "Программа не найдена.";
    return analyticsRequestError(error);
  });

  constructor() {
    effect(() => {
      const id = this.programId();
      if (id !== this.previousProgramId) {
        this.previousProgramId = id;
        untracked(() => {
          this.trigger = null;
          this.closeAnalyticsModal();
        });
      }
    });
    // Angular render lifecycle, не ожидание DOM: один постоянный heading меняет текст/id.
    afterRenderEffect(() => {
      const view = this.state.view();
      const preview = !!this.state.preview();
      if (this.attached() && this.state.open() && preview !== this.focusedPreview) {
        this.focusedPreview = preview;
        this.dialogHeader.focusTitle();
      }
      if (this.attached() && this.state.open() && view !== this.focusedView) {
        this.focusedView = view;
        this.dialogHeader.focusTitle();
      }
    });
    this.destroyRef.onDestroy(() => {
      this.trigger = null;
      this.state.close();
    });
  }

  ngAfterViewInit(): void {
    const overlay = this.modal.overlayRef!;
    const overlayOwner = this.modalContainer.injector.get(DestroyRef);
    overlay
      .attachments()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        // Shared primitive прикрепляет portal асинхронно: уже отменённое открытие не захватывает focus.
        if (!this.state.open()) {
          return;
        }
        this.attached.set(true);
        this.focusedView = this.state.view();
        this.focusedPreview = !!this.state.preview();
        // Portal уже в DOM. AutoCapture выключен, чтобы CDK не восстанавливал disconnected focus.
        this.trap.focusTrap.attachAnchors();
        this.trap.enabled = true;
        this.dialogHeader.focusClose();
      });
    overlay
      .detachments()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.attached.set(false);
        this.trap.enabled = false;
        this.state.close();
        const trigger = this.trigger;
        this.trigger = null;
        // Дочерний modal может detach в ngOnDestroy раньше callback родителя.
        if (!overlayOwner.destroyed && !this.destroyRef.destroyed && trigger?.isConnected)
          trigger.focus();
      });
    overlay
      .keydownEvents()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(event => {
        if (event.key === "Escape" && overlay.hasAttached() && !event.defaultPrevented) {
          event.preventDefault();
          event.stopPropagation();
          if (this.exportMenu?.isOpen()) {
            this.exportMenu.close();
            return;
          }
          this.closeAnalyticsModal();
        }
      });
  }

  /** Сохраняем именно нажатую кнопку, а не selector или document.activeElement. */
  openAssignments(scope: ProgramAnalyticsAssignmentScope, trigger: HTMLElement): void {
    const id = this.programId();
    if (id === null || this.state.open() || this.attached()) return;
    this.trigger = trigger;
    this.state.openAssignments(id, scope);
  }

  openDelayed(trigger: HTMLElement): void {
    const id = this.programId();
    if (id === null || this.state.open() || this.attached()) return;
    this.trigger = trigger;
    this.state.openDelayed(id, this.delayedExperts());
  }

  openCase(
    selection: ProgramCaseSelection,
    metrics: ProgramAnalyticsCaseMetrics,
    applicable: boolean,
    trigger: HTMLElement,
  ): void {
    const id = this.programId();
    if (id === null || this.state.open() || this.attached()) return;
    this.trigger = trigger;
    this.state.openCase(id, selection, metrics, applicable, this.programName());
  }

  /** Attention root сохраняет конкретную строку-trigger для обычного закрытия. */
  openAttention(view: AnalyticsAttentionView, trigger: HTMLElement): void {
    const id = this.programId();
    if (view === "projects-not-submitted" && !this.notSubmittedApplicable()) return;
    if (id === null || this.state.open() || this.attached() || trigger.hasAttribute("disabled"))
      return;
    this.trigger = trigger;
    this.state.openAttention(id, view, this.notSubmittedApplicable());
  }

  /** Уходим из программы по RouterLink без попытки фокусировать старый контекст. */
  protected leaveAnalytics(): void {
    this.trigger = null;
    this.closeAnalyticsModal();
  }

  /** Backdrop, Escape и кнопка закрывают весь drilldown. Фокус возвращается на detach. */
  closeAnalyticsModal(): void {
    this.state.close();
  }

  protected onOpenChange(open: boolean): void {
    if (!open) this.closeAnalyticsModal();
  }
}
