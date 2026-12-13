# Pocket Tanks Web Edition

A browser-based, two-player artillery game built with HTML5 Canvas and native JavaScript modules. The match loop follows the classic Pocket Tanks structure: a 20-weapon draft, 10 weapons per player, 10 volleys, score-based results, and four movement actions per player for the full match.

## Requirements

- Node.js 20 or newer (for the built-in development server, build checks, and tests).
- A modern browser with JavaScript modules, Canvas 2D, and Web Audio support.

The game has no third-party runtime dependencies. Development browser testing uses the pinned Playwright Test dependency.

## Run locally

```bash
npm run dev
```

Open `http://localhost:4173`. Click **Start Game**, then players take turns selecting 10 weapons each from the 20-weapon shop. Use **Randomize Remaining** to complete the draft automatically.

## Build and preview

```bash
npm run build
npm run preview
```

The build validates every JavaScript module and copies the static app to `dist/`. The game uses native ES modules, so no bundler is required. `npm run preview` serves the built output at `http://localhost:4173`.

## Production hosting

Production hosting uses GitHub Pages. Pull requests run tests and build validation without deploying; successful pushes to `main` publish the generated `dist/` directory automatically.

Before the first deployment, open **Settings → Pages** and set **Build and deployment → Source** to **GitHub Actions**. The expected site URL is:

`https://ibrahimmohamed124.github.io/Pocket-Tanks-Web-Edition/`

The generated `version.json` file exposes the package name and release version.

See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for hosting setup, deployment behavior, and release instructions.

## Tests

```bash
npm test
```

Tests use Node's built-in test runner and cover match rules, scoring, weapon drafting, movement limits, fixed-step timing, input gating, special projectile behavior, and particle/projectile caps.

### Browser E2E tests

Install Playwright and its browser engines, then run:

```bash
npm install
npx playwright install chromium firefox webkit
npm run test:e2e
```

The Playwright suite covers Chromium, Firefox, WebKit, Pixel 7 and iPhone 13 emulation. It checks core gameplay, mobile layout and committed screenshot references. See [docs/PLAYWRIGHT.md](docs/PLAYWRIGHT.md) for coverage and visual-baseline update instructions.

## Controls

| Input | Action |
|---|---|
| Space | Fire selected weapon |
| Left / Right | Adjust firing angle |
| Up / Down | Adjust power |
| A / D | Move tank left / right |

The angle range is 0–359 degrees and power is 1–100. The four move actions are shared across all ten volleys, not refreshed every turn.

## Match rules implemented

- Each game drafts 20 unique weapons from the original 30-weapon core set. Each player selects 10.
- Players alternate one weapon shot at a time. A volley is complete after both players have fired.
- The game ends after 10 volleys (20 player shots), not when a tank reaches zero HP.
- Damage to the opponent adds points; self-inflicted damage subtracts points.
- Each player gets four successful movement actions for the entire match.
- Shield remains an optional project-specific weapon and is not included in the default classic 30-weapon draft.

## Project layout

```text
index.html                 Browser entry point
style.css                  UI and responsive layout
src/main.js                App bootstrap and render loop
src/core/                  Canvas, event bus, state, asset helpers
src/entities/              Tank, terrain, projectile, particle entities
src/rules/MatchRules.js    Draft, turns, scoring, movement and match length
src/scenes/GameScene.js    Gameplay orchestration
src/systems/               Input, UI, audio, render, terrain and weapons
src/utils/                 Shared constants and timing helpers
test/                      Automated regression tests
scripts/                   Dependency-free build and static server
```

## Audio notes

The uploaded source bundle contained only `sounds/ingame.mp3`; weapon SFX files referenced by the earlier implementation were absent. The game now synthesizes lightweight firing, impact, bounce, turn, and victory effects with Web Audio instead of requesting non-existent audio files. Background music remains optional and browser autoplay policy may defer it until user interaction.
