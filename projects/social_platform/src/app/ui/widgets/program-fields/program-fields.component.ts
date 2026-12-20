/** @format */
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  effect,
  inject,
  input,
} from "@angular/core";
import { ReactiveFormsModule } from "@angular/forms";
import { AlertDirective, ButtonDirective, ChoiceDirective, FieldDirective } from "@uilib";
import { ProjectAdditionalService } from "@api/project/facades/edit/project-additional.service";
import { PartnerProgramFields } from "@domain/program/partner-program-fields.model";
import { programFieldHref } from "@utils/program-field-controls";

@Component({
  selector: "app-program-fields",
  templateUrl: "./program-fields.component.html",
  styleUrl: "./program-fields.component.scss",
  imports: [ReactiveFormsModule, AlertDirective, ButtonDirective, ChoiceDirective, FieldDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProgramFieldsComponent {
  readonly submissionAttempt = input(false);
  protected readonly state = inject(ProjectAdditionalService);
  protected readonly form = this.state.getAdditionalForm();
  protected readonly href = programFieldHref;
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);

  constructor() {
    effect(onCleanup => {
      if (!this.submissionAttempt()) return;
      const timer = setTimeout(() =>
        this.element.nativeElement.querySelector<HTMLElement>("[aria-invalid='true']")?.focus(),
      );
      onCleanup(() => clearTimeout(timer));
    });
  }

  protected error(field: PartnerProgramFields): string | null {
    const control = this.form.get(field.name);
    if (field.name === "case" && this.state.caseError()) return this.state.caseError();
    if (!control?.invalid || (!this.submissionAttempt() && !control.touched)) return null;
    if (control.hasError("required")) {
      if (!this.submissionAttempt()) return null;
      return field.name === "case" ? "Выберите кейс." : "Заполните поле перед сдачей решения.";
    }
    if (control.hasError("maxlength")) return "Текст слишком длинный.";
    if (control.hasError("url")) return "Укажите ссылку, начинающуюся с http:// или https://.";
    return "Выбранный вариант больше недоступен. Выберите другой.";
  }

  protected chooseFile(event: Event, field: PartnerProgramFields): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";
    if (file) this.state.uploadFieldFile(field.name, file);
  }
}
