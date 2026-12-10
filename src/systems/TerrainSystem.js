// ==========================================
// TERRAIN SYSTEM — Rendering, caching, textures for Terrain entity
// ==========================================

import { GRASS_DEPTH } from '../utils/constants.js';

export class TerrainSystem {
    constructor(canvasManager) {
        this._canvasManager = canvasManager;
        this._dirtCanvas = null;
        this._grassCanvas = null;
        this._skyCanvas = null;
        this._terrainCanvas = null;
        this._terrainCtx = null;
        this._terrainDirty = true;
        this._stars = [];
        this._lastHeight = 0;
    }

    init() {
        this._buildStars();
        this._buildTextures();
    }

    markDirty() {
        this._terrainDirty = true;
    }

    _ensureCacheCanvas(width, height) {
        if (!this._terrainCanvas) {
            this._terrainCanvas = document.createElement('canvas');
            this._terrainCtx = this._terrainCanvas.getContext('2d', { alpha: false });
        }
        if (this._terrainCanvas.width !== width || this._terrainCanvas.height !== height) {
            this._terrainCanvas.width = width;
            this._terrainCanvas.height = height;
            this._terrainDirty = true;
        }
    }

    _buildStars() {
        this._stars = Array.from({ length: 120 }, () => ({
            x: Math.random(),
            y: Math.random() * 0.65,
            s: Math.random() * 1.5 + 0.4,
            b: Math.random() * 0.7 + 0.3,
        }));
    }

    _buildTextures() {
        const h = Math.max(256, this._canvasManager.height);

        // Dirt
        this._dirtCanvas = document.createElement('canvas');
        this._dirtCanvas.width = 256; this._dirtCanvas.height = h;
        const dc = this._dirtCanvas.getContext('2d');
        dc.fillStyle = '#3a2414';
        dc.fillRect(0, 0, 256, h);
        for (let i = 0; i < Math.floor(260 * (h / 256)); i++) {
            const bx = Math.random() * 256, by = Math.random() * h, br = Math.random() * 18 + 6;
            dc.fillStyle = Math.random() > 0.5 ? `rgba(82,50,26,${Math.random() * 0.12})` : `rgba(18,10,6,${Math.random() * 0.18})`;
            dc.beginPath(); dc.arc(bx, by, br, 0, Math.PI * 2); dc.fill();
        }
        for (let i = 0; i < Math.floor(3200 * (h / 256)); i++) {
            const nx = Math.random() * 256, ny = Math.random() * h;
            const bright = Math.random();
            dc.fillStyle = bright > 0.85 ? `rgba(120,80,40,${Math.random()*0.35})` : `rgba(0,0,0,${Math.random()*0.25})`;
            dc.fillRect(nx, ny, Math.random()*3+1, Math.random()*2+1);
        }
        for (let y = 16; y < h; y += 16 + Math.floor(Math.random() * 10)) {
            for (let s = 0; s < 3 + Math.floor(Math.random() * 3); s++) {
                const x0 = Math.random() * 220, len = 24 + Math.random() * 60;
                dc.strokeStyle = `rgba(80,45,20,${0.06 + Math.random() * 0.1})`;
                dc.lineWidth = 0.7 + Math.random() * 0.7;
                dc.beginPath();
                dc.moveTo(x0, y + (Math.random() - 0.5) * 2);
                dc.lineTo(x0 + len, y + (Math.random() - 0.5) * 3);
                dc.stroke();
            }
        }
        for (let i = 0; i < Math.floor(80 * (h / 256)); i++) {
            const px = Math.random()*256, py = Math.random()*h, r = Math.random()*3+1;
            dc.fillStyle = `rgba(${60+Math.random()*40},${35+Math.random()*25},${15+Math.random()*10},0.6)`;
            dc.beginPath(); dc.ellipse(px, py, r, r*0.7, Math.random()*Math.PI, 0, Math.PI*2); dc.fill();
        }

        // Grass
        this._grassCanvas = document.createElement('canvas');
        this._grassCanvas.width = 256; this._grassCanvas.height = 64;
        const gc = this._grassCanvas.getContext('2d');
        const gg = gc.createLinearGradient(0, 0, 0, 64);
        gg.addColorStop(0, '#6ed630'); gg.addColorStop(0.5, '#4db520'); gg.addColorStop(1, '#2d7810');
        gc.fillStyle = gg; gc.fillRect(0, 0, 256, 64);
        for (let i = 0; i < 1800; i++) {
            const gx = Math.random()*256, gy = Math.random()*64;
            gc.fillStyle = Math.random() > 0.5 ? `rgba(120,220,40,${Math.random()*0.3})` : `rgba(20,80,10,${Math.random()*0.3})`;
            gc.fillRect(gx, gy, 1, Math.random()*4+1);
        }

        // Sky
        const skyH = Math.max(512, this._canvasManager.height);
        this._skyCanvas = document.createElement('canvas');
        this._skyCanvas.width = 4; this._skyCanvas.height = skyH;
        const sc = this._skyCanvas.getContext('2d');
        const sg = sc.createLinearGradient(0, 0, 0, skyH);
        sg.addColorStop(0, '#06081a'); sg.addColorStop(0.5, '#12083a'); sg.addColorStop(1, '#3a1060');
        sc.fillStyle = sg; sc.fillRect(0, 0, 4, skyH);
    }

    handleResize() {
        this._buildTextures();
        this.markDirty();
    }

    rebuildCache(terrain) {
        const width = this._canvasManager.width;
        const height = this._canvasManager.height;
        this._ensureCacheCanvas(width, height);
        if (!terrain.heightMap.length) return;
        this._drawScene(this._terrainCtx, terrain, width, height);
        this._terrainDirty = false;
    }

    render(terrain) {
        const ctx = this._canvasManager.ctx;
        const width = this._canvasManager.width;
        const height = this._canvasManager.height;
        if (this._terrainDirty) this.rebuildCache(terrain);
        if (this._terrainCanvas) ctx.drawImage(this._terrainCanvas, 0, 0);
    }

    _drawScene(tctx, terrain, width, height) {
        if (!this._dirtCanvas) this._buildTextures();
        tctx.save();

        const skyPat = tctx.createPattern(this._skyCanvas, 'repeat-x');
        const sm = new DOMMatrix(); sm.a = width / 4;
        skyPat.setTransform(sm);
        tctx.fillStyle = skyPat;
        tctx.fillRect(0, 0, width, height);

        this._stars.forEach(st => {
            tctx.fillStyle = `rgba(255,255,255,${st.b})`;
            tctx.beginPath();
            tctx.arc(st.x * width, st.y * height, st.s, 0, Math.PI * 2);
            tctx.fill();
        });

        const dirtPat = tctx.createPattern(this._dirtCanvas, 'repeat-x');
        tctx.beginPath();
        tctx.moveTo(0, height);
        for (let x = 0; x < width; x++) tctx.lineTo(x, terrain.heightMap[x] + GRASS_DEPTH);
        tctx.lineTo(width, height);
        tctx.closePath();
        tctx.fillStyle = dirtPat;
        tctx.fill();

        const dg2 = tctx.createLinearGradient(0, 0, 0, height);
        dg2.addColorStop(0, 'rgba(0,0,0,0.04)'); dg2.addColorStop(0.55, 'rgba(0,0,0,0.14)'); dg2.addColorStop(1, 'rgba(0,0,0,0.55)');
        tctx.fillStyle = dg2;
        tctx.beginPath();
        tctx.moveTo(0, height);
        for (let x = 0; x < width; x++) tctx.lineTo(x, terrain.heightMap[x] + GRASS_DEPTH);
        tctx.lineTo(width, height);
        tctx.closePath();
        tctx.fill();

        // Where loose dirt has been piled on top (dirtball & co.) the grass line sits below the
        // surface. Grass is only drawn on exposed columns; piles are drawn as plain brown dirt.
        const hm = terrain.heightMap;
        const gl = terrain.grassLine && terrain.grassLine.length === hm.length ? terrain.grassLine : hm;
        const PILE_MIN = 2.5;
        const isPile = (x) => gl[x] - hm[x] > PILE_MIN;

        const grassPat = tctx.createPattern(this._grassCanvas, 'repeat');
        const runs = (pred) => {
            const out = [];
            let a = -1;
            for (let x = 0; x < width; x++) {
                if (pred(x)) { if (a < 0) a = x; }
                else if (a >= 0) { out.push([a, x - 1]); a = -1; }
            }
            if (a >= 0) out.push([a, width - 1]);
            return out;
        };
        const grassRuns = runs(x => !isPile(x));
        const pathRun = (a, b, dy) => {
            tctx.beginPath();
            tctx.moveTo(a, hm[a] + dy);
            for (let x = a + 1; x <= b; x++) tctx.lineTo(x, hm[x] + dy);
        };

        tctx.save();
        tctx.lineCap = 'butt'; tctx.lineJoin = 'round';
        for (const [a, b] of grassRuns) {
            pathRun(a, b, GRASS_DEPTH * 0.5);
            tctx.lineWidth = GRASS_DEPTH;
            tctx.strokeStyle = grassPat;
            tctx.stroke();
        }
        tctx.restore();

        for (const [a, b] of grassRuns) {
            pathRun(a, b, 0);
            tctx.lineWidth = 3; tctx.strokeStyle = '#90ef50'; tctx.stroke();
            pathRun(a, b, 3);
            tctx.lineWidth = 1.5; tctx.strokeStyle = 'rgba(30,120,10,0.6)'; tctx.stroke();
        }

        tctx.save();
        for (let x = 8; x < width - 8; x += 7 + Math.floor((Math.sin(x * 0.3) + 1) * 4)) {
            if (isPile(x)) continue;
            const ty = hm[x];
            const tuftH = 4 + Math.sin(x * 0.7) * 2;
            tctx.strokeStyle = Math.sin(x) > 0 ? '#7de035' : '#5ab525';
            tctx.lineWidth = 1.2;
            tctx.beginPath(); tctx.moveTo(x, ty); tctx.lineTo(x - 2, ty - tuftH); tctx.stroke();
            tctx.beginPath(); tctx.moveTo(x, ty); tctx.lineTo(x + 2, ty - tuftH - 1); tctx.stroke();
        }
        tctx.restore();

        // Dirt piles: opaque dirt texture (hides the buried grass and any grass end-caps),
        // tinted lighter/redder so fresh dirt reads as loose earth, with a crumbly top edge.
        const pilePat = tctx.createPattern(this._dirtCanvas, 'repeat');   // canvas is >= viewport tall, so no visible vertical tiling
        for (const [a, b] of runs(isPile)) {
            const a0 = Math.max(0, a - 1), b0 = Math.min(width - 1, b + 1);
            tctx.beginPath();
            tctx.moveTo(a0, hm[a0]);
            for (let x = a0 + 1; x <= b0; x++) tctx.lineTo(x, hm[x]);
            for (let x = b0; x >= a0; x--) tctx.lineTo(x, Math.max(gl[x], hm[x]) + GRASS_DEPTH);
            tctx.closePath();
            tctx.fillStyle = pilePat;
            tctx.fill();
            tctx.fillStyle = 'rgba(150,95,48,0.42)';
            tctx.fill();

            tctx.lineJoin = 'round';
            tctx.beginPath();
            tctx.moveTo(a0, hm[a0]);
            for (let x = a0 + 1; x <= b0; x++) tctx.lineTo(x, hm[x] + (x % 5 === 0 ? 1 : 0));
            tctx.lineWidth = 3; tctx.strokeStyle = '#a8713b'; tctx.stroke();
            tctx.beginPath();
            tctx.moveTo(a0, hm[a0] + 3);
            for (let x = a0 + 1; x <= b0; x++) tctx.lineTo(x, hm[x] + 3);
            tctx.lineWidth = 1.5; tctx.strokeStyle = 'rgba(40,22,10,0.55)'; tctx.stroke();
        }
        tctx.restore();
    }
}
