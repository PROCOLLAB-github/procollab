/** @format */
import { ChangeDetectionStrategy, Component, DestroyRef, inject, input } from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { FormControl, FormRecord, ReactiveFormsModule, Validators } from "@angular/forms";
import { FieldDirective, ChoiceDirective, ButtonDirective } from "@uilib";
import { RegistrationField, RegistrationValue } from "@domain/program/program-registration.model";
import { russianRegions } from "@core/consts/lists/russian-regions-list.const";
import { UniversitySelectComponent } from "@ui/pages/profile/edit/components/university-select/university-select.component";
export function registrationControls(
  fields: RegistrationField[],
  values: Record<string, RegistrationValue> = {},
) {
  return new FormRecord<FormControl<RegistrationValue>>(
    Object.fromEntries(
      fields.map(field => [
        field.id,
        new FormControl<RegistrationValue>(
          values[field.id] ?? (field.type === "multiselect" ? [] : ""),
          field.required ? [Validators.required] : [],
        ),
      ]),
    ),
  );
}
@Component({
  selector: "app-registration-fields",
  imports: [
    ReactiveFormsModule,
    FieldDirective,
    ChoiceDirective,
    ButtonDirective,
    UniversitySelectComponent,
  ],
  templateUrl: "./registration-fields.component.html",
  styleUrl: "./registration-fields.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RegistrationFieldsComponent {
  readonly fields = input.required<RegistrationField[]>();
  readonly group = input.required<FormRecord<FormControl<RegistrationValue>>>();
  readonly errors = input<Record<string, string>>({});
  readonly prefix = input("answer");
  readonly regions = [...russianRegions];
  private readonly destroy = inject(DestroyRef);
  control(field: RegistrationField) {
    return this.group().controls[field.id];
  }
  choices(field: RegistrationField) {
    return field.source === "regions" ? this.regions : field.options;
  }
  selected(field: RegistrationField, value: string) {
    const current = this.control(field).value;
    return Array.isArray(current) && current.includes(value);
  }
  toggle(field: RegistrationField, value: string, checked: boolean) {
    const control = this.control(field),
      values = control.value;
    if (control.disabled || (checked && this.selected(field, value))) return;
    control.setValue(
      checked
        ? [...(Array.isArray(values) ? values : []), value]
        : (Array.isArray(values) ? values : []).filter(v => v !== value),
    );
    control.markAsTouched();
    control.markAsDirty();
  }
  other(field: RegistrationField): string | null {
    const value = this.control(field).value;
    const other = Array.isArray(value)
      ? value.find(v => v.startsWith("Другое: "))
      : typeof value === "string" && value.startsWith("Другое: ")
        ? value
        : null;
    return other ? other.slice(8) : null;
  }
  setOther(field: RegistrationField, text: string) {
    const control = this.control(field);
    control.setValue(
      field.type === "multiselect"
        ? [
            ...(Array.isArray(control.value) ? control.value : []).filter(
              v => !v.startsWith("Другое: "),
            ),
            "Другое: " + text,
          ]
        : "Другое: " + text,
    );
    control.markAsDirty();
    control.markAsTouched();
  }
  select(field: RegistrationField, value: string) {
    this.control(field).setValue(value === "__other__" ? "Другое: " : value);
    this.control(field).markAsDirty();
    this.control(field).markAsTouched();
  }
  customUniversity(field: RegistrationField): boolean {
    return !!this.picker(field).value?.startsWith("Другое:");
  }
  canAddUniversity(field: RegistrationField): boolean {
    const value = this.picker(field).value?.trim();
    return !!value && value !== "Другое:" && !this.selected(field, value);
  }
  addUniversity(field: RegistrationField): void {
    const picker = this.picker(field);
    const value = picker.value?.trim();
    if (!value || value === "Другое:" || this.control(field).disabled) return;
    this.toggle(field, value, true);
    picker.reset("", { emitEvent: false });
  }
  readonly pickers = new Map<string, FormControl<string | null>>();
  picker(field: RegistrationField) {
    const existing = this.pickers.get(field.id);
    if (existing) return existing;
    const control = new FormControl<string>("");
    if (this.control(field).disabled) control.disable();
    this.pickers.set(field.id, control);
    control.valueChanges.pipe(takeUntilDestroyed(this.destroy)).subscribe(value => {
      if (value && !this.customUniversity(field)) {
        this.addUniversity(field);
      }
    });
    const answer = this.control(field);
    answer.statusChanges.pipe(takeUntilDestroyed(this.destroy)).subscribe(() => {
      if (answer.disabled && control.enabled) control.disable({ emitEvent: false });
      if (answer.enabled && control.disabled) control.enable({ emitEvent: false });
    });
    return control;
  }
}
