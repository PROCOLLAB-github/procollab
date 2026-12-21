/** @format */

import { computed, DestroyRef, inject, Injectable, Injector, signal } from "@angular/core";
import { FormBuilder, FormGroup } from "@angular/forms";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import {
  defer,
  finalize,
  map,
  Observable,
  of,
  Subject,
  Subscription,
  switchMap,
  take,
  takeUntil,
  tap,
} from "rxjs";
import { FileService } from "@corelib";
import { programFieldControl, programFieldHref } from "@utils/program-field-controls";
import { LoggerService } from "@core/lib/services/logger/logger.service";
import {
  parseProgramLinkId,
  ProgramLinkField,
  ProgramLinkFields,
  ProgramLinkFieldsError,
} from "@domain/project/program-link-fields.model";
import { PROGRAM_CASE_FIELD_NAME } from "@domain/program/program-case-field.const";
import { ProjectNewAdditionalProgramFields } from "@domain/program/partner-program-fields.model";
import { AsyncState, failure, initial, loading, success } from "@domain/shared/async-state";
import { fail, ok, Result } from "@domain/shared/result.type";
import { GetProgramLinkFieldsUseCase } from "../../use-cases/get-program-link-fields.use-case";
import { UpdateProgramLinkFieldsUseCase } from "../../use-cases/update-program-link-fields.use-case";
import { SubmitCompetitiveProjectUseCase } from "../../use-cases/submit-competitive-project.use-case";
import {
  mapProgramLinkFieldsError,
  programLinkFieldsErrorMessage,
} from "../../program-link-fields-error";

/** Owns the canonical relation context, stable form and cancellable fields lifecycle. */
@Injectable()
export class ProjectAdditionalService {
  private readonly fb = inject(FormBuilder);
  private readonly injector = inject(Injector);
  private readonly getFields = inject(GetProgramLinkFieldsUseCase);
  private readonly updateFields = inject(UpdateProgramLinkFieldsUseCase);
  private readonly submitProject = inject(SubmitCompetitiveProjectUseCase);
  private readonly logger = inject(LoggerService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly additionalForm = this.fb.group({}) as FormGroup;
  private readonly contextChanges = new Subject<void>();
  private readonly formChanges = new Subject<void>();
  private loadSubscription?: Subscription;
  private context: { projectId: number; programLinkId: number } | null = null;
  private contextKey = "";

  readonly partnerProgramFields = signal<ProgramLinkField[]>([]);
  readonly fieldsState = signal<AsyncState<ProgramLinkFields>>(initial());
  readonly hasProgramLink = signal(false);
  /** Exposed only after GET verifies both the relation and the route project. */
  readonly activeProgramLinkId = signal<number | null>(null);
  /** Never expose metadata from a previous, loading or unverified relation. */
  private readonly activeSnapshot = computed(() => {
    const state = this.fieldsState();
    return state.status === "success" && state.data.programLinkId === this.activeProgramLinkId()
      ? state.data
      : null;
  });
  readonly sections = computed(() => this.activeSnapshot()?.sections);
  readonly isCompetitive = computed(() => this.activeSnapshot()?.isCompetitive === true);
  readonly submissionOpen = computed(() => this.activeSnapshot()?.submissionOpen === true);
  readonly submissionDeadline = computed(() => this.activeSnapshot()?.submissionDeadline ?? null);
  readonly canSubmit = computed(() => this.activeSnapshot()?.canSubmit === true);
  readonly submitted = signal(false);
  readonly pending = computed(() => this.fieldsState().status === "loading");
  readonly loadFailed = computed(() => this.fieldsState().status === "failure");
  readonly saveError = signal<string | null>(null);
  readonly uploadError = signal<string | null>(null);
  readonly uploading = signal<string | null>(null);
  readonly caseError = signal<string | null>(null);
  readonly isSend$ = signal<AsyncState<void>>(initial());
  readonly errorAssignProjectToProgramModalMessage = signal<{ non_field_errors: string[] } | null>(
    null,
  );

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.loadSubscription?.unsubscribe();
      this.contextChanges.next();
      this.contextChanges.complete();
      this.formChanges.next();
      this.formChanges.complete();
    });
  }

  getAdditionalForm(): FormGroup {
    return this.additionalForm;
  }

  /** Query ID wins over the legacy single-link fallback. Changes cancel old work immediately. */
  setContext(projectId: number | null, routeLink: unknown, fallbackLink?: number): void {
    const activeLink = parseProgramLinkId(routeLink) ?? parseProgramLinkId(fallbackLink);
    const key = JSON.stringify([projectId, activeLink, activeLink === null ? routeLink : null]);
    if (key === this.contextKey) return;
    this.contextKey = key;
    this.loadSubscription?.unsubscribe();
    this.contextChanges.next();
    this.context = projectId && activeLink ? { projectId, programLinkId: activeLink } : null;
    this.activeProgramLinkId.set(null);
    this.hasProgramLink.set(activeLink !== null || !!routeLink);
    this.submitted.set(false);
    this.partnerProgramFields.set([]);
    this.clearForm();
    this.saveError.set(null);
    this.caseError.set(null);
    this.isSend$.set(initial());
    this.fieldsState.set(initial());
    if (this.context) this.loadFields();
    else if (projectId && routeLink) this.fieldsState.set(failure("invalid_link"));
    else if (!projectId && this.hasProgramLink()) this.fieldsState.set(loading());
  }

  retry(): void {
    if (this.context) this.loadFields(this.partnerProgramFields().length > 0);
  }

  private clearForm(): void {
    this.formChanges.next();
    this.uploadError.set(null);
    for (const name of Object.keys(this.additionalForm.controls)) {
      this.additionalForm.removeControl(name, { emitEvent: false });
    }
    this.additionalForm.enable({ emitEvent: false });
  }

  private loadFields(preserveEdits = false): void {
    const context = this.context;
    if (!context) return;
    this.loadSubscription?.unsubscribe();
    this.activeProgramLinkId.set(null);
    this.fieldsState.set(loading());
    const editedValues = preserveEdits ? this.additionalForm.getRawValue() : null;
    this.loadSubscription = this.getFields
      .execute(context.programLinkId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(result => {
        if (this.context !== context) return;
        if (!result.ok) {
          this.logger.error("Cannot load program-link fields", result.error.cause);
          this.fieldsState.set(failure("load_error"));
          return;
        }
        const snapshot = result.value;
        if (
          snapshot.projectId !== context.projectId ||
          snapshot.programLinkId !== context.programLinkId
        ) {
          this.logger.error("Program-link fields context mismatch", {
            expected: context,
            receivedProjectId: snapshot.projectId,
            receivedLinkId: snapshot.programLinkId,
          });
          this.fieldsState.set(failure("context_mismatch"));
          this.partnerProgramFields.set([]);
          this.clearForm();
          return;
        }
        this.initializeAdditionalForm(snapshot, snapshot.submitted ? null : editedValues);
        this.activeProgramLinkId.set(context.programLinkId);
        this.fieldsState.set(success(snapshot));
      });
  }

  private initializeAdditionalForm(
    snapshot: ProgramLinkFields,
    edits: Record<string, unknown> | null,
  ): void {
    this.clearForm();
    this.partnerProgramFields.set(snapshot.fields);
    this.submitted.set(snapshot.submitted);
    for (const field of snapshot.fields) {
      const isCase = field.name === PROGRAM_CASE_FIELD_NAME;
      let value = (edits && field.name in edits ? edits[field.name] : field.value) ?? "";
      if (isCase && !snapshot.submitted && value !== "" && !field.options.includes(String(value))) {
        value = "";
        this.caseError.set("Выбранный кейс больше недоступен. Выберите актуальный кейс.");
      }
      const control = programFieldControl(field, value);
      this.additionalForm.addControl(field.name, control, { emitEvent: false });
      if (isCase)
        control.valueChanges
          .pipe(takeUntil(this.formChanges), takeUntilDestroyed(this.destroyRef))
          .subscribe(() => {
            this.caseError.set(null);
            this.saveError.set(null);
          });
    }
    if (snapshot.submitted) this.additionalForm.disable({ emitEvent: false });
    this.additionalForm.updateValueAndValidity({ emitEvent: false });
  }

  toggleAdditionalFormValues(fieldType: string, fieldName: string): void {
    if (this.submitted()) return;
    if (fieldType === "checkbox") {
      const control = this.additionalForm.get(fieldName);
      control?.setValue(!control.value);
    }
  }

  setBooleanValue(fieldName: string, value: boolean): void {
    if (!this.submitted()) this.additionalForm.get(fieldName)?.setValue(value);
  }

  uploadFieldFile(fieldName: string, file: File): void {
    const control = this.additionalForm.get(fieldName);
    if (
      !control ||
      control.disabled ||
      this.uploading() ||
      !this.activeSnapshot() ||
      this.isSend$().status === "loading" ||
      !this.partnerProgramFields().some(
        field => field.name === fieldName && field.fieldType === "file",
      )
    )
      return;

    this.uploadError.set(null);
    this.uploading.set(fieldName);
    this.injector
      .get(FileService)
      .uploadFile(file)
      .pipe(
        takeUntil(this.formChanges),
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.uploading.set(null)),
      )
      .subscribe({
        next: result => {
          if (!programFieldHref(result.url)) {
            this.uploadError.set("Сервер не вернул ссылку на файл. Повторите загрузку.");
            return;
          }
          control.setValue(result.url);
          control.markAsDirty();
        },
        error: () => this.uploadError.set("Не удалось загрузить файл. Выберите его ещё раз."),
      });
  }

  clearFieldFile(fieldName: string): void {
    const control = this.additionalForm.get(fieldName);
    if (!control || control.disabled || this.uploading() || this.isSend$().status === "loading")
      return;
    this.uploadError.set(null);
    control.setValue("");
    control.markAsDirty();
  }

  validateRequiredFields(): boolean {
    this.additionalForm.markAllAsTouched();
    this.additionalForm.updateValueAndValidity();
    return this.additionalForm.invalid;
  }

  /** Empty case is omitted from partial draft PUT; generic serialization stays unchanged. */
  private valuesForSave(): ProjectNewAdditionalProgramFields[] {
    return this.partnerProgramFields().flatMap(field => {
      const control = this.additionalForm.get(field.name);
      const value = control?.value;
      if (control?.hasError("choiceUnavailable") && value === field.value) return [];
      if (field.fieldType === "url") {
        const address = String(value ?? "").trim();
        if (address && !programFieldHref(address)) return [];
        return [ProjectNewAdditionalProgramFields.fromField(field, address)];
      }
      if (field.fieldType === "file" && value && !programFieldHref(value)) return [];
      if (field.name === PROGRAM_CASE_FIELD_NAME && (value == null || String(value).trim() === ""))
        return [];
      return [ProjectNewAdditionalProgramFields.fromField(field, String(value))];
    });
  }

  /** PUT and optional submit use the same verified link, cancelled on route context changes. */
  save(
    programLinkId: number,
    submit: boolean,
    saveDraft?: () => Observable<unknown>,
  ): Observable<Result<void, ProgramLinkFieldsError>> {
    return defer(() => {
      if (
        this.activeProgramLinkId() !== programLinkId ||
        this.fieldsState().status !== "success" ||
        this.isSend$().status === "loading"
      ) {
        return of(fail<ProgramLinkFieldsError>({ kind: "context" }));
      }
      const blocked = this.saveBlockedReason(submit);
      if (blocked) {
        const error: ProgramLinkFieldsError = { kind: blocked };
        this.saveError.set(programLinkFieldsErrorMessage(error));
        this.isSend$.set(failure(blocked));
        return of(fail(error));
      }
      if (this.uploading()) {
        this.saveError.set("Дождитесь загрузки файла перед сохранением.");
        return of(fail<ProgramLinkFieldsError>({ kind: "context" }));
      }
      const invalidUrl = this.partnerProgramFields().some(field => {
        if (field.fieldType !== "url") return false;
        const control = this.additionalForm.get(field.name);
        if (!control?.hasError("url") || control.value === field.value) return false;
        control.markAsTouched();
        return true;
      });
      if (invalidUrl) {
        this.saveError.set("Введите корректную ссылку, начинающуюся с http:// или https://.");
        return of(fail<ProgramLinkFieldsError>({ kind: "unknown" }));
      }
      if (submit && this.validateRequiredFields()) {
        return of(
          fail<ProgramLinkFieldsError>({
            kind: this.additionalForm.get(PROGRAM_CASE_FIELD_NAME)?.invalid
              ? "case_required"
              : "unknown",
          }),
        );
      }
      this.saveError.set(null);
      this.caseError.set(null);
      this.isSend$.set(loading());
      // Сдача блокирует редактирование. Все три запроса отменяются при смене связи.
      const values = this.valuesForSave();
      return (submit && saveDraft ? saveDraft() : of(undefined)).pipe(
        take(1),
        switchMap(() => this.updateFields.execute(programLinkId, values)),
        switchMap(result => {
          if (!result.ok || !submit) return of(result);
          return this.submitProject
            .execute(programLinkId)
            .pipe(
              map(submission =>
                submission.ok
                  ? ok(undefined)
                  : fail(mapProgramLinkFieldsError(submission.error.cause, "submit")),
              ),
            );
        }),
        tap(result => {
          if (!result.ok) {
            this.logger.error("Cannot save/submit program-link fields", result.error.cause);
            this.isSend$.set(failure(result.error.kind));
            const message = programLinkFieldsErrorMessage(result.error);
            this.saveError.set(message);
            if (result.error.kind === "case_required" || result.error.kind === "case_unavailable") {
              this.caseError.set(message);
              const control = this.additionalForm.get(PROGRAM_CASE_FIELD_NAME);
              control?.setErrors({ ...(control.errors ?? {}), caseBackend: true });
              control?.markAsTouched();
              if (result.error.kind === "case_unavailable") this.loadFields(true);
            }
            if (
              result.error.kind === "submission_closed" ||
              result.error.kind === "already_submitted" ||
              result.error.kind === "not_competitive"
            ) {
              this.loadFields(true);
            }
          } else {
            this.isSend$.set(success(undefined));
            if (submit) {
              this.submitted.set(true);
              // A successful submit acknowledgement freezes this link immediately.
              // Eligibility before the request always comes from canonical GET.
              const snapshot = this.activeSnapshot();
              if (snapshot)
                this.fieldsState.set(success({ ...snapshot, submitted: true, canSubmit: false }));
              this.additionalForm.disable({ emitEvent: false });
            }
          }
        }),
        finalize(() => {
          if (this.activeProgramLinkId() === programLinkId && this.isSend$().status === "loading") {
            this.isSend$.set(initial());
          }
        }),
        takeUntil(this.contextChanges),
        takeUntilDestroyed(this.destroyRef),
      );
    });
  }

  private saveBlockedReason(submit: boolean): ProgramLinkFieldsError["kind"] | null {
    if (this.submitted()) return "already_submitted";
    if (!submit) return null;
    if (!this.isCompetitive()) return "not_competitive";
    if (!this.canSubmit()) return this.submissionOpen() ? "context" : "submission_closed";
    return null;
  }

  setAssignProjectToProgramError(error: { non_field_errors: string[] }): void {
    this.errorAssignProjectToProgramModalMessage.set(error);
    this.isSend$.set(failure("assign_error"));
  }

  clearAssignProjectToProgramError(): void {
    this.errorAssignProjectToProgramModalMessage.set(null);
    this.isSend$.set(initial());
  }
}
