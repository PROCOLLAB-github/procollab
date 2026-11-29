/** @format */

import { OverlayContainer } from "@angular/cdk/overlay";
import { TestBed } from "@angular/core/testing";
import { ChatSoundService } from "@api/chat/facades/chat-sound.service";
import { ChatHttpAdapter } from "@infrastructure/adapters/chat/chat-http.adapter";
import { of, Subject } from "rxjs";
import { ChatSettingsComponent } from "./chat-settings.component";

describe("ChatSettingsComponent", () => {
  it("loads the two preferences and restores the previous sound setting if saving fails", async () => {
    const soundResult = new Subject<{ soundEnabled: boolean }>();
    const sound = {
      loadEnabled: vi.fn(() => of({ soundEnabled: true })),
      saveEnabled: vi.fn(() => soundResult),
    };
    const api = {
      getDirectPrivacy: vi.fn(() => of({ incoming: "everyone" })),
      setDirectPrivacy: vi.fn(() => of({ incoming: "team_members" })),
    };
    TestBed.configureTestingModule({
      imports: [ChatSettingsComponent],
      providers: [
        { provide: ChatHttpAdapter, useValue: api },
        { provide: ChatSoundService, useValue: sound },
      ],
    });
    const fixture = TestBed.createComponent(ChatSettingsComponent);
    fixture.detectChanges();
    fixture.nativeElement.querySelector("button").click();
    fixture.detectChanges();
    const dialog = TestBed.inject(OverlayContainer).getContainerElement();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(dialog.querySelector("select")).toBeTruthy();
    });
    const privacy = dialog.querySelector("select")!;
    const toggle = dialog.querySelector<HTMLButtonElement>('[role="checkbox"]')!;
    expect(privacy.value).toBe("everyone");
    expect(toggle.getAttribute("aria-checked")).toBe("true");
    expect(dialog.querySelector('[aria-labelledby="chat-settings-title"]')).toBeTruthy();

    privacy.value = "team_members";
    privacy.dispatchEvent(new Event("change"));
    expect(api.setDirectPrivacy).toHaveBeenCalledExactlyOnceWith("team_members");

    toggle.click();
    fixture.detectChanges();
    expect(toggle.getAttribute("aria-checked")).toBe("false");
    expect(sound.saveEnabled).toHaveBeenCalledExactlyOnceWith(false);
    soundResult.error(new Error("API недоступен"));
    fixture.detectChanges();
    expect(toggle.getAttribute("aria-checked")).toBe("true");
    expect(dialog.querySelector('[role="alert"]')?.textContent).toContain(
      "Не удалось сохранить настройку звука.",
    );
  });
});
