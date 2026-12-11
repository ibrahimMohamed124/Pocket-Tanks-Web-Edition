// ==========================================
// UI SYSTEM — DOM presentation only; game rules stay in MatchRules/GameScene.
// ==========================================

import { MAX_FUEL } from '../utils/constants.js';
import { WeaponDraft } from '../rules/WeaponDraft.js';

export function formatScore(score) {
    const numeric = Number.isFinite(score) ? score : 0;
    const rounded = Math.round((numeric + Number.EPSILON) * 10) / 10;
    return (Object.is(rounded, -0) ? 0 : rounded).toFixed(1);
}

export class UISystem {
    constructor(eventBus) {
        this._eventBus = eventBus;
        this._unsubs = [];
        this._bindEvents();
    }

    _bindEvents() {
        this._unsubs.push(this._eventBus.on('turn:started', ({ playerIndex }) => this._showTurn(playerIndex)));
        this._unsubs.push(this._eventBus.on('ui:weaponChanged', ({ weaponName }) => this._setWeaponName(weaponName)));
        this._unsubs.push(this._eventBus.on('ui:controlsSynced', ({ angle, power }) => this._syncControls(angle, power)));
        this._unsubs.push(this._eventBus.on('ui:fuelChanged', ({ fuel }) => this._updateFuel(fuel)));
        this._unsubs.push(this._eventBus.on('game:over', ({ winner }) => this._showGameOver(winner)));
        this._unsubs.push(this._eventBus.on('game:started', () => this._hideOverlay()));
    }

    updateScoreboard(matchRules) {
        const p1 = document.getElementById('p1-score');
        const p2 = document.getElementById('p2-score');
        if (p1) p1.textContent = formatScore(matchRules.scores[0]);
        if (p2) p2.textContent = formatScore(matchRules.scores[1]);
        const round = document.getElementById('round-display');
        if (round) {
            const completedVolleys = Math.floor(matchRules.shotsTaken / 2);
            round.textContent = `VOLLEY ${Math.min(matchRules.rules.volleys, completedVolleys + 1)} / ${matchRules.rules.volleys}`;
        }
        const p1Moves = document.getElementById('p1-moves');
        const p2Moves = document.getElementById('p2-moves');
        if (p1Moves) p1Moves.textContent = `MOVES ${matchRules.movesRemaining[0]}/4`;
        if (p2Moves) p2Moves.textContent = `MOVES ${matchRules.movesRemaining[1]}/4`;
    }

    _showTurn(playerIndex) {
        const ind = document.getElementById('turn-indicator');
        if (!ind) return;
        ind.textContent = playerIndex === 0 ? "PLAYER 1'S TURN" : "PLAYER 2'S TURN";
        ind.style.color = playerIndex === 0 ? '#ff5555' : '#55aaff';
        ind.style.opacity = 1;
        clearTimeout(this._turnMessageTimeout);
        this._turnMessageTimeout = setTimeout(() => { ind.style.opacity = 0; }, 1200);
    }

    _setWeaponName(name) {
        const wd = document.getElementById('weapon-display');
        if (wd) wd.textContent = name;
    }

    _syncControls(angle, power) {
        const a = document.getElementById('angle-val');
        const p = document.getElementById('power-val');
        const ai = document.getElementById('angle');
        const pi = document.getElementById('power');
        if (a) a.textContent = angle;
        if (p) p.textContent = power;
        if (ai) ai.value = angle;
        if (pi) pi.value = power;
    }

    _updateFuel(fuel) {
        const pct = Math.round((fuel / MAX_FUEL) * 100);
        const fill = document.getElementById('fuel-bar-fill');
        if (fill) {
            fill.style.width = `${pct}%`;
            fill.style.background = pct > 50
                ? 'linear-gradient(90deg,#2a9a10,#6adf30)'
                : pct > 25
                    ? 'linear-gradient(90deg,#8a7010,#e0c030)'
                    : 'linear-gradient(90deg,#8a1010,#e03030)';
        }
        const count = document.getElementById('moves-left');
        if (count) count.textContent = `${fuel / 10} LEFT`;
    }

    setMoveButtonsEnabled(enabled, fuel) {
        const disabled = !enabled || fuel <= 0;
        for (const id of ['move-left', 'move-right']) {
            const button = document.getElementById(id);
            if (button) button.disabled = disabled;
        }
    }

    buildWeaponSelect(weapons) {
        const select = document.getElementById('weapon-select');
        if (!select) return;
        select.replaceChildren();
        for (const weapon of weapons) {
            const option = document.createElement('option');
            option.value = weapon.id;
            option.textContent = weapon.name;
            select.appendChild(option);
        }
        select.disabled = weapons.length === 0;
    }

    setWeaponSelectValue(value) {
        const select = document.getElementById('weapon-select');
        if (select) select.value = value;
    }

    showWeaponShop(stock, onComplete) {
        const overlay = document.getElementById('overlay');
        if (!overlay) return;
        const draft = new WeaponDraft(stock, 10);

        overlay.innerHTML = `
            <section class="weapon-shop" aria-label="Weapon shop">
                <h1>WEAPON SHOP</h1>
                <p class="shop-instructions">Take turns selecting 10 weapons each. Every weapon can only be selected once.</p>
                <div class="shop-scoreline">
                    <span id="shop-p1-count">PLAYER 1 · 0 / 10</span>
                    <span id="shop-p2-count">PLAYER 2 · 0 / 10</span>
                </div>
                <p id="shop-turn" class="shop-turn">PLAYER 1: CHOOSE A WEAPON</p>
                <div id="weapon-shop-list" class="weapon-shop-list"></div>
                <button id="shop-random" class="shop-random" type="button">RANDOMIZE REMAINING</button>
            </section>`;
        overlay.style.display = 'flex';

        const list = document.getElementById('weapon-shop-list');
        const status = document.getElementById('shop-turn');
        const update = () => {
            document.getElementById('shop-p1-count').textContent = `PLAYER 1 · ${draft.picks[0].length} / 10`;
            document.getElementById('shop-p2-count').textContent = `PLAYER 2 · ${draft.picks[1].length} / 10`;
            status.textContent = `PLAYER ${draft.currentPlayer + 1}: CHOOSE A WEAPON`;
            status.style.color = draft.currentPlayer === 0 ? '#ff7777' : '#77baff';
            list.replaceChildren();
            for (const weapon of draft.remaining) {
                const button = document.createElement('button');
                button.type = 'button';
                button.className = 'shop-weapon';
                button.textContent = weapon.name;
                button.addEventListener('click', () => pickWeapon(weapon.id), { once: true });
                list.appendChild(button);
            }
        };
        const finish = () => {
            overlay.style.display = 'none';
            onComplete(draft.getLoadouts());
        };
        const pickWeapon = (id) => {
            if (!draft.choose(id)) return;
            if (draft.complete) {
                finish();
                return;
            }
            update();
        };

        document.getElementById('shop-random').addEventListener('click', () => {
            if (draft.randomize()) finish();
            else update();
        });
        update();
    }

    _showGameOver(winner) {
        const overlay = document.getElementById('overlay');
        if (!overlay) return;
        const isTie = winner.index === -1;
        overlay.innerHTML = `
            <h1 style="color:${winner.color}">${isTie ? 'DRAW GAME' : `${winner.text} WINS!`}</h1>
            <p class="gameover-score">FINAL SCORE · ${formatScore(winner.scores[0])} — ${formatScore(winner.scores[1])}</p>
            <button id="start-btn" style="font-size:24px;padding:15px 40px;margin-top:20px;">PLAY AGAIN</button>`;
        overlay.style.display = 'flex';
        document.getElementById('start-btn')?.addEventListener('click', () => {
            this._eventBus.emit('game:restartRequested');
        }, { once: true });
    }

    _hideOverlay() {
        const overlay = document.getElementById('overlay');
        if (overlay) overlay.style.display = 'none';
    }

    showStartScreen() {
        const overlay = document.getElementById('overlay');
        if (overlay) overlay.style.display = 'flex';
        const button = document.getElementById('start-btn');
        button?.addEventListener('click', () => this._eventBus.emit('game:startRequested'), { once: true });
    }

    dispose() {
        clearTimeout(this._turnMessageTimeout);
        for (const unsubscribe of this._unsubs) unsubscribe();
        this._unsubs = [];
    }
}
