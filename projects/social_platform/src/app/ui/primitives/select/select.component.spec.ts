/** @format */

import { ComponentFixture, TestBed } from "@angular/core/testing";
import { FormsModule } from "@angular/forms";
import { SelectComponent } from "@ui/primitives";

describe("SelectComponent", () => {
  let component: SelectComponent;
  let fixture: ComponentFixture<SelectComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [FormsModule, SelectComponent],
    }).compileComponents();
  });

  beforeEach(() => {
    fixture = TestBed.createComponent(SelectComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput("options", []);
    fixture.detectChanges();
  });

  it("should create", () => {
    expect(component).toBeTruthy();
  });

  it("does not open a disabled select by pointer or keyboard", () => {
    component.setDisabledState(true);
    fixture.detectChanges();
    const control: HTMLElement = fixture.nativeElement.querySelector(".field__input");
    control.click();
    control.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    expect(component.isOpen).toBe(false);
    expect(control.getAttribute("tabindex")).toBe("-1");
  });

  it("opens the enabled select from its focused trigger", () => {
    fixture.componentRef.setInput("options", [{ id: 0, value: "1", label: "1" }]);
    fixture.detectChanges();
    const control: HTMLElement = fixture.nativeElement.querySelector(".field__input");
    control.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    expect(component.isOpen).toBe(true);
    expect(component.highlightedIndex).toBe(0);
  });

  it("displays the saved value when options arrive after the initial write", () => {
    component.writeValue(42);
    fixture.componentRef.setInput("options", [{ id: 0, value: 42, label: "Образование" }]);
    fixture.detectChanges();

    expect(component.selectedId).toBe(0);
    expect(fixture.nativeElement.querySelector("[role=combobox]").textContent.trim()).toBe(
      "Образование",
    );
  });

  it("should display the placeholder text when no option is selected", () => {
    const placeholder = "Select an option";
    fixture.componentRef.setInput("placeholder", placeholder);
    fixture.detectChanges();
    const inputElement = fixture.nativeElement.querySelector(".field__input");
    expect(inputElement.textContent.trim()).toBe(placeholder);
  });

  it("should display the label of the selected option", () => {
    const options = [
      { value: "option1", label: "Option 1", id: 1 },
      { value: "option2", label: "Option 2", id: 2 },
    ];
    const selectedOption = options[1];
    fixture.componentRef.setInput("options", options);
    component.writeValue(selectedOption.id);
    fixture.detectChanges();
    const inputElement = fixture.nativeElement.querySelector(".field__input");
    expect(inputElement.textContent.trim()).toBe(selectedOption.label);
  });

  it("should update the selected option and emit a value when an option is clicked", () => {
    const options = [
      { value: "option1", label: "Option 1", id: 1 },
      { value: "option2", label: "Option 2", id: 2 },
    ];
    const selectedOption = options[0];
    vi.spyOn(component, "onChange");
    fixture.componentRef.setInput("options", options);
    component.isOpen = true;
    fixture.detectChanges();
    component.onUpdate(selectedOption.id);
    expect(component.selectedId).toBe(selectedOption.id);
    expect(component.onChange).toHaveBeenCalledWith(selectedOption.value);
  });

  it("renders its validation icon without a padded background wrapper", () => {
    fixture.componentRef.setInput("error", true);
    fixture.detectChanges();

    const control = fixture.nativeElement.querySelector(".field__input") as HTMLElement;
    const icon = control.querySelector(".field__error-icon") as HTMLElement;
    expect(icon.parentElement).toBe(control);
    expect(icon.classList).toContain("field__error-icon--bare");
  });
});
