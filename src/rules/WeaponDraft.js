// Alternating, one-use weapon selection for a two-player pre-match draft.
export class WeaponDraft {
    constructor(stock, weaponsPerPlayer = 10) {
        if (!Array.isArray(stock) || stock.length !== weaponsPerPlayer * 2) {
            throw new RangeError(`The shop must contain exactly ${weaponsPerPlayer * 2} weapons.`);
        }
        const ids = stock.map(weapon => typeof weapon === 'string' ? weapon : weapon?.id);
        if (ids.some(id => typeof id !== 'string' || !id) || new Set(ids).size !== ids.length) {
            throw new Error('Shop weapons must have unique, non-empty IDs.');
        }

        this.weaponsPerPlayer = weaponsPerPlayer;
        this.remaining = [...stock];
        this.picks = [[], []];
        this.currentPlayer = 0;
    }

    get complete() {
        return this.picks.every(playerPicks => playerPicks.length === this.weaponsPerPlayer);
    }

    choose(weaponId) {
        if (this.complete) return false;
        if (this.picks[this.currentPlayer].length >= this.weaponsPerPlayer) {
            this.currentPlayer = 1 - this.currentPlayer;
        }
        const index = this.remaining.findIndex(weapon => (typeof weapon === 'string' ? weapon : weapon.id) === weaponId);
        if (index < 0) return false;

        const [weapon] = this.remaining.splice(index, 1);
        this.picks[this.currentPlayer].push(typeof weapon === 'string' ? weapon : weapon.id);
        if (!this.complete) {
            this.currentPlayer = 1 - this.currentPlayer;
            if (this.picks[this.currentPlayer].length >= this.weaponsPerPlayer) {
                this.currentPlayer = 1 - this.currentPlayer;
            }
        }
        return true;
    }

    randomize(random = Math.random) {
        const shuffled = [...this.remaining];
        for (let i = shuffled.length - 1; i > 0; i--) {
            const j = Math.floor(random() * (i + 1));
            [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
        }
        for (const weapon of shuffled) {
            if (this.complete) break;
            if (this.picks[this.currentPlayer].length >= this.weaponsPerPlayer) {
                this.currentPlayer = 1 - this.currentPlayer;
            }
            this.choose(typeof weapon === 'string' ? weapon : weapon.id);
        }
        return this.complete;
    }

    getLoadouts() {
        if (!this.complete) throw new Error('The weapon draft is not complete.');
        return this.picks.map(playerPicks => [...playerPicks]);
    }
}
