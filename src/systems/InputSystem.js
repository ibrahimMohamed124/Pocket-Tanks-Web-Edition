// ==========================================
// INPUT SYSTEM — Captures keyboard/mouse, maps to actions, emits events
// ==========================================

export class InputSystem {
    constructor(eventBus) {
        this._eventBus = eventBus;
        this._enabled = true;
        this._domHandlers = [];
        this._bindKeyboard();
    }

    _bindKeyboard() {
        const keyMap = {
            'Space': 'fire',
            'ArrowUp': 'angleUp',
            'ArrowDown': 'angleDown',
            'ArrowRight': 'powerUp',
            'ArrowLeft': 'powerDown',
            'KeyA': 'moveLeft',
            'KeyD': 'moveRight',
        };

        const down = (e) => {
            if (!this._enabled) return;
            const action = keyMap[e.code];
            if (!action) return;
            e.preventDefault();
            this._eventBus.emit('input:' + action, { source: 'keyboard' });
        };

        window.addEventListener('keydown', down);
    }

    bindDOMButtons() {
        for (const unbind of this._domHandlers) unbind();
        this._domHandlers = [];

        const map = {
            'fire-btn': 'fire',
            'move-left': 'moveLeft',
            'move-right': 'moveRight',
        };
        for (const [id, action] of Object.entries(map)) {
            const el = document.getElementById(id);
            if (!el) continue;
            const onClick = () => {
                if (this._enabled) this._eventBus.emit('input:' + action, { source: 'ui' });
            };
            el.addEventListener('click', onClick);
            this._domHandlers.push(() => el.removeEventListener('click', onClick));
        }

        const sel = document.getElementById('weapon-select');
        if (sel) {
            const onChange = () => this._eventBus.emit('input:weaponChanged', { weapon: sel.value, source: 'ui' });
            sel.addEventListener('change', onChange);
            this._domHandlers.push(() => sel.removeEventListener('change', onChange));
        }

        const angleInput = document.getElementById('angle');
        const powerInput = document.getElementById('power');
        if (angleInput) {
            const onAngle = () => this._eventBus.emit('input:angleChanged', { value: parseInt(angleInput.value), source: 'ui' });
            angleInput.addEventListener('input', onAngle);
            this._domHandlers.push(() => angleInput.removeEventListener('input', onAngle));
        }
        if (powerInput) {
            const onPower = () => this._eventBus.emit('input:powerChanged', { value: parseInt(powerInput.value), source: 'ui' });
            powerInput.addEventListener('input', onPower);
            this._domHandlers.push(() => powerInput.removeEventListener('input', onPower));
        }
    }

    setEnabled(v) {
        this._enabled = v;
    }

    dispose() {
        for (const unbind of this._domHandlers) unbind();
        this._domHandlers = [];
    }
}
