/**
 * Web Audio API 復古像素風音效與背景音樂合成引擎
 * 支援戶外、室內、戰鬥三種 BGM 切換，以及移動、互動、開門、拾取、戰鬥與 UI 音效
 */

import { storageService } from "./storageService.js";

class AudioService {
  constructor() {
    this.ctx = null;
    this.bgmGain = null;
    this.sfxGain = null;
    this.currentTheme = null;
    this.bgmTimer = null;
    this.stepIndex = 0;
    this.settings = storageService.getUiSettings();
  }

  _ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.bgmGain = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();
      this.bgmGain.connect(this.ctx.destination);
      this.sfxGain.connect(this.ctx.destination);
      this.applySettings();
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  unlock() {
    this._ensureContext();
  }

  applySettings() {
    this.settings = storageService.getUiSettings();
    if (!this.ctx) return;
    const muted = Boolean(this.settings.muted);
    this.bgmGain.gain.setTargetAtTime(muted ? 0 : (this.settings.bgmVolume ?? 0.35) * 0.25, this.ctx.currentTime, 0.05);
    this.sfxGain.gain.setTargetAtTime(muted ? 0 : (this.settings.sfxVolume ?? 0.55) * 0.4, this.ctx.currentTime, 0.05);
  }

  _tone(freq, duration, type = "square", targetGain = "sfx", startOffset = 0, vol = 0.5) {
    const ctx = this._ensureContext();
    if (!ctx || this.settings.muted) return;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    const now = ctx.currentTime + startOffset;
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    env.gain.setValueAtTime(0.001, now);
    env.gain.exponentialRampToValueAtTime(Math.max(0.01, vol), now + 0.01);
    env.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(env);
    env.connect(targetGain === "bgm" ? this.bgmGain : this.sfxGain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playSfx(kind) {
    if (this.settings.muted) return;
    switch (kind) {
      case "click":
        this._tone(660, 0.05, "square", "sfx", 0, 0.35);
        break;
      case "step":
        this._tone(160 + Math.random() * 35, 0.04, "triangle", "sfx", 0, 0.16);
        break;
      case "interact":
        this._tone(523.25, 0.06, "triangle", "sfx", 0, 0.4);
        this._tone(659.25, 0.09, "triangle", "sfx", 0.05, 0.4);
        break;
      case "pickup":
        this._tone(587.33, 0.07, "square", "sfx", 0, 0.35);
        this._tone(880, 0.14, "square", "sfx", 0.07, 0.4);
        break;
      case "door":
        this._tone(240, 0.08, "sawtooth", "sfx", 0, 0.3);
        this._tone(360, 0.11, "triangle", "sfx", 0.07, 0.35);
        break;
      case "attack":
        this._tone(320, 0.06, "sawtooth", "sfx", 0, 0.5);
        this._tone(150, 0.1, "sawtooth", "sfx", 0.05, 0.45);
        break;
      case "hit":
        this._tone(130, 0.12, "square", "sfx", 0, 0.55);
        this._tone(95, 0.14, "sawtooth", "sfx", 0.04, 0.45);
        break;
      case "heal":
        this._tone(523.25, 0.08, "sine", "sfx", 0, 0.4);
        this._tone(659.25, 0.08, "sine", "sfx", 0.08, 0.4);
        this._tone(783.99, 0.16, "sine", "sfx", 0.16, 0.45);
        break;
      case "wanted":
        this._tone(740, 0.14, "sawtooth", "sfx", 0, 0.45);
        this._tone(554, 0.14, "sawtooth", "sfx", 0.15, 0.45);
        break;
      case "achievement":
        [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
          this._tone(f, 0.14, "square", "sfx", idx * 0.08, 0.4);
        });
        break;
      case "error":
        this._tone(220, 0.12, "sawtooth", "sfx", 0, 0.4);
        this._tone(165, 0.18, "sawtooth", "sfx", 0.1, 0.4);
        break;
      case "death":
        [392, 349.23, 311.13, 261.63].forEach((f, idx) => {
          this._tone(f, 0.22, "sawtooth", "sfx", idx * 0.16, 0.45);
        });
        break;
      default:
        break;
    }
  }

  setBgmTheme(theme) {
    if (this.currentTheme === theme) return;
    this.currentTheme = theme;
    if (this.bgmTimer) {
      clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
    if (!theme || theme === "none") return;

    const patterns = {
      outdoor: {
        tempoMs: 360,
        wave: "triangle",
        notes: [261.63, 329.63, 392.0, 329.63, 293.66, 349.23, 440.0, 392.0, 261.63, 329.63, 392.0, 523.25, 440.0, 392.0, 329.63, 293.66],
      },
      indoor: {
        tempoMs: 460,
        wave: "sine",
        notes: [220.0, 261.63, 329.63, 261.63, 246.94, 293.66, 349.23, 293.66, 220.0, 261.63, 392.0, 329.63],
      },
      combat: {
        tempoMs: 210,
        wave: "square",
        notes: [146.83, 146.83, 220.0, 196.0, 174.61, 164.81, 146.83, 261.63, 220.0, 196.0, 174.61, 164.81],
      },
    };

    const pat = patterns[theme] || patterns.outdoor;
    this.stepIndex = 0;
    this.bgmTimer = setInterval(() => {
      if (!this.ctx || this.ctx.state !== "running" || this.settings.muted) return;
      const freq = pat.notes[this.stepIndex % pat.notes.length];
      this.stepIndex++;
      this._tone(freq, pat.tempoMs / 1200, pat.wave, "bgm", 0, 0.35);
    }, pat.tempoMs);
  }
}

export const audioService = new AudioService();
