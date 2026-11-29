/** @format */

import { DOCUMENT } from "@angular/common";
import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { ProfileInfoService } from "@api/profile/facades/profile-info.service";
import { WebsocketService } from "@core/lib/services/websockets/websocket.service";
import { ChatEventType } from "@domain/chat/chat.model";
import { ChatHttpAdapter } from "@infrastructure/adapters/chat/chat-http.adapter";
import { of, Subject } from "rxjs";
import { ChatSoundService } from "./chat-sound.service";

describe("ChatSoundService", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("plays recipient events once and respects chat and global sound settings", () => {
    const events = new Subject<unknown>();
    const channelEvents = new Subject<unknown>();
    const account = signal({ id: 1 });
    const initialSettings = new Subject<{ soundEnabled: boolean }>();
    const listeners = new Map<string, (event: Event) => void>();
    const start = vi.fn();
    const param = { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() };
    const volume = { gain: param, connect: vi.fn() };
    const note = { frequency: param, connect: () => volume, start, stop: vi.fn() };
    vi.stubGlobal(
      "AudioContext",
      class {
        readonly state = "running";
        readonly currentTime = 0;
        resume = vi.fn(() => Promise.resolve());
        close = vi.fn(() => Promise.resolve());
        createGain = vi.fn(() => volume);
        createOscillator = vi.fn(() => note);
      },
    );
    TestBed.configureTestingModule({
      providers: [
        {
          provide: DOCUMENT,
          useValue: {
            addEventListener: (type: string, listener: (event: Event) => void) =>
              listeners.set(type, listener),
            removeEventListener: vi.fn(),
          },
        },
        { provide: ProfileInfoService, useValue: { profile: account } },
        {
          provide: WebsocketService,
          useValue: {
            on: (type: string) => (type === ChatEventType.NEW_MESSAGE ? events : channelEvents),
          },
        },
        {
          provide: ChatHttpAdapter,
          useValue: {
            getSoundSettings: () => initialSettings,
            setSoundSettings: (soundEnabled: boolean) => of({ soundEnabled }),
          },
        },
      ],
    });
    const sound = TestBed.inject(ChatSoundService);
    TestBed.tick();
    const message = (id: number, author: number, flags = {}) => ({
      chatId: "1_2",
      chatType: "direct",
      message: { id, author: { id: author } },
      notify: true,
      ...flags,
    });

    events.next(message(4, 2));
    expect(start).not.toHaveBeenCalled();
    listeners.get("pointerup")?.({ isTrusted: true } as Event);
    events.next(message(11, 2));
    expect(start).not.toHaveBeenCalled();
    initialSettings.next({ soundEnabled: true });
    events.next(message(5, 1));
    events.next(message(6, 2, { notify: false }));
    events.next(message(6, 2, { notify: undefined }));
    events.next(message(7, 2, { isReplay: true }));
    events.next(message(8, 2));
    events.next(message(8, 2));
    channelEvents.next({ channelId: 3, messageId: 8, notify: true });
    channelEvents.next({ channelId: 3, messageId: 8, notify: true });
    channelEvents.next({ channelId: 3, messageId: 9, notify: false });
    expect(start).toHaveBeenCalledTimes(2);

    sound.saveEnabled(false).subscribe();
    initialSettings.next({ soundEnabled: true });
    events.next(message(10, 2));
    expect(start).toHaveBeenCalledTimes(2);

    account.set({ id: 3 });
    TestBed.tick();
    initialSettings.error(new Error("API недоступен"));
    events.next(message(12, 2));
    expect(start).toHaveBeenCalledTimes(2);
  });
});
