/** @format */

import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  OnInit,
  inject,
  input,
  output,
  signal,
  viewChild,
} from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import {
  ChannelNotificationMode,
  ChannelNotificationSettings,
  ChannelPublication,
  ChannelSearch,
  ProgramChannelService,
} from "@api/chat/program-channel.service";
import { DayjsPipe } from "@corelib";
import { ChatFile } from "@domain/chat/chat-message.model";
import { ChatAttachmentComponent } from "@ui/widgets/chat-window/chat-attachment.component";
import { ButtonDirective, DialogHeaderComponent, FieldDirective } from "@uilib";
import { Observable, finalize } from "rxjs";

export type ChannelPanel = "search" | "files" | "notifications";

@Component({
  selector: "app-channel-tools",
  imports: [
    ButtonDirective,
    ChatAttachmentComponent,
    DayjsPipe,
    DialogHeaderComponent,
    FieldDirective,
  ],
  templateUrl: "./channel-tools.component.html",
  styleUrl: "./channel-tools.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChannelToolsComponent implements OnInit {
  private readonly api = inject(ProgramChannelService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly queryField = viewChild<ElementRef<HTMLInputElement>>("query");
  private readonly header = viewChild.required(DialogHeaderComponent);
  private filters?: ChannelSearch;

  readonly channelId = input.required<number>();
  readonly panel = input.required<ChannelPanel>();
  readonly authors = input<{ id: number; name: string }[]>([]);
  readonly selectionError = input("");
  readonly closed = output<void>();
  readonly selected = output<number>();

  protected readonly titles = {
    search: "Поиск в канале",
    files: "Файлы канала",
    notifications: "Уведомления канала",
  };
  protected readonly modes: { value: ChannelNotificationMode; title: string }[] = [
    { value: "all", title: "Все публикации" },
    { value: "mentions", title: "Только упоминания" },
    { value: "mute_8h", title: "Без звука на 8 часов" },
    { value: "muted", title: "Отключить уведомления" },
  ];
  protected readonly results = signal<ChannelPublication[]>([]);
  protected readonly files = signal<ChatFile[]>([]);
  protected readonly settings = signal<ChannelNotificationSettings | null>(null);
  protected readonly more = signal(false);
  protected readonly started = signal(false);
  protected readonly pending = signal(false);
  protected readonly error = signal("");

  ngOnInit(): void {
    if (this.panel() === "files") this.loadFiles();
    if (this.panel() === "notifications") this.loadSettings();
  }

  focus(): void {
    const query = this.queryField();
    if (query) query.nativeElement.focus();
    else this.header().focusClose();
  }

  protected search(event: Event, query: string, scope: string, authorId: string): void {
    event.preventDefault();
    if (this.pending()) return;
    const text = query.trim();
    if (!text && !authorId && scope !== "files") {
      this.error.set("Введите запрос или выберите автора.");
      return;
    }
    this.filters = { query: text, scope: scope as ChannelSearch["scope"], authorId };
    this.results.set([]);
    this.more.set(false);
    this.started.set(true);
    this.loadResults();
  }

  protected loadResults(): void {
    if (!this.filters) return;
    this.request(
      this.api.search(this.channelId(), this.filters, this.results().length),
      response => {
        this.results.update(items => [...items, ...response.results]);
        this.more.set(!!response.next);
      },
      "Не удалось выполнить поиск.",
    );
  }

  protected loadFiles(): void {
    this.request(
      this.api.files(this.channelId(), this.files().length),
      response => {
        this.files.update(items => [...items, ...response.results]);
        this.more.set(!!response.next);
      },
      "Не удалось загрузить файлы канала.",
    );
  }

  protected loadSettings(): void {
    this.request(
      this.api.notifications(this.channelId()),
      settings => this.settings.set(settings),
      "Не удалось загрузить настройки уведомлений.",
    );
  }

  protected setMode(mode: ChannelNotificationMode): void {
    if (mode === this.settings()?.mode) return;
    this.request(
      this.api.setNotifications(this.channelId(), mode),
      settings => this.settings.set(settings),
      "Не удалось сохранить настройки уведомлений. Попробуйте еще раз.",
    );
  }

  private request<T>(request: Observable<T>, next: (response: T) => void, error: string): void {
    if (this.pending()) return;
    this.pending.set(true);
    this.error.set("");
    request
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.pending.set(false)),
      )
      .subscribe({ next, error: () => this.error.set(error) });
  }
}
