// ==========================================
// ASSET LOADER — Promise-based asset loading
// ==========================================

export class AssetLoader {
    constructor() {
        this._cache = new Map();
        this._promises = new Map();
    }

    loadAudio(src) {
        if (this._cache.has(src)) return Promise.resolve(this._cache.get(src));
        if (this._promises.has(src)) return this._promises.get(src);

        const promise = new Promise((resolve, reject) => {
            const audio = new Audio(src);
            audio.preload = 'auto';
            audio.addEventListener('canplaythrough', () => {
                this._cache.set(src, audio);
                this._promises.delete(src);
                resolve(audio);
            }, { once: true });
            audio.addEventListener('error', (e) => {
                this._promises.delete(src);
                reject(e);
            }, { once: true });
            audio.load();
        });

        this._promises.set(src, promise);
        return promise;
    }

    getAudio(src) {
        return this._cache.get(src);
    }

    isLoaded(src) {
        return this._cache.has(src);
    }

    preloadAll(urls, timeoutMs = 3000) {
        // Never block game start on audio: a missing/slow file just resolves to null.
        const withTimeout = (p) => Promise.race([
            p,
            new Promise(resolve => setTimeout(() => resolve(null), timeoutMs)),
        ]);
        return Promise.all(urls.map(url => withTimeout(this.loadAudio(url)).catch(err => {
            console.warn(`Failed to load audio: ${url}`, err);
            return null;
        })));
    }
}
