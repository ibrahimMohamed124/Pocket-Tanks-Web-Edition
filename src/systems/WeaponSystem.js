// ==========================================
// WEAPON SYSTEM
// ==========================================

import { MAX_SHIELD } from '../utils/constants.js';
import { Projectile } from '../entities/Projectile.js';

function nearestEnemyFrom(x, y, owner, tanks) {
    let best = null;
    let bestDist = Infinity;
    for (const t of tanks) {
        if (t.hp <= 0 || t === owner) continue;
        const dist = Math.hypot(t.x - x, t.y - y);
        if (dist < bestDist) {
            best = t;
            bestDist = dist;
        }
    }
    return { tank: best, dist: bestDist };
}

const WEAPONS = {
    singleshot: {
        id: 'singleshot', name: 'Single Shot',
        color: '#f3f3d0', radius: 4,
        expRadius: 28, damage: 24, cameraShake: 5,
        trailColor: '#ddd8a8',
        sounds: { fire: 'sounds/weapons/fire_default.mp3', explosion: 'sounds/weapons/explosion_small.mp3' },
    },
    bigshot: {
        id: 'bigshot', name: 'Big Shot',
        color: '#ffb13b', radius: 6,
        expRadius: 54, damage: 17, cameraShake: 12,
        trailColor: '#ff8a24',
        sounds: { fire: 'sounds/weapons/fire_mortar.mp3', explosion: 'sounds/weapons/explosion_medium.mp3' },
    },
    threeshot: {
        id: 'threeshot', name: '3 Shot',
        color: '#f6f6f6', radius: 3,
        expRadius: 18, damage: 13, cameraShake: 3,
        trailColor: '#d8d8d8',
        sounds: { fire: 'sounds/weapons/fire_default.mp3', explosion: 'sounds/weapons/explosion_small.mp3' },
        onFire(tank, eventBus) {
            eventBus.emit('weapon:fireBurst', {
                tank, weapon: this,
                shots: [-5, 0, 5].map(offset => ({ weaponId: 'threeshot', angle: tank.angle + offset, power: tank.power * 0.98 })),
            });
            return false;
        },
    },
    fiveshot: {
        id: 'fiveshot', name: '5 Shot',
        color: '#f6f6f6', radius: 3,
        expRadius: 15, damage: 10, cameraShake: 2,
        trailColor: '#d8d8d8',
        sounds: { fire: 'sounds/weapons/fire_default.mp3', explosion: 'sounds/weapons/explosion_small.mp3' },
        onFire(tank, eventBus) {
            eventBus.emit('weapon:fireBurst', {
                tank, weapon: this,
                shots: [-9, -4, 0, 4, 9].map(offset => ({ weaponId: 'fiveshot', angle: tank.angle + offset, power: tank.power * 0.96 })),
            });
            return false;
        },
    },
    jackhammer: {
        id: 'jackhammer', name: 'Jackhammer',
        color: '#d9d9d9', radius: 5,
        expRadius: 18, damage: 7, cameraShake: 4,
        trailColor: '#aaa',
        sounds: { fire: 'sounds/weapons/fire_mortar.mp3', explosion: 'sounds/weapons/explosion_medium.mp3', bounce: 'sounds/weapons/bounce.mp3' },
        onCollision(proj, eventBus, hitTank) {
            if (!hitTank && proj._bounces < 5) {
                proj._bounces++;
                proj.vx = 0;
                proj.vy = -8.5 + proj._bounces * 0.8;
                eventBus.emit('weapon:jackhammerBounce', { projectile: proj, weapon: this });
                return false;
            }
            return true;
        },
    },
    heatseeker: {
        id: 'heatseeker', name: 'Heatseeker',
        color: '#ff3636', radius: 4,
        expRadius: 28, damage: 22, cameraShake: 5,
        trailColor: '#ff7b36',
        sounds: { fire: 'sounds/weapons/fire_rocket.mp3', explosion: 'sounds/weapons/explosion_medium.mp3' },
        onUpdate(proj, eventBus, terrain, tanks) {
            const target = nearestEnemyFrom(proj.x, proj.y, proj.owner, tanks);
            if (!target.tank || target.dist > 175 || proj.age < 8) return true;
            const desired = Math.atan2((target.tank.y - 15) - proj.y, target.tank.x - proj.x);
            const speed = Math.max(5.5, Math.hypot(proj.vx, proj.vy));
            proj.vx = proj.vx * 0.88 + Math.cos(desired) * speed * 0.12;
            proj.vy = proj.vy * 0.88 + Math.sin(desired) * speed * 0.12;
            return true;
        },
    },
    tracer: {
        id: 'tracer', name: 'Tracer',
        color: '#93e7ff', radius: 2,
        expRadius: 8, damage: 0, cameraShake: 0,
        trailChance: 0.05,
        trailColor: '#93e7ff',
        sounds: { fire: 'sounds/weapons/fire_default.mp3', explosion: 'sounds/weapons/explosion_sniper.mp3' },
        onFire(tank, eventBus) {
            eventBus.emit('weapon:fireBurst', {
                tank, weapon: this, label: 'TRACE',
                shots: [-10, -5, 0, 5, 10].map(offset => ({ weaponId: 'tracer', angle: tank.angle + offset, power: tank.power * 1.02 })),
            });
            return false;
        },
    },
    piledriver: {
        id: 'piledriver', name: 'Pile Driver',
        color: '#a8a8a8', radius: 5,
        expRadius: 15, damage: 8, cameraShake: 8,
        trailColor: '#777',
        sounds: { fire: 'sounds/weapons/fire_mortar.mp3', explosion: 'sounds/weapons/explosion_medium.mp3' },
        onCollision(proj, eventBus) {
            proj.active = false;
            eventBus.emit('weapon:pileDriver', { projectile: proj, weapon: this });
            return false;
        },
    },
    dirtball: {
        id: 'dirtball', name: 'Dirtball',
        color: '#8b5a2b', radius: 5,
        expRadius: 46, damage: 0, cameraShake: 0,
        terrainEffect: 'build',
        trailColor: '#6b3a1b',
        sounds: { fire: 'sounds/weapons/fire_default.mp3', explosion: 'sounds/weapons/explosion_small.mp3' },
    },
    dirtmover: {
        id: 'dirtmover', name: 'Dirt Mover',
        color: '#b98045', radius: 5,
        expRadius: 18, damage: 2, cameraShake: 5,
        trailColor: '#7a4a25',
        sounds: { fire: 'sounds/weapons/fire_default.mp3', explosion: 'sounds/weapons/explosion_medium.mp3' },
        onCollision(proj, eventBus) {
            proj.active = false;
            eventBus.emit('weapon:dirtMover', { projectile: proj, weapon: this });
            return false;
        },
    },
    crazyivan: {
        id: 'crazyivan', name: 'Crazy Ivan',
        color: '#ff66cc', radius: 5,
        expRadius: 16, damage: 8, cameraShake: 6,
        trailColor: '#ff99df',
        sounds: {
            fire: 'sounds/weapons/fire_mortar.mp3',
            explosion: 'sounds/weapons/explosion_cluster.mp3',
            special: 'sounds/weapons/cluster_split.mp3',
        },
        onUpdate(proj, eventBus, terrain, tanks) {
            if (proj._split || proj.age < 14) return true;
            const target = nearestEnemyFrom(proj.x, proj.y, proj.owner, tanks);
            if (!target.tank || target.dist > 125) return true;
            proj._split = true;
            proj.active = false;
            eventBus.emit('weapon:crazyIvan', { projectile: proj, target: target.tank, weapon: this });
            return false;
        },
    },
    _ivanbit: {
        id: '_ivanbit', name: '',
        color: '#ff3faa', radius: 3,
        expRadius: 13, damage: 7, cameraShake: 2,
        gravityScale: 0.65,
        trailColor: '#ff9bd8',
        sounds: { fire: '', explosion: 'sounds/weapons/explosion_small.mp3' },
    },
    spider: {
        id: 'spider', name: 'Spider',
        color: '#d7f2ff', radius: 4,
        expRadius: 0, damage: 0, cameraShake: 4,
        trailColor: '#c7ecff',
        sounds: { fire: 'sounds/weapons/fire_default.mp3', explosion: 'sounds/weapons/explosion_sniper.mp3' },
        onCollision(proj, eventBus) {
            proj.active = false;
            eventBus.emit('weapon:spider', { projectile: proj, weapon: this });
            return false;
        },
    },
    hailstorm: {
        id: 'hailstorm', name: 'Hail Storm',
        color: '#b8f2ff', radius: 5,
        expRadius: 8, damage: 4, cameraShake: 5,
        trailColor: '#e8fbff',
        sounds: { fire: 'sounds/weapons/fire_mortar.mp3', explosion: 'sounds/weapons/explosion_cluster.mp3', special: 'sounds/weapons/cluster_split.mp3' },
        onCollision(proj, eventBus) {
            proj.active = false;
            eventBus.emit('weapon:hailStorm', { projectile: proj, weapon: this });
            return false;
        },
    },
    _hailbit: {
        id: '_hailbit', name: '',
        color: '#d9fbff', radius: 2,
        expRadius: 6, damage: 3, cameraShake: 0,
        gravityScale: 0.8,
        trailChance: 0.15,
        trailColor: '#d9fbff',
        sounds: { fire: '', explosion: 'sounds/weapons/explosion_small.mp3' },
        onCollision(proj, eventBus, hitTank) {
            if (!hitTank && proj._bounces < 2) {
                proj._bounces++;
                proj.vx *= 0.7;
                proj.vy = -Math.abs(proj.vy) * 0.45;
                eventBus.emit('weapon:hailBounce', { projectile: proj });
                return false;
            }
            return true;
        },
    },
    groundhog: {
        id: 'groundhog', name: 'Ground Hog',
        color: '#b7824b', radius: 5,
        expRadius: 13, damage: 5, cameraShake: 5,
        trailColor: '#7a4a25',
        sounds: { fire: 'sounds/weapons/fire_default.mp3', explosion: 'sounds/weapons/explosion_medium.mp3' },
        onCollision(proj, eventBus) {
            proj.active = false;
            eventBus.emit('weapon:tunnel', { projectile: proj, weapon: this, mode: 'groundhog' });
            return false;
        },
    },
    worm: {
        id: 'worm', name: 'Worm',
        color: '#dd9f68', radius: 5,
        expRadius: 15, damage: 9, cameraShake: 6,
        trailColor: '#a2683a',
        sounds: { fire: 'sounds/weapons/fire_default.mp3', explosion: 'sounds/weapons/explosion_medium.mp3' },
        onCollision(proj, eventBus) {
            proj.active = false;
            eventBus.emit('weapon:tunnel', { projectile: proj, weapon: this, mode: 'worm' });
            return false;
        },
    },
    homingworm: {
        id: 'homingworm', name: 'Homing Worm',
        color: '#f0b56d', radius: 5,
        expRadius: 16, damage: 11, cameraShake: 6,
        trailColor: '#bf7436',
        sounds: { fire: 'sounds/weapons/fire_default.mp3', explosion: 'sounds/weapons/explosion_medium.mp3' },
        onCollision(proj, eventBus) {
            proj.active = false;
            eventBus.emit('weapon:tunnel', { projectile: proj, weapon: this, mode: 'homingworm' });
            return false;
        },
    },
    sniper: {
        id: 'sniper', name: 'Sniper Rifle',
        color: '#00ffff', radius: 2,
        expRadius: 0, damage: 38, cameraShake: 5,
        forceScale: 0.58,
        gravityScale: 0.12,
        drag: 0.999,
        trailChance: 0.1,
        trailColor: '#00ffff',
        sounds: { fire: 'sounds/weapons/fire_sniper.mp3', explosion: 'sounds/weapons/explosion_sniper.mp3' },
        onCollision(proj, eventBus, hitTank) {
            proj.active = false;
            eventBus.emit('weapon:sniper', { projectile: proj, hitTank, weapon: this });
            return false;
        },
    },
    magicwall: {
        id: 'magicwall', name: 'Magic Wall',
        color: '#8df6ff', radius: 4,
        expRadius: 0, damage: 0, cameraShake: 0,
        trailColor: '#8df6ff',
        sounds: { fire: 'sounds/weapons/fire_default.mp3', explosion: 'sounds/weapons/explosion_small.mp3' },
        onCollision(proj, eventBus) {
            proj.active = false;
            eventBus.emit('weapon:magicWall', { projectile: proj, weapon: this });
            return false;
        },
    },
    dirtslinger: {
        id: 'dirtslinger', name: 'Dirt Slinger',
        color: '#9c6a38', radius: 5,
        expRadius: 22, damage: 0, cameraShake: 0,
        trailColor: '#76502a',
        sounds: { fire: 'sounds/weapons/fire_default.mp3', explosion: 'sounds/weapons/explosion_small.mp3' },
        onCollision(proj, eventBus) {
            proj.active = false;
            eventBus.emit('weapon:dirtSlinger', { projectile: proj, weapon: this });
            return false;
        },
    },
    zapper: {
        id: 'zapper', name: 'Zapper',
        color: '#fff45c', radius: 4,
        expRadius: 12, damage: 10, cameraShake: 3,
        trailColor: '#fff45c',
        sounds: { fire: 'sounds/weapons/fire_default.mp3', explosion: 'sounds/weapons/explosion_sniper.mp3' },
        onUpdate(proj, eventBus, terrain, tanks) {
            if (proj._zapped || proj.age < 8) return true;
            const target = nearestEnemyFrom(proj.x, proj.y, proj.owner, tanks);
            if (!target.tank || target.dist > 85) return true;
            proj._zapped = true;
            eventBus.emit('weapon:zapper', { projectile: proj, target: target.tank, weapon: this });
            return true;
        },
    },
    chainreaction: {
        id: 'chainreaction', name: 'Chain Reaction',
        color: '#ffdd55', radius: 5,
        expRadius: 16, damage: 5, cameraShake: 9,
        trailColor: '#ffdd55',
        sounds: { fire: 'sounds/weapons/fire_mortar.mp3', explosion: 'sounds/weapons/explosion_cluster.mp3' },
        onCollision(proj, eventBus) {
            proj.active = false;
            eventBus.emit('weapon:chainReaction', { projectile: proj, weapon: this });
            return false;
        },
    },
    firecracker: {
        id: 'firecracker', name: 'Firecracker',
        color: '#ff3333', radius: 4,
        expRadius: 12, damage: 4, cameraShake: 6,
        trailColor: '#ffbb55',
        sounds: { fire: 'sounds/weapons/fire_default.mp3', explosion: 'sounds/weapons/explosion_cluster.mp3' },
        onCollision(proj, eventBus) {
            proj.active = false;
            eventBus.emit('weapon:firecracker', { projectile: proj, weapon: this });
            return false;
        },
    },
    homingmissile: {
        id: 'homingmissile', name: 'Homing Missile',
        color: '#ff6f2f', radius: 5,
        expRadius: 30, damage: 23, cameraShake: 7,
        trailColor: '#ffaa33',
        sounds: { fire: 'sounds/weapons/fire_rocket.mp3', explosion: 'sounds/weapons/explosion_medium.mp3' },
        onUpdate(proj, eventBus, terrain, tanks) {
            const target = nearestEnemyFrom(proj.x, proj.y, proj.owner, tanks).tank;
            if (!target || proj.age < 8) return true;
            const crossed = (proj.vx > 0 && proj.x >= target.x) || (proj.vx < 0 && proj.x <= target.x);
            if (!proj._diving && (crossed || Math.abs(proj.x - target.x) < 16)) {
                proj._diving = true;
                proj.vx *= 0.1;
                proj.vy = Math.max(2.5, Math.abs(proj.vy));
            }
            if (proj._diving) {
                proj.vx += (target.x - proj.x) * 0.006;
                proj.vy += 0.18;
            }
            return true;
        },
    },
    tommygun: {
        id: 'tommygun', name: 'Tommy Gun',
        color: '#f9f4d8', radius: 2,
        expRadius: 7, damage: 3, cameraShake: 1,
        forceScale: 0.34,
        gravityScale: 0.55,
        trailChance: 0.12,
        trailColor: '#f9f4d8',
        sounds: { fire: 'sounds/weapons/fire_default.mp3', explosion: 'sounds/weapons/explosion_small.mp3' },
        onFire(tank, eventBus) {
            eventBus.emit('weapon:fireBurst', {
                tank, weapon: this,
                shots: Array.from({ length: 12 }, (_, i) => ({
                    weaponId: 'tommygun',
                    angle: tank.angle + (Math.random() - 0.5) * 8,
                    power: tank.power * (0.86 + Math.random() * 0.24),
                    delay: i * 45,
                })),
            });
            return false;
        },
    },
    mountainmover: {
        id: 'mountainmover', name: 'Mountain Mover',
        color: '#c49a62', radius: 7,
        expRadius: 68, damage: 0, cameraShake: 12,
        trailColor: '#8c683c',
        sounds: { fire: 'sounds/weapons/fire_mortar.mp3', explosion: 'sounds/weapons/explosion_huge.mp3' },
    },
    scattershot: {
        id: 'scattershot', name: 'Scatter Shot',
        color: '#f6f6f6', radius: 4,
        expRadius: 11, damage: 6, cameraShake: 3,
        trailColor: '#e0e0e0',
        sounds: { fire: 'sounds/weapons/fire_default.mp3', explosion: 'sounds/weapons/explosion_cluster.mp3', special: 'sounds/weapons/cluster_split.mp3' },
        onCollision(proj, eventBus) {
            proj.active = false;
            eventBus.emit('weapon:scatterShot', { projectile: proj, weapon: this });
            return false;
        },
    },
    _scatterbit: {
        id: '_scatterbit', name: '',
        color: '#f6f6f6', radius: 2,
        expRadius: 9, damage: 5, cameraShake: 1,
        gravityScale: 0.85,
        trailColor: '#f6f6f6',
        sounds: { fire: '', explosion: 'sounds/weapons/explosion_small.mp3' },
    },
    napalm: {
        id: 'napalm', name: 'Napalm',
        color: '#ff4400', radius: 6,
        expRadius: 20, damage: 7, cameraShake: 8,
        trailColor: '#ff8800',
        sounds: { fire: 'sounds/weapons/fire_rocket.mp3', explosion: 'sounds/weapons/explosion_napalm.mp3' },
        onCollision(proj, eventBus) {
            proj.active = false;
            eventBus.emit('weapon:napalm', { x: proj.x, y: proj.y, weapon: this });
            return false;
        },
    },
    skipper: {
        id: 'skipper', name: 'Skipper',
        color: '#00ff70', radius: 4,
        expRadius: 22, damage: 12, cameraShake: 2,
        trailColor: '#00cc55',
        sounds: {
            fire: 'sounds/weapons/fire_default.mp3',
            explosion: 'sounds/weapons/explosion_small.mp3',
            bounce: 'sounds/weapons/bounce.mp3',
        },
        maxBounces: 4,
        onCollision(proj, eventBus, hitTank) {
            if (!hitTank && proj._bounces < this.maxBounces && Math.abs(proj.vy) > 1.8) {
                proj._bounces++;
                proj.vx *= 0.88;
                proj.vy = -Math.abs(proj.vy) * 0.72 - 0.8;
                eventBus.emit('weapon:bounce', { projectile: proj, weapon: this });
                return false;
            }
            return true;
        },
    },
    pineapple: {
        id: 'pineapple', name: 'Pineapple',
        color: '#9bf542', radius: 5,
        expRadius: 11, damage: 5, cameraShake: 4,
        trailColor: '#c8ff6a',
        sounds: {
            fire: 'sounds/weapons/fire_mortar.mp3',
            explosion: 'sounds/weapons/explosion_cluster.mp3',
            special: 'sounds/weapons/cluster_split.mp3',
        },
        onCollision(proj, eventBus) {
            proj.active = false;
            eventBus.emit('weapon:pineapple', { projectile: proj, weapon: this });
            return false;
        },
    },
    _pinebit: {
        id: '_pinebit', name: '',
        color: '#c8ff6a', radius: 2,
        expRadius: 9, damage: 4, cameraShake: 1,
        gravityScale: 0.8,
        trailColor: '#c8ff6a',
        sounds: { fire: '', explosion: 'sounds/weapons/explosion_small.mp3' },
    },
    cruiser: {
        id: 'cruiser', name: 'Cruiser',
        color: '#64d6ff', radius: 4,
        expRadius: 27, damage: 18, cameraShake: 6,
        trailColor: '#64d6ff',
        sounds: { fire: 'sounds/weapons/fire_rocket.mp3', explosion: 'sounds/weapons/explosion_medium.mp3', bounce: 'sounds/weapons/bounce.mp3' },
        onCollision(proj, eventBus, hitTank) {
            if (hitTank || proj._cruising) return true;
            proj._cruising = true;
            proj._cruiseAge = 0;
            proj.vx = (Math.sign(proj.vx) || 1) * 2.4;
            proj.vy = 0;
            eventBus.emit('weapon:cruiserStart', { projectile: proj, weapon: this });
            return false;
        },
        onUpdate(proj, eventBus, terrain, tanks) {
            if (!proj._cruising) return true;
            proj.age++;
            proj._cruiseAge++;
            proj.x += proj.vx;
            if (proj.x < 0 || proj.x >= terrain.width) {
                proj.active = false;
                eventBus.emit('weapon:cruiserDone', { projectile: proj, weapon: this, explode: false });
                return false;
            }
            proj.y = terrain.getHeightAt(proj.x) - proj.radius - 1;
            for (const t of tanks) {
                if (t.hp <= 0 || t === proj.owner) continue;
                if (Math.hypot(proj.x - t.x, proj.y - (t.y - 15 / 2)) < 20) {
                    proj.active = false;
                    eventBus.emit('weapon:cruiserDone', { projectile: proj, weapon: this, explode: true, target: t });
                    return false;
                }
            }
            if (proj._cruiseAge > 160) {
                proj.active = false;
                eventBus.emit('weapon:cruiserDone', { projectile: proj, weapon: this, explode: true });
            }
            return false;
        },
    },
    shield: {
        id: 'shield', name: 'Shield',
        color: '#00ccff', radius: 0,
        expRadius: 0, damage: 0, cameraShake: 0,
        trailColor: '#00ccff',
        sounds: { fire: 'sounds/weapons/shield_activate.mp3', explosion: '' },
        onFire(tank, eventBus) {
            tank.shield = Math.min(MAX_SHIELD, tank.shield + MAX_SHIELD);
            eventBus.emit('weapon:shield', { tank, weapon: this });
            return false;
        },
    },
};

const WEAPON_ALIASES = {
    mortar: 'singleshot',
    rocket: 'dirtmover',
    bigdaddy: 'bigshot',
    bouncy: 'skipper',
    airstrike: 'pineapple',
    cluster: 'crazyivan',
};

export class WeaponSystem {
    constructor(eventBus, audioSystem) {
        this._eventBus = eventBus;
        this._audio = audioSystem;
    }

    getWeapon(id) {
        return WEAPONS[id] || WEAPONS[WEAPON_ALIASES[id]] || WEAPONS['singleshot'];
    }

    getAllVisible() {
        return Object.values(WEAPONS).filter(w => !w.id.startsWith('_'));
    }

    fire(tank, sceneCallbacks) {
        const weapon = this.getWeapon(tank.weapon);

        if (weapon.onFire) {
            const result = weapon.onFire(tank, this._eventBus);
            if (result === false) return { custom: true, weapon };
        }

        const rad = -tank.angle * Math.PI / 180;
        const pivotX = tank.x + Math.cos(tank.tilt) * 0 - Math.sin(tank.tilt) * (-(15 - 2));
        const pivotY = tank.y + Math.sin(tank.tilt) * 0 + Math.cos(tank.tilt) * (-(15 - 2));
        const bx = pivotX + Math.cos(rad) * 25;
        const by = pivotY + Math.sin(rad) * 25;

        sceneCallbacks.spawnParticle(bx, by, weapon.color || '#ffffaa', 8);
        const proj = new Projectile(bx, by, tank.angle, tank.power, tank.weapon, weapon, tank);
        return { projectile: proj, weapon };
    }

    playFire(weapon) {
        this._audio.playWeaponSound(weapon, 'fire');
    }

    playExplosion(weapon) {
        this._audio.playWeaponSound(weapon, 'explosion');
    }

    playBounce(weapon) {
        this._audio.playWeaponSound(weapon, 'bounce');
    }

    playSpecial(weapon) {
        this._audio.playWeaponSound(weapon, 'special');
    }
}
