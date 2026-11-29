/** @format */

import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { ChatSoundService } from "@api/chat/facades/chat-sound.service";
import { DirectIncomingPolicy } from "@domain/chat/ports/chat.repository.port";
import { ChatHttpAdapter } from "@infrastructure/adapters/chat/chat-http.adapter";
import { CheckboxComponent } from "@ui/primitives/checkbox/checkbox.component";
import { IconComponent } from "@ui/primitives";
import { ModalComponent } from "@ui/primitives/modal/modal.component";
import {
  ButtonDirective,
  DialogBodyDirective,
  DialogHeaderComponent,
  FieldDirective,
} from "@uilib";
import { finalize, forkJoin } from "rxjs";

@Component({
  selector: "app-chat-settings",
  imports: [
    ButtonDirective,
    CheckboxComponent,
    DialogBodyDirective,
    DialogHeaderComponent,
    FieldDirective,
    IconComponent,
    ModalComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button appButton="icon" type="button" aria-label="Настройки чатов" (click)="openSettings()">
      <i appIcon icon="settings" appSquare="20" aria-hidden="true"></i>
    </button>

    <app-modal
      size="small"
      [open]="open()"
      labelledBy="chat-settings-title"
      bodyClass="modal__body--no-flex"
      (openChange)="close()"
    >
      <app-dialog-header
        title="Настройки чатов"
        titleId="chat-settings-title"
        [closeDisabled]="saving()"
        [initialFocus]="true"
        (closed)="close()"
      />
      <div appDialogBody class="settings">
        @if (loading()) {
          <p role="status">Загрузка настроек…</p>
        } @else if (settings(); as current) {
          <div class="settings__sound">
            <span id="chat-settings-sound">Звук новых сообщений</span>
            <app-checkbox
              labelledBy="chat-settings-sound"
              [checked]="current.soundEnabled"
              [disabled]="saving()"
              (checkedChange)="setSound($event)"
            />
          </div>
          <label class="settings__privacy">
            Кто может мне писать
            <select
              appField
              aria-describedby="chat-settings-incoming-help"
              [value]="current.incoming"
              [disabled]="saving()"
              (change)="setIncoming($event)"
            >
              <option value="everyone">Все пользователи</option>
              <option value="team_members">Участники моих команд</option>
            </select>
          </label>
          <p id="chat-settings-incoming-help" class="text-body-12">
            Это правило применяется к новым личным диалогам.
          </p>
          @if (saving()) {
            <p role="status">Сохранение…</p>
          }
        }
        @if (error()) {
          <p role="alert">{{ error() }}</p>
          @if (!settings()) {
            <button appButton="secondary" type="button" (click)="load()">Повторить</button>
          }
        }
      </div>
    </app-modal>
  `,
  styles: `
    :host {
      display: inline-flex;
    }

    .settings,
    .settings__privacy {
      display: grid;
      gap: var(--ui-space-sm);
    }

    .settings__sound {
      display: flex;
      gap: var(--ui-space-sm);
      align-items: center;
      justify-content: space-between;
    }
  `,
})
export class ChatSettingsComponent {
  private readonly api = inject(ChatHttpAdapter);
  private readonly sound = inject(ChatSoundService);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly open = signal(false);
  protected readonly loading = signal(false);
  protected readonly saving = signal(false);
  protected readonly error = signal("");
  protected readonly settings = signal<{
    incoming: DirectIncomingPolicy;
    soundEnabled: boolean;
  } | null>(null);

  protected openSettings(): void {
    this.open.set(true);
    this.load();
  }

  protected close(): void {
    if (!this.saving()) this.open.set(false);
  }

  protected load(): void {
    if (this.loading()) return;
    this.loading.set(true);
    this.error.set("");
    this.settings.set(null);
    forkJoin([this.api.getDirectPrivacy(), this.sound.loadEnabled()])
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: ([privacy, sound]) => this.settings.set({ ...privacy, ...sound }),
        error: () => this.error.set("Не удалось загрузить настройки чатов."),
      });
  }

  protected setSound(soundEnabled: boolean): void {
    const current = this.settings();
    if (!current || this.saving() || current.soundEnabled === soundEnabled) return;
    this.saving.set(true);
    this.error.set("");
    this.settings.set({ ...current, soundEnabled });
    this.sound
      .saveEnabled(soundEnabled)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: saved => this.settings.set({ ...current, ...saved }),
        error: () => {
          this.settings.set(current);
          this.error.set("Не удалось сохранить настройку звука. Попробуйте еще раз.");
        },
      });
  }

  protected setIncoming(event: Event): void {
    const incoming = (event.target as HTMLSelectElement).value;
    const current = this.settings();
    if (
      !current ||
      this.saving() ||
      incoming === current.incoming ||
      (incoming !== "everyone" && incoming !== "team_members")
    )
      return;
    this.saving.set(true);
    this.error.set("");
    this.settings.set({ ...current, incoming });
    this.api
      .setDirectPrivacy(incoming)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: saved => this.settings.set({ ...current, ...saved }),
        error: () => {
          this.settings.set(current);
          this.error.set("Не удалось сохранить настройку входящих сообщений. Попробуйте еще раз.");
        },
      });
  }
}
