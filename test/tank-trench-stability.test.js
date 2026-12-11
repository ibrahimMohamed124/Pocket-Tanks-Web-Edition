import test from 'node:test';
import assert from 'node:assert/strict';
import { Tank } from '../src/entities/Tank.js';
import { EventBus } from '../src/core/EventBus.js';
import { Terrain } from '../src/entities/Terrain.js';

function makeTrench() {
    const width = 240;
    const center = 120;
    const heightMap = Array.from({ length: width }, (_, x) => {
        const distance = Math.abs(x - center);
        return Math.max(90, 190 - Math.max(0, distance - 5) * 7);
    });
    return {
        width,
        heightMap,
        getHeightAt(x) {
            return heightMap[Math.max(0, Math.min(width - 1, Math.round(x)))];
        },
    };
}

function makeFlatTerrain(surfaceY = 300) {
    const terrain = new Terrain(new EventBus());
    terrain.width = 600;
    terrain.height = 600;
    terrain.heightMap = new Array(terrain.width).fill(surfaceY);
    terrain.target = terrain.heightMap.slice();
    terrain.velocity = new Array(terrain.width).fill(0);
    terrain.grassLine = terrain.heightMap.slice();
    return terrain;
}

test('tank remains stable in a narrow U-shaped trench instead of bouncing between floor and walls', () => {
    const tank = new Tank(120, '#00f', false, new EventBus());
    tank.setTerrain(makeTrench());
    tank.settleOnTerrain();

    let groundedTransitions = 0;
    let previousGrounded = tank.grounded;
    let minY = tank.y;
    let maxY = tank.y;
    for (let frame = 0; frame < 600; frame++) {
        tank.update();
        if (tank.grounded !== previousGrounded) groundedTransitions++;
        previousGrounded = tank.grounded;
        minY = Math.min(minY, tank.y);
        maxY = Math.max(maxY, tank.y);
    }

    assert.equal(groundedTransitions, 0, 'a resting tank must not repeatedly detach and land');
    assert.equal(tank.grounded, true);
    assert.equal(tank.vy, 0);
    assert.ok(maxY - minY < 0.01, `vertical position oscillated by ${(maxY - minY).toFixed(2)}px`);
});

test('tank support line never clips through steep terrain across the full track width', () => {
    const terrain = makeTrench();
    const tank = new Tank(120, '#00f', false, new EventBus());
    tank.setTerrain(terrain);
    tank.settleOnTerrain();

    const supportSlope = Math.tan(tank.tilt);
    for (let x = Math.ceil(tank.x - 18); x <= Math.floor(tank.x + 18); x++) {
        const tankBottom = tank.y + supportSlope * (x - tank.x);
        assert.ok(tankBottom <= terrain.getHeightAt(x) + 0.001, `tank support line penetrates terrain at column ${x}`);
    }
});

test('a falling tank lands once on the support envelope and stays grounded', () => {
    const tank = new Tank(120, '#00f', false, new EventBus());
    tank.setTerrain(makeTrench());
    tank.y = 20;
    tank.grounded = false;

    for (let frame = 0; frame < 180; frame++) tank.update();

    assert.equal(tank.grounded, true);
    assert.equal(tank.vy, 0);
    const settledY = tank.y;
    for (let frame = 0; frame < 180; frame++) tank.update();
    assert.ok(Math.abs(tank.y - settledY) < 0.01);
});


test('a grounded tank follows the terrain when a crater recedes faster than one physics tick', () => {
    const terrain = makeFlatTerrain();
    const tank = new Tank(300, '#00f', false, new EventBus());
    tank.setTerrain(terrain);
    tank.settleOnTerrain();
    const startingY = tank.y;

    // A long terrain update can move the live surface by more than the normal
    // two-pixel contact tolerance before the tank gets its next physics update.
    terrain.destroy(300, 300, 200);
    terrain.updateMelt(100);
    const deformedSupport = tank._getSupportPose();
    assert.ok(deformedSupport.y > startingY + 2, 'the crater must move the support surface down');

    tank.update();

    assert.equal(tank.grounded, true, 'a tank that was grounded must remain attached to the receding surface');
    assert.equal(tank.vy, 0, 'surface movement must not turn a supported tank into a falling tank');
    assert.ok(Math.abs(tank.y - tank._getSupportPose().y) < 0.001, 'the tank must be placed on the deformed support pose');
});

test('an airborne tank still falls when the terrain recedes beneath it', () => {
    const terrain = makeFlatTerrain();
    const tank = new Tank(300, '#00f', false, new EventBus());
    tank.setTerrain(terrain);
    tank.y = 200;
    tank.grounded = false;

    terrain.destroy(300, 300, 200);
    terrain.updateMelt(100);
    const airborneY = tank.y;
    tank.update();

    assert.equal(tank.grounded, false, 'an airborne tank must not be attached to a surface it was not resting on');
    assert.ok(tank.y > airborneY, 'gravity must continue moving the airborne tank down');
});
