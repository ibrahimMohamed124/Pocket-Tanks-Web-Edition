// ==========================================
// STATE MANAGER — Finite state machine for game flow
// ==========================================

const VALID_TRANSITIONS = {
    'menu': ['playing'],
    'playing': ['animating', 'gameover', 'menu'],
    'animating': ['playing', 'gameover', 'menu'],
    'gameover': ['menu', 'playing'],
};

export class StateManager {
    constructor(eventBus) {
        this._eventBus = eventBus;
        this._state = 'menu';
        this._prevState = null;
    }

    get state() { return this._state; }
    get prevState() { return this._prevState; }

    canTransition(to) {
        return VALID_TRANSITIONS[this._state]?.includes(to) ?? false;
    }

    transition(to, data = null) {
        if (!this.canTransition(to)) {
            console.warn(`Invalid state transition: ${this._state} → ${to}`);
            return false;
        }
        this._prevState = this._state;
        this._state = to;
        this._eventBus.emit('state:changed', { from: this._prevState, to: this._state, data });
        return true;
    }

    is(state) {
        return this._state === state;
    }

    isAny(...states) {
        return states.includes(this._state);
    }
}
