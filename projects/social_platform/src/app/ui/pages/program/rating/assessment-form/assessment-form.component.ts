/** @format */
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  effect,
  inject,
  input,
} from "@angular/core";
import { FormControl, FormRecord, ReactiveFormsModule } from "@angular/forms";
import {
  EVALUATION_COMMENT_MAX_LENGTH,
  ProjectRatingCriterion,
} from "@domain/project/project-rating-criterion";
import { ButtonDirective, ChoiceDirective, FieldDirective } from "@uilib";

@Component({
  selector: "app-assessment-form",
  imports: [ReactiveFormsModule, FieldDirective, ButtonDirective, ChoiceDirective],
  templateUrl: "./assessment-form.component.html",
  styleUrl: "./assessment-form.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AssessmentFormComponent {
  readonly preview = input(false);
  protected readonly commentMaxLength = EVALUATION_COMMENT_MAX_LENGTH;
  readonly criteria = input.required<ProjectRatingCriterion[]>();
  readonly form = input.required<FormRecord<FormControl>>();
  readonly disabled = input(false);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);

  constructor() {
    effect(() => {
      const form = this.form();
      if (this.disabled()) form.disable({ emitEvent: false });
      else form.enable({ emitEvent: false });
    });
  }

  control(id: number): FormControl {
    return this.form().controls[id];
  }

  chooseBoolean(id: number, value: boolean): void {
    const control = this.control(id);
    if (control.disabled) return;
    control.markAsDirty();
    control.markAsTouched();
    control.setValue(value);
  }

  validateAndFocus(): boolean {
    const form = this.form();
    form.markAllAsTouched();
    if (form.valid) return true;
    const invalid = this.criteria().find(c => this.control(c.id)?.invalid);
    const section = this.element.nativeElement.querySelector(`[data-criterion="${invalid?.id}"]`);
    section?.querySelector<HTMLElement>("input, textarea, button")?.focus();
    return false;
  }
}
