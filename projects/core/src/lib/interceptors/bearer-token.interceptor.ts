/** @format */

import { Injectable } from "@angular/core";
import {
  HttpErrorResponse,
  HttpEvent,
  HttpHandler,
  HttpInterceptor,
  HttpRequest,
} from "@angular/common/http";
import {
  catchError,
  defer,
  finalize,
  firstValueFrom,
  of,
  Observable,
  shareReplay,
  switchMap,
  tap,
  throwError,
} from "rxjs";
import { Router } from "@angular/router";
import { TokenService } from "../services/tokens/token.service";
import { Tokens } from "../models/auth/tokens.model";
import { authLoginUrl, authReturnUrl } from "../models/auth/auth-return-url";

/** Один refresh для параллельных 401; отмена страницы не прерывает ротацию токенов. */
@Injectable()
export class BearerTokenInterceptor implements HttpInterceptor {
  private refreshRequest?: { original: string; result: Observable<Tokens> };

  constructor(
    private readonly tokenService: TokenService,
    private readonly router: Router,
  ) {}

  intercept(request: HttpRequest<unknown>, next: HttpHandler): Observable<HttpEvent<unknown>> {
    const path = new URL(request.url, "http://localhost").pathname;
    const tokenEndpoint = /^\/api\/token(?:\/refresh)?\/?$/.test(path);
    const headers: Record<string, string> = {};
    const tokens = this.tokenService.getTokens();
    if (tokens && !tokenEndpoint) headers["Authorization"] = `Bearer ${tokens.access}`;

    const isBlobRequest =
      request.url.includes("/export") ||
      request.url.includes("/download") ||
      request.headers.get("X-Request-Type") === "blob";
    if (!isBlobRequest && !request.headers.has("Accept")) headers["Accept"] = "application/json";

    const req = request.clone({ setHeaders: headers });
    // Вход и refresh сами сообщают об ошибке: повторять их через refresh нельзя.
    if (tokenEndpoint) return next.handle(req);

    return next.handle(req).pipe(
      catchError((error: HttpErrorResponse) => {
        if (error.status !== 401) return throwError(() => error);
        const current = this.tokenService.getTokens();
        if (!current) {
          if (this.returnUrl()) this.endSession();
          return throwError(() => error);
        }
        if (!tokens) return throwError(() => error);
        // Не повторяем запрос другой учётной записи после смены пользователя.
        if (tokens.access !== current.access) {
          return this.sameUser(tokens, current)
            ? this.retryWithAccess(req, next, current.access)
            : throwError(() => error);
        }
        return this.refresh(tokens).pipe(
          switchMap(updated => {
            if (this.tokenService.getTokens()?.access !== updated.access)
              return throwError(() => error);
            return this.retryWithAccess(req, next, updated.access);
          }),
        );
      }),
    );
  }

  // Только предохранитель при повторе запроса. Подлинность токена и права проверяет API.
  private sameUser(original: Tokens, current: Tokens): boolean {
    const userId = (access: string): unknown => {
      const payload = access.split(".")[1];
      return JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/"))).user_id;
    };
    try {
      const id = userId(original.access);
      return (typeof id === "string" || typeof id === "number") && id === userId(current.access);
    } catch {
      return false;
    }
  }

  private refresh(original: Tokens): Observable<Tokens> {
    if (this.refreshRequest?.original === original.refresh) return this.refreshRequest.result;
    // Вторая вкладка проверяет cookies уже под блокировкой, после завершения первой.
    const rotate = () => {
      const current = this.tokenService.getTokens();
      if (current?.refresh !== original.refresh) {
        if (current && this.sameUser(original, current)) return of(current);
        return throwError(() => new HttpErrorResponse({ status: 401 }));
      }
      return this.tokenService.refreshTokens().pipe(
        tap(tokens => {
          if (this.tokenService.getTokens()?.refresh !== original.refresh) {
            throw new HttpErrorResponse({ status: 401, error: { code: "session_changed" } });
          }
          this.tokenService.memTokens(tokens);
        }),
        catchError((error: HttpErrorResponse) => {
          if (
            [400, 401, 403].includes(error.status) &&
            this.tokenService.getTokens()?.refresh === original.refresh
          )
            this.endSession();
          return throwError(() => error);
        }),
      );
    };
    const rotateInTab = async (): Promise<Tokens> =>
      await navigator.locks.request("procollab:session-refresh", () => firstValueFrom(rotate()));
    const result = defer(() => (navigator.locks ? rotateInTab() : rotate())).pipe(
      finalize(() => {
        if (this.refreshRequest?.original === original.refresh) this.refreshRequest = undefined;
      }),
      // Смена экрана не должна отменять начатую ротацию.
      shareReplay({ bufferSize: 1, refCount: false }),
    );
    this.refreshRequest = { original: original.refresh, result };
    return result;
  }

  private retryWithAccess(
    request: HttpRequest<unknown>,
    next: HttpHandler,
    access: string,
  ): Observable<HttpEvent<unknown>> {
    return next.handle(request.clone({ setHeaders: { Authorization: `Bearer ${access}` } })).pipe(
      catchError((error: HttpErrorResponse) => {
        if (error.status === 401 && this.tokenService.getTokens()?.access === access)
          this.endSession();
        return throwError(() => error);
      }),
    );
  }

  private endSession(): void {
    const url = authLoginUrl(this.returnUrl());
    this.tokenService.clearTokens();
    void this.router.navigateByUrl(url);
  }
  private returnUrl(): string | null {
    const navigation = this.router.currentNavigation?.();
    return (
      authReturnUrl(navigation?.finalUrl?.toString()) ??
      authReturnUrl(navigation?.initialUrl?.toString()) ??
      authReturnUrl(this.router.url)
    );
  }
}
