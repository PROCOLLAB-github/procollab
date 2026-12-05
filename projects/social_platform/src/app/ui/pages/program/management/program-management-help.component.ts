/** @format */

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  OnChanges,
  signal,
  SimpleChanges,
} from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import {
  ProgramManagementHelpService,
  ProgramManagementHelpState,
} from "@api/program/program-management-help.service";
import { ModalComponent } from "@ui/primitives/modal/modal.component";
import { AlertDirective, ButtonDirective } from "@uilib";
import { Subscription } from "rxjs";

@Component({
  selector: "app-program-management-help",
  imports: [AlertDirective, ButtonDirective, ModalComponent],
  templateUrl: "./program-management-help.component.html",
  styleUrl: "./program-management-help.component.scss",
  host: { class: "program-launch-controls" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProgramManagementHelpComponent implements OnChanges {
  readonly programId = input.required<number>();
  readonly preferredGuide = input<string>();

  private readonly api = inject(ProgramManagementHelpService);
  private readonly destroyRef = inject(DestroyRef);
  private request?: Subscription;

  protected readonly open = signal(false);
  protected readonly state = signal<ProgramManagementHelpState | null>(null);
  protected readonly loading = signal(false);
  protected readonly loadFailed = signal(false);
  protected readonly saving = signal(false);
  protected readonly saveFailed = signal(false);
  protected readonly selectedId = signal<string | undefined>(undefined);
  protected readonly guide = computed(() => {
    const guides = this.state()?.guides ?? [];
    return guides.find(item => item.id === this.selectedId()) ?? guides[0];
  });
  protected readonly read = computed(() => {
    const guide = this.guide();
    return !!guide && this.state()?.seen.includes(guide.id) === true;
  });

  ngOnChanges(changes: SimpleChanges): void {
    const programChange = changes["programId"];
    if (programChange && !programChange.firstChange) this.close();
  }

  protected show(): void {
    if (this.open()) return;
    this.selectedId.set(this.preferredGuide());
    this.open.set(true);
    this.load();
  }

  protected close(): void {
    this.request?.unsubscribe();
    this.open.set(false);
    this.state.set(null);
    this.loading.set(false);
    this.loadFailed.set(false);
    this.saving.set(false);
    this.saveFailed.set(false);
  }

  protected load(): void {
    if (this.loading()) return;
    this.loading.set(true);
    this.loadFailed.set(false);

    this.request = this.api
      .load(this.programId())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: state => {
          this.state.set(state);
          this.loading.set(false);
        },
        error: () => {
          this.loadFailed.set(true);
          this.loading.set(false);
        },
      });
  }

  protected select(guide: string): void {
    this.selectedId.set(guide);
    this.saveFailed.set(false);
  }

  protected markRead(): void {
    const guide = this.guide();
    if (!guide || this.read() || this.saving()) return;

    this.selectedId.set(guide.id);
    this.saving.set(true);
    this.saveFailed.set(false);
    this.request = this.api
      .markRead(this.programId(), guide.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: state => {
          this.state.set(state);
          this.saving.set(false);
        },
        error: () => {
          this.saveFailed.set(true);
          this.saving.set(false);
        },
      });
  }
}
