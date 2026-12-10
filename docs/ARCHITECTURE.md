# Pocket Tanks Web Edition - Architecture Document
## v2.0 Refactor — Scalable & Modular

---

## 1. Vision & Goals

| Goal | How |
|------|-----|
| **Scalable** | ES6 modules + clear boundaries + event-driven communication |
| **No Breaking Changes** | Original files untouched; new system lives in `src/` with `index-new.html` |
| **Easy to Test** | Each system is a class with injectable dependencies |
| **Extensible** | New weapons, scenes, effects added by dropping files |
| **Maintainable** | No global state; every module has a single job |

---

## 2. Architecture Overview

```
┌─────────────────────────────────────────────────────────────┐
│                     index-new.html                          │
│              (loads src/main.js as module)                   │
└─────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────┐
│                        src/main.js                          │
│  • Bootstraps CanvasManager, EventBus, StateManager        │
│  • Registers systems (Audio, Input, Render, Physics...)     │
│  • Starts the game loop (Engine)                            │
└─────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────┐
│                      Engine (src/core/)                     │
│  ┌──────────┐  ┌────────────┐  ┌────────────┐               │
│  │ EventBus │  │StateManager│  │CanvasManager│              │
│  └──────────┘  └────────────┘  └────────────┘               │
│  ┌────────────┐  ┌────────────────────────┐                 │
│  │ AssetLoader│  │ Engine (game loop)     │                 │
│  └────────────┘  └────────────────────────┘                 │
└─────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────┐
│                     Scenes (src/scenes/)                    │
│  ┌────────────┐  ┌─────────────────────────────────┐      │
│  │ MenuScene  │  │ GameScene                       │      │
│  │  (future)  │  │  • owns Terrain, Tanks, Projectiles│  │
│  └────────────┘  │  • wires all systems together    │      │
│                  └─────────────────────────────────┘      │
└─────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────┐
│                    Systems (src/systems/)                   │
│  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────┐      │
│  │TerrainSys│ │PhysicsSys│ │RenderSys │ │InputSys │      │
│  └──────────┘ └──────────┘ └──────────┘ └──────────┘      │
│  ┌──────────┐ ┌──────────┐ ┌──────────┐                  │
│  │ UISystem │ │AudioSys │ │WeaponSys │                  │
│  └──────────┘ └──────────┘ └──────────┘                  │
└─────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────┐
│                   Entities (src/entities/)                   │
│  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────┐      │
│  │  Tank    │ │Projectile│ │ Terrain  │ │ Particle │      │
│  └──────────┘ └──────────┘ └──────────┘ └──────────┘      │
└─────────────────────────────────────────────────────────────┘
```

---

## 3. Design Patterns Used

| Pattern | Usage |
|---------|-------|
| **Pub/Sub (EventBus)** | Systems communicate without direct references. E.g., `Tank.damage` fires `tank:damage`, `UISystem` listens and updates health bar. |
| **State Machine** | `StateManager` enforces valid transitions: `menu → playing → animating → playing → gameover`. |
| **Dependency Injection** | Every system receives its dependencies in constructor (e.g., `new RenderSystem(canvasManager, terrainSystem)`). |
| **Entity + Data** | `Tank`, `Projectile`, `Particle` are pure data containers with update/draw methods. No global access. |
| **System** | Each system owns a domain: physics, rendering, audio, input, terrain, weapons, UI. |
| **Scene** | `GameScene` orchestrates which systems are active per screen. |

---

## 4. Key Decisions

### 4.1 No Global Variables
- Old: `const GRAVITY = 0.2; let terrain = [];` in global scope.
- New: Constants live in `src/utils/constants.js` (exported, imported). Mutable state lives inside `GameScene` or specific systems.

### 4.2 Canvas Context Centralized
- Old: `const ctx = canvas.getContext('2d')` then used everywhere.
- New: `CanvasManager` owns the context and provides it. `RenderSystem` coordinates drawing order.

### 4.3 Terrain is an Entity, Not a Global Array
- Old: `terrain[x]` accessed directly by Tank, Projectile, and RenderSystem.
- New: `Terrain` class exposes `getHeightAt(x)`, `destroy(cx, cy, radius)`, `update(delta)`. Systems call the API.

### 4.4 Weapon Behaviors Are Decoupled
- Old: `WEAPONS` object in `weapons.js` with inline `onFire`, `onCollision`, `onUpdate` closures.
- New: `WeaponSystem` registers weapons. Each weapon is a config object with behavior hooks. Weapons reference `WeaponSystem` for spawning projectiles/particles so they don't touch global `projectiles` array.

### 4.5 Input Is Captured and Dispatched
- Old: `window.addEventListener('keydown', ...)` in `game.js` directly calls `fire()`, `moveCurrentTank()`.
- New: `InputSystem` listens to DOM events, maps keys to actions, then fires `input:fire`, `input:moveLeft` on the `EventBus`. `GameScene` subscribes and translates actions to method calls. This allows key remapping without touching game logic.

### 4.6 UI Updates Are Reactive
- Old: `updateUI()` called directly from `takeDamage()`.
- New: `UISystem` listens to `ui:healthChanged`, `ui:turnChanged`, `ui:weaponChanged` on the `EventBus`. Game logic stays pure.

---

## 5. File Mapping (Old → New)

| Old File | New Location(s) | Notes |
|----------|----------------|-------|
| `game.js` | `src/core/Engine.js`, `src/scenes/GameScene.js`, `src/systems/RenderSystem.js`, `src/systems/PhysicsSystem.js`, `src/systems/InputSystem.js`, `src/systems/UISystem.js` | Split by concern |
| `tank.js` | `src/entities/Tank.js` | Refactored: no globals, injected dependencies |
| `projectile.js` | `src/entities/Projectile.js` | Refactored: receives terrain ref, uses event bus |
| `weapons.js` | `src/systems/WeaponSystem.js` + `src/weapons/` (future) | Weapons as config + behavior registry |
| `sound.js` | `src/systems/AudioSystem.js` | Class-based, preloaded, event-driven |
| `style.css` | `style.css` (unchanged) | CSS stays the same; `UISystem` updates DOM |
| `index.html` | `index.html` (unchanged) + `index-new.html` | New entry point for modular build |

---

## 6. Data Flow

```
Input → EventBus → GameScene → Systems → Entities → EventBus → UI
```

Example: Player presses Space
1. `InputSystem` catches `keydown` → emits `input:fire`
2. `GameScene` hears `input:fire` → calls `gameScene.fire()`
3. `GameScene` asks `WeaponSystem` to fire current weapon
4. `WeaponSystem` creates a `Projectile` and adds it to scene's projectile list
5. `Projectile.update()` each frame checks `terrain.getHeightAt()`
6. On collision, `Projectile` calls `gameScene.createExplosion()`
7. `gameScene.createExplosion()` calls `terrain.destroy()` + `audioSystem.play('thud')` + emits `tank:damage`
8. `UISystem` hears `tank:damage` → updates DOM health bar

---

## 7. Extensibility Points

| Feature | How to Add |
|---------|-----------|
| New Weapon | Create object in `src/systems/WeaponSystem.js` weapons map with `onFire`, `onCollision`, `onUpdate` hooks. |
| New Scene | Extend `BaseScene` in `src/scenes/`, register in `StateManager`. |
| New Particle Effect | Add emitter config to `ParticleSystem`, or use `eventBus.emit('particle:spawn', config)`. |
| New UI Panel | Add HTML to DOM, listen to relevant events in `UISystem`, toggle visibility. |
| Multiplayer (local 3+ players) | Change `GameScene.PLAYER_COUNT` from 2 to N. `Tank` positions are distributed evenly. Turn logic already uses modulo. |
| AI Opponent | Create `AIController` system that listens to `turn:started`, calculates angle/power, calls `gameScene.fire()`. |
| Save/Load | `GameScene` can export `{terrain, tanks, currentPlayer}` to JSON, and `restore(data)` to load. |

---

## 8. Migration Guide (Step-by-Step)

### Phase 1: Test the New System (Parallel)
- Open `index-new.html` in browser. It should run the exact same game.
- Compare behavior with `index.html`. Report any differences.
- **Risk: Zero.** Original files untouched.

### Phase 2: Gradual Switch (Low Risk)
- Once confident, rename `index.html` → `index-old.html`, `index-new.html` → `index.html`.
- Keep old files as backup for a week. Delete when confident.
- **Risk: Low.** You can always revert by renaming back.

### Phase 3: Enhance (Zero Risk to Old)
- Add new weapons in `WeaponSystem.js`.
- Add AI in `src/systems/AIController.js`.
- Add new scenes in `src/scenes/`.
- **Risk: Zero.** New code only touches new files.

---

## 9. Performance Notes

- Terrain cache (`_terrainCanvas`) is kept in `TerrainSystem` — same offscreen canvas strategy.
- Texture canvases (`_dirtCanvas`, `_grassCanvas`, `_skyCanvas`) are built once and reused.
- Particle cap, text cap, and frame delta clamping are preserved.
- Audio preloading happens in `AudioSystem.init()` — same `cloneNode()` overlap trick.
- Resize listener is in `CanvasManager` — same `resize` logic.

---

## 10. Testing Checklist (After Switch)

- [ ] Resize browser window — terrain regenerates, UI stays aligned
- [ ] Fire each weapon — sounds, explosions, particles, damage work
- [ ] Bouncy Ball bounces up to 5 times
- [ ] Shield adds protection and absorbs damage
- [ ] Airstrike drops 3 bombs from above
- [ ] Cluster splits into 5 mini bombs
- [ ] Napalm spawns fire particles
- [ ] Sniper is fast and high damage
- [ ] Tank slides on steep terrain, falls off cliffs
- [ ] Game ends when one tank reaches 0 HP
- [ ] Music starts/stops correctly
- [ ] Fuel depletes when moving, resets each turn
- [ ] Keyboard controls (Space, Arrows, A, D) work
- [ ] UI buttons (Fire, Move, Weapon select) work

---

**Architecture designed for:** Pocket Tanks Web Edition v2  
**Migration risk:** Zero (parallel files)  
**Tech stack:** Vanilla ES6 modules, no build step required  
