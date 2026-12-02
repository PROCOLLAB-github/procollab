/** @format */
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from "@angular/core";
import { DatePipe, NgTemplateOutlet } from "@angular/common";
import { HttpErrorResponse } from "@angular/common/http";
import { FormsModule } from "@angular/forms";
import { RouterLink } from "@angular/router";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { Observable, Subject, debounceTime, firstValueFrom, interval } from "rxjs";
import { saveAs } from "file-saver";
import {
  AlertDirective,
  ButtonDirective,
  ChoiceDirective,
  DialogHeaderComponent,
  FieldDirective,
  IconComponent,
  StateComponent,
} from "@uilib";
import { PluralizePipe } from "@corelib";
import { AppRoutes } from "@api/paths/app-routes";
import { SnackbarService } from "@domain/shared/snackbar.service";
import { ModalComponent } from "@ui/primitives/modal/modal.component";
import { ProgramCertificatesUseCase } from "@api/program/use-cases/program-certificates.use-case";
import { ProgramCertificatesRepositoryPort } from "@domain/program/ports/program-certificates.repository.port";
import { ProgramCertificatesHttpAdapter } from "@infrastructure/adapters/program/program-certificates-http.adapter";
import {
  CertificateAsset,
  CertificateDraft,
  CertificateDelivery,
  CertificateEmailStatus,
  CertificateFilter,
  CertificatePdfStatus,
  CertificateJournal,
  CertificateSettings,
  CertificateElement,
  CertificateSelection,
  CERTIFICATE_ELEMENTS,
  CERTIFICATE_DEFAULT_TITLE,
  CERTIFICATE_LABELS,
} from "@domain/program/program-certificates.model";
import {
  certificatePage,
  hiddenCertificateElements,
  normalizeCertificateDraft,
  resizeCertificateBox,
} from "@utils/certificate-layout";
import { evaluationError } from "@utils/evaluation-workspace";
import { CertificateCanvasComponent } from "./certificate-canvas.component";

interface CertificateEditState {
  draft: CertificateDraft;
  assets: CertificateSettings["assets"];
  selected: CertificateElement;
}

@Component({
  selector: "app-management-certificates",
  imports: [
    FormsModule,
    RouterLink,
    PluralizePipe,
    DatePipe,
    NgTemplateOutlet,
    ButtonDirective,
    FieldDirective,
    IconComponent,
    StateComponent,
    ChoiceDirective,
    DialogHeaderComponent,
    AlertDirective,
    ModalComponent,
    CertificateCanvasComponent,
  ],
  providers: [
    ProgramCertificatesUseCase,
    { provide: ProgramCertificatesRepositoryPort, useClass: ProgramCertificatesHttpAdapter },
  ],
  templateUrl: "./certificates.component.html",
  styleUrls: [
    "../program-native-button.scss",
    "../program-native-field.scss",
    "../program-native-choice.scss",
    "./certificates.component.scss",
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ManagementCertificatesComponent {
  readonly defaultTitle = CERTIFICATE_DEFAULT_TITLE;
  readonly programId = input.required<number>();
  readonly programName = input.required<string>();
  readonly finishedAt = input<string | null>(null);
  readonly floatingPosition = input<{ center: number; width: number } | null>(null);
  readonly confirmDiscard = input.required<() => Promise<boolean>>();
  readonly statusChange = output<{ dirty: boolean; busy: boolean }>();
  private readonly snackbar = inject(SnackbarService);
  private readonly api = inject(ProgramCertificatesUseCase);
  private readonly destroy = inject(DestroyRef);
  readonly snapshot = signal<CertificateSettings | null>(null);
  readonly draft = signal<CertificateDraft | null>(null);
  readonly assets = signal<CertificateSettings["assets"]>({ background: null, signature: null });
  readonly backgroundUrl = signal<string | null>(null);
  readonly signatureUrl = signal<string | null>(null);
  readonly loading = signal(true);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly step = signal(1);
  readonly participantsRoute = computed(() =>
    AppRoutes.program.analyticsParticipants(this.programId()),
  );
  readonly uploadedFonts = signal<CertificateAsset[]>([]);
  readonly fontOptions = computed(() =>
    this.uploadedFonts().map(asset => ({
      key: `custom-${asset.id}` as const,
      label: asset.name,
    })),
  );
  readonly fontRevision = signal(0);
  private readonly fontFaces = document.fonts as FontFaceSet &
    Pick<Set<FontFace>, "add" | "delete">;
  private readonly loadedFaces = new Map<string, FontFace>();
  private readonly loadingFaces = new Set<string>();
  readonly editorOpen = signal(false);
  readonly confirmOpen = signal(false);
  readonly longName = signal(false);
  readonly selected = signal<CertificateElement>("name");
  readonly editorPreview = signal(false);
  readonly keys = CERTIFICATE_ELEMENTS;
  readonly elementLabels = CERTIFICATE_LABELS;
  readonly formatLabel = computed(() =>
    this.draft()?.orientation === "portrait"
      ? "А4 · вертикальный · 210 × 297 мм"
      : "А4 · альбомный · 297 × 210 мм",
  );
  readonly undoStack = signal<CertificateEditState[]>([]);
  readonly redoStack = signal<CertificateEditState[]>([]);
  readonly visibleElements = computed(() =>
    this.keys.filter(
      key => !this.hiddenElements().includes(key as Exclude<CertificateElement, "name">),
    ),
  );
  readonly hiddenElements = computed(() =>
    this.draft() ? hiddenCertificateElements(this.draft()!) : [],
  );
  readonly scheduleProblem = computed(() => {
    const draft = this.draft();
    if (draft?.timing !== "scheduled") return null;
    const when = draft.scheduledAt ? Date.parse(draft.scheduledAt) : NaN;
    if (!Number.isFinite(when) || when <= this.currentTime())
      return "Укажите будущую дату и время выдачи.";
    if (this.finishedAt() && when < Date.parse(this.finishedAt()!))
      return "Дата выдачи не может быть раньше окончания программы.";
    return null;
  });
  readonly launchProblem = computed(() =>
    !this.recipients()
      ? "По выбранному условию нет участников. Измените аудиторию."
      : this.scheduleProblem(),
  );
  private readonly currentTime = signal(Date.now());
  private confirmationRevision: number | null = null;
  readonly journal = signal<CertificateJournal | null>(null);
  readonly journalLoading = signal(false);
  readonly journalError = signal<string | null>(null);
  readonly filter = signal<CertificateFilter>("all");
  readonly attentionFilter = computed(() =>
    ["attention", "pdf_failed", "email_failed", "failed"].includes(this.filter()),
  );
  readonly retryCount = computed(() =>
    this.attentionFilter() ? (this.journal()?.count ?? 0) : (this.journal()?.summary.failed ?? 0),
  );
  readonly journalEmptyTitle = computed(() => {
    if (this.search().trim()) return "Никого не нашли. Измените запрос.";
    switch (this.filter()) {
      case "attention":
      case "failed":
        return "Нет сертификатов, требующих внимания.";
      case "pdf_failed":
        return "Ошибок PDF нет.";
      case "email_failed":
        return "Ошибок отправки писем нет.";
      case "sent":
        return "Отправленных писем пока нет.";
      case "unsent":
        return "Писем, ожидающих отправки, нет.";
      default:
        return "Сертификаты появятся после выдачи.";
    }
  });
  readonly search = signal("");
  readonly offset = signal(0);
  readonly dirty = computed(
    () => JSON.stringify(this.draft()) !== JSON.stringify(this.snapshot()?.draft ?? null),
  );
  readonly eligibleCounts = computed(
    () => this.snapshot()?.eligibleCounts ?? { all: 0, submitted: 0 },
  );
  readonly recipients = computed(
    () => this.eligibleCounts()[this.draft()?.audience ?? "submitted"],
  );
  readonly participantForms: [string, string, string] = ["участник", "участника", "участников"];
  readonly signatureRatio = computed(() => {
    const a = this.assets().signature;
    return a ? a.width / a.height : 2;
  });
  readonly scheduleInput = computed(() => toMoscowInput(this.draft()?.scheduledAt));
  readonly steps = ["Шаблон", "Выдача", "Журнал"];
  readonly placeholders = "{name}, {program}, {date}, {number}";
  readonly emailLabels: Record<CertificateEmailStatus, string> = {
    not_planned: "Не запланировано",
    pending: "Ожидает отправки",
    sending: "Отправляется",
    sent: "Отправлено",
    failed: "Ошибка отправки",
  };
  readonly selectedIds = signal<string[]>([]);
  readonly excludedIds = signal<string[]>([]);
  readonly allMatching = signal(false);
  readonly selectionAction = signal<"send" | "refresh" | "retry" | null>(null);
  readonly selectionCopy = computed(
    () =>
      ({
        send: {
          title: "Отправить сертификаты по почте?",
          hint: "Текущий шаблон. Уже отправленные письма пропустим.",
          button: "Отправить",
          progress: "Отправляем",
        },
        refresh: {
          title: "Обновить сертификаты на платформе?",
          hint: "Текущий шаблон. Ссылки сохранятся, письма не отправляем.",
          button: "Обновить на платформе",
          progress: "Обновляем PDF",
        },
        retry: {
          title: "Повторить обработку сертификатов?",
          hint: "Текущий шаблон. Способ доставки сохраняется.",
          button: "Повторить",
          progress: "Повторяем",
        },
      })[this.selectionAction() ?? "send"],
  );
  readonly selectedCount = computed(() =>
    this.allMatching()
      ? Math.max(0, (this.journal()?.count ?? 0) - this.excludedIds().length)
      : this.selectedIds().length,
  );
  readonly allChecked = computed(
    () => !!this.journal()?.count && this.allMatching() && !this.excludedIds().length,
  );
  readonly hasDownloadableSelection = computed(() => {
    const journal = this.journal();
    const selected = this.selectedCount();
    if (!selected || !journal || journal.summary.ready < selected) return false;
    return journal.results.every(
      row =>
        !this.isSelected(row.id) ||
        (row.pdfReady && !["pending", "generating", "sending"].includes(row.status)),
    );
  });
  private readonly searchChanges = new Subject<void>();
  private sequence = 0;
  private loadSequence = 0;
  private objectUrls = new Set<string>();
  constructor() {
    effect(() => {
      this.programId();
      untracked(() => void this.reload());
    });
    effect(() =>
      this.statusChange.emit({ dirty: this.dirty(), busy: this.busy() || this.loading() }),
    );
    this.searchChanges.pipe(debounceTime(300), takeUntilDestroyed(this.destroy)).subscribe(() => {
      this.offset.set(0);
      void this.loadJournal();
    });
    interval(15000)
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe(() => {
        this.currentTime.set(Date.now());
        if (this.step() === 3 && !this.journalLoading() && !this.busy()) void this.loadJournal();
      });
    effect(() => {
      const draft = this.draft();
      const fonts = this.fontOptions();
      for (const { key } of fonts) {
        if (Object.values(draft?.layout ?? {}).some(box => box.fontFamily === key)) {
          void this.loadFont(key);
        }
      }
    });
    this.destroy.onDestroy(() => {
      this.objectUrls.forEach(url => URL.revokeObjectURL(url));
      this.loadedFaces.forEach(face => this.fontFaces.delete(face));
    });
  }
  private observe<T>(request: Observable<T>): Promise<T> {
    return firstValueFrom(request.pipe(takeUntilDestroyed(this.destroy)));
  }
  private accept(settings: CertificateSettings): void {
    const draft = normalizeCertificateDraft(settings.draft);
    this.snapshot.set({ ...settings, draft });
    this.draft.set(structuredClone(draft));
    this.undoStack.set([]);
    this.redoStack.set([]);
    if (!this.visibleElements().includes(this.selected())) this.selected.set("name");
    this.assets.set(settings.assets);
    this.uploadedFonts.set(settings.fonts ?? []);
    void this.loadAssets();
  }
  async reload(): Promise<void> {
    if (this.dirty() && !(await this.confirmDiscard()())) return;
    const sequence = ++this.loadSequence;
    this.loading.set(true);
    this.error.set(null);
    try {
      const data = await this.observe(this.api.settings(this.programId()));
      if (sequence === this.loadSequence) this.accept(data);
    } catch (error) {
      if (sequence === this.loadSequence) this.error.set(evaluationError(error));
    } finally {
      if (sequence === this.loadSequence) this.loading.set(false);
    }
  }
  async loadAssets(): Promise<void> {
    const assets = this.assets();
    for (const kind of ["background", "signature"] as const) {
      const target = kind === "background" ? this.backgroundUrl : this.signatureUrl;
      const asset = assets[kind];
      if (!asset) {
        this.release(target());
        target.set(null);
        continue;
      }
      try {
        const blob = await this.observe(this.api.asset(this.programId(), asset.id));
        if (this.assets()[kind]?.id !== asset.id) continue;
        this.release(target());
        const url = URL.createObjectURL(blob);
        this.objectUrls.add(url);
        target.set(url);
      } catch {
        this.error.set("Не удалось загрузить изображение. Обновите шаблон.");
      }
    }
  }
  private release(url: string | null): void {
    if (url) {
      URL.revokeObjectURL(url);
      this.objectUrls.delete(url);
    }
  }
  remember(): void {
    if (!this.draft()) return;
    this.undoStack.update(history => [...history.slice(-49), this.editState()]);
    this.redoStack.set([]);
  }
  private editState(): CertificateEditState {
    return structuredClone({
      draft: this.draft()!,
      assets: this.assets(),
      selected: this.selected(),
    });
  }
  private restoreEditState(state: CertificateEditState): void {
    const assetsChanged = JSON.stringify(state.assets) !== JSON.stringify(this.assets());
    this.draft.set(structuredClone(state.draft));
    this.assets.set(state.assets);
    this.selected.set(state.selected);
    if (assetsChanged) void this.loadAssets();
  }
  undo(): void {
    const history = this.undoStack();
    if (!history.length || this.busy()) return;
    this.redoStack.update(items => [...items, this.editState()]);
    this.undoStack.set(history.slice(0, -1));
    this.restoreEditState(history[history.length - 1]);
  }
  redo(): void {
    const history = this.redoStack();
    if (!history.length || this.busy()) return;
    this.undoStack.update(items => [...items, this.editState()]);
    this.redoStack.set(history.slice(0, -1));
    this.restoreEditState(history[history.length - 1]);
  }
  editorKeydown(event: KeyboardEvent): void {
    if ((event.target as HTMLElement).matches("input,textarea,[contenteditable='true']")) return;
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") {
      event.preventDefault();
      event.shiftKey ? this.redo() : this.undo();
    }
  }
  hideElement(key: CertificateElement): void {
    if (key === "name") return;
    this.patch({ hiddenElements: [...new Set([...this.hiddenElements(), key])] });
    this.selected.set("name");
  }
  addElement(key: Exclude<CertificateElement, "name">): void {
    this.patch({ hiddenElements: this.hiddenElements().filter(value => value !== key) });
    this.selected.set(key);
  }
  onlyName(): void {
    this.patch({
      hiddenElements: this.keys.filter(
        (key): key is Exclude<CertificateElement, "name"> => key !== "name",
      ),
    });
    this.selected.set("name");
  }
  patch(values: Partial<CertificateDraft>, remember = true): void {
    if (remember) this.remember();
    this.draft.update(d => (d ? { ...d, ...values } : d));
  }
  setOrientation(orientation: CertificateDraft["orientation"]): void {
    if (orientation && orientation !== this.draft()?.orientation) this.patch({ orientation });
  }
  schedule(value: string): void {
    this.patch({ scheduledAt: value ? fromMoscowInput(value) : null });
  }
  discard(): void {
    const snapshot = this.snapshot();
    if (!snapshot) return;
    this.draft.set(structuredClone(snapshot.draft));
    this.assets.set(snapshot.assets);
    this.undoStack.set([]);
    this.redoStack.set([]);
    if (!this.visibleElements().includes(this.selected())) this.selected.set("name");
    void this.loadAssets();
  }
  private async run<T>(request: () => Observable<T>, accept: (value: T) => void): Promise<void> {
    if (this.busy()) return;
    const id = this.programId();
    this.busy.set(true);
    this.error.set(null);
    try {
      const value = await this.observe(request());
      if (!this.destroy.destroyed && id === this.programId()) accept(value);
    } catch (error) {
      let requestError = error;
      if (error instanceof HttpErrorResponse && error.error instanceof Blob) {
        try {
          requestError = new HttpErrorResponse({
            status: error.status,
            error: JSON.parse(await error.error.text()),
          });
        } catch {
          /* Non-JSON file errors use the standard request error. */
        }
      }
      if (!this.destroy.destroyed && id === this.programId()) {
        const message = evaluationError(requestError);
        if (requestError instanceof HttpErrorResponse && requestError.status === 409) {
          this.error.set(message);
        } else {
          this.snackbar.error(message);
        }
      }
    } finally {
      this.busy.set(false);
    }
  }
  async save(): Promise<boolean> {
    if (this.busy() || this.loading()) return false;
    if (!this.dirty()) return true;
    const id = this.programId();
    this.busy.set(true);
    this.error.set(null);
    try {
      const data = await this.observe(this.api.save(id, this.snapshot()!.revision, this.draft()!));
      if (this.destroy.destroyed || id !== this.programId()) return false;
      this.accept(data);
      this.snackbar.success("Настройки сертификата сохранены.");
      return true;
    } catch (error) {
      if (!this.destroy.destroyed && id === this.programId()) {
        const message = evaluationError(error);
        if (error instanceof HttpErrorResponse && (error.status === 400 || error.status === 409)) {
          this.error.set(message);
        } else {
          this.snackbar.error(message);
        }
      }
      return false;
    } finally {
      this.busy.set(false);
    }
  }
  async upload(event: Event, kind: "background" | "signature"): Promise<void> {
    const input = event.target as HTMLInputElement,
      file = input.files?.[0];
    input.value = "";
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      this.error.set("Размер файла не должен превышать 10 МБ.");
      return;
    }
    await this.run(
      () => this.api.upload(this.programId(), kind, file),
      asset => this.setAsset(kind, asset),
    );
  }
  async uploadTypeface(file: File): Promise<void> {
    const element = this.selected();
    if (element === "signature") return;
    if (file.size > 2 * 1024 * 1024) {
      this.error.set("Размер шрифта не должен превышать 2 МБ.");
      return;
    }
    await this.run(
      () => this.api.upload(this.programId(), "font", file),
      asset => {
        this.uploadedFonts.update(fonts => [...fonts, asset]);
        const draft = this.draft();
        if (!draft) return;
        this.patch({
          layout: {
            ...draft.layout,
            [element]: { ...draft.layout[element], fontFamily: `custom-${asset.id}` },
          },
        });
      },
    );
  }
  private async loadFont(key: string): Promise<void> {
    if (this.loadedFaces.has(key) || this.loadingFaces.has(key)) return;
    this.loadingFaces.add(key);
    try {
      const blob = await this.observe(this.api.asset(this.programId(), Number(key.slice(7))));
      const face = await new FontFace(key, await blob.arrayBuffer()).load();
      if (this.destroy.destroyed) return;
      this.fontFaces.add(face);
      this.loadedFaces.set(key, face);
      this.fontRevision.update(revision => revision + 1);
    } catch {
      if (!this.destroy.destroyed) this.error.set("Не удалось загрузить шрифт для предпросмотра.");
    } finally {
      this.loadingFaces.delete(key);
    }
  }
  private setAsset(kind: "background" | "signature", asset: CertificateAsset): void {
    this.remember();
    this.assets.update(assets => ({ ...assets, [kind]: asset }));
    this.patch(
      kind === "background"
        ? {
            backgroundId: asset.id,
            orientation:
              asset.width === asset.height
                ? this.draft()!.orientation
                : asset.height > asset.width
                  ? "portrait"
                  : "landscape",
          }
        : { signatureId: asset.id },
      false,
    );
    if (kind === "signature") {
      const draft = this.draft()!;
      const box = draft.layout.signature;
      const ratio = asset.width / asset.height;
      const page = certificatePage(draft.orientation);
      const width = Math.min(box.width, (box.height * ratio) / (page.widthMm / page.heightMm));
      this.patch(
        {
          layout: {
            ...draft.layout,
            signature: resizeCertificateBox({ ...box, width }, 0, 0, ratio, draft.orientation),
          },
        },
        false,
      );
    }
    void this.loadAssets();
  }
  remove(kind: "background" | "signature"): void {
    this.remember();
    this.assets.update(assets => ({ ...assets, [kind]: null }));
    this.patch(kind === "background" ? { backgroundId: null } : { signatureId: null }, false);
    void this.loadAssets();
  }
  async preview(): Promise<void> {
    const id = this.programId();
    if (!(await this.save()) || id !== this.programId()) return;
    return this.run(
      () => this.api.preview(this.programId(), this.snapshot()!.revision, this.longName()),
      blob => saveAs(blob, "certificate-preview.pdf"),
    );
  }
  async test(): Promise<void> {
    const id = this.programId();
    if (!(await this.save()) || id !== this.programId()) return;
    return this.run(
      () => this.api.test(this.programId(), this.snapshot()!.revision),
      data => this.snackbar.success(data.detail),
    );
  }
  activate(): Promise<void> {
    if (this.dirty() || this.confirmationRevision !== this.snapshot()?.revision) {
      this.confirmOpen.set(false);
      this.snackbar.error("Настройки изменились. Проверьте параметры запуска еще раз.");
      return Promise.resolve();
    }
    return this.run(
      () => this.api.activate(this.programId(), this.snapshot()!.revision),
      data => {
        this.accept(data);
        this.confirmOpen.set(false);
        this.step.set(3);
        this.snackbar.success("Выдача запущена. Прогресс появится в журнале.");
        void this.loadJournal();
      },
    );
  }
  closeLaunchConfirmation(): void {
    if (!this.busy()) this.confirmOpen.set(false);
  }
  closeSelectionConfirmation(): void {
    if (!this.busy()) this.selectionAction.set(null);
  }
  async prepareLaunch(): Promise<void> {
    if (this.busy() || this.loading()) return;
    this.error.set(null);
    if (this.snapshot()?.batch?.active) {
      this.setStep(3);
      return;
    }
    this.currentTime.set(Date.now());
    if (this.launchProblem()) return;
    const id = this.programId();
    if (!(await this.save()) || id !== this.programId() || this.launchProblem()) return;
    if (this.snapshot()?.batch?.active) {
      this.setStep(3);
      return;
    }
    this.confirmationRevision = this.snapshot()!.revision;
    this.confirmOpen.set(true);
  }
  queue(): Promise<void> {
    return this.run(
      () => this.api.queue(this.programId(), this.snapshot()?.batch?.active ? "pause" : "resume"),
      data => {
        this.snapshot.set({ ...data, draft: normalizeCertificateDraft(data.draft) });
        void this.loadJournal();
      },
    );
  }
  setStep(step: number): void {
    if (step !== 1) this.editorOpen.set(false);
    this.step.set(step);
    if (step === 3) void this.loadJournal();
  }
  viewJournal(): void {
    this.clearSelection();
    this.search.set("");
    this.filter.set("all");
    this.offset.set(0);
    this.setStep(3);
  }
  setFilter(filter: CertificateFilter): Promise<void> {
    this.clearSelection();
    this.filter.set(filter);
    this.offset.set(0);
    return this.loadJournal();
  }

  pdfStatus(row: CertificateDelivery): CertificatePdfStatus {
    if (row.pdfStatus) return row.pdfStatus;
    if (row.status === "failed" && (!row.pdfReady || row.pdfError)) return "failed";
    return row.pdfReady ? "ready" : "pending";
  }

  emailStatus(row: CertificateDelivery): CertificateEmailStatus {
    if (row.emailStatus) return row.emailStatus;
    if (row.sentAt || row.status === "sent") return "sent";
    if (row.status === "ready") return "not_planned";
    if (row.status === "failed" && this.pdfStatus(row) !== "failed") return "failed";
    return row.status === "sending" ? "sending" : "pending";
  }
  searchChanged(value: string): void {
    this.clearSelection();
    ++this.sequence;
    this.journalLoading.set(true);
    this.search.set(value);
    this.searchChanges.next();
  }
  async loadJournal(): Promise<void> {
    const sequence = ++this.sequence;
    this.journalLoading.set(true);
    this.journalError.set(null);
    try {
      const data = await this.observe(
        this.api.journal(this.programId(), this.filter(), this.search(), this.offset()),
      );
      if (sequence === this.sequence) this.journal.set(data);
    } catch (error) {
      if (sequence === this.sequence) this.journalError.set(evaluationError(error));
    } finally {
      if (sequence === this.sequence) this.journalLoading.set(false);
    }
  }
  page(delta: number): void {
    this.offset.update(offset => Math.max(0, offset + delta * 20));
    void this.loadJournal();
  }
  isSelected(id: string): boolean {
    return this.allMatching() ? !this.excludedIds().includes(id) : this.selectedIds().includes(id);
  }
  clearSelection(): void {
    this.allMatching.set(false);
    this.selectedIds.set([]);
    this.excludedIds.set([]);
  }
  selectAll(checked: boolean): void {
    this.clearSelection();
    this.allMatching.set(checked);
  }
  toggleRow(id: string, checked: boolean): void {
    if (this.allMatching())
      this.excludedIds.update(ids => (checked ? ids.filter(value => value !== id) : [...ids, id]));
    else
      this.selectedIds.update(ids =>
        checked ? [...new Set([...ids, id])] : ids.filter(value => value !== id),
      );
  }
  selectionPayload(): CertificateSelection {
    return this.allMatching()
      ? {
          allMatching: true,
          excludedIds: this.excludedIds(),
          status: this.filter(),
          search: this.search(),
        }
      : { ids: this.selectedIds() };
  }
  async performSelection(): Promise<void> {
    const action = this.selectionAction();
    if (!action || !this.selectedCount()) return;
    const selection = this.selectionPayload();
    if (!(await this.save())) return;
    await this.run(
      () => this.api.selection(this.programId(), this.snapshot()!.revision, action, selection),
      data => {
        const progress = this.selectionCopy().progress;
        this.selectionAction.set(null);
        this.clearSelection();
        if (data.count) {
          this.snackbar.success(
            `${progress}: ${data.count}.${data.skipped ? ` Уже отправлено: ${data.skipped}.` : ""}`,
          );
        } else {
          this.snackbar.info(
            data.skipped
              ? "Все выбранные сертификаты уже отправлены."
              : "Выбранные сертификаты не найдены.",
          );
        }
        void this.loadJournal();
      },
    );
  }
  async pdf(row: CertificateDelivery): Promise<void> {
    await this.run(
      () => this.api.pdf(this.programId(), row.id),
      blob => saveAs(blob, row.name + ".pdf"),
    );
  }
  async updateOnPlatform(id: string): Promise<void> {
    if (!(await this.save())) return;
    await this.run(
      () => this.api.currentPdf(this.programId(), id, this.snapshot()!.revision),
      () => {
        this.snackbar.success("Сертификат на платформе обновлен.");
        void this.loadJournal();
      },
    );
  }
  async selectFailed(id?: string): Promise<void> {
    this.clearSelection();
    if (id) this.selectedIds.set([id]);
    else {
      const filter = this.attentionFilter() ? this.filter() : "attention";
      const search = this.search();
      if (this.filter() !== filter) await this.setFilter(filter);
      if (
        this.filter() !== filter ||
        this.search() !== search ||
        this.journalLoading() ||
        this.journalError() ||
        !this.journal()?.count
      )
        return;
      this.allMatching.set(true);
    }
    this.selectionAction.set("retry");
  }
  async archive(selected: boolean): Promise<void> {
    if (!selected) {
      await this.run(
        () => this.api.archive(this.programId(), this.filter(), this.search()),
        blob => saveAs(blob, "certificates.zip"),
      );
      return;
    }
    if (!this.hasDownloadableSelection()) return;
    const selection = this.selectionPayload();
    const revision = this.snapshot()?.revision;
    if (!revision) return;
    await this.run(
      () => this.api.currentArchive(this.programId(), revision, selection),
      blob => saveAs(blob, "certificates.zip"),
    );
  }
}

// datetime-local не содержит зоны, а время выдачи указывается по Москве.
function toMoscowInput(value: string | null | undefined): string {
  const timestamp = Date.parse(value ?? "");
  return Number.isFinite(timestamp)
    ? new Date(timestamp + 3 * 3600_000).toISOString().slice(0, 16)
    : "";
}

function fromMoscowInput(value: string): string | null {
  const timestamp = Date.parse(`${value}:00+03:00`);
  return Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : null;
}
