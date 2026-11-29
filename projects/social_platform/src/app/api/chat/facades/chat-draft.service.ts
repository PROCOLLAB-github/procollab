/** @format */

import { HttpErrorResponse } from "@angular/common/http";
import { computed, inject, Injectable, signal, Signal } from "@angular/core";
import { ApiService } from "@corelib";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { LoggedOut } from "@domain/auth/events/logged-out.event";
import { EventBus } from "@domain/shared/event-bus";
import { TokenService } from "@core/lib/services/tokens/token.service";
import { Base64 } from "js-base64";

export type DraftChatType = "directs" | "projects" | "channels";

interface DraftVersion {
  text: string;
  revision: number;
}

export interface ChatDraftSnapshot {
  text: string;
  status: "loading" | "ready" | "saving" | "conflict" | "error";
}

export interface ChatDraftSession {
  readonly state: Signal<ChatDraftSnapshot>;
  readonly text: Signal<string>;
  update(text: string, userEdit?: boolean): void;
  flush(): void;
  useServer(): void;
  keepLocal(): void;
  clearAfterSend(): () => void;
}

const SAVE_DELAY = 400;
const DRAFT_LIMIT = 8192;

class DraftSession implements ChatDraftSession {
  private readonly snapshot = signal<ChatDraftSnapshot>({ text: "", status: "loading" });
  private readonly remote = signal<DraftVersion | null>(null);
  private readonly dirty = signal(false);
  private active = false;
  private disposed = false;
  private editGeneration = 0;
  private saveTimer?: ReturnType<typeof setTimeout>;

  readonly state = this.snapshot.asReadonly();
  readonly text = computed(() => this.snapshot().text);
  readonly hasDraft = computed(() =>
    this.remote() || this.dirty() ? !!this.text().trim() : undefined,
  );

  constructor(
    private readonly api: ApiService,
    private readonly path: string,
    private readonly ownerIsActive: () => boolean,
  ) {}

  dispose(): void {
    this.disposed = true;
    clearTimeout(this.saveTimer);
    this.remote.set(null);
    this.dirty.set(false);
    this.snapshot.set({ text: "", status: "loading" });
  }

  open(): void {
    if (this.dirty()) this.flush();
    else this.load();
  }

  update(text: string, userEdit = false): void {
    if (this.disposed || (this.text() === text && !userEdit)) return;
    this.editGeneration++;
    this.dirty.set(true);
    this.snapshot.update(state => ({ ...state, text }));
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.flush(), SAVE_DELAY);
  }

  flush(): void {
    clearTimeout(this.saveTimer);
    if (this.active || this.state().status === "conflict") return;
    if (this.disposed || !this.ownerIsActive()) return;

    const remote = this.remote();
    if (!remote) {
      this.load();
      return;
    }
    if (!this.dirty()) return;

    const text = this.text();
    if (text.length > DRAFT_LIMIT || text.includes("\u0000")) {
      this.setStatus("error");
      return;
    }

    const normalized = text.trim() ? text : "";
    if (remote.text === normalized) {
      this.dirty.set(false);
      this.setStatus("ready");
      return;
    }

    this.active = true;
    this.setStatus("saving");
    const generation = this.editGeneration;
    this.api
      .put<DraftVersion>(this.path, { text: normalized, revision: remote.revision })
      .subscribe({
        next: saved => {
          if (this.disposed) return;
          this.active = false;
          this.remote.set(saved);
          this.setStatus("ready");
          if (generation === this.editGeneration) {
            this.dirty.set(false);
          } else {
            this.flush();
          }
        },
        error: error => {
          if (this.disposed) return;
          this.active = false;
          const current = this.conflictVersion(error);
          if (current) {
            this.remote.set(current);
            this.setStatus("conflict");
          } else {
            this.setStatus("error");
          }
        },
      });
  }

  useServer(): void {
    const remote = this.remote();
    if (!remote || this.state().status !== "conflict") return;
    this.editGeneration++;
    this.dirty.set(false);
    this.snapshot.set({ text: remote.text, status: "ready" });
  }

  keepLocal(): void {
    if (this.state().status !== "conflict") return;
    this.editGeneration++;
    this.setStatus("ready");
    this.flush();
  }

  clearAfterSend(): () => void {
    const generation = this.editGeneration;
    const text = this.text();
    return () => {
      if (
        generation !== this.editGeneration ||
        text !== this.text() ||
        this.state().status === "conflict"
      )
        return;
      this.update("");
      this.flush();
    };
  }

  private load(): void {
    if (this.disposed || this.active || !this.ownerIsActive()) return;
    this.active = true;
    this.setStatus("loading");
    this.api.get<DraftVersion>(this.path).subscribe({
      next: remote => {
        if (this.disposed) return;
        this.active = false;
        const previous = this.remote();
        this.remote.set(remote);
        if (!this.dirty()) {
          this.snapshot.set({ text: remote.text, status: "ready" });
        } else if (
          remote.text &&
          remote.text !== this.text() &&
          previous?.revision !== remote.revision
        ) {
          this.setStatus("conflict");
        } else {
          this.setStatus("ready");
          this.flush();
        }
      },
      error: () => {
        if (this.disposed) return;
        this.active = false;
        this.setStatus("error");
      },
    });
  }

  private setStatus(status: ChatDraftSnapshot["status"]): void {
    this.snapshot.update(state => ({ ...state, status }));
  }

  private conflictVersion(error: unknown): DraftVersion | null {
    if (!(error instanceof HttpErrorResponse) || error.status !== 409) return null;
    const current = error.error as Partial<DraftVersion> | null;
    return current && typeof current.text === "string" && Number.isSafeInteger(current.revision)
      ? { text: current.text, revision: current.revision! }
      : null;
  }
}

@Injectable({ providedIn: "root" })
export class ChatDraftService {
  private readonly api = inject(ApiService);
  private readonly tokenService = inject(TokenService);
  private readonly sessions = signal(new Map<string, DraftSession>());

  constructor() {
    inject(EventBus)
      .on<LoggedOut>("LoggedOut")
      .pipe(takeUntilDestroyed())
      .subscribe(() => {
        this.sessions().forEach(session => session.dispose());
        this.sessions.set(new Map());
      });
  }

  open(type: DraftChatType, chatId: number | string, userId: number): ChatDraftSession {
    const key = this.key(type, chatId, userId);
    let session = this.sessions().get(key);
    if (!session) {
      session = new DraftSession(
        this.api,
        "/chats/" + type + "/" + chatId + "/draft/",
        () => this.tokenUserId() === userId,
      );
      this.sessions.update(sessions => new Map(sessions).set(key, session!));
    }
    session.open();
    return session;
  }

  hasDraft(type: DraftChatType, chatId: number | string, userId: number): boolean | undefined {
    return this.sessions()
      .get(this.key(type, chatId, userId))
      ?.hasDraft();
  }

  private key(type: DraftChatType, chatId: number | string, userId: number): string {
    return userId + ":" + type + ":" + chatId;
  }

  private tokenUserId(): number | undefined {
    const payload = this.tokenService.getTokens()?.access.split(".")[1];
    if (!payload) return undefined;
    try {
      return Number(JSON.parse(Base64.decode(payload)).user_id) || undefined;
    } catch {
      return undefined;
    }
  }
}
