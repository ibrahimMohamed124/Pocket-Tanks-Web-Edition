// ==========================================
// INPUT SYSTEM — Captures keyboard/DOM controls and emits semantic actions.
// ==========================================

export class InputSystem {
    constructor(eventBus) {
        this._eventBus = eventBus;
        this._enabled = false;
        this._domHandlers = [];
        this._keyboardHandler = null;
        this._bindKeyboard();
    }

    _bindKeyboard() {
        const keyMap = {
            Space: 'fire',
            ArrowUp: 'powerUp',
            ArrowDown: 'powerDown',
            ArrowRight: 'angleUp',
            ArrowLeft: 'angleDown',
            KeyA: 'moveLeft',
            KeyD: 'moveRight',
        };

        this._keyboardHandler = (event) => {
            if (!this._enabled) return;
            const action = keyMap[event.code];
            if (!action) return;
            event.preventDefault();
            this._eventBus.emit(`input:${action}`, { source: 'keyboard' });
        };
        if (typeof window !== 'undefined') window.addEventListener('keydown', this._keyboardHandler);
    }

    bindDOMButtons() {
        for (const unbind of this._domHandlers) unbind();
        this._domHandlers = [];

        const map = { 'fire-btn': 'fire', 'move-left': 'moveLeft', 'move-right': 'moveRight' };
        for (const [id, action] of Object.entries(map)) {
            const element = document.getElementById(id);
            if (!element) continue;
            const onClick = () => {
                if (this._enabled) this._eventBus.emit(`input:${action}`, { source: 'ui' });
            };
            element.addEventListener('click', onClick);
            this._domHandlers.push(() => element.removeEventListener('click', onClick));
        }

        const select = document.getElementById('weapon-select');
        if (select) {
            const onChange = () => {
                if (this._enabled) this._eventBus.emit('input:weaponChanged', { weapon: select.value, source: 'ui' });
            };
            select.addEventListener('change', onChange);
            this._domHandlers.push(() => select.removeEventListener('change', onChange));
        }

        const angle = document.getElementById('angle');
        const power = document.getElementById('power');
        if (angle) {
            const onAngle = () => {
                if (this._enabled) this._eventBus.emit('input:angleChanged', { value: Number(angle.value), source: 'ui' });
            };
            angle.addEventListener('input', onAngle);
            this._domHandlers.push(() => angle.removeEventListener('input', onAngle));
        }
        if (power) {
            const onPower = () => {
                if (this._enabled) this._eventBus.emit('input:powerChanged', { value: Number(power.value), source: 'ui' });
            };
            power.addEventListener('input', onPower);
            this._domHandlers.push(() => power.removeEventListener('input', onPower));
        }
    }

    setEnabled(enabled) {
        this._enabled = Boolean(enabled);
        if (typeof document === 'undefined') return;
        for (const id of ['fire-btn', 'move-left', 'move-right', 'weapon-select', 'angle', 'power']) {
            const element = document.getElementById(id);
            if (element) element.disabled = !this._enabled;
        }
    }

    dispose() {
        for (const unbind of this._domHandlers) unbind();
        this._domHandlers = [];
        if (this._keyboardHandler && typeof window !== 'undefined') {
            window.removeEventListener('keydown', this._keyboardHandler);
        }
        this._keyboardHandler = null;
        this._enabled = false;
    }
}
