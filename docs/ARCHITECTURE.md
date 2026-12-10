# Architecture

This document describes the code that is currently shipped from `index.html`.

## Runtime flow

`index.html` loads `src/main.js` as a native ES module. The bootstrap creates the EventBus, StateManager, CanvasManager, terrain/render/input/UI/audio/weapon systems, and the GameScene. The render loop calls `GameScene.update(deltaMs)` and `GameScene.draw()`.

## Main boundaries

- **Core:** `EventBus` provides pub/sub; `StateManager` validates menu/playing/animating/gameover transitions; `CanvasManager` owns the canvas and resize lifecycle; `AssetLoader` is a small optional asset helper.
- **Rules:** `MatchRules` owns the 10-volley match length, the two 10-weapon loadouts, spent weapons, score totals, and four movement credits per player. It contains no DOM or Canvas code.
- **Entities:** `Tank`, `Projectile`, `Terrain`, `Particle`, and `FloatingText` hold simulation state and behavior.
- **Systems:** `WeaponSystem` owns weapon definitions and projectile creation; `InputSystem` maps browser input to semantic events; `UISystem` presents match state and the weapon shop; `AudioSystem` plays background music and synthesized fallback effects; `TerrainSystem` and `RenderSystem` handle visual terrain/camera output.
- **Scene:** `GameScene` coordinates entities and systems. It is still the main integration point for special weapon effects and is the largest remaining refactoring target.

## Match lifecycle

1. The start screen asks the user to begin.
2. `WeaponSystem.createDraft()` samples 20 unique weapons from the original 30-weapon pool.
3. `UISystem.showWeaponShop()` alternates picks until each player owns 10 unique weapons.
4. `GameScene.start(loadouts)` creates the terrain and tanks and starts Player 1.
5. Each player selects one unused weapon and fires once. Projectiles and delayed effects must finish before the scene advances.
6. `MatchRules.recordShot()` advances the turn. Two shots complete one volley; 20 shots complete the match.
7. Damage awarded to the opponent increases the attacker's score. Self-damage subtracts score. A draw is possible.

## Simulation timing

`FixedStepClock.consumeFixedSteps()` converts variable display-frame deltas into fixed 1/60-second simulation steps. There is no lower clamp on render-frame deltas, so high-refresh displays do not artificially accelerate physics. The accumulator caps catch-up work at five simulation steps per render frame.

## Weapon behavior contract

Weapon definitions may provide `onFire`, `onUpdate`, and `onCollision` hooks. Custom hooks return `false` when they take ownership of the projectile's behavior. A custom behavior that ends a projectile must set `projectile.active = false` and emit a terminal effect event. `GameScene` listens for these events and applies terrain, score, audio, and turn effects. All damage-producing effects should pass the originating tank as the `source` argument to `Tank.takeDamage()` or as the `attacker` argument to scene damage helpers.

## Resource limits

- `MAX_PARTICLES` caps all particle emitters, including Napalm's fire effects.
- `MAX_PROJECTILES` caps special weapon fragment/projectile creation.
- `MAX_TEXTS` caps floating combat labels.
- Timed projectile bursts are counted in `_pendingShots`, so a delayed follow-up shot cannot be skipped by turn advancement.

## Known extension points

- Extract special weapon effects from `GameScene` into dedicated behavior modules.
- Add explicit descriptions and balance metadata to every weapon.
- Add visual/browser automation tests for each weapon trajectory and terrain effect.
- Add player names, AI, online play, and terrain selection as separate features.
