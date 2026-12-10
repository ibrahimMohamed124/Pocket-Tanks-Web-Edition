// ==========================================
// CANVAS MANAGER — Canvas setup, resize, context
// ==========================================

export class CanvasManager {
    constructor(canvasId) {
        this.canvas = document.getElementById(canvasId);
        if (!this.canvas) throw new Error(`Canvas #${canvasId} not found`);
        this.ctx = this.canvas.getContext('2d', { alpha: false });
        this.width = 0;
        this.height = 0;
        this._onResize = null;

        this.ctx.imageSmoothingEnabled = true;
        this.resize();
        window.addEventListener('resize', () => this.resize());
    }

    resize() {
        this.width = window.innerWidth;
        this.height = window.innerHeight;
        this.canvas.width = this.width;
        this.canvas.height = this.height;
        this.ctx.imageSmoothingEnabled = true;
        if (this._onResize) this._onResize(this.width, this.height);
    }

    setResizeCallback(cb) {
        this._onResize = cb;
    }

    clear() {
        this.ctx.setTransform(1, 0, 0, 1, 0, 0);
        this.ctx.clearRect(0, 0, this.width, this.height);
    }

    getContext() {
        return this.ctx;
    }
}
