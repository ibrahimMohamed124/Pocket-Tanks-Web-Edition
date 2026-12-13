import test from 'node:test';
import assert from 'node:assert/strict';
import { EventBus } from '../src/core/EventBus.js';
import { GameScene } from '../src/scenes/GameScene.js';
import { Tank } from '../src/entities/Tank.js';
import { TANK_HEIGHT, TANK_UI_GAP } from '../src/utils/constants.js';

const FIXED_STEP_MS = 1000 / 60;

function withBottomBar(getTop, callback) {
    const previousDocument = globalThis.document;
    globalThis.document = {
        getElementById(id) {
            if (id !== 'bottom-bar') return null;
            return {
                getBoundingClientRect() {
                    const top = getTop();
                    return { top, height: 90, bottom: top + 90, left: 0, right: 600, width: 600 };
                },
            };
        },
    };

    try {
        callback();
    } finally {
        if (previousDocument === undefined) delete globalThis.document;
        else globalThis.document = previousDocument;
    }
}

function makeScene({ surfaceY = 260, canvasTop = 24, height = 313 } = {}) {
    let barTop = 201;
    const eventBus = new EventBus();
    const canvasManager = {
        width: 600,
        height,
        canvas: { getBoundingClientRect: () => ({ top: canvasTop }) },
        setResizeCallback() {},
    };
    const scene = new GameScene(
        canvasManager,
        eventBus,
        { isAny: () => true },
        { markDirty() {} },
        {},
        {},
        {},
        {},
        {}
    );

    scene.terrain.width = 600;
    scene.terrain.height = 600;
    scene.terrain.heightMap = new Array(600).fill(surfaceY);
    scene.terrain.target = scene.terrain.heightMap.slice();
    scene.terrain.velocity = new Array(600).fill(0);
    scene.terrain.grassLine = scene.terrain.heightMap.slice();

    const tank = new Tank(300, '#00f', false, eventBus);
    tank.setTerrain(scene.terrain);
    tank.y = surfaceY;
    tank.grounded = true;

    scene.tanks = [tank];
    scene.projectiles = [];
    scene.particles = [];
    scene.texts = [];
    scene._fireZones = [];
    scene._maybeAdvanceTurn = () => {};

    return {
        scene,
        tank,
        terrain: scene.terrain,
        setBarTop(value) { barTop = value; },
        getBarTop() { return barTop; },
        canvasTop,
    };
}

function assertTankAboveBar(tank, barTop, canvasTop) {
    const barTopInCanvas = barTop - canvasTop;
    const visibleBottom = tank.y + tank._getVisualBottomExtent(tank.tilt);
    assert.ok(
        visibleBottom <= barTopInCanvas - TANK_UI_GAP + 0.001,
        `tank bottom (${visibleBottom.toFixed(2)}px) crossed the control bar (${(barTopInCanvas - TANK_UI_GAP).toFixed(2)}px)`
    );
}

test('repeated deep terrain deformation cannot move a grounded tank behind the bottom controls', () => {
    const harness = makeScene();
    const { scene, tank, terrain, canvasTop } = harness;

    withBottomBar(() => harness.getBarTop(), () => {
        // Simulate several large blasts before and during the terrain's melt updates.
        for (let blast = 0; blast < 8; blast++) {
            terrain.destroy(300, 245 + blast * 3, 180 + blast * 4);
        }

        for (let frame = 0; frame < 240; frame++) {
            scene.update(FIXED_STEP_MS);
            assertTankAboveBar(tank, harness.getBarTop(), canvasTop);
        }

        assert.equal(tank.grounded, true);
        assert.ok(tank.y < 200, 'the tank must remain in the visible playfield instead of following the crater below the HUD');
    });
});

test('the tank boundary follows the responsive control bar when its position changes', () => {
    const harness = makeScene();
    const { scene, tank, canvasTop } = harness;

    withBottomBar(() => harness.getBarTop(), () => {
        scene.update(FIXED_STEP_MS);
        assertTankAboveBar(tank, harness.getBarTop(), canvasTop);
        const previousY = tank.y;

        // A taller mobile control layout moves the bar upward.
        harness.setBarTop(171);
        scene.update(FIXED_STEP_MS);

        assert.ok(tank.y < previousY, 'the tank should move up when the responsive control bar grows');
        assertTankAboveBar(tank, harness.getBarTop(), canvasTop);
    });
});

test('a tank on terrain above the control bar is not unnecessarily lifted', () => {
    const harness = makeScene({ surfaceY: 120 });
    const { scene, tank, canvasTop } = harness;

    withBottomBar(() => harness.getBarTop(), () => {
        scene.update(FIXED_STEP_MS);
        assert.equal(tank.y, 120);
        assertTankAboveBar(tank, harness.getBarTop(), canvasTop);
    });
});

test('an airborne tank lands on the playfield boundary instead of falling under the controls', () => {
    const harness = makeScene({ surfaceY: 560 });
    const { scene, tank, canvasTop } = harness;
    tank.y = 130;
    tank.grounded = false;

    withBottomBar(() => harness.getBarTop(), () => {
        for (let frame = 0; frame < 120; frame++) {
            scene.update(FIXED_STEP_MS);
            assertTankAboveBar(tank, harness.getBarTop(), canvasTop);
        }
        assert.equal(tank.grounded, true);
    });
});

test('a deep sloped surface uses a level virtual floor above the bottom controls', () => {
    const harness = makeScene({ surfaceY: 220 });
    const { scene, tank, terrain, canvasTop } = harness;
    const center = Math.round(tank.x);

    // Model the steep side of a deep crater that continues behind the control bar.
    terrain.heightMap = Array.from(
        { length: terrain.width },
        (_, x) => 220 + (x - center) * 0.5
    );
    terrain.target = terrain.heightMap.slice();
    terrain.grassLine = terrain.heightMap.slice();

    withBottomBar(() => harness.getBarTop(), () => {
        scene.update(FIXED_STEP_MS);

        assert.equal(tank.grounded, true);
        assert.equal(tank.tilt, 0, 'the virtual control-bar floor must not inherit the off-screen slope');
        assertTankAboveBar(tank, harness.getBarTop(), canvasTop);

        const left = Math.ceil(tank.x - 18);
        const right = Math.floor(tank.x + 18);
        for (let x = left; x <= right; x++) {
            assert.ok(
                tank.y <= terrain.getHeightAt(x) + 0.001,
                `level tank support penetrated terrain at column ${x}`
            );
        }
    });
});

test('a Dirtball-buried tank stays above the responsive bottom bar', () => {
    const harness = makeScene({ surfaceY: 165 });
    const { scene, tank, canvasTop } = harness;

    withBottomBar(() => harness.getBarTop(), () => {
        // First apply the ordinary playfield clamp, then let a Dirtball bury the tank.
        scene.update(FIXED_STEP_MS);
        scene._createDirtMound(tank.x, tank.y - TANK_HEIGHT / 2, 46, 0, false);
        assert.equal(tank.buried, true, 'the raised Dirtball mound should cover the tank');
        assertTankAboveBar(tank, harness.getBarTop(), canvasTop);
        const previousY = tank.y;

        // The responsive control layout grows and moves its top edge upward.
        harness.setBarTop(160);
        scene.update(FIXED_STEP_MS);

        assert.equal(tank.buried, true, 'the tank should remain buried while dirt still covers it');
        assert.ok(tank.y < previousY, 'the buried tank must be lifted to respect the new bar boundary');
        assertTankAboveBar(tank, harness.getBarTop(), canvasTop);
    });
});

test('a steep terrain slope above the controls keeps its natural tank tilt', () => {
    const harness = makeScene({ surfaceY: 120 });
    const { scene, tank, terrain, canvasTop } = harness;
    const center = Math.round(tank.x);

    terrain.heightMap = Array.from(
        { length: terrain.width },
        (_, x) => 120 + (x - center) * 0.5
    );
    terrain.target = terrain.heightMap.slice();
    terrain.grassLine = terrain.heightMap.slice();

    withBottomBar(() => harness.getBarTop(), () => {
        scene.update(FIXED_STEP_MS);

        assert.ok(
            Math.abs(tank.tilt - Math.atan(0.5)) < 0.001,
            'normal slopes must retain their fitted support angle'
        );
        assertTankAboveBar(tank, harness.getBarTop(), canvasTop);
    });
});

