import test from 'node:test';
import assert from 'node:assert/strict';
import { WeaponSystem, WEAPONS } from '../src/systems/WeaponSystem.js';
import { Projectile } from '../src/entities/Projectile.js';
import { EventBus } from '../src/core/EventBus.js';
import { GameScene } from '../src/scenes/GameScene.js';
import { MAX_PARTICLES, MAX_PROJECTILES, HAIL_PELLET_COUNT } from '../src/utils/constants.js';

const flatTerrain = {
    width: 600,
    height: 400,
    heightMap: new Array(600).fill(320),
    getHeightAt: () => 320,
};

test('default weapon shop draft offers 20 unique weapons from the original core 30', () => {
    const system = new WeaponSystem(new EventBus(), null);
    const pool = system.getDraftPool();
    const draft = system.createDraft(() => 0.37);
    assert.equal(pool.length, 30);
    assert.equal(draft.length, 20);
    assert.equal(new Set(draft.map(weapon => weapon.id)).size, 20);
    assert.equal(draft.some(weapon => weapon.id === 'shield'), false);
});

test('Tracer fires five labelled angle offsets for next-turn correction', () => {
    const bus = new EventBus();
    let payload;
    bus.on('weapon:fireBurst', event => { payload = event; });
    WEAPONS.tracer.onFire({ angle: 70, power: 50 }, bus);
    assert.equal(payload.shots.length, 5);
    assert.deepEqual(payload.shots.map(shot => shot.options.tracerOffset), [-10, -5, 0, 5, 10]);
    assert.deepEqual(payload.shots.map(shot => shot.angle), [60, 65, 70, 75, 80]);
});

test('Zapper proximity hit terminates its projectile and cannot cause a second impact', () => {
    const bus = new EventBus();
    const owner = { isP1: true, hp: 1 };
    const target = { isP1: false, hp: 1, x: 30, y: 0 };
    let zapEvents = 0;
    bus.on('weapon:zapper', () => { zapEvents += 1; });
    const projectile = new Projectile(0, 0, 0, 50, 'zapper', WEAPONS.zapper, owner, {
        vx: 0, vy: 0, minTravel: 0,
    });
    projectile.age = 8;
    const result = projectile.update(flatTerrain, [owner, target], bus, () => {});
    assert.equal(projectile.active, false);
    assert.equal(result.type, 'customHandled');
    assert.equal(zapEvents, 1);
    assert.equal(projectile.update(flatTerrain, [owner, target], bus, () => {}), null);
    assert.equal(zapEvents, 1);
});

test('Pineapple splits when it approaches a tank rather than waiting only for ground collision', () => {
    const bus = new EventBus();
    const owner = { isP1: true, hp: 1 };
    const target = { isP1: false, hp: 1, x: 35, y: 0 };
    let payload;
    bus.on('weapon:pineapple', event => { payload = event; });
    const projectile = new Projectile(0, 0, 0, 50, 'pineapple', WEAPONS.pineapple, owner, {
        vx: 0, vy: 0, minTravel: 0,
    });
    projectile.age = 8;
    const result = projectile.update(flatTerrain, [owner, target], bus, () => {});
    assert.equal(projectile.active, false);
    assert.equal(result.type, 'customHandled');
    assert.equal(payload.target, target);
    assert.equal(payload.proximity, true);
});

test('Hail Storm creates a dense field of 160 bouncing pellets', () => {
    const scene = Object.create(GameScene.prototype);
    scene.eventBus = new EventBus();
    scene.projectiles = [];
    scene._pendingShots = 0;
    scene._fireZones = [];
    scene._weaponUnsubs = [];
    scene.weaponSystem = {
        getWeapon: id => WEAPONS[id],
        playSpecial() {},
    };
    scene.stateManager = { is: () => false };
    scene._bindWeaponEvents();
    scene.eventBus.emit('weapon:hailStorm', {
        projectile: { x: 100, y: 100, owner: { isP1: true } },
        weapon: WEAPONS.hailstorm,
        pelletCount: HAIL_PELLET_COUNT,
    });
    assert.equal(scene.projectiles.length, 160);
    assert.ok(scene.projectiles.every(projectile => projectile.typeId === '_hailbit'));
    for (const unsubscribe of scene._weaponUnsubs) unsubscribe();
});

test('special projectiles respect the global projectile cap', () => {
    const scene = Object.create(GameScene.prototype);
    scene.projectiles = Array.from({ length: MAX_PROJECTILES }, () => ({}));
    scene.weaponSystem = { getWeapon: id => WEAPONS[id] };
    const spawned = scene._spawnFreeProjectile(100, 100, '_pinebit', null, { vx: 1, vy: 1 });
    assert.equal(spawned, null);
    assert.equal(scene.projectiles.length, MAX_PROJECTILES);
});

test('Napalm fire particles share the same hard cap as every other particle emitter', () => {
    const scene = Object.create(GameScene.prototype);
    scene.particles = [];
    for (let i = 0; i < MAX_PARTICLES + 250; i++) scene._spawnFireParticle(i, i);
    assert.equal(scene.particles.length, MAX_PARTICLES);
});

test('generic projectile collision retains its owner for score attribution', () => {
    const owner = { isP1: true, hp: 1 };
    const projectile = new Projectile(10, 10, 0, 50, 'singleshot', WEAPONS.singleshot, owner, {
        vx: 0, vy: 0, minTravel: 0,
    });
    const result = projectile._handleCollision(new EventBus());
    assert.equal(result.owner, owner);
});

test('ordinary tank-fired projectiles respect the same global projectile cap', () => {
    const scene = Object.create(GameScene.prototype);
    scene.projectiles = Array.from({ length: MAX_PROJECTILES }, () => ({}));
    const tank = { x: 100, y: 100, tilt: 0, weapon: 'singleshot', angle: 45, power: 50 };
    const spawned = scene._spawnProjectileFromTank(tank, 'singleshot');
    assert.equal(spawned, null);
    assert.equal(scene.projectiles.length, MAX_PROJECTILES);
});

test('Homing Worm carves below the terrain and rises under the nearest enemy', () => {
    const bus = new EventBus();
    const owner = { isP1: true, x: 100, y: 220 };
    const target = { isP1: false, x: 160, y: 190 };
    const explosions = [];
    const scene = Object.create(GameScene.prototype);
    scene.eventBus = bus;
    scene._weaponUnsubs = [];
    scene.weaponSystem = { playExplosion() {} };
    scene.terrain = { getHeightAt: () => 200 };
    scene.tanks = [owner, target];
    scene._createExplosion = (...args) => explosions.push(args);
    scene._requestTurnEnd = () => {};
    scene._bindWeaponEvents();

    bus.emit('weapon:tunnel', {
        projectile: { x: 100, y: 220, vx: 4, owner },
        weapon: { expRadius: 16, damage: 11 },
        mode: 'homingworm',
    });

    assert.ok(explosions.length >= 13);
    assert.ok(explosions.slice(0, -1).every(args => args[1] >= 209 && args[1] <= 213));
    assert.equal(explosions.at(-1)[0], target.x);
    assert.equal(explosions.at(-1)[3], 11);
    assert.equal(explosions.at(-1)[5], owner);
    for (const unsubscribe of scene._weaponUnsubs) unsubscribe();
});

test('score pipeline awards opponent damage and deducts self-inflicted damage', async () => {
    const { MatchRules } = await import('../src/rules/MatchRules.js');
    const bus = new EventBus();
    const scene = Object.create(GameScene.prototype);
    scene.eventBus = bus;
    scene._weaponUnsubs = [];
    scene.texts = [];
    scene.matchRules = new MatchRules([
        Array.from({ length: 10 }, (_, i) => `p1-${i}`),
        Array.from({ length: 10 }, (_, i) => `p2-${i}`),
    ]);
    scene.uiSystem = { updateScoreboard() {} };
    scene._bindWeaponEvents();
    const owner = { isP1: true };
    const enemy = { isP1: false };

    bus.emit('tank:damaged', { tank: enemy, amount: 12.5, source: owner });
    bus.emit('tank:damaged', { tank: owner, amount: 2.5, source: owner });

    assert.deepEqual(scene.matchRules.scores, [10, 0]);
    for (const unsubscribe of scene._weaponUnsubs) unsubscribe();
});

test('weapon draft alternates players, prevents reuse and completes balanced 10-weapon loadouts', async () => {
    const { WeaponDraft } = await import('../src/rules/WeaponDraft.js');
    const stock = Array.from({ length: 20 }, (_, index) => ({ id: `weapon-${index}`, name: `Weapon ${index}` }));
    const draft = new WeaponDraft(stock);
    assert.equal(draft.currentPlayer, 0);
    assert.equal(draft.choose('weapon-0'), true);
    assert.equal(draft.picks[0].length, 1);
    assert.equal(draft.currentPlayer, 1);
    assert.equal(draft.choose('weapon-0'), false);
    assert.equal(draft.picks[1].length, 0);
    for (let i = 1; i < 20; i++) assert.equal(draft.choose(`weapon-${i}`), true);
    assert.equal(draft.complete, true);
    const loadouts = draft.getLoadouts();
    assert.deepEqual(loadouts.map(list => list.length), [10, 10]);
    assert.equal(new Set(loadouts.flat()).size, 20);
});

test('weapon shop can randomize the remaining stock into complete loadouts', async () => {
    const { WeaponDraft } = await import('../src/rules/WeaponDraft.js');
    const stock = Array.from({ length: 20 }, (_, index) => ({ id: `weapon-${index}`, name: `Weapon ${index}` }));
    const draft = new WeaponDraft(stock);
    draft.choose('weapon-0');
    assert.equal(draft.randomize(() => 0.25), true);
    assert.deepEqual(draft.getLoadouts().map(list => list.length), [10, 10]);
    assert.equal(new Set(draft.getLoadouts().flat()).size, 20);
});

test('weapon audio falls back to synthesized cues instead of missing per-weapon files', async () => {
    const { AudioSystem } = await import('../src/systems/AudioSystem.js');
    const audio = new AudioSystem(new EventBus());
    const cues = [];
    audio.playSFX = cue => cues.push(cue);
    await audio.init();
    audio.playWeaponSound({ sounds: { fire: 'missing/fire.mp3' } }, 'fire');
    audio.playWeaponSound({ sounds: { explosion: 'missing/explosion.mp3' } }, 'explosion');
    audio.playWeaponSound({ sounds: { bounce: 'missing/bounce.mp3' } }, 'bounce');
    audio.playWeaponSound({ sounds: { special: 'missing/special.mp3' } }, 'special');
    assert.deepEqual(cues, ['pew', 'thud', 'ding', 'win']);
});


test('an impact frees its inactive projectile slot for a special weapon fragment', () => {
    const scene = Object.create(GameScene.prototype);
    const source = { active: false };
    scene.projectiles = [
        ...Array.from({ length: MAX_PROJECTILES - 1 }, () => ({ active: true })),
        source,
    ];
    scene.weaponSystem = { getWeapon: id => WEAPONS[id] };

    const fragment = scene._spawnFreeProjectile(120, 120, '_scatterbit', null, {
        vx: 1,
        vy: -2,
        minTravel: 0,
    });

    assert.ok(fragment, 'the inactive impact projectile must release one slot immediately');
    assert.equal(scene._activeProjectileCount(), MAX_PROJECTILES);
    assert.equal(scene.projectiles.length, MAX_PROJECTILES + 1,
        'the source is still in the update loop and will be removed by GameScene after its callback');
});

test('a tank-fired burst releases a projectile object and respects the live-projectile cap', () => {
    const scene = Object.create(GameScene.prototype);
    scene.projectiles = [
        { active: false },
        ...Array.from({ length: MAX_PROJECTILES - 1 }, () => ({ active: true })),
    ];
    scene.weaponSystem = { getWeapon: id => WEAPONS[id] };
    scene._barrelTip = () => ({ x: 100, y: 100 });
    scene.particles = [];
    scene._spawnParticle = () => {};

    const tank = { x: 100, y: 100, tilt: 0, angle: 45, power: 50, weapon: 'threeshot' };
    const projectile = scene._spawnProjectileFromTank(tank, 'threeshot');

    assert.ok(projectile);
    assert.equal(scene._activeProjectileCount(), MAX_PROJECTILES);
});

test('custom multi-shot effects request turn completion even when no projectile slot is available', () => {
    const scene = Object.create(GameScene.prototype);
    scene.eventBus = new EventBus();
    scene.projectiles = Array.from({ length: MAX_PROJECTILES }, () => ({ active: true }));
    scene._pendingShots = 0;
    scene._timeouts = [];
    scene._weaponUnsubs = [];
    scene.texts = [];
    scene.weaponSystem = { playFire() {} };
    let requestedDelay = null;
    scene._requestTurnEnd = delay => { requestedDelay = delay; };
    scene._bindWeaponEvents();

    scene.eventBus.emit('weapon:fireBurst', {
        tank: { x: 100, y: 100 },
        weapon: WEAPONS.threeshot,
        shots: [{ weaponId: 'threeshot', angle: 45, power: 50 }],
    });

    assert.equal(scene.projectiles.length, MAX_PROJECTILES);
    assert.equal(requestedDelay, 900,
        'a rejected burst must still finish its turn instead of leaving controls locked');

    for (const unsubscribe of scene._weaponUnsubs) unsubscribe();
});


test('Crazy Ivan requests turn completion if the projectile cap rejects all fragments', () => {
    const scene = Object.create(GameScene.prototype);
    scene.eventBus = new EventBus();
    scene.projectiles = Array.from({ length: MAX_PROJECTILES }, () => ({ active: true }));
    scene._weaponUnsubs = [];
    scene.weaponSystem = { getWeapon: id => WEAPONS[id], playSpecial() {} };
    let requested = false;
    scene._requestTurnEnd = () => { requested = true; };
    scene._bindWeaponEvents();

    scene.eventBus.emit('weapon:crazyIvan', {
        projectile: { x: 120, y: 120, owner: { isP1: true } },
        target: { x: 180, y: 110 },
        weapon: WEAPONS.crazyivan,
    });

    assert.equal(scene.projectiles.length, MAX_PROJECTILES);
    assert.equal(requested, true);
    for (const unsubscribe of scene._weaponUnsubs) unsubscribe();
});

test('Scatter Shot requests turn completion if the projectile cap rejects all fragments', () => {
    const scene = Object.create(GameScene.prototype);
    scene.eventBus = new EventBus();
    scene.projectiles = Array.from({ length: MAX_PROJECTILES }, () => ({ active: true }));
    scene._weaponUnsubs = [];
    scene.weaponSystem = { getWeapon: id => WEAPONS[id], playSpecial() {} };
    let requested = false;
    scene._requestTurnEnd = () => { requested = true; };
    scene._bindWeaponEvents();

    scene.eventBus.emit('weapon:scatterShot', {
        projectile: { x: 120, y: 120, owner: { isP1: true } },
        weapon: WEAPONS.scattershot,
    });

    assert.equal(scene.projectiles.length, MAX_PROJECTILES);
    assert.equal(requested, true);
    for (const unsubscribe of scene._weaponUnsubs) unsubscribe();
});


test('special weapon fragments queue at capacity and spawn as impacts free slots', () => {
    const scene = Object.create(GameScene.prototype);
    scene.projectiles = Array.from({ length: MAX_PROJECTILES }, () => ({ active: true }));
    scene._pendingProjectileSpawns = [];
    scene.weaponSystem = { getWeapon: id => WEAPONS[id] };

    for (let i = 0; i < HAIL_PELLET_COUNT; i++) {
        assert.equal(
            scene._spawnFreeProjectile(120 + i, 120, '_hailbit', null, { vx: 0, vy: -2, minTravel: 0 }),
            null,
        );
    }
    assert.equal(scene._pendingProjectileSpawns.length, HAIL_PELLET_COUNT);
    assert.equal(scene._activeProjectileCount(), MAX_PROJECTILES);

    // Simulate 160 current projectiles impacting and being removed by GameScene.
    scene.projectiles.splice(0, HAIL_PELLET_COUNT);
    assert.equal(scene._drainPendingProjectileSpawns(), HAIL_PELLET_COUNT);

    assert.equal(scene._pendingProjectileSpawns.length, 0);
    assert.equal(scene.projectiles.length, MAX_PROJECTILES);
    assert.equal(scene._activeProjectileCount(), MAX_PROJECTILES);
    assert.ok(scene.projectiles.every(projectile => projectile.typeId !== '_hailbit' || projectile.active));
});

test('turn advancement waits until queued weapon fragments have been spawned', () => {
    const scene = Object.create(GameScene.prototype);
    scene.stateManager = { is: state => state === 'animating' };
    scene._turnEndRequested = true;
    scene._turnAdvanceScheduled = false;
    scene.projectiles = [];
    scene._pendingShots = 0;
    scene._pendingProjectileSpawns = [{ kind: 'free' }];
    scene._fireZones = [];
    let scheduledDelay = null;
    scene._nextTurnDelayed = delay => { scheduledDelay = delay; };

    scene._maybeAdvanceTurn(900);
    assert.equal(scheduledDelay, null, 'the turn must wait while queued fragments have not spawned');

    scene._pendingProjectileSpawns = [];
    scene._maybeAdvanceTurn(900);
    assert.equal(scheduledDelay, 900, 'turn advancement can be scheduled once the queue is empty');
});
