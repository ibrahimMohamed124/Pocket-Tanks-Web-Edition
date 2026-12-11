import test from 'node:test';
import assert from 'node:assert/strict';
import { EventBus } from '../src/core/EventBus.js';
import { GameScene } from '../src/scenes/GameScene.js';
import { Projectile } from '../src/entities/Projectile.js';
import { Particle, FloatingText } from '../src/entities/Particle.js';
import { UISystem, formatScore } from '../src/systems/UISystem.js';

function createResizeHarness() {
    let resizeCallback;
    let resizeCalls = 0;
    const scene = new GameScene(
        { setResizeCallback(callback) { resizeCallback = callback; } },
        new EventBus(),
        {},
        { handleResize() { resizeCalls += 1; } },
        {}, {}, {}, {}, {},
    );
    return {
        scene,
        resize(width, height) { resizeCallback(width, height); },
        get resizeCalls() { return resizeCalls; },
    };
}

test('resizing the canvas transforms all active world entities and preserves projectile motion', () => {
    const harness = createResizeHarness();
    const { scene } = harness;
    scene.terrain.generate(800, 600);

    const tank = {
        x: 400,
        y: 200,
        vx: 8,
        buried: true,
        settled: false,
        settleOnTerrain() { this.settled = true; },
    };
    scene.tanks = [tank];

    const projectile = new Projectile(400, 200, 45, 50, 'test', { radius: 4 }, tank, {
        vx: 8, vy: -4, minTravel: 34,
    });
    projectile.prevX = 380;
    projectile.prevY = 210;
    projectile._spawnX = 390;
    projectile._spawnY = 205;
    projectile.distance = 10;
    scene.projectiles = [projectile];

    scene.particles = [new Particle(100, 100, '#fff', 8, 4, 6)];
    scene.texts = [new FloatingText(300, 200, 'HIT', '#fff')];
    scene.texts[0].radius = 40;
    scene._fireZones = [{ x: 600, y: 300, radius: 20, age: 0.5 }];

    // A portrait-like resize deliberately changes the axes by different amounts.
    harness.resize(400, 900);

    assert.equal(tank.x, 200);
    assert.equal(tank.y, 300);
    assert.equal(tank.vx, 0);
    assert.equal(tank.settled, true);

    assert.equal(projectile.x, 200);
    assert.equal(projectile.y, 300);
    assert.equal(projectile.prevX, 190);
    assert.equal(projectile.prevY, 315);
    assert.equal(projectile._spawnX, 195);
    assert.equal(projectile._spawnY, 307.5);
    assert.equal(projectile.vx, 4);
    assert.equal(projectile.vy, -6);
    assert.equal(projectile.radius, 2);
    assert.equal(projectile._minTravel, 17);
    assert.equal(projectile.distance, 5);

    assert.deepEqual(
        [scene.particles[0].x, scene.particles[0].y, scene.particles[0].vx, scene.particles[0].vy, scene.particles[0].size],
        [50, 150, 2, 9, 4],
    );
    assert.deepEqual(
        [scene.texts[0].x, scene.texts[0].y, scene.texts[0].radius, scene.texts[0].rise],
        [150, 300, 20, 45],
    );
    assert.deepEqual(
        [scene._fireZones[0].x, scene._fireZones[0].y, scene._fireZones[0].radius],
        [300, 450, 10],
    );
    assert.equal(harness.resizeCalls, 1);
});

test('a no-op canvas resize does not move active entities', () => {
    const harness = createResizeHarness();
    harness.scene.terrain.generate(800, 600);
    const projectile = new Projectile(120, 140, 45, 40, 'test', { radius: 4 }, null, { vx: 3, vy: -2 });
    harness.scene.projectiles = [projectile];

    harness.resize(800, 600);

    assert.deepEqual([projectile.x, projectile.y, projectile.vx, projectile.vy], [120, 140, 3, -2]);
});

function withDocument(elements, callback) {
    const previous = globalThis.document;
    globalThis.document = {
        getElementById(id) { return elements[id] ?? null; },
    };
    try {
        callback();
    } finally {
        if (previous === undefined) delete globalThis.document;
        else globalThis.document = previous;
    }
}

test('score formatting preserves tenths instead of rounding close scores into a displayed tie', () => {
    assert.equal(formatScore(10.2), '10.2');
    assert.equal(formatScore(10.4), '10.4');
    assert.equal(formatScore(10), '10.0');
    assert.equal(formatScore(-0), '0.0');

    const elements = {
        'p1-score': { textContent: '' },
        'p2-score': { textContent: '' },
        'round-display': { textContent: '' },
        'p1-moves': { textContent: '' },
        'p2-moves': { textContent: '' },
    };
    withDocument(elements, () => {
        const ui = Object.create(UISystem.prototype);
        ui.updateScoreboard({
            scores: [10.2, 10.4],
            shotsTaken: 0,
            rules: { volleys: 10 },
            movesRemaining: [4, 4],
        });
    });

    assert.equal(elements['p1-score'].textContent, '10.2');
    assert.equal(elements['p2-score'].textContent, '10.4');
});

test('final score uses the same one-decimal precision as the live scoreboard', () => {
    const overlay = { innerHTML: '', style: {} };
    withDocument({ overlay }, () => {
        const ui = Object.create(UISystem.prototype);
        ui._eventBus = { emit() {} };
        ui._showGameOver({
            index: 1,
            text: 'PLAYER 2',
            color: '#55aaff',
            scores: [10.2, 10.4],
        });
    });

    assert.match(overlay.innerHTML, /FINAL SCORE · 10\.2 — 10\.4/);
});
