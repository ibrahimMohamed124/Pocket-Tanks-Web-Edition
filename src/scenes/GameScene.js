// ==========================================
// GAME SCENE — Main gameplay orchestrator. Owns all entities and wires systems.
// Mirrors original game.js logic but with no globals and event-driven UI.
// ==========================================

import { Terrain } from '../entities/Terrain.js';
import { Tank } from '../entities/Tank.js';
import { Projectile } from '../entities/Projectile.js';
import { Particle, FloatingText } from '../entities/Particle.js';
import {
    MAX_PARTICLES, MAX_PROJECTILES, MAX_TEXTS, HAIL_PELLET_COUNT, TANK_WIDTH, TANK_HEIGHT, TANK_UI_GAP
} from '../utils/constants.js';
import { MatchRules } from '../rules/MatchRules.js';
import { consumeFixedSteps } from '../utils/FixedStepClock.js';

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
        this._pendingProjectileSpawns = [];
        this.particles = [];
        this.texts = [];
        this.currentPlayer = 0;
        this._inputUnsubs = [];
        this._weaponUnsubs = [];
        this._timeouts = [];
        this._accumulator = 0;
        this._turnEndRequested = false;
        this._turnAdvanceScheduled = false;
        this._pendingShots = 0;
        this.matchRules = null;
        this.canvasManager.setResizeCallback((w, h) => {
            const oldHeight = this.terrain.height || h;
            const ratio = this.terrain.resize(w, h);
            if (ratio) {
                const scaleY = h / oldHeight;
                this._syncTankPlayfieldBounds();
                this.tanks.forEach(t => {
                    t.x = Math.max(TANK_WIDTH / 2, Math.min(w - TANK_WIDTH / 2, t.x * ratio));
                    t.vx = 0;
                    if (t.buried) t.y *= scaleY;
                    t.settleOnTerrain();
                });
                this._resizeActiveEntities(ratio, scaleY);
            }
            this.terrainSystem.handleResize();
        });
    }

    // Read the control bar's live position so tanks stop above it on every screen size.
    // The canvas is full-screen, while the bottom controls are a responsive DOM overlay.
    _syncTankPlayfieldBounds() {
        let bottomY = Number.isFinite(this.canvasManager.height)
            ? this.canvasManager.height
            : Infinity;

        const bottomBar = globalThis.document?.getElementById?.('bottom-bar');
        const barRect = bottomBar?.getBoundingClientRect?.();
        if (barRect && barRect.height > 0 && Number.isFinite(barRect.top)) {
            const canvasRect = this.canvasManager.canvas?.getBoundingClientRect?.();
            const canvasTop = Number.isFinite(canvasRect?.top) ? canvasRect.top : 0;
            bottomY = Math.min(bottomY, barRect.top - canvasTop);
        }

        if (!Number.isFinite(bottomY)) return;
        const safeBottomY = Math.max(0, bottomY - TANK_UI_GAP);
        this.tanks.forEach(tank => tank.setPlayfieldBottomY?.(safeBottomY));
    }

    // Keep every live world-space effect aligned with the resized terrain. Scaling
    // projectile velocity as well as position prevents a resize mid-flight from
    // changing the shell's direction or leaving its previous-position sweep behind.
    _resizeActiveEntities(scaleX, scaleY) {
        const scaleRadius = Math.min(scaleX, scaleY);
        const scalePoint = entity => {
            if (!entity) return;
            for (const key of ['x', 'prevX', '_spawnX']) {
                if (Number.isFinite(entity[key])) entity[key] *= scaleX;
            }
            for (const key of ['y', 'prevY', '_spawnY']) {
                if (Number.isFinite(entity[key])) entity[key] *= scaleY;
            }
        };

        for (const projectile of this.projectiles) {
            scalePoint(projectile);
            if (Number.isFinite(projectile.vx)) projectile.vx *= scaleX;
            if (Number.isFinite(projectile.vy)) projectile.vy *= scaleY;
            if (Number.isFinite(projectile.radius)) projectile.radius *= scaleRadius;
            if (Number.isFinite(projectile._minTravel)) projectile._minTravel *= scaleRadius;
            if (Number.isFinite(projectile.distance)) projectile.distance *= scaleRadius;
        }

        for (const particle of this.particles) {
            scalePoint(particle);
            if (Number.isFinite(particle.vx)) particle.vx *= scaleX;
            if (Number.isFinite(particle.vy)) particle.vy *= scaleY;
            if (Number.isFinite(particle.size)) particle.size *= scaleRadius;
        }

        for (const text of this.texts) {
            scalePoint(text);
            if (Number.isFinite(text.radius)) text.radius *= scaleRadius;
            if (Number.isFinite(text.rise)) text.rise *= scaleY;
        }

        for (const fireZone of this._fireZones || []) {
            scalePoint(fireZone);
            if (Number.isFinite(fireZone.radius)) fireZone.radius *= scaleRadius;
        }
    }

    async start(loadouts) {
        this.dispose();
        this._accumulator = 0;
        this.matchRules = new MatchRules(loadouts);

        await this.audioSystem.init();
        this.terrainSystem.init();
        this.terrain.generate(this.canvasManager.width, this.canvasManager.height);
        this.terrainSystem.markDirty();
        this.tanks = [
            new Tank(this.canvasManager.width * 0.15, '#ff2222', true, this.eventBus),
            new Tank(this.canvasManager.width * 0.85, '#2266ff', false, this.eventBus),
        ];
        this.tanks.forEach(tank => tank.setTerrain(this.terrain));
        this._syncTankPlayfieldBounds();
        this.tanks.forEach(tank => tank.settleOnTerrain());

        this.currentPlayer = 0;
        this.projectiles = [];
        this.particles = [];
        this.texts = [];
        this._fireZones = [];
        this._pendingShots = 0;
        this._pendingProjectileSpawns = [];
        this._turnEndRequested = false;
        this._turnAdvanceScheduled = false;
        this.stateManager.transition('playing');
        this.audioSystem.stopMusic();
        this.audioSystem.startMusic();
        this._bindInput();
        this._bindWeaponEvents();
        this.uiSystem.updateScoreboard(this.matchRules);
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
                        this._pendingShots += 1;
                        const id = setTimeout(() => {
                            this._pendingShots = Math.max(0, this._pendingShots - 1);
                            this._spawnProjectileFromTank(tank, shot.weaponId, shot.angle, shot.power, shot.options || {});
                            this._maybeAdvanceTurn(500);
                        }, shot.delay);
                        this._timeouts.push(id);
                    } else {
                        this._spawnProjectileFromTank(tank, shot.weaponId, shot.angle, shot.power, shot.options || {});
                    }
                });
                if (label) this.texts.push(new FloatingText(tank.x, tank.y - 50, label, weapon.color || '#ffffff'));
                // A burst can be rejected when the projectile cap is saturated. Request
                // turn completion up front so a weapon never leaves the match stuck waiting
                // for an impact that will never happen. Active/pending shots still gate it.
                this._requestTurnEnd(900);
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
                    this._createExplosion(projectile.x, projectile.y + i * 14, 15, i === 0 ? weapon.damage : 0, false, projectile.owner);
                }
                this._requestTurnEnd(950);
            }),
            this.eventBus.on('weapon:dirtMover', ({ projectile, weapon }) => {
                this.renderSystem.cameraShake = Math.max(this.renderSystem.cameraShake, weapon.cameraShake);
                this.weaponSystem.playExplosion(weapon);
                this._carveDirectionalLine(projectile.x, projectile.y, projectile.vx, projectile.vy, weapon.expRadius, 9, weapon.damage, projectile.owner);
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
                this._requestTurnEnd(900);
            }),
            this.eventBus.on('weapon:spider', ({ projectile, weapon }) => {
                this.weaponSystem.playExplosion(weapon);
                const target = this._nearestEnemyFrom(projectile.x, projectile.y, projectile.owner).tank;
                if (target) {
                    for (let i = 0; i < 9; i++) {
                        const tx = target.x + (Math.random() - 0.5) * 52;
                        const ty = target.y - 16 + (Math.random() - 0.5) * 32;
                        this._drawParticleLine(projectile.x, projectile.y, tx, ty, '#d7f2ff', 10);
                        this._createExplosion(tx, ty, 8, 4, false, projectile.owner);
                    }
                }
                this.texts.push(FloatingText.ring(projectile.x, projectile.y, 38));
                this._requestTurnEnd(1100);
            }),
            this.eventBus.on('weapon:hailStorm', ({ projectile, weapon, pelletCount = HAIL_PELLET_COUNT }) => {
                this.weaponSystem.playSpecial(weapon);
                for (let i = 0; i < pelletCount; i++) {
                    const spread = (Math.random() - 0.5) * 18;
                    this._spawnFreeProjectile(projectile.x + spread, projectile.y - Math.random() * 18, '_hailbit', projectile.owner, {
                        vx: (Math.random() - 0.5) * 10,
                        vy: -(1 + Math.random() * 6),
                        minTravel: 0,
                    });
                }
                this._requestTurnEnd(1000);
            }),
            this.eventBus.on('weapon:hailBounce', ({ projectile }) => {
                projectile.y = this.terrain.getHeightAt(projectile.x) - projectile.radius - 1;
            }),
            this.eventBus.on('weapon:tunnel', ({ projectile, weapon, mode }) => {
                this.weaponSystem.playExplosion(weapon);
                if (mode === 'groundhog') {
                    const dir = Math.sign(projectile.vx) || (projectile.owner?.isP1 ? 1 : -1);
                    for (let i = 0; i < 12; i++) {
                        this._createExplosion(projectile.x + dir * i * 12, projectile.y + Math.sin(i * 0.7) * 10 + 8, 12, i === 11 ? weapon.damage : 0, false, projectile.owner);
                    }
                    this._requestTurnEnd(1100);
                    return;
                }
                const dir = Math.sign(projectile.vx) || (projectile.owner?.isP1 ? 1 : -1);
                const target = mode === 'homingworm'
                    ? this._nearestEnemyFrom(projectile.x, projectile.y, projectile.owner).tank
                    : null;
                const tx = target ? target.x : projectile.x + dir * 150;
                const steps = Math.max(12, Math.ceil(Math.abs(tx - projectile.x) / 10));
                let lastX = projectile.x;
                for (let i = 0; i < steps; i++) {
                    const pct = i / Math.max(1, steps - 1);
                    const x = projectile.x + (tx - projectile.x) * pct;
                    lastX = x;
                    const surface = this.terrain.getHeightAt(x);
                    // The worm travels below the surface, carving a real tunnel.
                    const y = surface + (mode === 'homingworm' ? 9 + Math.sin(pct * Math.PI) * 4 : 12);
                    this._createExplosion(x, y, 10, 0, false, projectile.owner);
                }
                if (target) {
                    // Homing Worm rises when it reaches the column beneath the target.
                    this._createExplosion(target.x, target.y - TANK_HEIGHT / 2, weapon.expRadius, weapon.damage, false, projectile.owner);
                } else {
                    this._createExplosion(lastX, this.terrain.getHeightAt(lastX) - 10, weapon.expRadius, weapon.damage, false, projectile.owner);
                }
                this._requestTurnEnd(mode === 'worm' ? 1100 : 1250);
            }),
            this.eventBus.on('weapon:sniper', ({ projectile, hitTank, weapon }) => {
                this.weaponSystem.playExplosion(weapon);
                if (hitTank) {
                    const dir = Math.sign(projectile.vx) || 1;
                    hitTank.vx += dir * 3.4;
                    hitTank.vy -= 2.2;
                    hitTank.takeDamage(weapon.damage, projectile.owner);
                    this._spawnParticle(hitTank.x, hitTank.y - TANK_HEIGHT, '#00ffff', 6, dir * 3, -2);
                } else {
                    for (let i = 0; i < 5; i++) this._spawnParticle(projectile.x, projectile.y, '#bfefff', 2);
                }
                this._requestTurnEnd(700);
            }),
            this.eventBus.on('weapon:magicWall', ({ projectile, weapon }) => {
                this.weaponSystem.playExplosion(weapon);
                for (let i = 0; i < 9; i++) {
                    this._createDirtMound(projectile.x, projectile.y - i * 13, 20, 0, false, projectile.owner);
                }
                this._requestTurnEnd(900);
            }),
            this.eventBus.on('weapon:dirtSlinger', ({ projectile, weapon }) => {
                this.weaponSystem.playExplosion(weapon);
                for (let i = 0; i < 6; i++) {
                    const offset = (i + 1) * 16;
                    this._createDirtMound(projectile.x - offset, projectile.y - offset * 0.7, weapon.expRadius, 0, false, projectile.owner);
                    this._createDirtMound(projectile.x + offset, projectile.y - offset * 0.7, weapon.expRadius, 0, false, projectile.owner);
                }
                this._requestTurnEnd(1100);
            }),
            this.eventBus.on('weapon:zapper', ({ projectile, target, weapon }) => {
                this.weaponSystem.playExplosion(weapon);
                target.takeDamage(weapon.damage, projectile.owner);
                this._drawParticleLine(projectile.x, projectile.y, target.x, target.y - TANK_HEIGHT, '#fff45c', 10);
                this._requestTurnEnd(650);
            }),
            this.eventBus.on('weapon:chainReaction', ({ projectile, weapon }) => {
                this.weaponSystem.playExplosion(weapon);
                this.renderSystem.cameraShake = Math.max(this.renderSystem.cameraShake, weapon.cameraShake);
                for (let i = 0; i < 11; i++) {
                    const id = setTimeout(() => {
                        const angle = Math.random() * Math.PI * 2;
                        const dist = 12 + Math.random() * 78;
                        this._createExplosion(projectile.x + Math.cos(angle) * dist, projectile.y + Math.sin(angle) * dist, weapon.expRadius, i < 4 ? weapon.damage : 0, false, projectile.owner);
                    }, i * 90);
                    this._timeouts.push(id);
                }
                this._requestTurnEnd(1600);
            }),
            this.eventBus.on('weapon:firecracker', ({ projectile, weapon }) => {
                this.weaponSystem.playExplosion(weapon);
                for (let i = -5; i <= 5; i++) {
                    const id = setTimeout(() => {
                        this._createExplosion(projectile.x + i * 14, projectile.y - Math.abs(i) * 2, weapon.expRadius, Math.abs(i) < 3 ? weapon.damage : 0, false, projectile.owner);
                    }, (i + 5) * 45);
                    this._timeouts.push(id);
                }
                this._requestTurnEnd(1100);
            }),
            this.eventBus.on('weapon:shield', ({ tank, weapon }) => {
                this.audioSystem.playWeaponSound(weapon, 'fire');
                this.texts.push(new FloatingText(tank.x, tank.y - 40, 'SHIELD UP!', '#00ccff'));
                this.stateManager.is('playing') && this.stateManager.transition('animating');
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
                this._requestTurnEnd(900);
            }),
            this.eventBus.on('weapon:pineapple', ({ projectile, weapon, target, proximity }) => {
                this.weaponSystem.playSpecial(weapon);
                const nearTarget = target || this._nearestEnemyFrom(projectile.x, projectile.y, projectile.owner).tank;
                const isNear = proximity || (nearTarget && Math.hypot(nearTarget.x - projectile.x, nearTarget.y - projectile.y) <= 82);
                if (isNear) {
                    this._createExplosion(projectile.x, projectile.y, 12, 4, false, projectile.owner);
                    this._spawnRadialFragments(projectile, '_pinebit', 24, 5.2, 0.7);
                } else {
                    this._createExplosion(projectile.x, projectile.y, weapon.expRadius, weapon.damage, false, projectile.owner);
                }
                this._requestTurnEnd(850);
            }),
            this.eventBus.on('weapon:cruiserStart', ({ projectile, weapon }) => {
                projectile.y = this.terrain.getHeightAt(projectile.x) - projectile.radius - 1;
                this.weaponSystem.playBounce(weapon);
            }),
            this.eventBus.on('weapon:cruiserDone', ({ projectile, weapon, explode, target }) => {
                if (explode) {
                    this.weaponSystem.playExplosion(weapon);
                    this._createExplosion(target ? target.x : projectile.x, target ? target.y - TANK_HEIGHT / 2 : projectile.y, weapon.expRadius, weapon.damage, false, projectile.owner);
                }
                this._requestTurnEnd(explode ? 900 : 450);
            }),
            this.eventBus.on('weapon:napalm', ({ x, y, weapon, owner }) => {
                this.renderSystem.cameraShake = Math.max(this.renderSystem.cameraShake, weapon.cameraShake);
                this.weaponSystem.playExplosion(weapon);
                this._createExplosion(x, y, weapon.expRadius, weapon.damage, false, owner);
                for (let i = 0; i < 22; i++) {
                    const fx = Math.max(0, Math.min(this.terrain.width - 1, Math.round(x + (Math.random() - 0.5) * 140)));
                    const fy = this.terrain.getHeightAt(fx) - 3 - Math.random() * 16;
                    this._spawnFireParticle(fx, fy);
                    this._fireZones.push({ x: fx, y: fy, radius: 11 + Math.random() * 8, damage: 1.3, duration: 2.4, age: 0, tick: 0.28, nextTick: 0, owner });
                }
                this._requestTurnEnd(1750);
            }),
            this.eventBus.on('tank:damaged', ({ tank, amount, source }) => {
                if (this.matchRules && source) {
                    const sourceIndex = source.isP1 ? 0 : 1;
                    const targetIndex = tank.isP1 ? 0 : 1;
                    this.matchRules.recordImpact(sourceIndex, targetIndex, amount);
                    this.uiSystem.updateScoreboard(this.matchRules);
                }
                this.texts.push(new FloatingText(tank.x, tank.y - 30, `${source === tank ? '-' : '+'}${Math.round(amount)}`, source === tank ? '#ff8844' : '#ffff00'));
                if (this.texts.length > MAX_TEXTS) this.texts.splice(0, this.texts.length - MAX_TEXTS);
            }),
            this.eventBus.on('tank:shieldHit', ({ tank, absorbed }) => {
                this.texts.push(new FloatingText(tank.x, tank.y - 45, `SHIELD -${Math.round(absorbed)}`, '#00ccff'));
                if (this.texts.length > MAX_TEXTS) this.texts.splice(0, this.texts.length - MAX_TEXTS);
            }),
        ];
    }

    startTurn() {
        const tank = this.tanks[this.currentPlayer];
        this.audioSystem.playSFX('turn');
        const available = this.matchRules.availableWeapons(this.currentPlayer)
            .map(id => this.weaponSystem.getWeapon(id));
        this.uiSystem.buildWeaponSelect(available);
        if (!available.some(weapon => weapon.id === tank.weapon)) {
            tank.weapon = available[0]?.id || 'singleshot';
        }
        this.inputSystem.setEnabled(true);
        this.uiSystem.updateScoreboard(this.matchRules);
        this._syncUI();
        this.eventBus.emit('turn:started', { playerIndex: this.currentPlayer });
    }

    _requestTurnEnd(delay = 1000) {
        this._turnEndRequested = true;
        this._maybeAdvanceTurn(delay);
    }

    _maybeAdvanceTurn(delay = 1000) {
        if (!this.stateManager.is('animating') || !this._turnEndRequested || this._turnAdvanceScheduled) return;
        if (this.projectiles.some(projectile => projectile.active)) return;
        if (this._pendingShots > 0 || this._pendingProjectileSpawns?.length > 0 || this._fireZones.length > 0) return;
        this._nextTurnDelayed(delay);
    }

    _nextTurnDelayed(delay = 1000) {
        if (this._turnAdvanceScheduled) return;
        this._turnAdvanceScheduled = true;
        const id = setTimeout(() => {
            this._turnAdvanceScheduled = false;
            this._turnEndRequested = false;
            if (!this.matchRules.recordShot()) return;
            this.uiSystem.updateScoreboard(this.matchRules);
            if (this.matchRules.complete) {
                this._endGame();
                return;
            }
            this.currentPlayer = this.matchRules.currentPlayer;
            this.stateManager.transition('playing');
            this.startTurn();
        }, delay);
        this._timeouts.push(id);
    }

    _onFire() {
        if (!this.stateManager.is('playing') || !this.matchRules) return;
        const tank = this.tanks[this.currentPlayer];
        const weaponId = tank.weapon;
        if (!this.matchRules.hasWeapon(this.currentPlayer, weaponId)) return;
        const result = this.weaponSystem.fire(tank, {
            spawnParticle: (x, y, color, size) => this._spawnParticle(x, y, color, size),
        });
        if (!this.matchRules.consumeWeapon(this.currentPlayer, weaponId)) return;
        this.inputSystem.setEnabled(false);
        if (result.custom) {
            if (this.stateManager.is('playing')) this.stateManager.transition('animating');
            return;
        }
        if (this.stateManager.is('playing')) this.stateManager.transition('animating');
        this.weaponSystem.playFire(result.weapon);
        if (result.projectile) this.projectiles.push(result.projectile);
    }

    _onMove(dir) {
        if (!this.stateManager.is('playing') || !this.matchRules) return;
        const moved = this.tanks[this.currentPlayer].move(dir);
        if (moved) {
            this.matchRules.consumeMove(this.currentPlayer);
            this.uiSystem.updateScoreboard(this.matchRules);
            this._updateMoveButtons();
        }
    }

    _adjustAngle(delta) {
        if (!this.stateManager.is('playing')) return;
        const tank = this.tanks[this.currentPlayer];
        tank.angle = (tank.angle + delta + 360) % 360;
        this._syncUI();
    }

    _adjustPower(delta) {
        if (!this.stateManager.is('playing')) return;
        const tank = this.tanks[this.currentPlayer];
        tank.power = Math.max(1, Math.min(100, tank.power + delta));
        this._syncUI();
    }

    _setWeapon(id) {
        if (!this.stateManager.is('playing') || !this.matchRules?.hasWeapon(this.currentPlayer, id)) return;
        this.tanks[this.currentPlayer].weapon = id;
        this._syncUI();
    }

    _setAngle(value) {
        if (!this.stateManager.is('playing') || !Number.isFinite(value)) return;
        this.tanks[this.currentPlayer].angle = Math.max(0, Math.min(359, Math.round(value)));
        this._syncUI();
    }

    _setPower(value) {
        if (!this.stateManager.is('playing') || !Number.isFinite(value)) return;
        this.tanks[this.currentPlayer].power = Math.max(1, Math.min(100, Math.round(value)));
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

    _activeProjectileCount() {
        // An impact callback runs before _step removes its now-inactive source projectile.
        // Count only live projectiles so that source's slot can be reused by its fragments.
        return this.projectiles.reduce(
            (count, projectile) => count + (projectile && projectile.active !== false ? 1 : 0),
            0,
        );
    }

    _queueProjectileSpawn(request) {
        this._pendingProjectileSpawns ||= [];
        this._pendingProjectileSpawns.push(request);
        return null;
    }

    _drainPendingProjectileSpawns() {
        if (!this._pendingProjectileSpawns?.length) return 0;
        let spawned = 0;

        while (this._pendingProjectileSpawns.length > 0 && this._activeProjectileCount() < MAX_PROJECTILES) {
            const request = this._pendingProjectileSpawns.shift();
            const projectile = request.kind === 'tank'
                ? this._spawnProjectileFromTank(request.tank, request.weaponId, request.angle, request.power, request.options)
                : this._spawnFreeProjectile(request.x, request.y, request.weaponId, request.owner, request.options);

            if (!projectile) {
                this._pendingProjectileSpawns.unshift(request);
                break;
            }
            spawned++;
        }

        return spawned;
    }

    _spawnProjectileFromTank(tank, weaponId, angle = tank.angle, power = tank.power, options = {}) {
        if (this._activeProjectileCount() >= MAX_PROJECTILES) {
            return this._queueProjectileSpawn({ kind: 'tank', tank, weaponId, angle, power, options });
        }
        const tip = this._barrelTip(tank);
        const weapon = this.weaponSystem.getWeapon(weaponId);
        this._spawnParticle(tip.x, tip.y, weapon.color || '#ffffaa', 8);
        const projectile = new Projectile(tip.x, tip.y, angle, power, weaponId, weapon, tank, options);
        this.projectiles.push(projectile);
        return projectile;
    }

    _spawnFreeProjectile(x, y, weaponId, owner, options = {}) {
        if (this._activeProjectileCount() >= MAX_PROJECTILES) {
            return this._queueProjectileSpawn({ kind: 'free', x, y, weaponId, owner, options });
        }
        const weapon = this.weaponSystem.getWeapon(weaponId);
        const projectile = new Projectile(x, y, 0, 1, weaponId, weapon, owner, options);
        this.projectiles.push(projectile);
        return projectile;
    }

    _carveDirectionalLine(x, y, vx, vy, radius, steps, damage, attacker = null) {
        const mag = Math.hypot(vx, vy) || 1;
        const nx = vx / mag;
        const ny = vy / mag;
        for (let i = 0; i < steps; i++) {
            this._createExplosion(x + nx * i * radius * 0.9, y + ny * i * radius * 0.9, radius, i === 0 ? damage : 0, false, attacker);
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

    // A tracer marks each test trajectory with its angle offset so the player can
    // compare the five landing points and adjust aim on the next turn.
    _showTracerReadout(x, y, angleOffset) {
        const label = angleOffset === 0 ? 'BASE' : `${angleOffset > 0 ? '+' : ''}${angleOffset}°`;
        const text = new FloatingText(x, y - 14, label, '#93e7ff');
        text.rate = 0.004;
        text.rise = 12;
        text.outline = true;
        this.texts.push(text);
        if (this.texts.length > MAX_TEXTS) this.texts.splice(0, this.texts.length - MAX_TEXTS);
    }

    _createDirtMound(x, y, radius, damage, playSound = true, attacker = null) {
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
                t.takeDamage(Math.max(1, damage * (1 - dist / (radius + TANK_WIDTH / 2))), attacker);
            }
        });
    }

    _createExplosion(x, y, radius, maxDamage, playSound = true, attacker = null) {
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
                t.takeDamage(Math.max(1, maxDamage * (1 - dist / (radius + TANK_WIDTH / 2))), attacker);
            }
        });
    }

    _spawnParticle(x, y, color, size, vx = null, vy = null) {
        while (this.particles.length >= MAX_PARTICLES) this.particles.shift();
        this.particles.push(new Particle(x, y, color, size, vx, vy));
    }

    _spawnFireParticle(x, y) {
        this._spawnParticle(
            x, y,
            Math.random() > 0.5 ? '#ff4400' : '#ffaa00',
            Math.random() * 5 + 2,
            (Math.random() - 0.5) * 4,
            -(Math.random() * 3 + 1)
        );
    }

    _endGame() {
        if (!this.matchRules || !this.matchRules.complete) return;
        if (this.stateManager.is('animating')) this.stateManager.transition('gameover');
        const winnerIndex = this.matchRules.getWinner();
        const winner = {
            index: winnerIndex,
            text: winnerIndex === -1 ? 'DRAW' : winnerIndex === 0 ? 'PLAYER 1' : 'PLAYER 2',
            color: winnerIndex === 0 ? '#ff5555' : winnerIndex === 1 ? '#55aaff' : '#dddddd',
            scores: [...this.matchRules.scores],
        };
        this.audioSystem.stopMusic();
        this.eventBus.emit('game:over', { winner });
    }


    // Physics runs at a fixed 60 Hz regardless of display refresh rate (previously every
    // update advanced one frame's worth of motion, so 144 Hz screens played 2.4x faster).
    update(deltaMs) {
        if (!this.stateManager.isAny('playing', 'animating')) return;
        const result = consumeFixedSteps(this._accumulator || 0, deltaMs, FIXED_STEP_MS, 5);
        this._accumulator = result.remainderMs;
        for (let i = 0; i < result.steps; i++) this._step(FIXED_STEP_MS);
    }

    _step(deltaMs) {
        this._syncTankPlayfieldBounds();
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

        // Impact effects can enqueue fragments while the projectile list is at capacity.
        // Fill newly freed slots after the current reverse iteration, preserving the cap.
        this._drainPendingProjectileSpawns();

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
                        t.takeDamage(fz.damage, fz.owner);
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
                this._createDirtMound(expX, expY, result.expRadius, result.damage, false, result.owner);
            } else {
                this._createExplosion(expX, expY, result.expRadius, result.damage, false, result.owner);
            }
            if (result.weaponId === 'tracer') this._showTracerReadout(expX, expY, result.tracerOffset ?? 0);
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
        this.inputSystem.setEnabled(false);
    }
}
