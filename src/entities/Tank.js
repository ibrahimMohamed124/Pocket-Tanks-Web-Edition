// ==========================================
// TANK ENTITY — Pure data + update/draw. No globals.
// Receives terrain reference in constructor or method args.
// ==========================================

import {
    MAX_HP, MAX_SHIELD, MAX_FUEL, FUEL_PER_STEP, MOVE_STEP,
    TANK_WIDTH, TANK_HEIGHT,
    TANK_SLIDE_START_DEG, TANK_WALL_DETACH_DEG, TANK_AIR_DRIFT_DEG, GRAVITY,
} from '../utils/constants.js';

export class Tank {
    constructor(x, color, isP1, eventBus) {
        this.x = x;
        this.y = 0;
        this.color = color;
        this.isP1 = isP1;
        this.hp = MAX_HP;
        this.angle = isP1 ? 45 : 135;
        this.power = 50;
        this.weapon = 'singleshot';
        this.fuel = MAX_FUEL;
        this.shield = 0;
        this.vx = 0;
        this.vy = 0;
        this.tilt = 0;
        this.grounded = true;
        this.buried = false;   // covered by a dirt pile: frozen in place until the dirt is dug away
        this._eventBus = eventBus;
        this._terrain = null; // set by scene
    }

    setTerrain(terrain) {
        this._terrain = terrain;
    }

    // Final (post-melt) surface height at the tank's centre column.
    _coverY() {
        const t = this._terrain;
        const x = Math.max(0, Math.min(t.width - 1, Math.round(this.x)));
        return t.target?.length ? t.target[x] : t.getHeightAt(this.x);
    }

    // Called when new dirt is piled on the tank. If the pile ends up above the hull the tank
    // stays exactly where it is and gets buried, instead of being lifted onto the new surface.
    buryIfCovered() {
        if (this.hp <= 0 || !this._terrain || this.buried) return this.buried;
        if (this._coverY() < this.y - TANK_HEIGHT * 0.5) {
            this.buried = true;
            this.vx = 0;
            this.vy = 0;
            this.grounded = true;
        }
        return this.buried;
    }

    settleOnTerrain() {
        if (!this._terrain || this.buried) return;
        const lx = this.x - TANK_WIDTH / 2 + 4;
        const rx = this.x + TANK_WIDTH / 2 - 4;
        const ly = this._terrain.getHeightAt(lx);
        const ry = this._terrain.getHeightAt(rx);
        const tilt = Math.atan2(ry - ly, rx - lx);

        if (Math.abs(tilt) > (TANK_WALL_DETACH_DEG * Math.PI / 180)) {
            this.y = this._terrain.getHeightAt(this.x);
            this.tilt = tilt;
            this.grounded = false;
            return;
        }

        this.y = (ly + ry) / 2;
        this.tilt = tilt;
        this.grounded = true;
        this.vy = 0;
    }

    _terrainAt(x) {
        if (!this._terrain) return 0;
        return this._terrain.getHeightAt(x);
    }

    _computeTilt() {
        const lx = this.x - TANK_WIDTH / 2 + 4;
        const rx = this.x + TANK_WIDTH / 2 - 4;
        return Math.atan2(this._terrainAt(rx) - this._terrainAt(lx), rx - lx);
    }

    _supportedFraction() {
        const left = Math.floor(this.x - TANK_WIDTH / 2);
        const right = Math.ceil(this.x + TANK_WIDTH / 2);
        let supported = 0, total = 0;
        for (let tx = left; tx <= right; tx++) {
            total++;
            const ty = this._terrainAt(tx);
            if (this.y >= ty - 4) supported++;
        }
        return total > 0 ? supported / total : 0;
    }

    update() {
        if (this.hp <= 0 || !this._terrain) return;

        if (this.buried) {
            // Stay put under the dirt; get released once the dirt above has been dug away.
            if (this._coverY() >= this.y - 2) {
                this.buried = false;
            } else {
                this.vx = 0;
                this.vy = 0;
                this.grounded = true;
                return;
            }
        }

        const supportFrac = this._supportedFraction();
        const slope = this._computeTilt();
        const slopeDeg = Math.abs(slope) * 180 / Math.PI;
        const steepWall = slopeDeg > TANK_WALL_DETACH_DEG;
        const wellSupported = supportFrac > 0.5;
        const canvasWidth = this._terrain.width;

        if (wellSupported && !steepWall) {
            this.grounded = true;
            this.vy = 0;
            const downhillDir = slope > 0 ? 1 : -1;
            if (slopeDeg > TANK_SLIDE_START_DEG) {
                const slideFactor = Math.min(1, (slopeDeg - TANK_SLIDE_START_DEG) / (TANK_WALL_DETACH_DEG - TANK_SLIDE_START_DEG));
                this.vx += downhillDir * (0.03 + slideFactor * 0.22);
            }
            this.vx *= slopeDeg > TANK_SLIDE_START_DEG ? 0.975 : 0.72;
            if (Math.abs(this.vx) < 0.03) this.vx = 0;
            this.vx = Math.max(-3.6, Math.min(3.6, this.vx));
            this.x += this.vx;
            const clampedX = Math.max(TANK_WIDTH / 2, Math.min(canvasWidth - TANK_WIDTH / 2, this.x));
            if (clampedX !== this.x) this.vx = 0;
            this.x = clampedX;
            this.settleOnTerrain();
        } else {
            this.grounded = false;
            const downhillDir = slope > 0 ? 1 : -1;
            if (slopeDeg > TANK_AIR_DRIFT_DEG) this.vx += downhillDir * 0.05;
            this.vy += GRAVITY * 1.7;
            this.vx *= 0.995;
            this.vx = Math.max(-4.2, Math.min(4.2, this.vx));
            this.x += this.vx;
            this.y += this.vy;
            const clampedX = Math.max(TANK_WIDTH / 2, Math.min(canvasWidth - TANK_WIDTH / 2, this.x));
            if (clampedX !== this.x) this.vx = 0;
            this.x = clampedX;
            const centerTerrain = this._terrainAt(this.x);
            const landedTilt = this._computeTilt();
            const landedSupport = this._supportedFraction();
            if (this.y >= centerTerrain - 1 && landedSupport > 0.45 && Math.abs(landedTilt) < (TANK_WALL_DETACH_DEG * Math.PI / 180)) {
                this.vy = 0;
                this.vx *= 0.75;
                this.settleOnTerrain();
            } else {
                this.tilt = landedTilt;
            }
        }
    }

    move(dir) {
        if (this.buried || this.fuel <= 0) return false;
        const step = dir * MOVE_STEP;
        const newX = this.x + step;
        if (!this._terrain) return false;
        if (newX < TANK_WIDTH / 2 || newX > this._terrain.width - TANK_WIDTH / 2) return false;
        // Don't let the tank scale walls: refuse a step whose uphill slope is too steep.
        const prev = { x: this.x, y: this.y, tilt: this.tilt, grounded: this.grounded, vy: this.vy };
        this.x = newX;
        this.settleOnTerrain();
        const climbing = this.y < prev.y;
        if (climbing && Math.abs(this.tilt) > TANK_SLIDE_START_DEG * Math.PI / 180) {
            Object.assign(this, prev);
            return false;
        }
        this.vx = 0;
        this.fuel = Math.max(0, this.fuel - FUEL_PER_STEP);
        this._eventBus.emit('tank:moved', { tank: this, dir });
        return true;
    }

    // Classic Pocket Tanks tanks are not eliminated by HP. Damage becomes score:
    // damaging the opponent awards points; self-damage deducts points.
    takeDamage(amount, source = null) {
        if (!Number.isFinite(amount) || amount <= 0) return 0;
        let remaining = amount;
        let absorbed = 0;
        if (this.shield > 0) {
            absorbed = Math.min(this.shield, remaining);
            this.shield -= absorbed;
            remaining -= absorbed;
            this._eventBus.emit('tank:shieldHit', { tank: this, absorbed, source });
        }
        if (remaining > 0) {
            this._eventBus.emit('tank:damaged', { tank: this, amount: remaining, source });
        }
        return remaining;
    }

    resetFuel() {
        this.fuel = MAX_FUEL;
    }

    draw(ctx, isCurrentPlayer, gameStatePlaying) {
        if (this.hp <= 0) return;

        ctx.save();
        if (this.buried && this._terrain) {
            // Only the part of the tank above the ground line is visible; the rest is under the dirt.
            const hm = this._terrain.heightMap;
            const w = Math.min(this._terrain.width, hm.length);
            ctx.beginPath();
            ctx.moveTo(0, -2000);
            ctx.lineTo(w, -2000);
            ctx.lineTo(w, hm[w - 1]);
            for (let x = w - 1; x >= 0; x--) ctx.lineTo(x, hm[x]);
            ctx.closePath();
            ctx.clip();
        }

        ctx.save();
        ctx.translate(this.x, this.y);
        ctx.rotate(this.tilt);
        ctx.fillStyle = 'rgba(0,0,0,0.35)';
        ctx.beginPath();
        ctx.ellipse(0, 6, TANK_WIDTH / 2 + 4, 4, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        ctx.save();
        ctx.translate(this.x, this.y);
        ctx.rotate(this.tilt);

        if (this.shield > 0) {
            ctx.save();
            ctx.globalAlpha = 0.3 + (this.shield / MAX_SHIELD) * 0.3;
            ctx.strokeStyle = '#00ccff';
            ctx.lineWidth = 3;
            ctx.shadowBlur = 10;
            ctx.shadowColor = '#00ccff';
            ctx.beginPath();
            ctx.ellipse(0, -TANK_HEIGHT / 2, TANK_WIDTH / 2 + 12, TANK_HEIGHT + 10, 0, 0, Math.PI * 2);
            ctx.stroke();
            ctx.globalAlpha = 0.08;
            ctx.fillStyle = '#00ccff';
            ctx.fill();
            ctx.restore();
        }

        ctx.fillStyle = '#222';
        ctx.fillRect(-TANK_WIDTH / 2, -5, TANK_WIDTH, 10);

        const grad = ctx.createLinearGradient(0, -TANK_HEIGHT, 0, 0);
        grad.addColorStop(0, this.color);
        grad.addColorStop(1, '#333');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(-TANK_WIDTH / 2 + 5, -5);
        ctx.lineTo(TANK_WIDTH / 2 - 5, -5);
        ctx.lineTo(TANK_WIDTH / 2 - 10, -TANK_HEIGHT);
        ctx.lineTo(-TANK_WIDTH / 2 + 10, -TANK_HEIGHT);
        ctx.closePath();
        ctx.fill();

        ctx.save();
        ctx.translate(0, -TANK_HEIGHT + 2);
        ctx.rotate(-this.tilt);
        ctx.rotate(-this.angle * Math.PI / 180);
        ctx.fillStyle = '#555';
        ctx.fillRect(0, -3, 25, 6);
        if (isCurrentPlayer && gameStatePlaying) {
            ctx.beginPath();
            ctx.moveTo(25, 0);
            ctx.lineTo(800, 0);
            ctx.strokeStyle = `rgba(255,0,0,${this.power / 200})`;
            ctx.lineWidth = 1;
            ctx.stroke();
        }
        ctx.fillStyle = this.color;
        ctx.beginPath();
        ctx.arc(0, 0, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        ctx.restore();
        ctx.restore();   // end of the (possible) buried clip

        ctx.save();
        ctx.translate(this.x, this.y - TANK_HEIGHT - 18);
        const fuelPct = this.fuel / MAX_FUEL;
        const barW = 40, barH = 4;
        ctx.fillStyle = '#1a1a1a';
        ctx.fillRect(-barW / 2, 0, barW, barH);
        ctx.fillStyle = fuelPct > 0.5 ? '#00cc44' : fuelPct > 0.25 ? '#ffaa00' : '#ff3300';
        ctx.fillRect(-barW / 2, 0, barW * fuelPct, barH);
        ctx.strokeStyle = '#444';
        ctx.lineWidth = 0.5;
        ctx.strokeRect(-barW / 2, 0, barW, barH);
        ctx.restore();
    }
}
