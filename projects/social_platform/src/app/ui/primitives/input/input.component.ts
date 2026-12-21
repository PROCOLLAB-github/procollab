/** @format */

import { inject as injectReleaseLayout } from "@angular/core";
import { DesktopLayoutService as ReleaseDesktopLayoutService } from "../../../../../../ui/src/lib/services/desktop-layout.service";

import { ButtonDirective, ChoiceDirective } from "@uilib";

import { CommonModule } from "@angular/common";
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  effect,
  ElementRef,
  forwardRef,
  input,
  model,
  output,
  viewChild,
} from "@angular/core";
import { ControlValueAccessor, FormsModule, NG_VALUE_ACCESSOR } from "@angular/forms";
import { TooltipComponent } from "@ui/primitives/tooltip/tooltip.component";
import { NgxMaskDirective } from "ngx-mask";
import { MatDatepickerModule } from "@angular/material/datepicker";
import { MatInputModule } from "@angular/material/input";
import { MatNativeDateModule } from "@angular/material/core";
import { MatFormFieldModule } from "@angular/material/form-field";
import { IconComponent } from "../icon/icon.component";

/** Примитив: текстовое поле ввода с ControlValueAccessor. */
@Component({
  selector: "app-input",
  templateUrl: "./input.component.html",
  styleUrl: "./input.component.scss",
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => InputComponent),
      multi: true,
    },
  ],
  imports: [
    ButtonDirective,
    ChoiceDirective,
    CommonModule,
    FormsModule,
    NgxMaskDirective,
    IconComponent,
    TooltipComponent,
    MatDatepickerModule,
    MatInputModule,
    MatNativeDateModule,
    MatFormFieldModule,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InputComponent implements ControlValueAccessor {
  protected readonly releaseDesktop = injectReleaseLayout(ReleaseDesktopLayoutService).desktop;

  constructor(private readonly cdr: ChangeDetectorRef) {
    effect(() => {
      this.value = this.appValue();
      this.cdr.markForCheck();
    });
  }

  placeholder = input("");
  type = input<"text" | "password" | "email" | "tel" | "date" | "radio">("text");
  size = input<"small" | "big">("small");
  hasBorder = input(true);
  haveHint = input(false);
  tooltipText = input<string>();
  tooltipPosition = input<"left" | "right">("right");
  tooltipWidth = input(250);
  error = input(false);
  mask = input("");
  dropSpecialCharacters = input(true);
  dateInputMode = input<"picker" | "text">("picker");
  readonly inputId = input("");
  name = input("");
  autocomplete = input("");
  checked = input(false);
  maxLength = input<number>();

  // Two-way binding через model()
  appValue = model<string>("");

  nativeInput = viewChild<ElementRef<HTMLInputElement>>("nativeInput");

  isTooltipVisible = false;
  isLengthOverflow = false;

  enter = output<void>();
  change = output<Event>();

  /** Обработчик для radвариант io */
  onRadioChange(event: Event): void {
    if (this.type() === "radio") {
      const target = event.target as HTMLInputElement;
      this.value = target.value;
      this.onChange(this.value);
      this.appValue.set(this.value);
      this.change.emit(event);
      this.onTouch();
    }
  }

  /** Обработчик изменения даты в datepicker */
  onDateChange(event: any): void {
    if (this.type() === "date" && event.value) {
      const date = event.value as Date;

      const year = date.getFullYear();
      const month = String(date.getMonth() + 1).padStart(2, "0");
      const day = String(date.getDate()).padStart(2, "0");
      const formattedDate =
        this.dateInputMode() === "text" ? `${day}.${month}.${year}` : `${year}-${month}-${day}`;

      this.value = formattedDate;
      this.onChange(formattedDate);
      this.appValue.set(formattedDate);
      this.onTouch();
    }
  }

  openDatepicker(event: Event, picker: { open: () => void }): void {
    event.stopPropagation();
    picker.open();
  }

  showTooltip(): void {
    this.isTooltipVisible = true;
  }

  hideTooltip(): void {
    this.isTooltipVisible = false;
  }

  onInput(event: Event): void {
    const nextValue = (event.target as HTMLInputElement).value ?? "";

    this.isLengthOverflow = !!this.maxLength() && nextValue.length > this.maxLength()!;

    this.value = nextValue;
    this.onChange(nextValue);
    this.appValue.set(nextValue);
  }

  onBlur(): void {
    this.onTouch();
  }

  value = "";

  // Геттер для преобразования строковой даты в объект Date для datepicker
  get dateValue(): Date | null {
    if (!this.value || this.type() !== "date") return null;

    const parts = this.dateInputMode() === "text" ? this.value.split(".") : this.value.split("-");
    if (parts.length === 3) {
      const year = parseInt(this.dateInputMode() === "text" ? parts[2] : parts[0], 10);
      const month = parseInt(parts[1], 10) - 1;
      const day = parseInt(this.dateInputMode() === "text" ? parts[0] : parts[2], 10);
      return new Date(year, month, day);
    }

    return null;
  }

  get showErrorIcon(): boolean {
    if (this.error() && !this.maxLength()) {
      return true;
    }

    return false;
  }

  writeValue(value: string | null): void {
    // CVA initialization belongs to the current form/render cycle, not a later timer.
    this.value = value ?? "";
    this.appValue.set(this.value);
    this.cdr.markForCheck();
  }

  onChange: (value: string) => void = () => {};

  registerOnChange(fn: (v: string) => void): void {
    this.onChange = fn;
  }

  onTouch: () => void = () => {};

  registerOnTouched(fn: () => void): void {
    this.onTouch = fn;
  }

  disabled = false;

  setDisabledState(isDisabled: boolean) {
    this.disabled = isDisabled;
    this.cdr.markForCheck();
  }

  focusInput(): void {
    if (document.activeElement !== this.nativeInput()?.nativeElement) {
      this.nativeInput()?.nativeElement.focus();
    }
  }

  onEnter(event: Event) {
    event.preventDefault();
    this.enter.emit();
  }
}
