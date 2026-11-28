/** @format */

import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";

@Component({
  selector: "app-chat-receipt",
  template: `
    <svg viewBox="0 0 17 12" width="17" height="12" fill="none" aria-hidden="true">
      <path d="m2 6 3 3 6-6" />
      @if (read()) {
        <path d="m8 8 1 1 6-6" />
      }
    </svg>
  `,
  styles: `
    :host {
      display: inline-flex;
      flex: none;
      align-items: center;
      color: var(--dark-grey);
    }

    :host(.is-read) {
      color: light-dark(#2377ae, #80bded);
    }

    path {
      stroke: currentColor;
      stroke-width: 1.6;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
  `,
  host: {
    role: "img",
    "[class.is-read]": "read()",
    "[attr.aria-label]": "label()",
    "[attr.title]": "label()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatReceiptComponent {
  readonly read = input.required<boolean>();
  protected readonly label = computed(() => (this.read() ? "Прочитано" : "Отправлено"));
}
