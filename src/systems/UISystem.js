// ==========================================
// UI SYSTEM — Updates DOM elements based on events. No game logic.
// ==========================================

import { MAX_HP, MAX_FUEL } from '../utils/constants.js';

export class UISystem {
    constructor(eventBus) {
        this._eventBus = eventBus;
        this._unsubs = [];
        this._bindEvents();
    }

    _bindEvents() {
        this._unsubs.push(this._eventBus.on('tank:damaged', ({ tank }) => this._updateHealth()));
        this._unsubs.push(this._eventBus.on('tank:shieldHit', ({ tank }) => this._updateHealth()));
        this._unsubs.push(this._eventBus.on('tank:destroyed', () => this._updateHealth()));
        this._unsubs.push(this._eventBus.on('turn:started', ({ playerIndex }) => this._showTurn(playerIndex)));
        this._unsubs.push(this._eventBus.on('ui:weaponChanged', ({ weaponName }) => this._setWeaponName(weaponName)));
        this._unsubs.push(this._eventBus.on('ui:controlsSynced', ({ angle, power }) => this._syncControls(angle, power)));
        this._unsubs.push(this._eventBus.on('ui:fuelChanged', ({ fuel }) => this._updateFuel(fuel)));
        this._unsubs.push(this._eventBus.on('game:over', ({ winner }) => this._showGameOver(winner)));
        this._unsubs.push(this._eventBus.on('game:started', () => this._hideOverlay()));
    }

    _updateHealth() {
        // GameScene will call this with tank data via explicit method too
    }

    updateHealthBars(tanks) {
        const h1 = document.getElementById('p1-health');
        const h2 = document.getElementById('p2-health');
        if (h1 && tanks[0]) h1.style.width = `${(tanks[0].hp / MAX_HP) * 100}%`;
        if (h2 && tanks[1]) h2.style.width = `${(tanks[1].hp / MAX_HP) * 100}%`;

        const s1 = document.getElementById('p1-shield');
        const s2 = document.getElementById('p2-shield');
        if (s1 && tanks[0]) s1.style.display = tanks[0].shield > 0 ? 'block' : 'none';
        if (s2 && tanks[1]) s2.style.display = tanks[1].shield > 0 ? 'block' : 'none';
    }

    _showTurn(playerIndex) {
        const ind = document.getElementById('turn-indicator');
        if (!ind) return;
        ind.innerText = playerIndex === 0 ? "PLAYER 1'S TURN" : "PLAYER 2'S TURN";
        ind.style.color = playerIndex === 0 ? '#ff5555' : '#55aaff';
        ind.style.opacity = 1;
        setTimeout(() => { ind.style.opacity = 0; }, 1500);
    }

    _setWeaponName(name) {
        const wd = document.getElementById('weapon-display');
        if (wd) wd.innerText = name;
    }

    _syncControls(angle, power) {
        const a = document.getElementById('angle-val');
        const p = document.getElementById('power-val');
        const ai = document.getElementById('angle');
        const pi = document.getElementById('power');
        if (a) a.innerText = angle;
        if (p) p.innerText = power;
        if (ai) ai.value = angle;
        if (pi) pi.value = power;
    }

    _updateFuel(fuel) {
        const pct = Math.round((fuel / MAX_FUEL) * 100);
        const fill = document.getElementById('fuel-bar-fill');
        if (fill) {
            fill.style.width = pct + '%';
            fill.style.background = pct > 50
                ? 'linear-gradient(90deg,#2a9a10,#6adf30)'
                : pct > 25
                    ? 'linear-gradient(90deg,#8a7010,#e0c030)'
                    : 'linear-gradient(90deg,#8a1010,#e03030)';
        }
    }

    setMoveButtonsEnabled(enabled, fuel) {
        const leftBtn = document.getElementById('move-left');
        const rightBtn = document.getElementById('move-right');
        const disabled = !enabled || fuel <= 0;
        if (leftBtn) leftBtn.disabled = disabled;
        if (rightBtn) rightBtn.disabled = disabled;
    }

    buildWeaponSelect(weapons) {
        const sel = document.getElementById('weapon-select');
        if (!sel) return;
        sel.innerHTML = '';
        for (const w of weapons) {
            if (w.id.startsWith('_')) continue;
            const opt = document.createElement('option');
            opt.value = w.id;
            opt.textContent = w.name;
            sel.appendChild(opt);
        }
    }

    setWeaponSelectValue(value) {
        const sel = document.getElementById('weapon-select');
        if (sel) sel.value = value;
    }

    _showGameOver(winner) {
        const overlay = document.getElementById('overlay');
        if (!overlay) return;
        overlay.style.display = 'flex';
        overlay.innerHTML = `
            <h1 style="color:${winner.color}">${winner.text} WINS!</h1>
            <button id="start-btn" style="font-size:24px;padding:15px 40px;margin-top:20px;">PLAY AGAIN</button>
        `;
        const btn = document.getElementById('start-btn');
        if (btn) {
            btn.addEventListener('click', () => {
                this._eventBus.emit('game:restartRequested');
            }, { once: true });
        }
    }

    _hideOverlay() {
        const overlay = document.getElementById('overlay');
        if (overlay) overlay.style.display = 'none';
    }

    showStartScreen() {
        const overlay = document.getElementById('overlay');
        if (overlay) overlay.style.display = 'flex';
        const btn = document.getElementById('start-btn');
        if (btn) {
            btn.addEventListener('click', () => {
                this._eventBus.emit('game:startRequested');
            }, { once: true });
        }
    }

    dispose() {
        for (const unsub of this._unsubs) unsub();
        this._unsubs = [];
    }
}
