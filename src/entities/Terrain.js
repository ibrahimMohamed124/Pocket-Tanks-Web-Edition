// ==========================================
// TERRAIN ENTITY — Height map data + mutation logic
// No rendering, no globals. All mutations are explicit.
// ==========================================

import {
    GRASS_DEPTH,
    TERRAIN_SMOOTHING_PASSES,
    TERRAIN_SLOPE_PASSES,
    MAX_TERRAIN_STEP,
    TERRAIN_RELAX_MARGIN,
    TERRAIN_MELT_ACCEL,
    TERRAIN_MELT_PULL,
    TERRAIN_MELT_MAX_SPEED,
    TERRAIN_MELT_EPSILON,
} from '../utils/constants.js';

export class Terrain {
    constructor(eventBus) {
        this._eventBus = eventBus;
        this.heightMap = [];
        this.target = [];
        this.velocity = [];
        // Y of the live grass line per column. Equal to heightMap on bare ground; sits BELOW
        // heightMap where loose dirt (dirtball etc.) has been piled on top, so the renderer
        // can draw that pile as plain dirt instead of grass-topped terrain.
        this.grassLine = [];
        this.meltActive = false;
        this.meltStart = 0;
        this.meltEnd = -1;
        this.width = 0;
        this.height = 0;
    }

    clampY(y) {
        return Math.max(this.height * 0.15, Math.min(this.height - GRASS_DEPTH - 2, y));
    }

    generate(viewWidth, viewHeight) {
        this.width = viewWidth;
        this.height = viewHeight;
        this.heightMap = new Array(viewWidth);
        const base = viewHeight * 0.6;
        const o1 = Math.random() * 1000, o2 = Math.random() * 1000, o3 = Math.random() * 1000;
        for (let x = 0; x < viewWidth; x++) {
            let y = Math.sin((x + o1) / 300) * 150 + Math.sin((x + o2) / 100) * 50 + Math.sin((x + o3) / 20) * 5;
            this.heightMap[x] = this.clampY(base + y);
        }
        this.target = this.heightMap.slice();
        this.grassLine = this.heightMap.slice();
        this.velocity = new Array(viewWidth).fill(0);
        this.meltActive = false;
        this.meltStart = 0;
        this.meltEnd = -1;
        this._eventBus.emit('terrain:generated', { width: viewWidth, height: viewHeight });
    }

    // Resample the height map when the viewport changes so it always matches the canvas.
    resize(newWidth, newHeight) {
        if (!this.heightMap.length || (newWidth === this.width && newHeight === this.height)) return;
        const scaleY = this.height ? newHeight / this.height : 1;
        const resample = (arr) => {
            const out = new Array(newWidth);
            const n = arr.length;
            for (let x = 0; x < newWidth; x++) {
                const s = n > 1 ? (x / Math.max(1, newWidth - 1)) * (n - 1) : 0;
                const i0 = Math.floor(s);
                const i1 = Math.min(n - 1, i0 + 1);
                const f = s - i0;
                out[x] = (arr[i0] * (1 - f) + arr[i1] * f) * scaleY;
            }
            return out;
        };
        const oldWidth = this.width;
        this.width = newWidth;
        this.height = newHeight;
        this.heightMap = resample(this.heightMap).map(y => this.clampY(y));
        this.target = resample(this.target.length ? this.target : this.heightMap).map(y => this.clampY(y));
        const oldGrass = this.grassLine.length ? this.grassLine : null;
        this.grassLine = oldGrass
            ? resample(oldGrass).map((y, x) => Math.max(this.heightMap[x], this.clampY(y)))
            : this.heightMap.slice();
        this.velocity = new Array(newWidth).fill(0);
        this.meltActive = false;
        this.meltEnd = -1;
        return newWidth / (oldWidth || newWidth);
    }

    getHeightAt(x) {
        const tx = Math.round(x);
        if (tx < 0) return this.heightMap[0] ?? this.height;
        if (tx >= this.width) return this.heightMap[this.width - 1] ?? this.height;
        return this.heightMap[tx];
    }

    // --- Build (dirt mound) — opposite of destroy, pushes terrain UP ---
    build(cx, cy, radius) {
        if (!this.target.length) this.target = this.heightMap.slice();
        if (!this.velocity.length || this.velocity.length !== this.width) this.velocity = new Array(this.width).fill(0);

        const startX = Math.max(0, Math.floor(cx - radius));
        const endX = Math.min(this.width - 1, Math.ceil(cx + radius));
        for (let x = startX; x <= endX; x++) {
            const dx = x - cx;
            const h = Math.sqrt(Math.max(0, radius * radius - dx * dx));
            const upperY = this.clampY(cy - h);
            if (this.target[x] > upperY) this.target[x] = upperY;
        }
        this._stabilizeRange(startX, endX, this.target);
        this._queueMeltRange(startX - TERRAIN_RELAX_MARGIN, endX + TERRAIN_RELAX_MARGIN);
        this._eventBus.emit('terrain:built', { cx, cy, radius });
    }

    destroy(cx, cy, radius) {
        if (!this.target.length) this.target = this.heightMap.slice();
        if (!this.velocity.length || this.velocity.length !== this.width) this.velocity = new Array(this.width).fill(0);

        const startX = Math.max(0, Math.floor(cx - radius));
        const endX = Math.min(this.width - 1, Math.ceil(cx + radius));
        for (let x = startX; x <= endX; x++) {
            const dx = x - cx;
            const h = Math.sqrt(Math.max(0, radius * radius - dx * dx));
            const lowerY = this.clampY(cy + h);
            if (this.target[x] < lowerY) this.target[x] = lowerY;
        }
        this._stabilizeRange(startX, endX, this.target);
        this._queueMeltRange(startX - TERRAIN_RELAX_MARGIN, endX + TERRAIN_RELAX_MARGIN);
        this._eventBus.emit('terrain:destroyed', { cx, cy, radius });
    }

    // Moves the surface toward `target` (down for craters, up for mounds).
    // Returns true if any column changed this frame so the caller can redraw the cache.
    // NOTE: no extra smoothing happens here. `target` is already stabilised when it is
    // written (see _stabilizeRange); re-smoothing the live heightMap every frame fought
    // the melt and kept it from ever converging.
    updateMelt(deltaMs) {
        if (!this.meltActive || !this.heightMap.length || !this.target.length) return false;

        const frameScale = Math.min(2.5, Math.max(0.2, deltaMs / 16.67));
        const from = Math.max(0, this.meltStart - 2);
        const to = Math.min(this.width - 1, this.meltEnd + 2);
        let changed = false;
        let nextStart = this.width;
        let nextEnd = -1;

        for (let x = from; x <= to; x++) {
            const diff = this.target[x] - this.heightMap[x];   // >0: surface must drop, <0: must rise
            const dist = Math.abs(diff);

            if (dist <= TERRAIN_MELT_EPSILON) {
                if (this.heightMap[x] !== this.target[x]) { this.heightMap[x] = this.target[x]; changed = true; }
                this.velocity[x] = 0;
                this._syncGrass(x);
                continue;
            }

            const dir = diff > 0 ? 1 : -1;
            if (Math.sign(this.velocity[x]) !== dir) this.velocity[x] = 0;   // direction changed
            const speed = Math.min(TERRAIN_MELT_MAX_SPEED, Math.abs(this.velocity[x]) + (TERRAIN_MELT_ACCEL + dist * TERRAIN_MELT_PULL) * frameScale);
            this.velocity[x] = dir * speed;
            const step = Math.min(dist, speed * frameScale);
            this.heightMap[x] = this.clampY(this.heightMap[x] + dir * step);
            this._syncGrass(x);
            changed = true;

            if (Math.abs(this.target[x] - this.heightMap[x]) > TERRAIN_MELT_EPSILON) {
                if (x < nextStart) nextStart = x;
                if (x > nextEnd) nextEnd = x;
            } else {
                this.heightMap[x] = this.target[x];
                this.velocity[x] = 0;
                this._syncGrass(x);
            }
        }

        if (changed) this._eventBus.emit('terrain:changed', { from, to });

        if (nextEnd >= nextStart) {
            this.meltStart = nextStart;
            this.meltEnd = nextEnd;
        } else {
            this.meltActive = false;
        }
        return changed;
    }

    // --- Internal helpers ---
    // Grass can only ever sit on the surface or be buried under dirt; once the surface drops
    // below the old grass line (a crater), the grass line drops with it.
    _syncGrass(x) {
        if (this.grassLine.length !== this.heightMap.length) this.grassLine = this.heightMap.slice();
        if (this.heightMap[x] > this.grassLine[x]) this.grassLine[x] = this.heightMap[x];
    }

    _smoothRange(startX, endX, surface) {
        const from = Math.max(2, startX);
        const to = Math.min(this.width - 3, endX);
        if (from > to) return;
        for (let pass = 0; pass < TERRAIN_SMOOTHING_PASSES; pass++) {
            const snapshot = surface.slice(from - 2, to + 3);
            for (let x = from; x <= to; x++) {
                const idx = x - from + 2;
                const smoothed = (snapshot[idx - 2] + snapshot[idx - 1] * 2 + snapshot[idx] * 3 + snapshot[idx + 1] * 2 + snapshot[idx + 2]) / 9;
                surface[x] = this.clampY(smoothed);
            }
        }
    }

    _limitSlopeRange(startX, endX, surface) {
        const from = Math.max(1, startX);
        const to = Math.min(this.width - 2, endX);
        if (from > to) return;
        for (let pass = 0; pass < TERRAIN_SLOPE_PASSES; pass++) {
            for (let x = from + 1; x <= to; x++) {
                const maxY = surface[x - 1] + MAX_TERRAIN_STEP;
                const minY = surface[x - 1] - MAX_TERRAIN_STEP;
                if (surface[x] > maxY) surface[x] = maxY;
                if (surface[x] < minY) surface[x] = minY;
                surface[x] = this.clampY(surface[x]);
            }
            for (let x = to - 1; x >= from; x--) {
                const maxY = surface[x + 1] + MAX_TERRAIN_STEP;
                const minY = surface[x + 1] - MAX_TERRAIN_STEP;
                if (surface[x] > maxY) surface[x] = maxY;
                if (surface[x] < minY) surface[x] = minY;
                surface[x] = this.clampY(surface[x]);
            }
        }
    }

    _stabilizeRange(startX, endX, surface) {
        const from = Math.max(2, startX - TERRAIN_RELAX_MARGIN);
        const to = Math.min(this.width - 3, endX + TERRAIN_RELAX_MARGIN);
        this._limitSlopeRange(from, to, surface);
        this._smoothRange(from, to, surface);
        this._limitSlopeRange(from, to, surface);
        this._smoothRange(from, to, surface);
    }

    _queueMeltRange(startX, endX) {
        const from = Math.max(0, startX);
        const to = Math.min(this.width - 1, endX);
        if (from > to) return;
        if (!this.meltActive) {
            this.meltStart = from;
            this.meltEnd = to;
            this.meltActive = true;
            return;
        }
        this.meltStart = Math.min(this.meltStart, from);
        this.meltEnd = Math.max(this.meltEnd, to);
    }
}
