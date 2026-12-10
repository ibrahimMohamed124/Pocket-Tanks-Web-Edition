// ==========================================
// PROJECTILE ENTITY
// ==========================================

import { GRAVITY, TANK_WIDTH, TANK_HEIGHT } from '../utils/constants.js';

// Max distance a projectile may travel between collision checks. Without sub-stepping a
// fast shell (sniper: ~58 px/frame) jumps straight over tanks and thin ridges, and
// slower ones embed up to ~25 px into the ground before the crater is placed.
const SWEEP_STEP = 3;

// Is the point (px,py), grown by radius r, touching the tank's (tilted) hull?
function touchesTank(t, px, py, r) {
    const c = Math.cos(t.tilt), s = Math.sin(t.tilt);
    const dx = px - t.x, dy = py - t.y;
    const lx = dx * c + dy * s;          // world -> tank-local
    const ly = -dx * s + dy * c;
    const cx = Math.max(-TANK_WIDTH / 2, Math.min(TANK_WIDTH / 2, lx));
    const cy = Math.max(-TANK_HEIGHT - 7, Math.min(5, ly));   // tracks + hull + turret
    return Math.hypot(lx - cx, ly - cy) <= Math.max(r, 2);
}

export class Projectile {
    constructor(x, y, angle, power, typeId, weaponConfig, ownerTank = null, options = {}) {
        this.x = x;
        this.y = y;
        this.prevX = x;
        this.prevY = y;
        this.typeId = typeId;
        this.weapon = weaponConfig;
        this.active = true;
        this._bounces = 0;
        this.owner = ownerTank;
        this.launchAngle = angle;   // for readouts (Tracer)
        this.launchPower = power;
        this.tracerOffset = options.tracerOffset ?? 0;
        this._spawnX = x;
        this._spawnY = y;
        this._minTravel = options.minTravel ?? 34;
        this.age = 0;
        this.distance = 0;

        const rad = -angle * Math.PI / 180;
        const force = power * (weaponConfig?.forceScale ?? 0.25);
        let vx = options.vx ?? Math.cos(rad) * force;
        let vy = options.vy ?? Math.sin(rad) * force;

        if (weaponConfig?.initVelocity) {
            const v = weaponConfig.initVelocity(vx, vy, power, options);
            vx = v.vx;
            vy = v.vy;
        }

        this.vx = vx;
        this.vy = vy;
        this.radius = options.radius ?? weaponConfig?.radius ?? 4;
        this.color = options.color ?? weaponConfig?.color ?? '#fff';
        this.trailColor = options.trailColor ?? weaponConfig?.trailColor ?? '#888';
        this.gravityScale = options.gravityScale ?? weaponConfig?.gravityScale ?? 1;
        this.drag = options.drag ?? weaponConfig?.drag ?? 1;
    }

    update(terrain, tanks, eventBus, spawnParticle) {
        if (!this.active) return null;

        if (this.weapon?.onUpdate) {
            const result = this.weapon.onUpdate(this, eventBus, terrain, tanks);
            if (result === false) return { type: 'customHandled' };
        }

        this.prevX = this.x;
        this.prevY = this.y;
        this.age++;
        this.vx *= this.drag;
        this.vy *= this.drag;
        this.vy += GRAVITY * this.gravityScale;

        // Same trajectory as a single Euler step, but collision-checked along the way.
        const startX = this.x, startY = this.y;
        const stepDist = Math.hypot(this.vx, this.vy);
        const steps = Math.max(1, Math.ceil(stepDist / SWEEP_STEP));
        const baseDistance = this.distance;
        const sx0 = Math.floor(startX);
        // A shot launched from inside a dirt pile (buried tank) should blow up right there
        // instead of being snapped up to the surface, so the tank can dig itself out.
        const startedInside = this.age <= 1 && sx0 >= 0 && sx0 < terrain.width && startY >= terrain.heightMap[sx0];
        let result = null;

        for (let s = 1; s <= steps; s++) {
            this.x = startX + this.vx * s / steps;
            this.y = startY + this.vy * s / steps;
            this.distance = baseDistance + stepDist * s / steps;

            if (this.x < -120 || this.x > terrain.width + 120 || this.y > terrain.height + 80) {
                this.active = false;
                result = { type: 'outOfBounds' };
                break;
            }

            let hitTank = null;
            for (const t of tanks) {
                if (t.hp <= 0) continue;
                if (t === this.owner && this.distance < this._minTravel) continue;
                if (touchesTank(t, this.x, this.y, this.radius)) { hitTank = t; break; }
            }
            if (hitTank) { result = this._handleCollision(eventBus, hitTank); break; }

            const tx = Math.floor(this.x);
            if (tx >= 0 && tx < terrain.width && this.y >= terrain.heightMap[tx]) {
                if (!startedInside) this.y = terrain.heightMap[tx];   // impact exactly on the surface, not inside it
                result = this._handleCollision(eventBus);
                break;
            }
        }
        this.distance = baseDistance + Math.hypot(this.x - startX, this.y - startY);

        if (this.active && Math.random() < (this.weapon?.trailChance ?? 0.42)) {
            spawnParticle?.(this.x, this.y, this.trailColor, this.weapon?.trailSize ?? 1.5, 0, 0);
        }
        return result;
    }

    _handleCollision(eventBus, hitTank = null) {
        if (!this.active) return null;
        if (this.weapon?.onCollision) {
            const proceed = this.weapon.onCollision(this, eventBus, hitTank);
            if (proceed === false) return { type: 'customHandled' };
        }
        this.active = false;
        return {
            type: 'explode',
            x: this.x,
            y: this.y,
            hitTank,
            weaponId: this.typeId,
            terrainEffect: this.weapon?.terrainEffect || 'destroy',
            replaceDirt: !!this.weapon?.replaceDirt,
            // `??` not `||`: a weapon with damage 0 (Tracer, Dirtball) must really deal 0.
            expRadius: this.weapon?.expRadius ?? 30,
            damage: this.weapon?.damage ?? 15,
            launchAngle: this.launchAngle,
            launchPower: this.launchPower,
            tracerOffset: this.tracerOffset,
            owner: this.owner,
            cameraShake: this.weapon?.cameraShake || 0,
        };
    }

    draw(ctx) {
        if (!this.active || this.radius === 0) return;
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
        ctx.fillStyle = this.color;
        ctx.shadowBlur = this.weapon?.glow ?? 10;
        ctx.shadowColor = this.color;
        ctx.fill();
        ctx.shadowBlur = 0;
    }
}
