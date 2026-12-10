// ==========================================
// AUDIO SYSTEM — Sound effects + music, preloaded, event-driven
// ==========================================

import { AssetLoader } from '../core/AssetLoader.js';

const SFX_PATHS = {
    pew: 'sounds/pew.mp3',
    thud: 'sounds/thud.mp3',
    ding: 'sounds/ding.mp3',
    turn: 'sounds/turn.mp3',
    win: 'sounds/win.mp3',
};

const MUSIC_PATH = 'sounds/ingame.mp3';

export class AudioSystem {
    constructor(eventBus) {
        this._eventBus = eventBus;
        this._loader = new AssetLoader();
        this._sfxBuffers = {};
        this._music = null;
        this._musicPlaying = false;
        this._weaponSoundCache = {};
        this._missingWeaponSounds = new Set();
    }

    async init() {
        await this._loader.preloadAll(Object.values(SFX_PATHS));
        for (const [name, path] of Object.entries(SFX_PATHS)) {
            const audio = this._loader.getAudio(path);
            if (audio) this._sfxBuffers[name] = audio;
        }
    }

    playSFX(name) {
        const original = this._sfxBuffers[name];
        if (!original) {
            console.warn(`SFX "${name}" not found.`);
            return;
        }
        const audio = original.cloneNode();
        audio.volume = 0.7;
        audio.play().catch(e => console.warn(`SFX "${name}" play failed:`, e));
    }

    startMusic() {
        if (this._musicPlaying) return;
        if (!this._music) {
            this._music = new Audio(MUSIC_PATH);
            this._music.preload = 'auto';
            this._music.loop = true;
            this._music.volume = 0.5;
        }
        this._music.play().catch(e => console.warn('Music play failed:', e));
        this._musicPlaying = true;
    }

    stopMusic() {
        if (this._music) {
            this._music.pause();
            this._music.currentTime = 0;
        }
        this._musicPlaying = false;
    }

    playWeaponSound(weapon, key) {
        const path = weapon?.sounds?.[key];
        if (!path || this._missingWeaponSounds.has(path)) {
            this._playFallback(key);
            return;
        }
        if (!this._weaponSoundCache[path]) {
            const audio = new Audio(path);
            audio.preload = 'auto';
            audio.addEventListener('error', () => this._missingWeaponSounds.add(path), { once: true });
            audio.load();
            this._weaponSoundCache[path] = audio;
        }
        const audio = this._weaponSoundCache[path].cloneNode();
        audio.volume = 0.7;
        audio.play().catch(() => {
            this._missingWeaponSounds.add(path);
            this._playFallback(key);
        });
    }

    _playFallback(key) {
        if (key === 'explosion') this.playSFX('thud');
        if (key === 'fire') this.playSFX('pew');
        if (key === 'bounce') this.playSFX('ding');
    }

    dispose() {
        this.stopMusic();
    }
}
