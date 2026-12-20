/** @format */

import { computed, DestroyRef, inject, Injectable } from "@angular/core";
import { ActivatedRoute, Router } from "@angular/router";
import { ValidationService } from "@corelib";
import { map, tap } from "rxjs";
import { AuthUIInfoService } from "./ui/auth-ui-info.service";
import { LoggerService } from "@core/lib/services/logger/logger.service";
import { ResetPasswordUseCase } from "../use-cases/reset-password.use-case";
import { SetPasswordUseCase } from "../use-cases/set-password.use-case";
import { toAsyncState } from "@domain/shared/to-async-state";
import { PasswordError } from "@domain/auth/results/password.result";
import { AppRoutes } from "@api/paths/app-routes";
import { failure, isFailure } from "@domain/shared/async-state";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";

/** Управляет сбросом и установкой пароля, а также состоянием форм пароля. */
@Injectable()
export class AuthPasswordService {
  private readonly route = inject(ActivatedRoute);
  private readonly resetPasswordUseCase = inject(ResetPasswordUseCase);
  private readonly setPasswordUseCase = inject(SetPasswordUseCase);
  private readonly router = inject(Router);
  private readonly validationService = inject(ValidationService);
  private readonly authUIInfoService = inject(AuthUIInfoService);
  private readonly logger = inject(LoggerService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly passwordForm = this.authUIInfoService.passwordForm;
  private readonly resetForm = this.authUIInfoService.resetForm;

  readonly email = this.route.queryParams.pipe(
    map(r => r["email"]),
    takeUntilDestroyed(),
  );

  readonly password$ = this.authUIInfoService.password$;

  readonly credsSubmitInitiated = this.authUIInfoService.credsSubmitInitiated;

  readonly invalidProgramResetLink = computed(() => {
    const state = this.password$();
    return this.isProgramPasswordReset && isFailure(state) && state.error.kind === "invalid_token";
  });

  private get isProgramPasswordReset(): boolean {
    return this.route.parent?.snapshot.routeConfig?.path === "program-password-reset";
  }

  init(): void {
    const token = this.route.snapshot.queryParamMap.get("token");
    if (!token) {
      if (this.isProgramPasswordReset) {
        this.password$.set(failure<PasswordError>({ kind: "invalid_token" }));
      } else {
        this.logger.error("Token is missing");
      }
    }
  }

  onSubmitResetPassword(): void {
    if (
      !this.validationService.getFormValidation(this.resetForm) ||
      this.password$().status === "loading"
    )
      return;

    this.resetPasswordUseCase
      .execute(this.resetForm.value.email!)
      .pipe(
        tap(result => {
          if (result.ok) {
            this.router
              .navigate([AppRoutes.auth.resetPasswordConfirm()], {
                queryParams: { email: this.resetForm.value.email },
              })
              .then(() => this.logger.debug("ResetPasswordComponent"));
          } else {
            this.resetForm.reset();
          }
        }),
        toAsyncState<void, PasswordError>(),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({ next: result => this.password$.set(result) });
  }

  onSubmitSetPassword(): void {
    this.credsSubmitInitiated.set(true);
    const token = this.route.snapshot.queryParamMap.get("token");

    if (
      !token ||
      !this.validationService.getFormValidation(this.passwordForm) ||
      this.password$().status === "loading"
    )
      return;

    this.setPasswordUseCase
      .execute(this.passwordForm.value.password!, token)
      .pipe(
        tap(result => {
          if (result.ok) {
            if (this.isProgramPasswordReset) {
              const registrationProgram =
                this.route.snapshot.queryParamMap.get("registration_program");
              if (registrationProgram && /^[1-9][0-9]{0,9}$/.test(registrationProgram)) {
                void this.router.navigate(["/program-registration", registrationProgram], {
                  queryParams: { mode: "login" },
                  replaceUrl: true,
                });
              } else {
                void this.router.navigateByUrl(AppRoutes.auth.login(), { replaceUrl: true });
              }
              return;
            }
            const invitation = this.route.snapshot.queryParamMap.get("organizer_invitation");
            if (
              this.route.parent?.snapshot.routeConfig?.path === "organizer-password-reset" &&
              invitation &&
              /^[A-Za-z0-9_-]{20,100}$/.test(invitation)
            ) {
              void this.router.navigate([AppRoutes.program.organizerInvitation(invitation)], {
                queryParams: { mode: "login" },
                replaceUrl: true,
              });
              return;
            }
            this.router
              .navigateByUrl(AppRoutes.auth.login())
              .then(() => this.logger.debug("SetPasswordComponent"));
          } else {
            this.logger.error("Не удалось установить новый пароль.", { kind: result.error.kind });
          }
        }),
        toAsyncState<void, PasswordError>(),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({ next: result => this.password$.set(result) });
  }
}
