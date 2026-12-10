// ==========================================
// GAME SCENE — Main gameplay orchestrator. Owns all entities and wires systems.
// Mirrors original game.js logic but with no globals and event-driven UI.
// ==========================================

import { Terrain } from '../entities/Terrain.js';
import { Tank } from '../entities/Tank.js';
import { Projectile } from '../entities/Projectile.js';
import { Particle, FloatingText } from '../entities/Particle.js';
import {
    MAX_HP, MAX_FUEL, MAX_PARTICLES, MAX_TEXTS, TANK_WIDTH, TANK_HEIGHT
} from '../utils/constants.js';

const FIXED_STEP_MS = 1000 / 60;

export class GameScene {
    constructor(canvasManager, eventBus, stateManager, terrainSystem, renderSystem, inputSystem, uiSystem, audioSystem, weaponSystem) {
        this.canvasManager = canvasManager;
        this.eventBus = eventBus;
        this.stateManager = stateManager;
        this.terrainSystem = terrainSystem;
        this.renderSystem = renderSystem;
        this.inputSystem = inputSystem;
        this.uiSystem = uiSystem;
        this.audioSystem = audioSystem;
        this.weaponSystem = weaponSystem;

        this.terrain = new Terrain(eventBus);
        this.tanks = [];
        this.projectiles = [];
        this.particles = [];
        this.texts = [];
        this.currentPlayer = 0;
        this._inputUnsubs = [];
        this._weaponUnsubs = [];
        this._timeouts = [];
        this._accumulator = 0;
        this._turnEndRequested = false;
        this._turnAdvanceScheduled = false;
        this.canvasManager.setResizeCallback((w, h) => {
            const oldH = this.terrain.height || h;
            const ratio = this.terrain.resize(w, h);
            if (ratio) {
                this.tanks.forEach(t => {
                    t.x = Math.max(TANK_WIDTH / 2, Math.min(w - TANK_WIDTH / 2, t.x * ratio));
                    t.vx = 0;
                    if (t.buried) t.y = t.y * h / oldH;
                    t.settleOnTerrain();
                });
            }
            this.terrainSystem.handleResize();
        });
    }

    async start() {
        this.dispose();
        this._accumulator = 0;

        this.uiSystem.buildWeaponSelect(this.weaponSystem.getAllVisible());
        await this.audioSystem.init();
        this.terrainSystem.init();
        this.terrain.generate(this.canvasManager.width, this.canvasManager.height);
        this.terrainSystem.markDirty(); // NEW: invalidate old cache so new terrain is rendered
        this.tanks = [
            new Tank(this.canvasManager.width * 0.15, '#ff2222', true, this.eventBus),
            new Tank(this.canvasManager.width * 0.85, '#2266ff', false, this.eventBus),
        ];
        this.tanks.forEach(t => t.setTerrain(this.terrain));
        this.tanks.forEach(t => t.settleOnTerrain());
        this.uiSystem.updateHealthBars(this.tanks);

        this.currentPlayer = 0;
        this.projectiles = [];
        this.particles = [];
        this.texts = [];
        this._fireZones = [];   // Napalm fire zones that damage over time
        this._turnEndRequested = false;
        this._turnAdvanceScheduled = false;
        this.stateManager.transition('playing');
        this.audioSystem.stopMusic();
        this.audioSystem.startMusic();
        this._bindInput();
        this._bindWeaponEvents();
        this.eventBus.emit('game:started');
        this.startTurn();
    }

    _bindInput() {
        this.inputSystem.bindDOMButtons();
        this._inputUnsubs = [
            this.eventBus.on('input:fire', () => this._onFire()),
            this.eventBus.on('input:moveLeft', () => this._onMove(-1)),
            this.eventBus.on('input:moveRight', () => this._onMove(1)),
            this.eventBus.on('input:angleUp', () => this._adjustAngle(1)),
            this.eventBus.on('input:angleDown', () => this._adjustAngle(-1)),
            this.eventBus.on('input:powerUp', () => this._adjustPower(1)),
            this.eventBus.on('input:powerDown', () => this._adjustPower(-1)),
            this.eventBus.on('input:weaponChanged', ({ weapon }) => this._setWeapon(weapon)),
            this.eventBus.on('input:angleChanged', ({ value }) => this._setAngle(value)),
            this.eventBus.on('input:powerChanged', ({ value }) => this._setPower(value)),
        ];
    }

    _bindWeaponEvents() {
        this._weaponUnsubs = [
            this.eventBus.on('weapon:fireBurst', ({ tank, weapon, shots, label }) => {
                this.weaponSystem.playFire(weapon);
                shots.forEach(shot => {
                    if (shot.delay) {
                        const id = setTimeout(() => this._spawnProjectileFromTank(tank, shot.weaponId, shot.angle, shot.power, shot.options || {}), shot.delay);
                        this._timeouts.push(id);
                    } else {
                        this._spawnProjectileFromTank(tank, shot.weaponId, shot.angle, shot.power, shot.options || {});
                    }
                });
                if (label) this.texts.push(new FloatingText(tank.x, tank.y - 50, label, weapon.color || '#ffffff'));
            }),
            this.eventBus.on('weapon:jackhammerBounce', ({ projectile, weapon }) => {
                projectile.x = Math.max(0, Math.min(this.terrain.width - 1, projectile.x));
                projectile.y = this.terrain.getHeightAt(projectile.x) - projectile.radius - 1;
                this._createExplosion(projectile.x, projectile.y + 7, 10, 0, false);
                this.weaponSystem.playBounce(weapon);
            }),
            this.eventBus.on('weapon:bounce', ({ projectile, weapon }) => {
                projectile.y = this.terrain.getHeightAt(projectile.x) - projectile.radius - 1;
                this.weaponSystem.playBounce(weapon);
                for (let i = 0; i < 4; i++) this._spawnParticle(projectile.x, projectile.y, '#00ff70', 2);
            }),
            this.eventBus.on('weapon:pileDriver', ({ projectile, weapon }) => {
                this.renderSystem.cameraShake = Math.max(this.renderSystem.cameraShake, weapon.cameraShake);
                this.weaponSystem.playExplosion(weapon);
                for (let i = 0; i < 7; i++) {
                    this._createExplosion(projectile.x, projectile.y + i * 14, 15, i === 0 ? weapon.damage : 0, false);
                }
                this._requestTurnEnd(950);
            }),
            this.eventBus.on('weapon:dirtMover', ({ projectile, weapon }) => {
                this.renderSystem.cameraShake = Math.max(this.renderSystem.cameraShake, weapon.cameraShake);
                this.weaponSystem.playExplosion(weapon);
                this._carveDirectionalLine(projectile.x, projectile.y, projectile.vx, projectile.vy, weapon.expRadius, 9, weapon.damage);
                this._requestTurnEnd(1000);
            }),
            this.eventBus.on('weapon:crazyIvan', ({ projectile, target, weapon }) => {
                this.weaponSystem.playSpecial(weapon);
                const base = Math.atan2((target.y - 12) - projectile.y, target.x - projectile.x);
                for (let i = 0; i < 8; i++) {
                    const a = base + (Math.random() - 0.5) * Math.PI * 1.45;
                    const speed = 4.2 + Math.random() * 3.2;
                    this._spawnFreeProjectile(projectile.x, projectile.y, '_ivanbit', projectile.owner, {
                        vx: Math.cos(a) * speed,
                        vy: Math.sin(a) * speed,
                        minTravel: 0,
                    });
                }
            }),
            this.eventBus.on('weapon:spider', ({ projectile, weapon }) => {
                this.weaponSystem.playExplosion(weapon);
                const target = this._nearestEnemyFrom(projectile.x, projectile.y, projectile.owner).tank;
                if (target) {
                    for (let i = 0; i < 9; i++) {
                        const tx = target.x + (Math.random() - 0.5) * 52;
                        const ty = target.y - 16 + (Math.random() - 0.5) * 32;
                        this._drawParticleLine(projectile.x, projectile.y, tx, ty, '#d7f2ff', 10);
                        this._createExplosion(tx, ty, 8, 4, false);
                    }
                }
                this.texts.push(FloatingText.ring(projectile.x, projectile.y, 38));
                this._requestTurnEnd(1100);
            }),
            this.eventBus.on('weapon:hailStorm', ({ projectile, weapon }) => {
                this.weaponSystem.playSpecial(weapon);
                for (let i = 0; i < 18; i++) {
                    this._spawnFreeProjectile(projectile.x, projectile.y, '_hailbit', projectile.owner, {
                        vx: (Math.random() - 0.5) * 9,
                        vy: -(2 + Math.random() * 7),
                        minTravel: 0,
                    });
                }
            }),
            this.eventBus.on('weapon:hailBounce', ({ projectile }) => {
                projectile.y = this.terrain.getHeightAt(projectile.x) - projectile.radius - 1;
            }),
            this.eventBus.on('weapon:tunnel', ({ projectile, weapon, mode }) => {
                this.weaponSystem.playExplosion(weapon);
                if (mode === 'groundhog') {
                    const dir = Math.sign(projectile.vx) || (projectile.owner?.isP1 ? 1 : -1);
                    for (let i = 0; i < 12; i++) {
                        this._createExplosion(projectile.x + dir * i * 12, projectile.y + Math.sin(i * 0.7) * 10 + 8, 12, i === 11 ? weapon.damage : 0, false);
                    }
                    this._requestTurnEnd(1100);
                    return;
                }
                if (mode === 'worm') {
                    const dir = Math.sign(projectile.vx) || 1;
                    let lastX = projectile.x;
                    let lastY = projectile.y;
                    for (let i = 0; i < 11; i++) {
                        lastX = projectile.x + dir * i * 11;
                        lastY = projectile.y + Math.sin(i * 0.9) * 18 - i * 3;
                        this._createExplosion(lastX, lastY, 11, 0, false);
                    }
                    this._createExplosion(lastX, lastY, weapon.expRadius, weapon.damage, false);
                    this._requestTurnEnd(1150);
                    return;
                }
                const target = this._nearestEnemyFrom(projectile.x, projectile.y, projectile.owner).tank;
                const tx = target ? target.x : projectile.x + Math.sign(projectile.vx || 1) * 120;
                const steps = 12;
                for (let i = 0; i < steps; i++) {
                    const pct = i / (steps - 1);
                    const x = projectile.x + (tx - projectile.x) * pct;
                    const y = this.terrain.getHeightAt(x) + 8 - Math.sin(pct * Math.PI) * 36;
                    this._createExplosion(x, y, 11, 0, false);
                }
                this._createExplosion(tx, target ? target.y - TANK_HEIGHT : this.terrain.getHeightAt(tx) - 10, weapon.expRadius, weapon.damage, false);
                this._requestTurnEnd(1250);
            }),
            this.eventBus.on('weapon:sniper', ({ projectile, hitTank, weapon }) => {
                this.weaponSystem.playExplosion(weapon);
                if (hitTank) {
                    const dir = Math.sign(projectile.vx) || 1;
                    hitTank.vx += dir * 3.4;
                    hitTank.vy -= 2.2;
                    hitTank.takeDamage(weapon.damage);
                    this._spawnParticle(hitTank.x, hitTank.y - TANK_HEIGHT, '#00ffff', 6, dir * 3, -2);
                } else {
                    for (let i = 0; i < 5; i++) this._spawnParticle(projectile.x, projectile.y, '#bfefff', 2);
                }
                this._requestTurnEnd(700);
            }),
            this.eventBus.on('weapon:magicWall', ({ projectile, weapon }) => {
                this.weaponSystem.playExplosion(weapon);
                for (let i = 0; i < 9; i++) {
                    this._createDirtMound(projectile.x, projectile.y - i * 13, 20, 0);
                }
                this._requestTurnEnd(900);
            }),
            this.eventBus.on('weapon:dirtSlinger', ({ projectile, weapon }) => {
                this.weaponSystem.playExplosion(weapon);
                for (let i = 0; i < 6; i++) {
                    const offset = (i + 1) * 16;
                    this._createDirtMound(projectile.x - offset, projectile.y - offset * 0.7, weapon.expRadius, 0);
                    this._createDirtMound(projectile.x + offset, projectile.y - offset * 0.7, weapon.expRadius, 0);
                }
                this._requestTurnEnd(1100);
            }),
            this.eventBus.on('weapon:zapper', ({ projectile, target, weapon }) => {
                this.weaponSystem.playExplosion(weapon);
                target.takeDamage(16);
                this._drawParticleLine(projectile.x, projectile.y, target.x, target.y - TANK_HEIGHT, '#fff45c', 10);
            }),
            this.eventBus.on('weapon:chainReaction', ({ projectile, weapon }) => {
                this.weaponSystem.playExplosion(weapon);
                this.renderSystem.cameraShake = Math.max(this.renderSystem.cameraShake, weapon.cameraShake);
                for (let i = 0; i < 11; i++) {
                    const id = setTimeout(() => {
                        const angle = Math.random() * Math.PI * 2;
                        const dist = 12 + Math.random() * 78;
                        this._createExplosion(projectile.x + Math.cos(angle) * dist, projectile.y + Math.sin(angle) * dist, weapon.expRadius, i < 4 ? weapon.damage : 0, false);
                    }, i * 90);
                    this._timeouts.push(id);
                }
                this._requestTurnEnd(1600);
            }),
            this.eventBus.on('weapon:firecracker', ({ projectile, weapon }) => {
                this.weaponSystem.playExplosion(weapon);
                for (let i = -5; i <= 5; i++) {
                    const id = setTimeout(() => {
                        this._createExplosion(projectile.x + i * 14, projectile.y - Math.abs(i) * 2, weapon.expRadius, Math.abs(i) < 3 ? weapon.damage : 0, false);
                    }, (i + 5) * 45);
                    this._timeouts.push(id);
                }
                this._requestTurnEnd(1100);
            }),
            this.eventBus.on('weapon:shield', ({ tank, weapon }) => {
                this.audioSystem.playWeaponSound(weapon, 'fire');
                this.texts.push(new FloatingText(tank.x, tank.y - 40, 'SHIELD UP!', '#00ccff'));
                this.uiSystem.updateHealthBars(this.tanks);
                this.stateManager.transition('animating');
                this._requestTurnEnd(700);
            }),
            this.eventBus.on('weapon:scatterShot', ({ projectile, weapon }) => {
                this.weaponSystem.playSpecial(weapon);
                for (let i = -2; i <= 2; i++) {
                    this._spawnFreeProjectile(projectile.x, projectile.y, '_scatterbit', projectile.owner, {
                        vx: i * 1.9,
                        vy: -6.4 + Math.abs(i) * 0.8,
                        minTravel: 0,
                    });
                }
            }),
            this.eventBus.on('weapon:pineapple', ({ projectile, weapon }) => {
                this.weaponSystem.playSpecial(weapon);
                this._createExplosion(projectile.x, projectile.y, 12, 4, false);
                this._spawnRadialFragments(projectile, '_pinebit', 12, 4.8, 0.7);
            }),
            this.eventBus.on('weapon:cruiserStart', ({ projectile, weapon }) => {
                projectile.y = this.terrain.getHeightAt(projectile.x) - projectile.radius - 1;
                this.weaponSystem.playBounce(weapon);
            }),
            this.eventBus.on('weapon:cruiserDone', ({ projectile, weapon, explode, target }) => {
                if (explode) {
                    this.weaponSystem.playExplosion(weapon);
                    this._createExplosion(target ? target.x : projectile.x, target ? target.y - TANK_HEIGHT / 2 : projectile.y, weapon.expRadius, weapon.damage, false);
                }
                this._requestTurnEnd(explode ? 900 : 450);
            }),
            this.eventBus.on('weapon:napalm', ({ x, y, weapon }) => {
                this.renderSystem.cameraShake = Math.max(this.renderSystem.cameraShake, weapon.cameraShake);
                this.weaponSystem.playExplosion(weapon);
                this._createExplosion(x, y, weapon.expRadius, weapon.damage, false);
                for (let i = 0; i < 22; i++) {
                    const fx = Math.max(0, Math.min(this.terrain.width - 1, Math.round(x + (Math.random() - 0.5) * 140)));
                    const fy = this.terrain.getHeightAt(fx) - 3 - Math.random() * 16;
                    this._spawnFireParticle(fx, fy);
                    this._fireZones.push({ x: fx, y: fy, radius: 11 + Math.random() * 8, damage: 1.3, duration: 2.4, age: 0, tick: 0.28, nextTick: 0 });
                }
                this._requestTurnEnd(1750);
            }),
            this.eventBus.on('tank:damaged', ({ tank, amount }) => {
                this.texts.push(new FloatingText(tank.x, tank.y - 30, `-${Math.round(amount)}`, amount > 10 ? '#ff0000' : '#ffff00'));
                this.uiSystem.updateHealthBars(this.tanks);
            }),
            this.eventBus.on('tank:shieldHit', ({ tank, absorbed }) => {
                this.texts.push(new FloatingText(tank.x, tank.y - 45, `SHIELD -${Math.round(absorbed)}`, '#00ccff'));
                this.uiSystem.updateHealthBars(this.tanks);
            }),
            this.eventBus.on('tank:destroyed', ({ tank }) => {
                for (let i = 0; i < 30; i++) this._spawnParticle(tank.x, tank.y, tank.color, 5);
                this.audioSystem.playSFX('thud');
                this.renderSystem.cameraShake = 30;
                const id = setTimeout(() => {
                    this.audioSystem.stopMusic();
                    this.audioSystem.playSFX('win');
                    this._endGame();
                }, 1200);
                this._timeouts.push(id);
            }),
        ];
    }

    startTurn() {
        this.audioSystem.playSFX('turn');
        this.tanks[this.currentPlayer].resetFuel();
        this.uiSystem.updateHealthBars(this.tanks);
        this._syncUI();
        this.eventBus.emit('turn:started', { playerIndex: this.currentPlayer });
    }

    _requestTurnEnd(delay = 1000) {
        this._turnEndRequested = true;
        this._maybeAdvanceTurn(delay);
    }

    _maybeAdvanceTurn(delay = 1000) {
        if (!this.stateManager.is('animating') || !this._turnEndRequested || this._turnAdvanceScheduled) return;
        if (this.projectiles.some(p => p.active)) return;
        if (this._fireZones.length > 0) return;
        this._nextTurnDelayed(delay);
    }

    _nextTurnDelayed(delay = 1000) {
        if (this._turnAdvanceScheduled) return;
        this._turnAdvanceScheduled = true;
        const id = setTimeout(() => {
            this._turnAdvanceScheduled = false;
            this._turnEndRequested = false;
            if (this.tanks[0].hp <= 0 || this.tanks[1].hp <= 0) return;
            this.currentPlayer = (this.currentPlayer + 1) % 2;
            this.stateManager.transition('playing');
            this.startTurn();
        }, delay);
        this._timeouts.push(id);
    }

    _onFire() {
        if (!this.stateManager.is('playing')) return;
        const tank = this.tanks[this.currentPlayer];
        const result = this.weaponSystem.fire(tank, {
            spawnParticle: (x, y, c, s) => this._spawnParticle(x, y, c, s),
        });
        if (result.custom) {
            this.stateManager.transition('animating');
            // Custom weapons (shield, airstrike) handle their own sounds via event handlers
            return;
        }
        this.stateManager.transition('animating');
        this.weaponSystem.playFire(result.weapon);
        if (result.projectile) this.projectiles.push(result.projectile);
    }

    _onMove(dir) {
        if (!this.stateManager.is('playing')) return;
        const moved = this.tanks[this.currentPlayer].move(dir);
        if (moved) this._updateMoveButtons();
    }

    _adjustAngle(delta) {
        if (!this.stateManager.is('playing')) return;
        const t = this.tanks[this.currentPlayer];
        t.angle = Math.max(0, Math.min(180, t.angle + delta));
        this._syncUI();
    }

    _adjustPower(delta) {
        if (!this.stateManager.is('playing')) return;
        const t = this.tanks[this.currentPlayer];
        t.power = Math.max(10, Math.min(100, t.power + delta));
        this._syncUI();
    }

    _setWeapon(id) {
        this.tanks[this.currentPlayer].weapon = id;
        this._syncUI();
    }

    _setAngle(value) {
        this.tanks[this.currentPlayer].angle = value;
        this._syncUI();
    }

    _setPower(value) {
        this.tanks[this.currentPlayer].power = value;
        this._syncUI();
    }

    _syncUI() {
        const t = this.tanks[this.currentPlayer];
        this.uiSystem._syncControls(t.angle, t.power);
        this.uiSystem._setWeaponName(this.weaponSystem.getWeapon(t.weapon).name);
        this.uiSystem.setWeaponSelectValue(t.weapon);
        this._updateMoveButtons();
    }

    _updateMoveButtons() {
        const fuel = this.tanks[this.currentPlayer].fuel;
        this.uiSystem.setMoveButtonsEnabled(this.stateManager.is('playing'), fuel);
        this.uiSystem._updateFuel(fuel);
    }

    _barrelTip(tank, length = 25) {
        const rad = -tank.angle * Math.PI / 180;
        const pivotX = tank.x + Math.cos(tank.tilt) * 0 - Math.sin(tank.tilt) * (-(TANK_HEIGHT - 2));
        const pivotY = tank.y + Math.sin(tank.tilt) * 0 + Math.cos(tank.tilt) * (-(TANK_HEIGHT - 2));
        return {
            x: pivotX + Math.cos(rad) * length,
            y: pivotY + Math.sin(rad) * length,
        };
    }

    _spawnProjectileFromTank(tank, weaponId, angle = tank.angle, power = tank.power, options = {}) {
        const tip = this._barrelTip(tank);
        const weapon = this.weaponSystem.getWeapon(weaponId);
        this._spawnParticle(tip.x, tip.y, weapon.color || '#ffffaa', 8);
        this.projectiles.push(new Projectile(tip.x, tip.y, angle, power, weaponId, weapon, tank, options));
    }

    _spawnFreeProjectile(x, y, weaponId, owner, options = {}) {
        const weapon = this.weaponSystem.getWeapon(weaponId);
        this.projectiles.push(new Projectile(x, y, 0, 1, weaponId, weapon, owner, options));
    }

    _carveDirectionalLine(x, y, vx, vy, radius, steps, damage) {
        const mag = Math.hypot(vx, vy) || 1;
        const nx = vx / mag;
        const ny = vy / mag;
        for (let i = 0; i < steps; i++) {
            this._createExplosion(x + nx * i * radius * 0.9, y + ny * i * radius * 0.9, radius, i === 0 ? damage : 0, false);
        }
    }

    _spawnRadialFragments(projectile, weaponId, count, speed, jitter = 0) {
        for (let i = 0; i < count; i++) {
            const a = (Math.PI * 2 * i / count) + (Math.random() - 0.5) * jitter;
            this._spawnFreeProjectile(projectile.x, projectile.y, weaponId, projectile.owner, {
                vx: Math.cos(a) * (speed * (0.75 + Math.random() * 0.5)),
                vy: Math.sin(a) * (speed * (0.75 + Math.random() * 0.5)),
                minTravel: 0,
            });
        }
    }

    _nearestEnemyFrom(x, y, owner) {
        let best = null;
        let bestDist = Infinity;
        for (const t of this.tanks) {
            if (t.hp <= 0 || t === owner) continue;
            const dist = Math.hypot(t.x - x, t.y - y);
            if (dist < bestDist) {
                best = t;
                bestDist = dist;
            }
        }
        return { tank: best, dist: bestDist };
    }

    _drawParticleLine(x1, y1, x2, y2, color, points = 10) {
        for (let i = 0; i < points; i++) {
            const pct = points <= 1 ? 1 : i / (points - 1);
            this._spawnParticle(x1 + (x2 - x1) * pct, y1 + (y2 - y1) * pct, color, 2, 0, 0);
        }
    }

    // Tracer: print the angle and power of the shot where it landed (like the original).
    _showTracerReadout(x, y, angle, power) {
        const ft = new FloatingText(x, y - 14, `${Math.round(angle)}\u00b0 / ${Math.round(power)}`, '#93e7ff');
        ft.rate = 0.004;   // ~4 s on screen
        ft.rise = 12;
        ft.outline = true;
        this.texts.push(ft);
        if (this.texts.length > MAX_TEXTS) this.texts.splice(0, this.texts.length - MAX_TEXTS);
    }

    _createDirtMound(x, y, radius, damage, playSound = true) {
        if (playSound) this.audioSystem.playSFX('thud');
        this.terrain.build(x, y, radius);
        this.terrainSystem.markDirty();
        // Any tank the new pile rises over gets buried where it stands (not pushed away/up).
        this.tanks.forEach(t => {
            if (t.hp <= 0 || Math.abs(t.x - x) > radius + TANK_WIDTH / 2) return;
            t.buryIfCovered();
        });
        // Dirt-colored particles
        for (let i = 0; i < 16; i++) {
            this._spawnParticle(x, y, Math.random() > 0.5 ? '#8b5a2b' : '#5c3a1b', Math.random() * 4 + 2);
        }
        this.texts.push(FloatingText.ring(x, y, radius));
        if (this.texts.length > MAX_TEXTS) this.texts.splice(0, this.texts.length - MAX_TEXTS);
        if (damage <= 0) return;
        // Damage tanks on the mound (full damage since it's a direct hit area)
        this.tanks.forEach(t => {
            if (t.hp <= 0) return;
            const dist = Math.hypot(t.x - x, (t.y - TANK_HEIGHT / 2) - y);
            if (dist < radius + TANK_WIDTH / 2) {
                t.takeDamage(Math.max(1, damage * (1 - dist / (radius + TANK_WIDTH / 2))));
            }
        });
    }

    _createExplosion(x, y, radius, maxDamage, playSound = true) {
        if (playSound) this.audioSystem.playSFX('thud');
        this.terrain.destroy(x, y, radius);
        this.terrainSystem.markDirty();
        for (let i = 0; i < Math.min(24, Math.max(8, Math.floor(radius / 3))); i++) {
            this._spawnParticle(x, y, Math.random() > 0.5 ? '#ff5500' : '#ffff00', Math.random() * 5 + 2);
        }
        this.texts.push(FloatingText.ring(x, y, radius));
        if (this.texts.length > MAX_TEXTS) this.texts.splice(0, this.texts.length - MAX_TEXTS);
        if (maxDamage <= 0) return;
        this.tanks.forEach(t => {
            if (t.hp <= 0) return;
            const dist = Math.hypot(t.x - x, (t.y - TANK_HEIGHT / 2) - y);
            if (dist < radius + TANK_WIDTH / 2) {
                t.takeDamage(Math.max(1, maxDamage * (1 - dist / (radius + TANK_WIDTH / 2))));
            }
        });
    }

    _spawnParticle(x, y, color, size, vx = null, vy = null) {
        if (this.particles.length >= MAX_PARTICLES) this.particles.splice(0, this.particles.length - MAX_PARTICLES + 1);
        this.particles.push(new Particle(x, y, color, size, vx, vy));
    }

    _spawnFireParticle(x, y) {
        this.particles.push(new Particle(
            x, y,
            Math.random() > 0.5 ? '#ff4400' : '#ffaa00',
            Math.random() * 5 + 2,
            (Math.random() - 0.5) * 4,
            -(Math.random() * 3 + 1)
        ));
    }

    _endGame() {
        this.stateManager.transition('gameover');
        const winner = this.tanks[0].hp > 0 ? { text: 'PLAYER 1', color: '#ff5555' } : { text: 'PLAYER 2', color: '#55aaff' };
        this.eventBus.emit('game:over', { winner });
    }

    // Physics runs at a fixed 60 Hz regardless of display refresh rate (previously every
    // update advanced one frame's worth of motion, so 144 Hz screens played 2.4x faster).
    update(deltaMs) {
        if (this.stateManager.is('menu')) return;
        this._accumulator = Math.min((this._accumulator || 0) + deltaMs, FIXED_STEP_MS * 5);
        while (this._accumulator >= FIXED_STEP_MS - 0.5) {
            this._step(FIXED_STEP_MS);
            this._accumulator -= FIXED_STEP_MS;
        }
    }

    _step(deltaMs) {
        if (this.terrain.updateMelt(deltaMs)) this.terrainSystem.markDirty();

        this.tanks.forEach(t => t.update());

        // Projectiles
        for (let i = this.projectiles.length - 1; i >= 0; i--) {
            const p = this.projectiles[i];
            const result = p.update(this.terrain, this.tanks, this.eventBus, (x, y, c, s, vx, vy) => this._spawnParticle(x, y, c, s, vx, vy));
            if (!p.active) {
                this.projectiles.splice(i, 1);
                if (result) this._handleProjectileResult(result);
            }
        }

        // Particles
        for (let i = this.particles.length - 1; i >= 0; i--) {
            const p = this.particles[i];
            p.update(0.2); // GRAVITY
            if (p.life <= 0) this.particles.splice(i, 1);
        }

        // Texts
        for (let i = this.texts.length - 1; i >= 0; i--) {
            this.texts[i].update();
            if (this.texts[i].age >= 1) this.texts.splice(i, 1);
        }

        // Fire zones (Napalm damage over time)
        const dt = deltaMs / 1000;
        for (let i = this._fireZones.length - 1; i >= 0; i--) {
            const fz = this._fireZones[i];
            fz.age += dt;
            if (fz.age >= fz.duration) {
                this._fireZones.splice(i, 1);
                continue;
            }
            if (fz.age >= (fz.nextTick ?? 0)) {
                fz.nextTick = (fz.nextTick ?? 0) + (fz.tick ?? 0.3);
                this.tanks.forEach(t => {
                    if (t.hp <= 0) return;
                    const dist = Math.hypot(t.x - fz.x, t.y - fz.y);
                    if (dist < fz.radius + TANK_WIDTH / 2) {
                        t.takeDamage(fz.damage);
                    }
                });
            }
            if (Math.random() > 0.3) {
                this._spawnFireParticle(
                    fz.x + (Math.random() - 0.5) * fz.radius,
                    fz.y + (Math.random() - 0.5) * fz.radius * 0.4
                );
            }
        }
        this._maybeAdvanceTurn(900);
    }

    _handleProjectileResult(result) {
        if (result.type === 'explode') {
            if (result.cameraShake) this.renderSystem.cameraShake = Math.max(this.renderSystem.cameraShake, result.cameraShake);
            const weapon = this.weaponSystem.getWeapon(result.weaponId || 'dirtball');
            this.weaponSystem.playExplosion(weapon);
            const expX = result.hitTank ? result.hitTank.x : result.x;
            const expY = result.hitTank ? result.hitTank.y - TANK_HEIGHT / 2 : result.y;
            if (result.terrainEffect === 'build') {
                this._createDirtMound(expX, expY, result.expRadius, result.damage, false);
            } else {
                this._createExplosion(expX, expY, result.expRadius, result.damage, false);
            }
            if (result.weaponId === 'tracer') this._showTracerReadout(expX, expY, result.launchAngle, result.launchPower);
            this._requestTurnEnd(900);
        } else if (result.type === 'outOfBounds') {
            this._requestTurnEnd(450);
        }
    }

    draw() {
        this.renderSystem.clear();
        this.renderSystem.applyCameraShake();
        this.terrainSystem.render(this.terrain);
        this.tanks.forEach(t => t.draw(this.canvasManager.ctx, t === this.tanks[this.currentPlayer], this.stateManager.is('playing')));
        this.projectiles.forEach(p => p.draw(this.canvasManager.ctx));
        this.particles.forEach(p => p.draw(this.canvasManager.ctx));
        this.texts.forEach(t => t.draw(this.canvasManager.ctx));
        this.renderSystem.restoreCamera();
    }

    dispose() {
        for (const id of this._timeouts) clearTimeout(id);
        this._timeouts = [];
        for (const u of this._inputUnsubs) u();
        for (const u of this._weaponUnsubs) u();
        this.inputSystem.dispose();
    }
}
