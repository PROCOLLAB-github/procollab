/** @format */

import { inject as injectReleaseLayout } from "@angular/core";
import { DesktopLayoutService as ReleaseDesktopLayoutService } from "../../../../../../../../../../../../ui/src/lib/services/desktop-layout.service";

import { FieldDirective } from "@uilib";

import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  forwardRef,
  input,
  Input,
} from "@angular/core";
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from "@angular/forms";

/** Поле ввода числовых критериев с ограничением диапазона и ControlValueAccessor. */
@Component({
  imports: [FieldDirective],
  selector: "app-range-criterion-input",
  templateUrl: "./range-criterion-input.component.html",
  styleUrl: "./range-criterion-input.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => RangeCriterionInputComponent),
      multi: true,
    },
  ],
  standalone: true,
})
export class RangeCriterionInputComponent implements ControlValueAccessor {
  protected readonly releaseDesktop = injectReleaseLayout(ReleaseDesktopLayoutService).desktop;

  readonly min = input<number | null>(0);
  readonly max = input<number | null>(10);
  readonly error = input<boolean>(false);

  value!: number | null;

  constructor(private readonly cdref: ChangeDetectorRef) {}

  onInput(event: Event): void {
    const target = event.currentTarget as HTMLInputElement;
    const value = target.value ? Number.parseInt(target.value) : null;

    this.value = value;
    this.onChange(value);
  }

  onPaste(event: ClipboardEvent): void {
    const pasteData = event.clipboardData?.getData("text/plain");
    const pattern = this.allowsNegative() ? /^-?\d+$/ : /^\d+$/;
    if (pasteData && !pattern.test(pasteData.trim())) {
      event.preventDefault();
    }
  }

  onKeydown(event: KeyboardEvent): void {
    if (["e", "E", "+"].includes(event.key) || (event.key === "-" && !this.allowsNegative())) {
      event.preventDefault();
    }
  }

  onBlur(): void {
    const val = this.value;
    if (val != null) {
      const bounded = Math.min(this.max() ?? Infinity, Math.max(this.min() ?? -Infinity, val));
      if (bounded !== val) {
        this.value = bounded;
        this.onChange(bounded);
      }
    }
    this.onTouch();
  }

  private allowsNegative(): boolean {
    return (this.min() ?? -Infinity) < 0;
  }

  // Методы ControlValueAccessor
  writeValue(value: number): void {
    setTimeout(() => {
      this.value = value;
      this.cdref.detectChanges();
    });
  }

  onChange: (value: number | null) => void = () => {};

  registerOnChange(fn: (v: number | null) => void): void {
    this.onChange = fn;
  }

  onTouch: () => void = () => {};

  registerOnTouched(fn: () => void): void {
    this.onTouch = fn;
  }

  disabled = false;

  setDisabledState(isDisabled: boolean) {
    this.disabled = isDisabled;
  }

  moveCursorToEnd(event: FocusEvent) {
    const input = event.target as HTMLInputElement;
    input.type = "text";
    input.selectionStart = input.selectionEnd = input.value.length;
    input.type = "number";
  }
}
