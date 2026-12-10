/** @format */

import { FormControl, ValidatorFn, Validators } from "@angular/forms";
import { PartnerProgramFields } from "@domain/program/partner-program-fields.model";

export const PROGRAM_FIELD_TYPE_LABELS: Record<PartnerProgramFields["fieldType"], string> = {
  text: "Короткий текст",
  textarea: "Развернутый текст",
  select: "Выбор из списка",
  file: "Файл",
  checkbox: "Флажок",
  radio: "Один вариант",
};

export function previewFieldControl(field: PartnerProgramFields): FormControl {
  const validators: ValidatorFn[] = [];
  if (field.isRequired || field.name === "case") {
    validators.push(control =>
      control.value == null || String(control.value).trim() === "" ? { required: true } : null,
    );
  }
  if (field.fieldType === "select") {
    validators.push(control =>
      !control.value || field.options.includes(String(control.value))
        ? null
        : { choiceUnavailable: true },
    );
  }
  if (field.fieldType === "text") validators.push(Validators.maxLength(500));
  if (field.fieldType === "textarea") validators.push(Validators.maxLength(300));
  const value = field.fieldType === "checkbox" || field.fieldType === "radio" ? false : "";
  return new FormControl(value, validators);
}
