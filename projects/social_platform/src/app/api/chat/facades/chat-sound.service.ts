/** @format */

import { DOCUMENT } from "@angular/common";
import { DestroyRef, inject, Injectable, signal } from "@angular/core";
import { takeUntilDestroyed, toObservable } from "@angular/core/rxjs-interop";
import { ProfileInfoService } from "@api/profile/facades/profile-info.service";
import { WebsocketService } from "@core/lib/services/websockets/websocket.service";
import { ChatEventType, OnChatMessageDto } from "@domain/chat/chat.model";
import { ChatHttpAdapter } from "@infrastructure/adapters/chat/chat-http.adapter";
import { catchError, distinctUntilChanged, EMPTY, map, switchMap, tap } from "rxjs";

interface ChannelMessageEvent {
  channelId: number;
  messageId?: number;
  notify?: boolean;
}

@Injectable({ providedIn: "root" })
export class ChatSoundService {
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);
  private readonly profileInfo = inject(ProfileInfoService);
  private readonly socket = inject(WebsocketService);
  private readonly api = inject(ChatHttpAdapter);
  private readonly enabled = signal<boolean | null>(null);
  private readonly seen = new Set<string>();
  private revision = 0;
  private audio?: AudioContext;

  constructor() {
    toObservable(this.profileInfo.profile)
      .pipe(
        map(profile => profile?.id),
        distinctUntilChanged(),
        switchMap(id => {
          this.seen.clear();
          this.enabled.set(null);
          return id ? this.loadEnabled().pipe(catchError(() => EMPTY)) : EMPTY;
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe();

    this.socket
      .on<OnChatMessageDto>(ChatEventType.NEW_MESSAGE)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(event => {
        const me = this.profileInfo.profile()?.id;
        const author = event.message?.author?.id;
        if (me && author && me !== author && event.notify === true && !event.isReplay) {
          this.playOnce(`${event.chatType}:${event.chatId}:${event.message.id}`);
        }
      });
    this.socket
      .on<ChannelMessageEvent>("program_channel_changed")
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(event => {
        if (this.profileInfo.profile()?.id && event.notify === true && event.messageId != null) {
          this.playOnce(`channel:${event.channelId}:${event.messageId}`);
        }
      });

    this.document.addEventListener("pointerup", this.activate);
    this.document.addEventListener("keydown", this.activate);
    this.destroyRef.onDestroy(() => {
      this.document.removeEventListener("pointerup", this.activate);
      this.document.removeEventListener("keydown", this.activate);
      void this.audio?.close().catch(() => undefined);
    });
  }

  loadEnabled() {
    const revision = this.revision;
    const userId = this.profileInfo.profile()?.id;
    return this.api.getSoundSettings().pipe(
      tap(settings => {
        if (this.revision === revision && this.profileInfo.profile()?.id === userId)
          this.enabled.set(settings.soundEnabled);
      }),
    );
  }

  saveEnabled(enabled: boolean) {
    const userId = this.profileInfo.profile()?.id;
    return this.api.setSoundSettings(enabled).pipe(
      tap(settings => {
        if (this.profileInfo.profile()?.id !== userId) return;
        this.revision++;
        this.enabled.set(settings.soundEnabled);
      }),
    );
  }

  private readonly activate = (event: Event): void => {
    if (!event.isTrusted || this.audio?.state === "running" || typeof AudioContext === "undefined")
      return;
    try {
      this.audio ??= new AudioContext();
      void this.audio.resume().catch(() => undefined);
    } catch {
      // The browser may prevent audio until a supported interaction.
    }
  };

  private playOnce(key: string): void {
    if (this.seen.has(key)) return;
    this.seen.add(key);
    if (this.seen.size > 256) {
      const oldest = this.seen.values().next().value;
      if (oldest !== undefined) this.seen.delete(oldest);
    }
    const audio = this.audio;
    if (!this.enabled() || audio?.state !== "running") return;

    try {
      const at = audio.currentTime;
      const note = audio.createOscillator();
      const volume = audio.createGain();
      note.type = "sine";
      note.frequency.setValueAtTime(660, at);
      note.frequency.setValueAtTime(880, at + 0.07);
      volume.gain.setValueAtTime(0.001, at);
      volume.gain.exponentialRampToValueAtTime(0.1, at + 0.03);
      volume.gain.exponentialRampToValueAtTime(0.001, at + 0.19);
      note.connect(volume).connect(audio.destination);
      note.onended = () => {
        note.disconnect();
        volume.disconnect();
      };
      note.start(at);
      note.stop(at + 0.2);
    } catch {
      // Audio devices or browser policy can suspend the context during playback.
    }
  }
}
