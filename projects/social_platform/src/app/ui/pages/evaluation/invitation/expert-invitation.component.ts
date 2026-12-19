/** @format */
import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from "@angular/core";
import { ActivatedRoute, RouterLink } from "@angular/router";
import { Meta } from "@angular/platform-browser";
import { FormBuilder, ReactiveFormsModule, Validators } from "@angular/forms";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { finalize } from "rxjs";
import { AlertDirective, ButtonDirective, ChoiceDirective, FieldDirective } from "@uilib";
import { TokenService } from "@corelib";
import { EvaluationUseCase } from "@api/program/use-cases/evaluation.use-case";
import { ProgramOrganizersUseCase } from "@api/program/use-cases/program-organizers.use-case";
import { LoginUseCase } from "@api/auth/use-cases/login.use-case";
import { ProfileInfoService } from "@api/profile/facades/profile-info.service";
import { ExpertInvitation } from "@domain/program/evaluation-workspace.model";
import { OrganizerInvitation } from "@domain/program/program-organizers.model";
import { evaluationError } from "@utils/evaluation-workspace";
import { AppRoutes } from "@api/paths/app-routes";
import { AccountSessionStateService } from "@api/auth/facades/account-session-state.service";

@Component({
  selector: "app-expert-invitation",
  imports: [
    RouterLink,
    ReactiveFormsModule,
    AlertDirective,
    ButtonDirective,
    ChoiceDirective,
    FieldDirective,
  ],
  templateUrl: "./expert-invitation.component.html",
  styleUrl: "./expert-invitation.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ExpertInvitationComponent {
  private readonly login = inject(LoginUseCase);
  private readonly accountSession = inject(AccountSessionStateService);
  private readonly tokens = inject(TokenService);
  private readonly profile = inject(ProfileInfoService);
  private readonly route = inject(ActivatedRoute);
  readonly isOrganizer = this.route.snapshot.data?.["invitationRole"] === "organizer";
  private readonly organizerApi = this.isOrganizer ? inject(ProgramOrganizersUseCase) : null;
  private readonly expertApi = this.isOrganizer ? null : inject(EvaluationUseCase);
  private readonly destroyRef = inject(DestroyRef);
  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly meta = inject(Meta);
  readonly paths = AppRoutes;
  readonly invitation = signal<ExpertInvitation | OrganizerInvitation | null>(null);
  readonly loading = signal(false);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly hasSession = signal(!!this.tokens.getTokens());
  readonly mode = signal<"intro" | "register" | "login" | "reset" | "sent" | "joined">("intro");
  readonly showPassword = signal(false);
  readonly password = this.fb.control("", Validators.required);
  readonly organizerBirthday = this.fb.control("", Validators.required);
  readonly registration = this.fb.group({
    firstName: ["", [Validators.required, Validators.pattern(/\S/), Validators.maxLength(255)]],
    lastName: ["", [Validators.required, Validators.pattern(/\S/), Validators.maxLength(255)]],
    password: ["", [Validators.required, Validators.minLength(8), Validators.maxLength(128)]],
    repeatPassword: ["", Validators.required],
    acceptPolicy: [false, Validators.requiredTrue],
    acceptAge: [false, Validators.requiredTrue],
  });
  private token = "";
  private sequence = 0;
  constructor() {
    const previous = this.meta.getTag('name="referrer"')?.content;
    this.meta.updateTag({ name: "referrer", content: "no-referrer" });
    this.destroyRef.onDestroy(() => {
      if (previous !== undefined) this.meta.updateTag({ name: "referrer", content: previous });
      else this.meta.removeTag('name="referrer"');
    });
    this.route.paramMap.pipe(takeUntilDestroyed()).subscribe(params => {
      this.token = params.get("token") ?? "";
      this.mode.set(this.route.snapshot.queryParamMap.get("mode") === "login" ? "login" : "intro");
      this.load();
    });
  }
  load(): void {
    const seq = ++this.sequence;
    this.loading.set(true);
    this.error.set(null);
    this.invitation.set(null);
    const request = this.organizerApi
      ? this.organizerApi.invitation(this.token)
      : this.expertApi!.invitation(this.token);
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: data => {
        if (seq !== this.sequence) return;
        this.invitation.set(data);
        this.hasSession.set(!!this.tokens.getTokens());
        this.loading.set(false);
      },
      error: e => {
        if (seq !== this.sequence) return;
        this.error.set(evaluationError(e));
        this.loading.set(false);
      },
    });
  }
  changeMode(mode: "intro" | "register" | "login" | "reset"): void {
    if (this.busy()) return;
    this.error.set(null);
    this.mode.set(mode);
    this.password.reset("");
  }
  get accountSwitchUrl(): string {
    const path = this.isOrganizer
      ? this.paths.program.organizerInvitation(this.token)
      : `/expert-invitation/${encodeURIComponent(this.token)}`;
    return `${path}?mode=login`;
  }
  switchAccount(): void {
    this.tokens.clearTokens();
    this.accountSession.clear();
  }
  signIn(): void {
    const invitation = this.invitation();
    if (!invitation || this.password.invalid || this.busy()) {
      this.password.markAsTouched();
      return;
    }
    this.busy.set(true);
    this.error.set(null);
    this.login
      .execute({ email: invitation.loginEmail ?? invitation.email, password: this.password.value })
      .pipe(
        finalize(() => this.busy.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(result => {
        if (!result.ok) {
          this.error.set("Не удалось войти. Проверьте пароль и повторите попытку.");
          return;
        }
        this.saveSession(result.value.tokens);
        this.password.reset("");
        this.mode.set("intro");
        this.load();
      });
  }
  register(): void {
    if (this.busy()) return;
    this.registration.markAllAsTouched();
    const data = this.registration.getRawValue();
    if (this.isOrganizer) this.organizerBirthday.markAsTouched();
    if (this.registration.invalid || (this.isOrganizer && this.organizerBirthday.invalid)) {
      this.error.set("Заполните обязательные поля и подтвердите согласия.");
      return;
    }
    if (data.password !== data.repeatPassword) {
      this.error.set("Пароли не совпадают.");
      return;
    }
    this.busy.set(true);
    this.error.set(null);
    const request = this.organizerApi
      ? this.organizerApi.register(this.token, { ...data, birthday: this.organizerBirthday.value })
      : this.expertApi!.register(this.token, data);
    request
      .pipe(
        finalize(() => this.busy.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: result => {
          this.saveSession(result);
          this.registration.reset();
          this.organizerBirthday.reset();
          this.hasSession.set(true);
          this.finishInvitation(result);
        },
        error: e => this.error.set(evaluationError(e)),
      });
  }
  accept(): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    const request = this.organizerApi
      ? this.organizerApi.accept(this.token)
      : this.expertApi!.accept(this.token);
    request
      .pipe(
        finalize(() => this.busy.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: result => {
          this.profile.invalidateProfile();
          this.profile.ensureProfileLoaded();
          this.finishInvitation(result);
        },
        error: e => this.error.set(evaluationError(e)),
      });
  }
  resetPassword(): void {
    const invitation = this.invitation();
    if (!invitation || this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    const email = invitation.loginEmail ?? invitation.email;
    const request = this.organizerApi
      ? this.organizerApi.resetPassword(this.token, email)
      : this.expertApi!.resetPassword(invitation.email);
    request
      .pipe(
        finalize(() => this.busy.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: () => this.mode.set("sent"),
        error: e => this.error.set(evaluationError(e)),
      });
  }

  private finishInvitation(result: { programId: number; draft?: boolean }): void {
    const invitation = this.invitation();
    if (invitation && typeof result.draft === "boolean") {
      this.invitation.set({
        ...invitation,
        program: { ...invitation.program, draft: result.draft },
      });
    }
    this.mode.set("joined");
  }

  private saveSession(tokens: { access: string; refresh: string }): void {
    if (this.isOrganizer) this.accountSession.clear();
    this.tokens.memTokens(tokens);
    if (!this.isOrganizer) this.profile.invalidateProfile();
    this.profile.ensureProfileLoaded();
  }

  isDraft(program: ExpertInvitation["program"]): boolean {
    return "draft" in program && program.draft === true;
  }

  organizerProgramLink(program: ExpertInvitation["program"]): string {
    return this.isDraft(program)
      ? this.paths.program.preview(program.id)
      : this.paths.program.detail(program.id);
  }

  destination(programId: number): string {
    return this.isOrganizer
      ? this.paths.program.management(programId, "settings")
      : this.paths.office.evaluation();
  }
}
