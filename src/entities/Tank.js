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
        this._playfieldBottomY = Infinity; // bottom edge available to the tank, in canvas coordinates
    }

    setTerrain(terrain) {
        this._terrain = terrain;
    }

    setPlayfieldBottomY(bottomY) {
        this._playfieldBottomY = Number.isFinite(bottomY)
            ? Math.max(0, bottomY)
            : Infinity;
    }

    // Furthest visible point below the tank origin, including its ground shadow and shield.
    // The canvas rotates the hull with the terrain, so the required clearance depends on tilt.
    _getVisualBottomExtent(tilt = this.tilt) {
        const sin = Math.abs(Math.sin(tilt));
        const cos = Math.abs(Math.cos(tilt));
        const hullBottom = (TANK_WIDTH / 2) * sin + 5 * cos;
        const shadowBottom = 6 * cos + Math.hypot((TANK_WIDTH / 2 + 4) * sin, 4 * cos);
        let extent = Math.max(hullBottom, shadowBottom);

        if (this.shield > 0) {
            const shieldBottom = -(TANK_HEIGHT / 2) * cos
                + Math.hypot((TANK_WIDTH / 2 + 12) * sin, (TANK_HEIGHT + 10) * cos)
                + 2;
            extent = Math.max(extent, shieldBottom);
        }
        return extent;
    }

    _keepSupportInsidePlayfield(y, tilt, levelSupportY = y) {
        if (!Number.isFinite(this._playfieldBottomY)) return { y, tilt };

        const maxAnchorY = this._playfieldBottomY - this._getVisualBottomExtent(tilt);
        if (y <= maxAnchorY) return { y, tilt };

        // The bottom controls act as a level virtual floor when the real terrain
        // drops out of the visible playfield. Do not preserve a steep terrain tilt
        // while clamping the tank above that horizontal boundary.
        const terrainClearanceY = Number.isFinite(levelSupportY) ? levelSupportY : y;
        const levelMaxAnchorY = this._playfieldBottomY - this._getVisualBottomExtent(0);
        return { y: Math.min(terrainClearanceY, levelMaxAnchorY), tilt: 0 };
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

    // Find the highest non-penetrating support line under the tank's full track width.
    // A simple average of the two track endpoints is unstable in a U-shaped trench:
    // the endpoints sit on the upper walls while the centre sits on the floor, so the
    // tank gets teleported upward, falls, lands, and repeats forever. A fitted line whose
    // bottom stays above every terrain sample gives a stable bridge across narrow trenches
    // and a stable tangent on ordinary slopes/hills.
    _getSupportPose() {
        if (!this._terrain || !this._terrain.width) return { y: this.y, tilt: this.tilt };

        const halfTrack = TANK_WIDTH / 2 - 2;
        const left = Math.max(0, Math.ceil(this.x - halfTrack));
        const right = Math.min(this._terrain.width - 1, Math.floor(this.x + halfTrack));
        const samples = [];
        for (let tx = left; tx <= right; tx++) {
            samples.push({ dx: tx - this.x, y: this._terrainAt(tx) });
        }
        if (samples.length === 0) return this._keepSupportInsidePlayfield(this._terrainAt(this.x), 0);

        const meanX = samples.reduce((sum, sample) => sum + sample.dx, 0) / samples.length;
        const meanY = samples.reduce((sum, sample) => sum + sample.y, 0) / samples.length;
        let covariance = 0;
        let variance = 0;
        for (const sample of samples) {
            covariance += (sample.dx - meanX) * (sample.y - meanY);
            variance += (sample.dx - meanX) ** 2;
        }

        const maxSlope = Math.tan((TANK_WALL_DETACH_DEG - 2) * Math.PI / 180);
        const slope = variance > 0
            ? Math.max(-maxSlope, Math.min(maxSlope, covariance / variance))
            : 0;

        // Canvas Y increases downwards. The minimum intercept creates a support line
        // that touches the highest terrain point and never cuts through a side wall.
        let supportY = Infinity;
        let levelSupportY = Infinity;
        for (const sample of samples) {
            supportY = Math.min(supportY, sample.y - slope * sample.dx);
            levelSupportY = Math.min(levelSupportY, sample.y);
        }

        return this._keepSupportInsidePlayfield(supportY, Math.atan(slope), levelSupportY);
    }

    settleOnTerrain() {
        if (!this._terrain || this.buried) return;
        const pose = this._getSupportPose();
        this.y = pose.y;
        this.tilt = pose.tilt;
        this.grounded = true;
        this.vy = 0;
    }

    _terrainAt(x) {
        if (!this._terrain) return 0;
        return this._terrain.getHeightAt(x);
    }

    _computeTilt() {
        return this._getSupportPose().tilt;
    }

    _supportedFraction() {
        const pose = this._getSupportPose();
        const slope = Math.tan(pose.tilt);
        const left = Math.max(0, Math.floor(this.x - TANK_WIDTH / 2 + 2));
        const right = Math.min(this._terrain.width - 1, Math.ceil(this.x + TANK_WIDTH / 2 - 2));
        let contacts = 0;
        let total = 0;
        for (let tx = left; tx <= right; tx++) {
            total++;
            const lineY = pose.y + slope * (tx - this.x);
            if (Math.abs(this._terrainAt(tx) - lineY) <= 7) contacts++;
        }
        return total > 0 ? contacts / total : 0;
    }

    update() {
        if (this.hp <= 0 || !this._terrain) return;

        if (this.buried) {
            // A Dirtball can bury a tank, but the responsive control bar remains a hard
            // playfield boundary. Keep the buried hull inside it even when the bar moves.
            const safePose = this._keepSupportInsidePlayfield(this.y, this.tilt);
            this.y = safePose.y;
            this.tilt = safePose.tilt;

            // Stay under the dirt until the pile above has been dug away.
            if (this._coverY() >= this.y - 2) {
                this.buried = false;
            } else {
                this.vx = 0;
                this.vy = 0;
                this.grounded = true;
                return;
            }
        }

        const wasGrounded = this.grounded;
        let support = this._getSupportPose();
        const canvasWidth = this._terrain.width;
        // Terrain can move farther than the contact tolerance during a long frame
        // (updateMelt deliberately caps its work rather than catching up without a
        // bound). A tank that was grounded must be carried with a receding surface;
        // otherwise gravity starts it falling from the old surface and it can lag
        // behind the terrain until it appears embedded in the ground.
        const followingRecedingSurface = wasGrounded && support.y > this.y + 2;
        const touchingSupport = this.y >= support.y - 2 || followingRecedingSurface;

        if (touchingSupport) {
            // Landing and resting use the same support solution. Never alternate between
            // the centre floor and the two trench walls on consecutive frames.
            this.y = support.y;
            this.tilt = support.tilt;
            this.grounded = true;
            this.vy = 0;

            const slopeDeg = Math.abs(support.tilt) * 180 / Math.PI;
            const downhillDir = support.tilt > 0 ? 1 : -1;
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
            return;
        }

        // The tank is above the support envelope: let gravity bring it down. After moving,
        // test against the newly sampled envelope so a fast fall cannot tunnel through it.
        this.grounded = false;
        const slopeDeg = Math.abs(support.tilt) * 180 / Math.PI;
        if (slopeDeg > TANK_AIR_DRIFT_DEG) this.vx += (support.tilt > 0 ? 1 : -1) * 0.05;
        this.vy += GRAVITY * 1.7;
        this.vx *= 0.995;
        this.vx = Math.max(-4.2, Math.min(4.2, this.vx));
        this.x += this.vx;
        const clampedX = Math.max(TANK_WIDTH / 2, Math.min(canvasWidth - TANK_WIDTH / 2, this.x));
        if (clampedX !== this.x) this.vx = 0;
        this.x = clampedX;
        this.y += this.vy;

        support = this._getSupportPose();
        if (this.vy >= 0 && this.y >= support.y - 2) {
            this.vx *= 0.75;
            this.settleOnTerrain();
        } else {
            this.tilt = support.tilt;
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
