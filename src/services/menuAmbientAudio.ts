export const OFFICIAL_MENU_TRACK_URL = '/assets/branding/audio/menu-beatflow.mp3';

export interface MenuAmbientBands {
  subBass: number;
  bass: number;
  lowMid: number;
  mid: number;
  highMid: number;
  treble: number;
  energy: number;
  active: boolean;
}

class MenuAmbientAudioService {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private trackGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private freqData: Uint8Array<ArrayBuffer> | null = null;

  private officialBuffer: AudioBuffer | null = null;
  private fallbackObjectUrl: string | null = null;
  private fallbackAudioEl: HTMLAudioElement | null = null;
  private preloadPromise: Promise<void> | null = null;

  private enabled = true;
  private volume = 0.45;
  private activeInMenu = false;
  private appInBackground = false;
  private suppressedByPreview = false;
  private isPlaying = false;
  private sessionGen = 0;

  private bufferSource: AudioBufferSourceNode | null = null;
  private pausedOffsetSec = 0;
  private playStartContextTime = 0;
  private playStartedAtOffset = 0;
  private fadeTimer: number | null = null;
  private unlockListenerAttached = false;
  private unlockHandler: (() => void) | null = null;

  private ensureGraph(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;

      this.ctx = new AudioCtx({ latencyHint: 'playback' });

      this.trackGain = this.ctx.createGain();
      this.trackGain.gain.value = 1.0;

      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 256;
      this.analyser.smoothingTimeConstant = 0.85;
      this.freqData = new Uint8Array(new ArrayBuffer(this.analyser.frequencyBinCount));

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0;

      this.trackGain.connect(this.analyser);
      this.analyser.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);
    }
    return this.ctx;
  }

  /**
   * Downloads and prepares the exclusive official BEATFLOW HOP menu track once.
   * Reports real network + decode progress (0..1) for the loading screen.
   */
  public preloadOfficialTrack(onProgress?: (fraction: number) => void): Promise<void> {
    if (this.officialBuffer || this.fallbackObjectUrl) {
      onProgress?.(1);
      return Promise.resolve();
    }
    if (this.preloadPromise) {
      return this.preloadPromise.then(() => {
        onProgress?.(1);
      });
    }

    this.preloadPromise = (async () => {
      onProgress?.(0.05);
      const response = await fetch(OFFICIAL_MENU_TRACK_URL, { cache: 'force-cache' });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status} al cargar música oficial del menú`);
      }

      const contentLengthHeader = response.headers.get('content-length');
      const totalBytes = contentLengthHeader ? Number(contentLengthHeader) : 0;
      let arrayBuffer: ArrayBuffer;

      if (response.body && totalBytes > 0) {
        const reader = response.body.getReader();
        const chunks: Uint8Array[] = [];
        let received = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            chunks.push(value);
            received += value.byteLength;
            const downloadRatio = Math.min(1, received / totalBytes);
            onProgress?.(0.05 + downloadRatio * 0.78);
          }
        }
        const merged = new Uint8Array(received);
        let offset = 0;
        for (const chunk of chunks) {
          merged.set(chunk, offset);
          offset += chunk.byteLength;
        }
        arrayBuffer = merged.buffer;
      } else {
        arrayBuffer = await response.arrayBuffer();
        onProgress?.(0.83);
      }

      onProgress?.(0.88);

      const ctx = this.ensureGraph();
      if (ctx) {
        try {
          this.officialBuffer = await ctx.decodeAudioData(arrayBuffer.slice(0));
          onProgress?.(1);
          return;
        } catch {
          // Fallback to native HTMLAudioElement below if Web Audio decode fails on an exotic device
        }
      }

      const blob = new Blob([arrayBuffer], { type: 'audio/mpeg' });
      this.fallbackObjectUrl = URL.createObjectURL(blob);
      onProgress?.(1);
    })().catch((err) => {
      this.preloadPromise = null;
      throw err;
    });

    return this.preloadPromise;
  }

  private detachGestureUnlock(): void {
    if (!this.unlockListenerAttached || typeof window === 'undefined' || !this.unlockHandler) {
      this.unlockListenerAttached = false;
      this.unlockHandler = null;
      return;
    }
    window.removeEventListener('pointerdown', this.unlockHandler);
    window.removeEventListener('touchstart', this.unlockHandler);
    window.removeEventListener('keydown', this.unlockHandler);
    this.unlockListenerAttached = false;
    this.unlockHandler = null;
  }

  private attachGestureUnlock(): void {
    if (this.unlockListenerAttached || typeof window === 'undefined') return;
    if (this.appInBackground || this.suppressedByPreview || !this.activeInMenu || !this.enabled) return;
    this.unlockListenerAttached = true;

    const unlock = () => {
      this.detachGestureUnlock();

      if (!this.activeInMenu || !this.enabled || this.appInBackground || this.suppressedByPreview) return;
      const ctx = this.ensureGraph();
      if (ctx && ctx.state === 'suspended') {
        void ctx
          .resume()
          .then(() => {
            if (
              this.activeInMenu &&
              this.enabled &&
              !this.appInBackground &&
              !this.suppressedByPreview &&
              !this.isPlaying
            ) {
              void this.startPlaybackInternal(1.0);
            } else if (
              this.activeInMenu &&
              this.enabled &&
              !this.appInBackground &&
              !this.suppressedByPreview &&
              this.masterGain
            ) {
              this.masterGain.gain.setTargetAtTime(this.volume, ctx.currentTime, 0.35);
            }
          })
          .catch(() => {});
      } else if (!this.isPlaying) {
        void this.startPlaybackInternal(1.0);
      }
    };

    this.unlockHandler = unlock;
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('touchstart', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.captureOffsetIfPlaying();
      this.fadeOutAndStop(0.4);
    } else if (this.activeInMenu && !this.appInBackground && !this.suppressedByPreview) {
      this.enterMenu();
    }
  }

  public setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.fallbackAudioEl && this.isPlaying) {
      this.fallbackAudioEl.volume =
        this.enabled && this.activeInMenu && !this.appInBackground && !this.suppressedByPreview
          ? this.volume
          : 0;
    }
    if (
      this.ctx &&
      this.masterGain &&
      this.isPlaying &&
      this.enabled &&
      this.activeInMenu &&
      !this.appInBackground &&
      !this.suppressedByPreview
    ) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.08);
    }
  }

  public enterMenu(): void {
    this.activeInMenu = true;
    if (!this.enabled || this.appInBackground || this.suppressedByPreview) return;

    const ctx = this.ensureGraph();
    if (ctx && ctx.state === 'suspended') {
      this.attachGestureUnlock();
      void ctx
        .resume()
        .then(() => {
          if (
            this.activeInMenu &&
            this.enabled &&
            !this.appInBackground &&
            !this.suppressedByPreview &&
            !this.isPlaying
          ) {
            void this.startPlaybackInternal(1.2);
          }
        })
        .catch(() => {
          // Will unlock cleanly on first pointer/touch/key gesture
        });
      return;
    }

    if (!this.isPlaying) {
      void this.startPlaybackInternal(1.2);
    } else if (ctx && this.masterGain) {
      this.masterGain.gain.cancelScheduledValues(ctx.currentTime);
      this.masterGain.gain.setTargetAtTime(this.volume, ctx.currentTime, 0.35);
    }
  }

  /**
   * Immediately silences menu soundtrack when a library song preview starts
   * so both tracks never compete. Keeps position for smooth recovery on stop/end.
   */
  public pauseForPreview(): void {
    if (this.suppressedByPreview) return;
    this.suppressedByPreview = true;
    this.sessionGen++;
    this.detachGestureUnlock();
    this.captureOffsetIfPlaying();
    this.stopVoicesImmediately();
  }

  /**
   * Restores official menu soundtrack after a preview stops or ends,
   * only if menu shell is active, music is enabled, and app is in foreground.
   */
  public resumeFromPreview(): void {
    if (!this.suppressedByPreview) return;
    this.suppressedByPreview = false;
    if (!this.activeInMenu || !this.enabled || this.appInBackground) return;
    this.enterMenu();
  }

  /**
   * Immediately fades out & stops menu audio when launching gameplay, creator, or community.
   * Ensures zero overlap between menu music and gameplay music.
   */
  public exitToGameplay(fadeSec = 0.45): void {
    this.captureOffsetIfPlaying();
    this.activeInMenu = false;
    this.suppressedByPreview = false;
    this.detachGestureUnlock();
    this.fadeOutAndStop(fadeSec);
  }

  public handleAppBackground(): void {
    if (this.appInBackground) return;
    this.appInBackground = true;
    this.sessionGen++;
    this.detachGestureUnlock();
    this.captureOffsetIfPlaying();
    this.stopVoicesImmediately();
    if (this.ctx && this.ctx.state === 'running') {
      void this.ctx.suspend().catch(() => {});
    }
  }

  public handleAppForeground(): void {
    if (!this.appInBackground) return;
    this.appInBackground = false;
    if (!this.activeInMenu || !this.enabled || this.suppressedByPreview) return;

    const ctx = this.ensureGraph();
    if (ctx && ctx.state === 'suspended') {
      void ctx
        .resume()
        .then(() => {
          if (
            this.activeInMenu &&
            this.enabled &&
            !this.appInBackground &&
            !this.suppressedByPreview &&
            !this.isPlaying
          ) {
            void this.startPlaybackInternal(0.6);
          }
        })
        .catch(() => {
          this.attachGestureUnlock();
        });
    } else if (!this.isPlaying) {
      void this.startPlaybackInternal(0.6);
    }
  }

  private captureOffsetIfPlaying(): void {
    if (this.fallbackAudioEl && !this.fallbackAudioEl.paused && this.fallbackAudioEl.duration > 0) {
      this.pausedOffsetSec = this.fallbackAudioEl.currentTime % this.fallbackAudioEl.duration;
      return;
    }
    if (!this.ctx || !this.bufferSource || !this.officialBuffer || !this.isPlaying) return;
    const elapsed = Math.max(0, this.ctx.currentTime - this.playStartContextTime);
    const dur = Math.max(0.1, this.officialBuffer.duration);
    this.pausedOffsetSec = (this.playStartedAtOffset + elapsed) % dur;
  }

  private async startPlaybackInternal(fadeInSec: number): Promise<void> {
    if (!this.activeInMenu || !this.enabled || this.appInBackground || this.suppressedByPreview) return;
    const gen = ++this.sessionGen;

    if (!this.officialBuffer && !this.fallbackObjectUrl) {
      try {
        await this.preloadOfficialTrack();
      } catch {
        return;
      }
    }

    if (
      gen !== this.sessionGen ||
      !this.activeInMenu ||
      !this.enabled ||
      this.appInBackground ||
      this.suppressedByPreview
    ) {
      return;
    }

    const ctx = this.ensureGraph();
    if (ctx && this.officialBuffer && this.masterGain && this.trackGain) {
      if (ctx.state === 'suspended') {
        this.attachGestureUnlock();
        return;
      }

      this.stopVoicesImmediately();
      this.isPlaying = true;

      const dur = Math.max(0.1, this.officialBuffer.duration);
      const startOff = Math.max(0, Math.min(this.pausedOffsetSec, dur - 0.08));
      const now = ctx.currentTime;

      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setValueAtTime(0.0001, now);
      this.masterGain.gain.linearRampToValueAtTime(this.volume, now + fadeInSec);

      const src = ctx.createBufferSource();
      src.buffer = this.officialBuffer;
      src.loop = true;
      src.connect(this.trackGain);

      this.playStartedAtOffset = startOff;
      this.playStartContextTime = now;
      src.start(now, startOff);
      this.bufferSource = src;
      return;
    }

    // Native HTMLAudioElement fallback if Web Audio decode failed
    const audioUrl = this.fallbackObjectUrl ?? OFFICIAL_MENU_TRACK_URL;
    this.stopVoicesImmediately();
    const audio = new Audio(audioUrl);
    audio.loop = true;
    audio.preload = 'auto';
    audio.volume = this.volume;
    if (this.pausedOffsetSec > 0 && Number.isFinite(this.pausedOffsetSec)) {
      try {
        audio.currentTime = this.pausedOffsetSec;
      } catch {
        // Ignore if metadata not yet loaded
      }
    }
    this.fallbackAudioEl = audio;
    this.isPlaying = true;
    void audio.play().catch(() => {
      if (gen === this.sessionGen) {
        this.isPlaying = false;
        this.attachGestureUnlock();
      }
    });
  }

  private fadeOutAndStop(fadeSec: number): void {
    this.sessionGen++;
    if (this.fadeTimer !== null) {
      window.clearTimeout(this.fadeTimer);
      this.fadeTimer = null;
    }

    if (this.fallbackAudioEl) {
      this.stopVoicesImmediately();
      return;
    }

    if (!this.ctx || !this.masterGain || !this.isPlaying) {
      this.isPlaying = false;
      return;
    }

    const gen = this.sessionGen;
    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setValueAtTime(Math.max(0.0001, this.masterGain.gain.value), now);
    this.masterGain.gain.linearRampToValueAtTime(0.0001, now + fadeSec);

    this.fadeTimer = window.setTimeout(() => {
      this.fadeTimer = null;
      if (gen === this.sessionGen) {
        this.stopVoicesImmediately();
      }
    }, Math.round(fadeSec * 1000) + 50);
  }

  private stopVoicesImmediately(): void {
    this.isPlaying = false;
    if (this.fadeTimer !== null) {
      window.clearTimeout(this.fadeTimer);
      this.fadeTimer = null;
    }
    if (this.bufferSource) {
      try {
        this.bufferSource.onended = null;
        this.bufferSource.stop();
        this.bufferSource.disconnect();
      } catch {
        // Already stopped
      }
      this.bufferSource = null;
    }
    if (this.fallbackAudioEl) {
      try {
        this.fallbackAudioEl.pause();
        this.fallbackAudioEl.src = '';
      } catch {
        // Ignore cleanup errors
      }
      this.fallbackAudioEl = null;
    }
  }

  public dispose(): void {
    this.activeInMenu = false;
    this.stopVoicesImmediately();
    if (this.fallbackObjectUrl) {
      URL.revokeObjectURL(this.fallbackObjectUrl);
      this.fallbackObjectUrl = null;
    }
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.masterGain = null;
    this.trackGain = null;
    this.analyser = null;
  }

  public getAmbientBands(elapsedSec = performance.now() * 0.001): MenuAmbientBands {
    if (this.analyser && this.freqData && this.isPlaying && this.ctx?.state === 'running') {
      this.analyser.getByteFrequencyData(this.freqData);
      const len = this.freqData.length;
      const avg = (a: number, b: number) => {
        const s = Math.max(0, Math.min(len - 1, a));
        const e = Math.max(s + 1, Math.min(len, b));
        let sum = 0;
        for (let i = s; i < e; i++) sum += this.freqData![i];
        return Math.min(1, sum / ((e - s) * 255));
      };
      const subBass = avg(0, 2);
      const bass = avg(2, 5);
      const lowMid = avg(5, 11);
      const mid = avg(11, 26);
      const highMid = avg(26, 56);
      const treble = avg(56, 110);
      const energy = Math.min(
        1,
        subBass * 0.2 + bass * 0.25 + lowMid * 0.2 + mid * 0.2 + (highMid + treble) * 0.075,
      );
      if (energy > 0.02) {
        return { subBass, bass, lowMid, mid, highMid, treble, energy, active: true };
      }
    }

    const breath = 0.5 + 0.5 * Math.sin(elapsedSec * 0.85);
    const shimmer = 0.5 + 0.5 * Math.sin(elapsedSec * 1.45 + 1.2);
    return {
      subBass: 0.12 + breath * 0.12,
      bass: 0.14 + breath * 0.14,
      lowMid: 0.12 + shimmer * 0.1,
      mid: 0.1 + shimmer * 0.12,
      highMid: 0.08 + shimmer * 0.1,
      treble: 0.06 + shimmer * 0.1,
      energy: 0.14 + breath * 0.12,
      active: false,
    };
  }
}

export const menuAmbientAudio = new MenuAmbientAudioService();
