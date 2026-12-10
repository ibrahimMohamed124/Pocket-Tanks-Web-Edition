import test from 'node:test';
import assert from 'node:assert/strict';
import { consumeFixedSteps } from '../src/utils/FixedStepClock.js';
import { Tank } from '../src/entities/Tank.js';
import { EventBus } from '../src/core/EventBus.js';
import { InputSystem } from '../src/systems/InputSystem.js';
import { GameScene } from '../src/scenes/GameScene.js';
import { MatchRules } from '../src/rules/MatchRules.js';

const STEP_MS = 1000 / 60;

test('fixed-step simulation advances at 60Hz on 30, 60, 144 and 240Hz displays', () => {
    for (const refreshRate of [30, 60, 144, 240]) {
        let accumulator = 0;
        let steps = 0;
        for (let frame = 0; frame < refreshRate; frame++) {
            const result = consumeFixedSteps(accumulator, 1000 / refreshRate, STEP_MS, 5);
            accumulator = result.remainderMs;
            steps += result.steps;
        }
        assert.equal(steps, 60, `${refreshRate}Hz should simulate 60 steps in one second`);
        assert.ok(accumulator < STEP_MS);
    }
});

test('negative or zero frame deltas do not advance simulation', () => {
    const result = consumeFixedSteps(0, -25, STEP_MS, 5);
    assert.equal(result.steps, 0);
    assert.equal(result.remainderMs, 0);
});

test('tank movement stops after four actions instead of refilling each turn', () => {
    const tank = new Tank(250, '#f00', true, new EventBus());
    tank.setTerrain({ width: 500, getHeightAt: () => 300 });
    tank.settleOnTerrain();
    for (let i = 0; i < 4; i++) assert.equal(tank.move(1), true);
    assert.equal(tank.fuel, 0);
    assert.equal(tank.move(1), false);
});

test('Tank damage emits its source without killing the tank', () => {
    const bus = new EventBus();
    const attacker = { isP1: true };
    const target = new Tank(200, '#00f', false, bus);
    let damageEvent;
    bus.on('tank:damaged', event => { damageEvent = event; });
    const initialHp = target.hp;
    assert.equal(target.takeDamage(22, attacker), 22);
    assert.equal(target.hp, initialHp);
    assert.equal(damageEvent.amount, 22);
    assert.equal(damageEvent.source, attacker);
});

test('keyboard controls map arrows to angle and power correctly and are gated when disabled', () => {
    const oldWindow = globalThis.window;
    const handlers = new Map();
    globalThis.window = {
        addEventListener: (name, callback) => handlers.set(name, callback),
        removeEventListener: (name, callback) => {
            if (handlers.get(name) === callback) handlers.delete(name);
        },
    };
    try {
        const bus = new EventBus();
        const actions = [];
        for (const action of ['fire', 'powerUp', 'powerDown', 'angleUp', 'angleDown']) {
            bus.on(`input:${action}`, () => actions.push(action));
        }
        const input = new InputSystem(bus);
        const keydown = handlers.get('keydown');
        const event = code => ({ code, preventDefault() {} });
        keydown(event('Space')); // disabled at construction
        input.setEnabled(true);
        keydown(event('ArrowUp'));
        keydown(event('ArrowDown'));
        keydown(event('ArrowRight'));
        keydown(event('ArrowLeft'));
        keydown(event('Space'));
        input.setEnabled(false);
        keydown(event('Space'));
        assert.deepEqual(actions, ['powerUp', 'powerDown', 'angleUp', 'angleDown', 'fire']);
        input.dispose();
        assert.equal(handlers.has('keydown'), false);
    } finally {
        if (oldWindow === undefined) delete globalThis.window;
        else globalThis.window = oldWindow;
    }
});

test('aim and weapon controls cannot mutate the tank outside the playing state', () => {
    const scene = Object.create(GameScene.prototype);
    scene.stateManager = { is: state => state === 'playing' ? false : true };
    scene.currentPlayer = 0;
    scene.tanks = [{ angle: 45, power: 50, weapon: 'singleshot' }];
    scene.matchRules = new MatchRules([
        Array.from({ length: 10 }, (_, i) => `a${i}`),
        Array.from({ length: 10 }, (_, i) => `b${i}`),
    ]);
    scene._setAngle(300);
    scene._setPower(90);
    scene._setWeapon('a1');
    assert.deepEqual(scene.tanks[0], { angle: 45, power: 50, weapon: 'singleshot' });
});

test('fire consumes one selected weapon and disables controls during animation', () => {
    const scene = Object.create(GameScene.prototype);
    let state = 'playing';
    let inputEnabled = true;
    const match = new MatchRules([
        Array.from({ length: 10 }, (_, i) => `a${i}`),
        Array.from({ length: 10 }, (_, i) => `b${i}`),
    ]);
    scene.stateManager = {
        is: value => state === value,
        transition: next => { state = next; return true; },
    };
    scene.matchRules = match;
    scene.currentPlayer = 0;
    scene.tanks = [{ weapon: 'a0' }];
    scene.projectiles = [];
    scene.inputSystem = { setEnabled: value => { inputEnabled = value; } };
    scene.weaponSystem = {
        fire: () => ({ projectile: { id: 'test-shot' }, weapon: { id: 'a0' } }),
        playFire() {},
    };
    scene._onFire();
    assert.equal(match.hasWeapon(0, 'a0'), false);
    assert.equal(scene.projectiles.length, 1);
    assert.equal(state, 'animating');
    assert.equal(inputEnabled, false);
});

test('aim angle wraps through the full 0–359 degree range', () => {
    const scene = Object.create(GameScene.prototype);
    let state = 'playing';
    scene.stateManager = { is: value => state === value };
    scene.currentPlayer = 0;
    scene.tanks = [{ angle: 359, power: 50 }];
    scene._syncUI = () => {};
    scene._adjustAngle(1);
    assert.equal(scene.tanks[0].angle, 0);
    scene._setAngle(359);
    assert.equal(scene.tanks[0].angle, 359);
    scene._setAngle(999);
    assert.equal(scene.tanks[0].angle, 359);
});
