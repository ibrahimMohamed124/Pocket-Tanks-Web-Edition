# Migration notes

The repository now has one active entry point: `index.html` loads `src/main.js` as a native JavaScript module. There is no `index-new.html`, legacy parallel engine, or separate `game.bundle.js` entry point.

## Current commands

```bash
npm run dev      # Serve the working tree at http://localhost:4173
npm test         # Run Node's built-in regression tests
npm run build    # Validate modules and create dist/
npm run preview  # Serve dist/ at http://localhost:4173
```

## Gameplay changes

The game now follows the classic match structure documented by BlitWise and the contemporary PC FAQs: 20 draft choices, 10 weapons per player, 10 volleys, score-based wins, and four movement actions per player across the match. The previous HP-elimination loop and per-turn fuel refill have been removed. The custom Shield weapon remains in the registry but is intentionally excluded from the default core-30 draft.

## Source organization

- `src/rules/MatchRules.js` owns turn, score, weapon-use, and movement rules.
- `src/utils/FixedStepClock.js` owns frame-delta accumulation.
- `src/systems/UISystem.js` owns the weapon shop and match presentation.
- `src/scenes/GameScene.js` integrates rules, physics, projectiles, terrain, and effects.
- `test/` contains regression tests for the known defects fixed in this release.

## Removed assumptions from the old documents

Previous architecture notes described `index-new.html`, `game.js`, `tank.js`, `weapons.js`, `PhysicsSystem`, and a zero-risk parallel migration. Those files and components are not part of the active repository tree and should not be used as setup instructions.
