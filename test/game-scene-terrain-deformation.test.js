import test from 'node:test';
import assert from 'node:assert/strict';
import { GameScene } from '../src/scenes/GameScene.js';
import { Tank } from '../src/entities/Tank.js';
import { EventBus } from '../src/core/EventBus.js';

const FIXED_STEP_MS = 1000 / 60;

function makeGameScene({ airborne = false } = {}) {
    const eventBus = new EventBus();
    const scene = new GameScene(
        { setResizeCallback() {} },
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
    scene.terrain.heightMap = new Array(600).fill(300);
    scene.terrain.target = scene.terrain.heightMap.slice();
    scene.terrain.velocity = new Array(600).fill(0);
    scene.terrain.grassLine = scene.terrain.heightMap.slice();

    const tank = new Tank(300, '#00f', false, eventBus);
    tank.setTerrain(scene.terrain);
    if (airborne) {
        tank.y = 200;
        tank.grounded = false;
    } else {
        tank.settleOnTerrain();
    }

    scene.tanks = [tank];
    scene.projectiles = [];
    scene.particles = [];
    scene.texts = [];
    scene._fireZones = [];

    // Turn progression is unrelated to this physics integration test.
    scene._maybeAdvanceTurn = () => {};

    return { scene, terrain: scene.terrain, tank };
}

function observeFixedStepOrder(terrain, tank) {
    const order = [];
    const meltDeltas = [];
    const tankStates = [];
    const updateMelt = terrain.updateMelt.bind(terrain);
    const updateTank = tank.update.bind(tank);

    terrain.updateMelt = (deltaMs) => {
        order.push('terrain');
        meltDeltas.push(deltaMs);
        return updateMelt(deltaMs);
    };

    tank.update = () => {
        order.push('tank');
        const supportRecession = tank._getSupportPose().y - tank.y;
        updateTank();
        tankStates.push({
            supportRecession,
            grounded: tank.grounded,
            y: tank.y,
            supportY: tank._getSupportPose().y,
        });
    };

    return { order, meltDeltas, tankStates };
}

function expectedFiveStepOrder() {
    return Array.from({ length: 5 }, () => ['terrain', 'tank']).flat();
}

test('GameScene splits a 100ms render frame into paired fixed terrain and tank updates', (t) => {
    const { scene, terrain, tank } = makeGameScene();
    const observed = observeFixedStepOrder(terrain, tank);

    terrain.destroy(300, 300, 200);
    scene.update(100);

    assert.deepEqual(observed.order, expectedFiveStepOrder(),
        'each fixed simulation step must melt terrain before updating tanks');
    assert.equal(observed.meltDeltas.length, 5);
    for (const deltaMs of observed.meltDeltas) {
        assert.ok(Math.abs(deltaMs - FIXED_STEP_MS) < 1e-9,
            'GameScene must pass one 60Hz step, not the full render-frame delta, to terrain melting');
    }

    assert.equal(observed.tankStates.length, 5);
    const maxSupportRecession = Math.max(...observed.tankStates.map(state => state.supportRecession));
    t.diagnostic(`Maximum support recession before tank physics: ${maxSupportRecession.toFixed(3)}px per 60Hz tick.`);

    for (const state of observed.tankStates) {
        assert.equal(state.grounded, true,
            'a tank resting on the terrain must remain grounded through each real GameScene step');
        assert.ok(Math.abs(state.y - state.supportY) < 0.001,
            'the tank must finish each step positioned on its current support pose');
    }
});

test('GameScene does not carry a tank that was already airborne when terrain recedes', () => {
    const { scene, terrain, tank } = makeGameScene({ airborne: true });
    const observed = observeFixedStepOrder(terrain, tank);
    const startingY = tank.y;

    terrain.destroy(300, 300, 200);
    scene.update(100);

    assert.deepEqual(observed.order, expectedFiveStepOrder());
    assert.equal(observed.meltDeltas.length, 5);
    assert.equal(tank.grounded, false,
        'a tank that started in the air must not be attached to a receding surface');
    assert.ok(tank.y > startingY,
        'gravity must continue moving the airborne tank down during the fixed steps');
});
