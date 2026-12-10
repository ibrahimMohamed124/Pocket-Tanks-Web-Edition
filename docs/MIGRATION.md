# Migration Guide — Pocket Tanks v1 → v2

## TL;DR

- **Original game untouched.** All new code lives in `src/` and `index-new.html`.
- **To test:** Open `index-new.html` in your browser.
- **To switch:** Rename `index.html` → `index-old.html`, then `index-new.html` → `index.html`.
- **To revert:** Rename back. Zero risk.

---

## What Changed

| Old (v1) | New (v2) | Benefit |
|----------|----------|---------|
| All files in root | `src/` with clear folders | Easy to navigate, scalable |
| `game.js` (650 lines) | `src/core/`, `src/systems/`, `src/scenes/` | Each file has one job |
| Global variables everywhere | ES6 modules with imports/exports | No accidental name collisions |
| Direct function calls | EventBus (pub/sub) | Systems are decoupled; add UI panels without touching game logic |
| `gameState = 'playing'` string | `StateManager` finite state machine | Valid transitions enforced; bugs from invalid states prevented |
| Hardcoded 2 players | `tanks` array in `GameScene` | Changing `PLAYER_COUNT` to 3, 4, or 6 is trivial |
| `terrain` global array | `Terrain` entity + `TerrainSystem` | Terrain logic is testable in isolation |
| Weapons with inline closures | `WeaponSystem` registry | Add a weapon by adding one object to the weapons map |
| Audio directly in `game.js` | `AudioSystem` class | Preloading, fallback, volume control in one place |
| DOM updates mixed in game logic | `UISystem` reactive via events | UI can be redesigned without touching game code |

---

## File Mapping

```
Root (unchanged)
├── index.html              ← Old entry point (still works)
├── game.js                 ← Old engine
├── tank.js                 ← Old tank
├── projectile.js           ← Old projectile
├── weapons.js              ← Old weapons
├── sound.js                ← Old audio
├── style.css               ← Shared styles (unchanged)
├── sounds/                 ← Assets (unchanged)
│
├── index-new.html          ← New entry point (loads modular engine)
├── docs/
│   ├── ARCHITECTURE.md     ← Full design doc
│   └── MIGRATION.md        ← This file
└── src/
    ├── main.js             ← Entry point: bootstraps everything
    ├── core/
    │   ├── EventBus.js     ← Pub/sub communication
    │   ├── StateManager.js ← Game state machine
    │   ├── CanvasManager.js← Canvas & resize handling
    │   └── AssetLoader.js  ← Promise-based asset loading
    ├── entities/
    │   ├── Terrain.js      ← Height map data + mutation logic
    │   ├── Tank.js         ← Tank entity (no globals)
    │   ├── Projectile.js   ← Projectile entity (no globals)
    │   └── Particle.js     ← Particle + floating text effects
    ├── systems/
    │   ├── TerrainSystem.js← Rendering, caching, textures
    │   ├── RenderSystem.js ← Drawing coordinator
    │   ├── InputSystem.js  ← Keyboard + DOM input capture
    │   ├── UISystem.js     ← DOM UI updates (reactive)
    │   ├── AudioSystem.js  ← Sound effects + music
    │   └── WeaponSystem.js ← Weapon registry + behavior
    ├── scenes/
    │   └── GameScene.js    ← Main gameplay orchestrator
    └── utils/
        └── constants.js    ← All game constants in one place
```

---

## How to Switch (Step-by-Step)

### Phase 1 — Test in Parallel (Zero Risk)

1. Open `index-new.html` in your browser.
2. Click **Start Game**.
3. Play a full round: move, fire every weapon, win/lose.
4. Compare side-by-side with `index.html` if you want.
5. If anything behaves differently, report it. Old files are untouched so you can still play the original.

### Phase 2 — Switch Entry Point (Low Risk)

Once you're confident `index-new.html` works exactly like `index.html`:

```bash
# In your project folder
git mv index.html index-old.html   # or just rename manually
git mv index-new.html index.html
```

Now the modular engine is the default. If you ever need to revert:

```bash
git mv index.html index-new.html
git mv index-old.html index.html
```

### Phase 3 — Clean Up (Optional)

After a few days of confidence:

- Delete `index-old.html`
- Delete old root files: `game.js`, `tank.js`, `projectile.js`, `weapons.js`, `sound.js`
- Keep `style.css` and `sounds/` (shared assets)

---

## Adding a New Weapon (Example)

Old way: edit `weapons.js` and add a closure that touches `gameState`, `projectiles`, `texts`, etc.

New way: open `src/systems/WeaponSystem.js`, add an entry to the `WEAPONS` object:

```js
myWeapon: {
    id: 'myWeapon', name: 'My Weapon',
    color: '#ff00ff', radius: 5,
    expRadius: 40, damage: 20, cameraShake: 5,
    trailColor: '#ff88ff',
    sounds: { fire: 'sounds/weapons/fire_myweapon.mp3', explosion: 'sounds/weapons/explosion_myweapon.mp3' },
    // Optional hooks
    onFire(tank, eventBus) { /* custom fire logic; return false to skip default projectile */ },
    onCollision(proj, eventBus) { /* custom collision; return false to skip default explosion */ },
    onUpdate(proj, eventBus) { /* per-frame; return false to skip default movement */ },
    initVelocity(vx, vy, power) { return { vx: vx * 1.2, vy: vy * 0.8 }; },
}
```

If your weapon needs to spawn extra projectiles or particles, emit an event:

```js
onFire(tank, eventBus) {
    eventBus.emit('weapon:myWeapon', { tank, x: tank.x, y: tank.y });
    return false; // skip default projectile
}
```

Then in `GameScene.js` subscribe to it:

```js
this._weaponUnsubs.push(
    this.eventBus.on('weapon:myWeapon', ({ tank, x, y }) => {
        // spawn custom projectiles or particles here
    })
);
```

---

## Adding a New Scene (Example: Settings Menu)

1. Create `src/scenes/SettingsScene.js`:

```js
export class SettingsScene {
    constructor(canvasManager, eventBus, stateManager, uiSystem) {
        // ...store dependencies
    }
    start() { /* build DOM or canvas UI */ }
    update(deltaMs) { /* ... */ }
    draw() { /* ... */ }
    dispose() { /* clean up listeners */ }
}
```

2. In `src/main.js`, instantiate it and wire it to a state transition (e.g., `menu → settings`).

---

## Common Questions

**Q: Do I need a build tool (webpack, vite, etc.)?**  
A: No. The code uses native ES6 modules (`<script type="module">`). Any modern browser supports it.

**Q: Can I run this on a static host (GitHub Pages, Netlify)?**  
A: Yes. Just upload the files. No server-side build needed.

**Q: What if I want to add TypeScript later?**  
A: The architecture is ready. Rename `.js` → `.ts`, add types, and run `tsc` or Vite. The module structure stays the same.

**Q: How do I debug if something breaks?**  
A: Each system logs to `console` on errors. The `EventBus` catches handler errors and prints them with the event name. Open DevTools → Console.

---

## Safety Checklist Before Deleting Old Files

- [ ] `index-new.html` renamed to `index.html` and works standalone
- [ ] All weapons tested (Dirt Ball, Mortar, Rocket, Big Daddy, Bouncy, Airstrike, Shield, Cluster, Napalm, Sniper)
- [ ] Tank sliding on steep terrain works
- [ ] Tank falls off cliffs correctly
- [ ] Resize window works without glitches
- [ ] Music starts/stops correctly
- [ ] Game over screen shows correct winner
- [ ] Play again button works
- [ ] Keyboard controls (Space, Arrows, A, D) work
- [ ] UI buttons (Fire, Move Left, Move Right) work
- [ ] Fuel bar updates and resets each turn

---

**Migration designed for:** Pocket Tanks Web Edition v2  
**Risk level:** Zero for testing, Low for switching, Zero for reverting  
**Tech stack:** Vanilla ES6 modules, no build step
