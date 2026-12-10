import test from 'node:test';
import assert from 'node:assert/strict';
import { MatchRules, MATCH_RULES } from '../src/rules/MatchRules.js';

function loadouts() {
    return [
        Array.from({ length: 10 }, (_, index) => `p1-${index}`),
        Array.from({ length: 10 }, (_, index) => `p2-${index}`),
    ];
}

test('a match requires two unique 10-weapon loadouts', () => {
    assert.throws(() => new MatchRules([['one'], ['two']]), /exactly 10/);
    const duplicate = loadouts();
    duplicate[1][0] = duplicate[0][0];
    assert.throws(() => new MatchRules(duplicate), /only be assigned once/);
    assert.equal(MATCH_RULES.volleys, 10);
    assert.equal(MATCH_RULES.movesPerPlayer, 4);
});

test('turns alternate and the match ends after 10 complete volleys', () => {
    const match = new MatchRules(loadouts());
    assert.equal(match.currentPlayer, 0);
    assert.equal(match.volley, 1);
    for (let shot = 0; shot < 20; shot++) {
        assert.equal(match.currentPlayer, shot % 2);
        assert.equal(match.recordShot(), true);
    }
    assert.equal(match.complete, true);
    assert.equal(match.shotsTaken, 20);
    assert.equal(match.volley, 10);
    assert.equal(match.recordShot(), false);
});

test('damage to an opponent scores points and self-damage deducts points', () => {
    const match = new MatchRules(loadouts());
    assert.equal(match.recordImpact(0, 1, 12.56), 12.6);
    assert.equal(match.recordImpact(0, 0, 3.25), -3.3);
    assert.deepEqual(match.scores, [9.3, 0]);
    assert.equal(match.recordImpact(1, 1, 10), -10);
    assert.deepEqual(match.scores, [9.3, -10]);
});

test('each player receives exactly four successful movement credits for the whole match', () => {
    const match = new MatchRules(loadouts());
    for (let i = 0; i < 4; i++) assert.equal(match.consumeMove(0), true);
    assert.equal(match.consumeMove(0), false);
    assert.equal(match.movesRemaining[0], 0);
    assert.equal(match.movesRemaining[1], 4);
    assert.equal(match.consumeMove(1), true);
});

test('weapons can only be used once by the owning player', () => {
    const match = new MatchRules(loadouts());
    assert.equal(match.hasWeapon(0, 'p1-0'), true);
    assert.equal(match.consumeWeapon(0, 'p1-0'), true);
    assert.equal(match.consumeWeapon(0, 'p1-0'), false);
    assert.equal(match.hasWeapon(1, 'p1-0'), false);
    assert.equal(match.availableWeapons(0).length, 9);
});

test('winner is decided by score after all volleys, including a draw', () => {
    const match = new MatchRules(loadouts());
    for (let i = 0; i < 10; i++) match.recordImpact(0, 1, 5);
    for (let i = 0; i < 20; i++) match.recordShot();
    assert.equal(match.getWinner(), 0);

    const tied = new MatchRules(loadouts());
    for (let i = 0; i < 20; i++) tied.recordShot();
    assert.equal(tied.getWinner(), -1);
});
