/**
 * Web Audio API Sound Engine for ETHIOLOTTORY BINGO.
 * Synthesizes distinct audio cues for 'Number Called', 'Bingo Match', and 'Round Win'
 * without requiring external audio asset downloads.
 */

export type SoundCue = "number-called" | "bingo-match" | "round-win" | "round-lost";

class BingoSoundEngine {
  private ctx: AudioContext | null = null;
  private enabled = true;
  private lastMatchPlayedAt = 0;

  constructor() {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("hb_sound_enabled");
      this.enabled = saved === null ? true : saved === "true";

      const unlock = () => {
        this.unlockAudio();
      };
      window.addEventListener("pointerdown", unlock, { passive: true });
      window.addEventListener("keydown", unlock, { passive: true });
    }
  }

  private getContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public unlockAudio(): void {
    const ctx = this.getContext();
    if (ctx && ctx.state === "suspended") {
      void ctx.resume().catch(() => {});
    }
  }

  public setEnabled(value: boolean): void {
    this.enabled = value;
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  private scheduleTone(
    ctx: AudioContext,
    freq: number,
    startOffset: number,
    duration: number,
    type: OscillatorType,
    peakGain: number,
  ): void {
    const startTime = ctx.currentTime + startOffset;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.exponentialRampToValueAtTime(peakGain, startTime + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }

  /**
   * 'Number Called': Crisp two-note bingo ball drop chime.
   */
  public playNumberCalled(): void {
    if (!this.enabled) return;
    const ctx = this.getContext();
    if (!ctx) return;

    this.scheduleTone(ctx, 587.33, 0, 0.08, "triangle", 0.14); // D5
    this.scheduleTone(ctx, 880.0, 0.055, 0.14, "sine", 0.12); // A5
  }

  /**
   * 'Bingo Match': Bright ascending harmonic chime when a card matches a winning Bingo pattern.
   */
  public playBingoMatch(): void {
    if (!this.enabled) return;
    const ctx = this.getContext();
    if (!ctx) return;

    this.lastMatchPlayedAt = Date.now();
    // Rising C-major sparkle
    this.scheduleTone(ctx, 523.25, 0, 0.16, "triangle", 0.16); // C5
    this.scheduleTone(ctx, 659.25, 0.06, 0.18, "triangle", 0.16); // E5
    this.scheduleTone(ctx, 783.99, 0.12, 0.22, "sine", 0.18); // G5
    this.scheduleTone(ctx, 1046.5, 0.18, 0.34, "sine", 0.2); // C6
  }

  /**
   * 'Round Win': Triumphant celebratory fanfare when the player wins the round.
   * Delays slightly if 'Bingo Match' just fired to avoid overlapping notes.
   */
  public playRoundWin(): void {
    if (!this.enabled) return;
    const ctx = this.getContext();
    if (!ctx) return;

    const elapsedSinceMatch = Date.now() - this.lastMatchPlayedAt;
    const baseDelay = elapsedSinceMatch < 320 ? (320 - elapsedSinceMatch) / 1000 : 0;

    // Fanfare cadence: G4 -> C5 -> E5 -> G5 -> C6 chord
    this.scheduleTone(ctx, 392.0, baseDelay + 0.0, 0.11, "triangle", 0.16); // G4
    this.scheduleTone(ctx, 523.25, baseDelay + 0.1, 0.12, "triangle", 0.18); // C5
    this.scheduleTone(ctx, 659.25, baseDelay + 0.2, 0.12, "triangle", 0.18); // E5
    this.scheduleTone(ctx, 783.99, baseDelay + 0.3, 0.16, "triangle", 0.2); // G5
    this.scheduleTone(ctx, 1046.5, baseDelay + 0.42, 0.55, "sine", 0.22); // C6
    this.scheduleTone(ctx, 523.25, baseDelay + 0.42, 0.55, "sine", 0.12); // C5 harmony
    this.scheduleTone(ctx, 783.99, baseDelay + 0.42, 0.55, "sine", 0.12); // G5 harmony
  }

  /**
   * Gentle descending two-tone cue when another player wins or round ends in a draw.
   */
  public playRoundLost(): void {
    if (!this.enabled) return;
    const ctx = this.getContext();
    if (!ctx) return;

    this.scheduleTone(ctx, 392.0, 0, 0.16, "sine", 0.1); // G4
    this.scheduleTone(ctx, 293.66, 0.14, 0.28, "sine", 0.1); // D4
  }

  public play(cue: SoundCue): void {
    switch (cue) {
      case "number-called":
        this.playNumberCalled();
        break;
      case "bingo-match":
        this.playBingoMatch();
        break;
      case "round-win":
        this.playRoundWin();
        break;
      case "round-lost":
        this.playRoundLost();
        break;
    }
  }
}

export const soundEngine = new BingoSoundEngine();
