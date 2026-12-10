// Match rules for the classic Pocket Tanks-style two-player game.
export const MATCH_RULES = Object.freeze({
    volleys: 10,
    shotsPerPlayer: 10,
    weaponsPerPlayer: 10,
    draftSize: 20,
    movesPerPlayer: 4,
});

function roundTenth(value) {
    const magnitude = Math.round((Math.abs(value) + Number.EPSILON) * 10) / 10;
    return Math.sign(value) * magnitude;
}

export class MatchRules {
    constructor(loadouts, rules = MATCH_RULES) {
        if (!Array.isArray(loadouts) || loadouts.length !== 2) {
            throw new TypeError('A match requires exactly two weapon loadouts.');
        }

        this.rules = rules;
        this.loadouts = loadouts.map((loadout, index) => {
            if (!Array.isArray(loadout) || loadout.length !== rules.weaponsPerPlayer) {
                throw new RangeError(`Player ${index + 1} must receive exactly ${rules.weaponsPerPlayer} weapons.`);
            }
            return [...loadout];
        });

        const allWeapons = this.loadouts.flat();
        if (new Set(allWeapons).size !== allWeapons.length) {
            throw new Error('A drafted weapon can only be assigned once per match.');
        }

        this.usedWeapons = [new Set(), new Set()];
        this.scores = [0, 0];
        this.movesRemaining = [rules.movesPerPlayer, rules.movesPerPlayer];
        this.shotsTaken = 0;
    }

    get currentPlayer() {
        return this.shotsTaken % 2;
    }

    get volley() {
        return Math.min(this.rules.volleys, Math.floor(this.shotsTaken / 2) + 1);
    }

    get complete() {
        return this.shotsTaken >= this.rules.volleys * 2;
    }

    getWinner() {
        if (!this.complete) return null;
        if (this.scores[0] === this.scores[1]) return -1;
        return this.scores[0] > this.scores[1] ? 0 : 1;
    }

    availableWeapons(playerIndex) {
        return this.loadouts[playerIndex].filter(id => !this.usedWeapons[playerIndex].has(id));
    }

    hasWeapon(playerIndex, weaponId) {
        return this.availableWeapons(playerIndex).includes(weaponId);
    }

    consumeWeapon(playerIndex, weaponId) {
        if (!this.hasWeapon(playerIndex, weaponId)) return false;
        this.usedWeapons[playerIndex].add(weaponId);
        return true;
    }

    consumeMove(playerIndex) {
        if (this.movesRemaining[playerIndex] <= 0) return false;
        this.movesRemaining[playerIndex] -= 1;
        return true;
    }

    recordImpact(attackerIndex, targetIndex, points) {
        if (![0, 1].includes(attackerIndex) || ![0, 1].includes(targetIndex)) return false;
        if (!Number.isFinite(points) || points <= 0) return false;
        const rawDelta = attackerIndex === targetIndex ? -points : points;
        const delta = roundTenth(rawDelta);
        this.scores[attackerIndex] = roundTenth(this.scores[attackerIndex] + delta);
        return delta;
    }

    recordShot() {
        if (this.complete) return false;
        this.shotsTaken += 1;
        return true;
    }
}
