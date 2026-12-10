// ==========================================
// AUDIO SYSTEM — Background music plus synthesized SFX fallbacks.
// The supplied project bundle contains only ingame.mp3; do not request missing files.
// ==========================================

import { AssetLoader } from '../core/AssetLoader.js';

const MUSIC_PATH = 'sounds/ingame.mp3';

export class AudioSystem {
    constructor(eventBus) {
        this._eventBus = eventBus;
        this._loader = new AssetLoader();
        this._music = null;
        this._musicPlaying = false;
        this._audioContext = null;
    }

    async init() {
        // SFX are synthesized below, so there are no missing external sound files to preload.
        return Promise.resolve();
    }

    _getAudioContext() {
        if (this._audioContext) return this._audioContext;
        const AudioContextClass = globalThis.AudioContext || globalThis.webkitAudioContext;
        if (!AudioContextClass) return null;
        this._audioContext = new AudioContextClass();
        return this._audioContext;
    }

    _playTone({ start = 180, end = 80, duration = 0.12, type = 'sine', volume = 0.08 } = {}) {
        const context = this._getAudioContext();
        if (!context) return;
        if (context.state === 'suspended') context.resume().catch(() => {});
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        const now = context.currentTime;
        oscillator.type = type;
        oscillator.frequency.setValueAtTime(Math.max(1, start), now);
        oscillator.frequency.exponentialRampToValueAtTime(Math.max(1, end), now + duration);
        gain.gain.setValueAtTime(volume, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
        oscillator.connect(gain);
        gain.connect(context.destination);
        oscillator.start(now);
        oscillator.stop(now + duration);
    }

    playSFX(name) {
        const presets = {
            pew: { start: 520, end: 150, duration: 0.09, type: 'square', volume: 0.045 },
            thud: { start: 105, end: 28, duration: 0.24, type: 'triangle', volume: 0.11 },
            ding: { start: 880, end: 520, duration: 0.18, type: 'sine', volume: 0.07 },
            turn: { start: 390, end: 620, duration: 0.12, type: 'sine', volume: 0.05 },
            win: { start: 520, end: 1040, duration: 0.38, type: 'triangle', volume: 0.08 },
        };
        this._playTone(presets[name] || presets.thud);
    }

    startMusic() {
        if (this._musicPlaying) return;
        if (typeof Audio === 'undefined') return;
        if (!this._music) {
            this._music = new Audio(MUSIC_PATH);
            this._music.preload = 'auto';
            this._music.loop = true;
            this._music.volume = 0.5;
        }
        this._music.play().then(() => { this._musicPlaying = true; }).catch(() => {
            this._musicPlaying = false;
        });
    }

    stopMusic() {
        if (this._music) {
            this._music.pause();
            this._music.currentTime = 0;
        }
        this._musicPlaying = false;
    }

    playWeaponSound(weapon, key) {
        // Weapon audio assets are not included in the uploaded package. Give every
        // weapon a reliable procedural sound instead of requesting missing URLs.
        const soundMap = { fire: 'pew', explosion: 'thud', bounce: 'ding', special: 'win' };
        this.playSFX(soundMap[key] || 'thud');
    }

    dispose() {
        this.stopMusic();
        this._audioContext?.close().catch(() => {});
        this._audioContext = null;
    }
}
