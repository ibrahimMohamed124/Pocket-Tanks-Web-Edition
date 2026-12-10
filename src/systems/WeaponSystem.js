import { MAX_SHIELD, HAIL_PELLET_COUNT } from '../utils/constants.js';
import { Projectile } from '../entities/Projectile.js';

function nearestEnemy(x, y, owner, tanks) {
    let tank = null;
    let distance = Infinity;
    for (const candidate of tanks) {
        if (candidate.hp <= 0 || candidate === owner) continue;
        const next = Math.hypot(candidate.x - x, candidate.y - y);
        if (next < distance) { tank = candidate; distance = next; }
    }
    return { tank, dist: distance };
}

const basic = (id, name, color, damage = 12, expRadius = 24, extra = {}) => ({
    id, name, color, radius: 4, damage, expRadius, cameraShake: 3,
    trailColor: color, sounds: { fire: 'fire', explosion: 'explosion', bounce: 'bounce', special: 'special' },
    ...extra,
});

export const WEAPONS = {
    singleshot: basic('singleshot', 'Single Shot', '#f3f3d0', 24, 28),
    bigshot: basic('bigshot', 'Big Shot', '#ffb13b', 17, 54, { radius: 6, cameraShake: 12 }),
    threeshot: basic('threeshot', '3 Shot', '#f6f6f6', 13, 18, {
        onFire(tank, bus) {
            bus.emit('weapon:fireBurst', { tank, weapon: this, shots: [-5, 0, 5].map(offset => ({ weaponId: this.id, angle: tank.angle + offset, power: tank.power * 0.98 })) });
            return false;
        },
    }),
    fiveshot: basic('fiveshot', '5 Shot', '#f6f6f6', 10, 15, {
        onFire(tank, bus) {
            bus.emit('weapon:fireBurst', { tank, weapon: this, shots: [-9, -4, 0, 4, 9].map(offset => ({ weaponId: this.id, angle: tank.angle + offset, power: tank.power * 0.96 })) });
            return false;
        },
    }),
    jackhammer: basic('jackhammer', 'Jackhammer', '#d9d9d9', 7, 18, {
        onCollision(projectile, bus, hitTank) {
            if (!hitTank && projectile._bounces < 5) {
                projectile._bounces++;
                projectile.vx = 0;
                projectile.vy = -8.5 + projectile._bounces * 0.8;
                bus.emit('weapon:jackhammerBounce', { projectile, weapon: this });
                return false;
            }
            return true;
        },
    }),
    heatseeker: basic('heatseeker', 'Heatseeker', '#ff3636', 22, 28, {
        onUpdate(projectile, bus, terrain, tanks) {
            const target = nearestEnemy(projectile.x, projectile.y, projectile.owner, tanks);
            if (!target.tank || target.dist > 175 || projectile.age < 8) return true;
            const angle = Math.atan2(target.tank.y - 15 - projectile.y, target.tank.x - projectile.x);
            const speed = Math.max(5.5, Math.hypot(projectile.vx, projectile.vy));
            projectile.vx = projectile.vx * 0.88 + Math.cos(angle) * speed * 0.12;
            projectile.vy = projectile.vy * 0.88 + Math.sin(angle) * speed * 0.12;
            return true;
        },
    }),
    tracer: basic('tracer', 'Tracer', '#93e7ff', 0, 8, {
        radius: 2, trailChance: 0.05,
        onFire(tank, bus) {
            bus.emit('weapon:fireBurst', {
                tank, weapon: this, label: 'TRACE',
                shots: [-10, -5, 0, 5, 10].map(offset => ({
                    weaponId: 'tracer', angle: tank.angle + offset, power: tank.power * 1.02,
                    options: { tracerOffset: offset },
                })),
            });
            return false;
        },
    }),
    piledriver: basic('piledriver', 'Pile Driver', '#a8a8a8', 8, 15, {
        onCollision(projectile, bus) {
            projectile.active = false;
            bus.emit('weapon:pileDriver', { projectile, weapon: this });
            return false;
        },
    }),
    dirtball: basic('dirtball', 'Dirtball', '#8b5a2b', 0, 46, { terrainEffect: 'build', cameraShake: 0 }),
    dirtmover: basic('dirtmover', 'Dirt Mover', '#b98045', 2, 18, {
        onCollision(projectile, bus) {
            projectile.active = false;
            bus.emit('weapon:dirtMover', { projectile, weapon: this });
            return false;
        },
    }),
    crazyivan: basic('crazyivan', 'Crazy Ivan', '#ff66cc', 8, 16, {
        onUpdate(projectile, bus, terrain, tanks) {
            if (projectile._split || projectile.age < 14) return true;
            const target = nearestEnemy(projectile.x, projectile.y, projectile.owner, tanks);
            if (!target.tank || target.dist > 125) return true;
            projectile._split = true; projectile.active = false;
            bus.emit('weapon:crazyIvan', { projectile, target: target.tank, weapon: this });
            return false;
        },
    }),
    _ivanbit: basic('_ivanbit', '', '#ff3faa', 7, 13, { radius: 3, gravityScale: 0.65 }),
    spider: basic('spider', 'Spider', '#d7f2ff', 0, 0, {
        onCollision(projectile, bus) {
            projectile.active = false; bus.emit('weapon:spider', { projectile, weapon: this }); return false;
        },
    }),
    hailstorm: basic('hailstorm', 'Hail Storm', '#b8f2ff', 4, 8, {
        onCollision(projectile, bus) {
            projectile.active = false;
            bus.emit('weapon:hailStorm', { projectile, weapon: this, pelletCount: HAIL_PELLET_COUNT });
            return false;
        },
    }),
    _hailbit: basic('_hailbit', '', '#d9fbff', 3, 6, {
        radius: 2, gravityScale: 0.8, trailChance: 0.15,
        onCollision(projectile, bus, hitTank) {
            if (!hitTank && projectile._bounces < 5) {
                projectile._bounces++; projectile.vx *= 0.7; projectile.vy = -Math.abs(projectile.vy) * 0.45;
                bus.emit('weapon:hailBounce', { projectile }); return false;
            }
            return true;
        },
    }),
    groundhog: basic('groundhog', 'Ground Hog', '#b7824b', 5, 13, {
        onCollision(projectile, bus) {
            projectile.active = false; bus.emit('weapon:tunnel', { projectile, weapon: this, mode: 'groundhog' }); return false;
        },
    }),
    worm: basic('worm', 'Worm', '#dd9f68', 9, 15, {
        onCollision(projectile, bus) {
            projectile.active = false; bus.emit('weapon:tunnel', { projectile, weapon: this, mode: 'worm' }); return false;
        },
    }),
    homingworm: basic('homingworm', 'Homing Worm', '#f0b56d', 11, 16, {
        onCollision(projectile, bus) {
            projectile.active = false; bus.emit('weapon:tunnel', { projectile, weapon: this, mode: 'homingworm' }); return false;
        },
    }),
    sniper: basic('sniper', 'Sniper Rifle', '#00ffff', 38, 0, {
        radius: 2, forceScale: 0.58, gravityScale: 0.12, drag: 0.999, trailChance: 0.1,
        onCollision(projectile, bus, hitTank) {
            projectile.active = false; bus.emit('weapon:sniper', { projectile, hitTank, weapon: this }); return false;
        },
    }),
    magicwall: basic('magicwall', 'Magic Wall', '#8df6ff', 0, 0, {
        onCollision(projectile, bus) {
            projectile.active = false; bus.emit('weapon:magicWall', { projectile, weapon: this }); return false;
        },
    }),
    dirtslinger: basic('dirtslinger', 'Dirt Slinger', '#9c6a38', 0, 22, {
        onCollision(projectile, bus) {
            projectile.active = false; bus.emit('weapon:dirtSlinger', { projectile, weapon: this }); return false;
        },
    }),
    zapper: basic('zapper', 'Zapper', '#ffff88', 10, 12, {
        onUpdate(projectile, bus, terrain, tanks) {
            if (projectile._zapped || projectile.age < 8) return true;
            const target = nearestEnemy(projectile.x, projectile.y, projectile.owner, tanks);
            if (!target.tank || target.dist > 85) return true;
            projectile._zapped = true;
            projectile.active = false;
            bus.emit('weapon:zapper', { projectile, target: target.tank, weapon: this });
            return false;
        },
    }),
    chainreaction: basic('chainreaction', 'Chain Reaction', '#ffdd55', 5, 16, {
        onCollision(projectile, bus) {
            projectile.active = false; bus.emit('weapon:chainReaction', { projectile, weapon: this }); return false;
        },
    }),
    firecracker: basic('firecracker', 'Firecracker', '#ff3333', 4, 12, {
        onCollision(projectile, bus) {
            projectile.active = false; bus.emit('weapon:firecracker', { projectile, weapon: this }); return false;
        },
    }),
    homingmissile: basic('homingmissile', 'Homing Missile', '#ff6f2f', 23, 30, {
        onUpdate(projectile, bus, terrain, tanks) {
            const target = nearestEnemy(projectile.x, projectile.y, projectile.owner, tanks).tank;
            if (!target || projectile.age < 8) return true;
            const crossed = projectile.vx > 0 ? projectile.x >= target.x : projectile.x <= target.x;
            if (!projectile._diving && (crossed || Math.abs(projectile.x - target.x) < 16)) {
                projectile._diving = true; projectile.vx *= 0.1; projectile.vy = Math.max(2.5, Math.abs(projectile.vy));
            }
            if (projectile._diving) { projectile.vx += (target.x - projectile.x) * 0.006; projectile.vy += 0.18; }
            return true;
        },
    }),
    tommygun: basic('tommygun', 'Tommy Gun', '#f9f4d8', 3, 7, {
        radius: 2, forceScale: 0.34, gravityScale: 0.55, trailChance: 0.12,
        onFire(tank, bus) {
            bus.emit('weapon:fireBurst', {
                tank, weapon: this,
                shots: Array.from({ length: 12 }, (_, i) => ({
                    weaponId: 'tommygun', angle: tank.angle + (Math.random() - 0.5) * 8,
                    power: tank.power * (0.86 + Math.random() * 0.24), delay: i * 45,
                })),
            });
            return false;
        },
    }),
    mountainmover: basic('mountainmover', 'Mountain Mover', '#c49a62', 0, 68, { radius: 7, cameraShake: 12 }),
    scattershot: basic('scattershot', 'Scatter Shot', '#f6f6f6', 6, 11, {
        onCollision(projectile, bus) {
            projectile.active = false; bus.emit('weapon:scatterShot', { projectile, weapon: this }); return false;
        },
    }),
    _scatterbit: basic('_scatterbit', '', '#f6f6f6', 5, 9, { radius: 2, gravityScale: 0.85 }),
    napalm: basic('napalm', 'Napalm', '#ff4400', 7, 20, {
        radius: 6,
        onCollision(projectile, bus) {
            projectile.active = false; bus.emit('weapon:napalm', { x: projectile.x, y: projectile.y, weapon: this, owner: projectile.owner }); return false;
        },
    }),
    skipper: basic('skipper', 'Skipper', '#00ff70', 12, 22, {
        maxBounces: 4,
        onCollision(projectile, bus, hitTank) {
            if (!hitTank && projectile._bounces < this.maxBounces && Math.abs(projectile.vy) > 1.8) {
                projectile._bounces++; projectile.vx *= 0.88; projectile.vy = -Math.abs(projectile.vy) * 0.72 - 0.8;
                bus.emit('weapon:bounce', { projectile, weapon: this }); return false;
            }
            return true;
        },
    }),
    pineapple: basic('pineapple', 'Pineapple', '#9bf542', 5, 11, {
        onUpdate(projectile, bus, terrain, tanks) {
            if (projectile._split || projectile.age < 8) return true;
            const target = nearestEnemy(projectile.x, projectile.y, projectile.owner, tanks);
            if (!target.tank || target.dist > 68) return true;
            projectile._split = true; projectile.active = false;
            bus.emit('weapon:pineapple', { projectile, weapon: this, target: target.tank, proximity: true });
            return false;
        },
        onCollision(projectile, bus, hitTank) {
            if (projectile._split) return false;
            projectile.active = false;
            bus.emit('weapon:pineapple', { projectile, weapon: this, target: hitTank, proximity: !!hitTank });
            return false;
        },
    }),
    _pinebit: basic('_pinebit', '', '#c8ff6a', 4, 9, { radius: 2, gravityScale: 0.8 }),
    cruiser: basic('cruiser', 'Cruiser', '#64d6ff', 18, 27, {
        onCollision(projectile, bus, hitTank) {
            if (hitTank || projectile._cruising) return true;
            projectile._cruising = true; projectile._cruiseAge = 0;
            projectile.vx = (Math.sign(projectile.vx) || 1) * 2.4; projectile.vy = 0;
            bus.emit('weapon:cruiserStart', { projectile, weapon: this }); return false;
        },
        onUpdate(projectile, bus, terrain, tanks) {
            if (!projectile._cruising) return true;
            projectile.age++; projectile._cruiseAge++; projectile.x += projectile.vx;
            if (projectile.x < 0 || projectile.x >= terrain.width) {
                projectile.active = false; bus.emit('weapon:cruiserDone', { projectile, weapon: this, explode: false }); return false;
            }
            projectile.y = terrain.getHeightAt(projectile.x) - projectile.radius - 1;
            for (const tank of tanks) {
                if (tank.hp <= 0 || tank === projectile.owner) continue;
                if (Math.hypot(projectile.x - tank.x, projectile.y - (tank.y - 7.5)) < 20) {
                    projectile.active = false; bus.emit('weapon:cruiserDone', { projectile, weapon: this, explode: true, target: tank }); return false;
                }
            }
            if (projectile._cruiseAge > 160) {
                projectile.active = false; bus.emit('weapon:cruiserDone', { projectile, weapon: this, explode: true });
            }
            return false;
        },
    }),
    shield: basic('shield', 'Shield', '#00ccff', 0, 0, {
        radius: 0,
        onFire(tank, bus) {
            tank.shield = Math.min(MAX_SHIELD, tank.shield + MAX_SHIELD);
            bus.emit('weapon:shield', { tank, weapon: this });
            return false;
        },
    }),
};

const ALIASES = { mortar: 'singleshot', rocket: 'dirtmover', bigdaddy: 'bigshot', bouncy: 'skipper', airstrike: 'pineapple', cluster: 'crazyivan' };

export class WeaponSystem {
    constructor(eventBus, audioSystem) { this._eventBus = eventBus; this._audio = audioSystem; }

    getWeapon(id) { return WEAPONS[id] || WEAPONS[ALIASES[id]] || WEAPONS.singleshot; }

    getAllVisible() { return Object.values(WEAPONS).filter(weapon => !weapon.id.startsWith('_')); }

    getDraftPool() { return this.getAllVisible().filter(weapon => weapon.id !== 'shield'); }

    createDraft(random = Math.random) {
        const pool = [...this.getDraftPool()];
        for (let i = pool.length - 1; i > 0; i--) {
            const j = Math.floor(random() * (i + 1));
            [pool[i], pool[j]] = [pool[j], pool[i]];
        }
        return pool.slice(0, 20).map(weapon => ({ id: weapon.id, name: weapon.name }));
    }

    fire(tank, sceneCallbacks) {
        const weapon = this.getWeapon(tank.weapon);
        if (weapon.onFire && weapon.onFire(tank, this._eventBus) === false) return { custom: true, weapon };
        const rad = -tank.angle * Math.PI / 180;
        const pivotX = tank.x - Math.sin(tank.tilt) * -13;
        const pivotY = tank.y + Math.cos(tank.tilt) * -13;
        const x = pivotX + Math.cos(rad) * 25;
        const y = pivotY + Math.sin(rad) * 25;
        sceneCallbacks?.spawnParticle?.(x, y, weapon.color, 8);
        return { projectile: new Projectile(x, y, tank.angle, tank.power, tank.weapon, weapon, tank), weapon };
    }

    playFire(weapon) { this._audio?.playWeaponSound(weapon, 'fire'); }
    playExplosion(weapon) { this._audio?.playWeaponSound(weapon, 'explosion'); }
    playBounce(weapon) { this._audio?.playWeaponSound(weapon, 'bounce'); }
    playSpecial(weapon) { this._audio?.playWeaponSound(weapon, 'special'); }
}
