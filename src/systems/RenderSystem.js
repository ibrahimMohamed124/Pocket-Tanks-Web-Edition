// ==========================================
// RENDER SYSTEM — Coordinates drawing order: terrain -> entities -> effects
// ==========================================

export class RenderSystem {
    constructor(canvasManager) {
        this._canvasManager = canvasManager;
        this.cameraShake = 0;
    }

    clear() {
        this._canvasManager.clear();
    }

    applyCameraShake() {
        const ctx = this._canvasManager.ctx;
        let cx = 0, cy = 0;
        if (this.cameraShake > 0) {
            cx = (Math.random() - 0.5) * this.cameraShake;
            cy = (Math.random() - 0.5) * this.cameraShake;
            this.cameraShake *= 0.9;
            if (this.cameraShake < 0.5) this.cameraShake = 0;
        }
        ctx.save();
        ctx.translate(cx, cy);
    }

    restoreCamera() {
        this._canvasManager.ctx.restore();
    }

    drawEntities(entities, drawFn) {
        const ctx = this._canvasManager.ctx;
        for (const e of entities) {
            if (e.draw) e.draw(ctx);
        }
    }
}
