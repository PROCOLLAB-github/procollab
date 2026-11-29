/** @format */

import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from "@angular/core";
import { RouterLink } from "@angular/router";
import { InviteParticipantSearchFacade } from "@api/invite/facades/invite-participant-search.facade";
import { AppRoutes } from "@api/paths/app-routes";
import { AvatarComponent, ButtonComponent, IconComponent } from "@ui/primitives";
import { ModalComponent } from "@ui/primitives/modal/modal.component";
import { DialogBodyDirective, DialogHeaderComponent, FieldDirective } from "@uilib";

@Component({
  selector: "app-chat-new-dialog",
  imports: [
    AvatarComponent,
    ButtonComponent,
    DialogBodyDirective,
    DialogHeaderComponent,
    FieldDirective,
    IconComponent,
    ModalComponent,
    RouterLink,
  ],
  providers: [InviteParticipantSearchFacade],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-button
      appearance="outline"
      size="medium"
      [disabled]="!currentUserId()"
      (click)="open.set(true)"
    >
      <span class="new-chat-label">
        <i appIcon icon="plus" appSquare="12" aria-hidden="true"></i>
        Новый чат
      </span>
    </app-button>
    <app-modal size="small" [open]="open()" labelledBy="chat-new-title" (openChange)="close()">
      <app-dialog-header title="Новый чат" titleId="chat-new-title" (closed)="close()" />
      <div appDialogBody class="people">
        <input
          appField
          cdkFocusInitial
          type="search"
          aria-label="Имя собеседника"
          placeholder="Найти по имени"
          maxlength="120"
          [value]="query()"
          (input)="search($any($event.target).value)"
        />
        @switch (state().status) {
          @case ("initial") {
            <p>Введите хотя бы две буквы имени.</p>
          }
          @case ("loading") {
            <p role="status">Ищем собеседников…</p>
          }
          @case ("error") {
            <p role="alert">Не удалось загрузить результаты.</p>
            <app-button appearance="outline" (click)="retry()">Повторить</app-button>
          }
          @case ("success") {
            <ul>
              @for (person of people(); track person.id) {
                <li>
                  <a [routerLink]="chatLink(person.id)" (click)="close()">
                    <app-avatar [url]="person.personal.avatar" [size]="32" />
                    <span>{{ person.firstName }} {{ person.lastName }}</span>
                  </a>
                </li>
              } @empty {
                <li><p>Никого не нашли.</p></li>
              }
            </ul>
          }
        }
      </div>
    </app-modal>
  `,
  styles: `
    .new-chat-label {
      display: inline-flex;
      gap: var(--ui-space-xs);
      align-items: center;
    }

    .people {
      display: grid;
      gap: var(--ui-space-sm);
    }

    p,
    ul {
      margin: 0;
    }

    ul {
      max-height: 45dvh;
      padding: 0;
      overflow: auto;
      list-style: none;
    }

    a {
      display: flex;
      gap: var(--ui-space-sm);
      align-items: center;
      min-height: 44px;
      padding: var(--ui-space-xs) var(--ui-space-sm);
      color: var(--ui-text);
      text-decoration: none;
      border-radius: var(--ui-radius-card);
    }

    a:hover,
    a:focus-visible {
      background: var(--ui-surface-subtle);
    }

    a span {
      min-width: 0;
      overflow-wrap: anywhere;
    }
  `,
})
export class ChatNewDialogComponent {
  readonly currentUserId = input<number>();
  private readonly directory = inject(InviteParticipantSearchFacade);
  protected readonly open = signal(false);
  protected readonly query = signal("");
  protected readonly state = this.directory.state;
  protected readonly people = computed(() =>
    this.state().users.filter(person => person.id !== this.currentUserId()),
  );

  protected search(value: string): void {
    this.query.set(value);
    this.directory.search(value, null);
  }

  protected retry(): void {
    this.directory.search("", null);
    this.directory.search(this.query(), null);
  }

  protected close(): void {
    this.open.set(false);
    this.search("");
  }

  protected chatLink(personId: number): string {
    return AppRoutes.chats.detail(`${this.currentUserId()}_${personId}`);
  }
}
