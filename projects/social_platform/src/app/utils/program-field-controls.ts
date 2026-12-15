/** @format */

import { FormControl, ValidatorFn, Validators } from "@angular/forms";
import { PartnerProgramFields } from "@domain/program/partner-program-fields.model";
import { PROGRAM_CASE_FIELD_NAME } from "@domain/program/program-case-field.const";

export const PROGRAM_FIELD_TYPE_LABELS: Record<PartnerProgramFields["fieldType"], string> = {
  text: "Короткий текст",
  textarea: "Развернутый текст",
  select: "Выбор из списка",
  file: "Файл",
  url: "Ссылка",
  checkbox: "Флажок",
  radio: "Один вариант",
};

export function programFieldHref(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const address = value.trim();
  if (!/^https?:\/\/[^\s/?#][^\s]*$/i.test(address)) return null;
  try {
    return new URL(address).href;
  } catch {
    return null;
  }
}

export function programFieldControl(field: PartnerProgramFields, value: unknown = ""): FormControl {
  const validators: ValidatorFn[] = [];
  if (field.isRequired || field.name === PROGRAM_CASE_FIELD_NAME) {
    validators.push(control =>
      control.value == null || String(control.value).trim() === "" ? { required: true } : null,
    );
  }
  if (field.fieldType === "select" || field.fieldType === "radio") {
    validators.push(control =>
      !control.value || field.options.includes(control.value)
        ? null
        : field.name === PROGRAM_CASE_FIELD_NAME
          ? { caseUnavailable: true }
          : { choiceUnavailable: true },
    );
  }
  if (field.fieldType === "text") validators.push(Validators.maxLength(500));
  if (field.fieldType === "textarea") validators.push(Validators.maxLength(300));
  if (field.fieldType === "url") {
    validators.push(control =>
      !String(control.value ?? "").trim() || programFieldHref(control.value) ? null : { url: true },
    );
  }
  if (field.fieldType === "checkbox") {
    value = value === true || (typeof value === "string" && value.trim().toLowerCase() === "true");
  }
  return new FormControl(value ?? "", validators);
}
