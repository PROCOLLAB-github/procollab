/** @format */

import { CommonModule } from "@angular/common";
import {
  afterNextRender,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  effect,
  forwardRef,
  inject,
  Injector,
  Input,
  input,
  untracked,
  viewChild,
} from "@angular/core";
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from "@angular/forms";
import { ClickOutsideModule } from "ng-click-outside";
import { DropdownComponent } from "../dropdown/dropdown.component";
import { IconComponent } from "../icon/icon.component";

let nextListboxId = 0;

/**
 * Компонент выпадающего списка для выбора значения из предустановленных опций.
 * Реализует ControlValueAccessor для интеграции с Angular Forms.
 * Поддерживает навигацию с клавиатуры и автоматический скролл к выделенному элементу.
 *
 * Входящие параметры:
 * - placeholder: текст подсказки при отсутствии выбора
 * - selectedId: ID выбранной опции
 * - options: массив опций для выбора с полями value, label, id
 *
 * Возвращает:
 * - Значение выбранной опции через ControlValueAccessor
 *
 * Функциональность:
 * - Навигация стрелками вверх/вниз
 * - Выбор по Enter, закрытие по Escape
 * - Автоматический скролл к выделенному элементу
 * - Закрытие при клике вне компонента
 */
@Component({
  selector: "app-select",
  templateUrl: "./select.component.html",
  styleUrl: "./select.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => SelectComponent),
      multi: true,
    },
  ],
  imports: [ClickOutsideModule, IconComponent, CommonModule, DropdownComponent],
})
export class SelectComponent implements ControlValueAccessor {
  /** Текст подсказки */
  placeholder = input("");
  readonly ariaLabel = input<string | null>(null, { alias: "aria-label" });
  readonly ariaLabelledby = input<string | null>(null, { alias: "aria-labelledby" });

  /** ID выбранной опции */
  @Input() selectedId?: number;

  size = input<"small" | "big">("small");

  /** Массив доступных опций */
  options = input.required<
    {
      value: string | number | boolean | null;
      label: string;
      id: number;
    }[]
  >();

  error = input(false);

  @Input() set isDisabled(value: boolean) {
    this.setDisabledState(value);
  }

  get isDisabled(): boolean {
    return this.disabled;
  }

  /** Состояние открытия выпадающего списка */
  isOpen = false;

  /** Индекс подсвеченного элемента при навигации */
  highlightedIndex = -1;

  protected readonly listboxId = `app-select-listbox-${nextListboxId++}`;
  private readonly dropdown = viewChild(DropdownComponent);
  private readonly injector = inject(Injector);
  private readonly cdr = inject(ChangeDetectorRef);
  private pendingValue: number | string | undefined;

  constructor() {
    effect(() => {
      this.options();
      const value = this.pendingValue;
      if (value !== undefined) untracked(() => this.writeValue(value));
    });
  }

  /** Обработчик клавиатурных событий для навигации */
  onTriggerKeyDown(event: KeyboardEvent): void {
    if (this.disabled) return;
    const { key } = event;
    if (key === "Tab") {
      this.hideDropdown();
      return;
    }

    const activates = key === "Enter" || key === " ";
    const navigates = key === "ArrowUp" || key === "ArrowDown";
    if (!activates && !navigates && !(key === "Escape" && this.isOpen)) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    const options = this.options();
    if (key === "Escape") {
      this.hideDropdown();
      return;
    }
    if (!this.isOpen) {
      this.isOpen = true;
      this.highlightedIndex = options.length ? 0 : -1;
    } else if (activates) {
      const option = options[this.highlightedIndex];
      if (option) this.onUpdate(option.id);
      return;
    } else if (options.length) {
      const offset = key === "ArrowDown" ? 1 : -1;
      this.highlightedIndex = Math.max(
        0,
        Math.min(this.highlightedIndex + offset, options.length - 1),
      );
    }
    afterNextRender(() => this.dropdown()?.scrollHighlightedIntoView(), {
      injector: this.injector,
    });
  }

  // Методы ControlValueAccessor
  writeValue(value: number | string | null) {
    this.pendingValue = undefined;
    if (value === null || value === undefined || value === "") {
      this.selectedId = undefined;
      this.cdr.markForCheck();
      return;
    }

    const optionByValue = this.options().find(option => option.value === value);
    if (optionByValue) {
      this.selectedId = optionByValue.id;
      this.cdr.markForCheck();
      return;
    }

    const yearValue = this.extractYear(value);
    if (yearValue !== null) {
      const yearOption = this.options().find(
        option => this.extractYear(option.value) === yearValue,
      );
      if (yearOption) {
        this.selectedId = yearOption.id;
        this.cdr.markForCheck();
        return;
      }
    }

    if (typeof value === "number") {
      this.selectedId = this.options().some(option => option.id === value) ? value : undefined;
      if (this.selectedId === undefined) this.pendingValue = value;
      this.cdr.markForCheck();
      return;
    }

    this.selectedId = this.getIdByValue(value) ?? this.getId(value);
    if (this.selectedId === undefined) this.pendingValue = value;
    this.cdr.markForCheck();
  }

  getIdByValue(value: string | number): number | undefined {
    return this.options().find(el => el.value === value)?.id;
  }

  private extractYear(value: unknown): number | null {
    if (typeof value === "number" && Number.isInteger(value) && value >= 1900 && value <= 3000) {
      return value;
    }

    if (typeof value !== "string") {
      return null;
    }

    const match = value.match(/\d{4}/);
    if (!match) {
      return null;
    }

    const year = Number(match[0]);
    if (!Number.isInteger(year) || year < 1900 || year > 3000) {
      return null;
    }

    return year;
  }

  disabled = false;

  setDisabledState(isDisabled: boolean) {
    this.disabled = isDisabled;
    if (isDisabled) this.hideDropdown();
    this.cdr.markForCheck();
  }

  onChange: (value: string | number | null | boolean) => void = () => {};

  registerOnChange(fn: any) {
    this.onChange = fn;
  }

  onTouched: () => void = () => {};

  registerOnTouched(fn: any) {
    this.onTouched = fn;
  }

  /** Обработчик выбора опции */
  onUpdate(id: number): void {
    if (this.disabled) return;

    this.pendingValue = undefined;
    this.selectedId = id;
    this.onChange(this.getValue(id) ?? this.options()[0].value);

    this.hideDropdown();
  }

  /** Получение текста метки по ID опции */
  getLabel(optionId: number): string | undefined {
    return this.options().find(el => el.id === optionId)?.label;
  }

  /** Получение значения по ID опции */
  getValue(optionId: number): string | number | null | undefined | boolean {
    return this.options().find(el => el.id === optionId)?.value;
  }

  /** Получение ID по тексту метки */
  getId(label: string): number | undefined {
    return this.options().find(el => el.label === label)?.id;
  }

  /** Скрытие выпадающего списка */
  hideDropdown() {
    this.isOpen = false;
    this.highlightedIndex = -1;
  }

  /** Обработчик клика вне компонента */
  onClickOutside() {
    this.hideDropdown();
  }
}
