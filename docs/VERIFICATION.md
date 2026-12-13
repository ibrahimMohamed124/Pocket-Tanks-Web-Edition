# Verification report

## Automated tests


Run with `npm test` on Node.js 22.16.0. Result: **48 passing, 0 failing** (after the GameScene integration and bottom control-bar boundary tests).

Coverage includes:

- Two-player 10-weapon loadouts, unique weapon assignment, alternating turns, 10 volleys, score wins and draws.
- Opponent damage scoring, self-damage deductions, and four movement actions that do not refresh when turns change.
- Fixed-step simulation consistency at 30, 60, 144, and 240 Hz; keyboard mapping, input gating, and the 0–359 degree aim range.
- Tank stability in narrow trenches, support-line terrain clearance, normal landing, direct terrain-deformation behavior, and airborne gravity behavior.
- GameScene integration across a 100ms render frame, verifying five paired 60Hz terrain/tank updates and continued falling for an already-airborne tank.
- Tank playfield boundary tests for repeated deep terrain blasts, responsive control-bar resizing, unobstructed terrain above the HUD, airborne landing at the visible playfield limit, and steep slopes transitioning to level support without losing natural tilt on visible terrain.
- Alternating weapon draft, duplicate prevention, random completion, and selection of 20 unique weapons from the original 30-weapon pool.
- Tracer angle offsets, terminal Zapper hits, Pineapple proximity splitting, 160 Hail Storm pellets, Homing Worm tunnelling, score-owner propagation, and global projectile/particle caps.
- Active-projectile capacity is reused as soon as an impact deactivates its source; multi-shot weapons request turn completion even when the projectile cap prevents a shot from spawning.
- Synthesized weapon sound fallbacks rather than requests for sound files that are absent from the provided archive.

## Build validation

`npm run build` succeeds. It syntax-checks all 20 JavaScript modules, verifies their relative imports resolve, and copies the static application to `dist/`, including a `version.json` manifest generated from `package.json`.

## HTTP smoke checks

Both the development server and built preview server were started. The HTML entry point, CSS, main module, all 20 JavaScript modules, and `sounds/ingame.mp3` returned HTTP 200 from the built preview. The development server also returned HTTP 200 for the root page and `src/main.js`.

## Browser E2E and visual verification

The Playwright CI run on December 13, 2026 completed with **20 passed and 15 intentionally skipped** across the five configured projects:

- Desktop Chromium, Firefox and WebKit ran the gameplay E2E scenarios.
- Pixel 7 (Chromium) and iPhone 13 (WebKit) ran mobile layout and gameplay coverage.
- Six committed screenshot references cover the start screen, weapon shop and active gameplay on Desktop Chromium and Pixel 7.
- The 15 skips are expected: the mobile-only layout suite is skipped on the three desktop projects, and screenshot snapshots are limited to Chromium Desktop and Pixel 7.

The screenshot baseline comparison passed after the initial images were generated and committed. Standard CI runs do not update these baselines automatically; unexpected changes fail the visual assertions.

These are headless browser/device-emulation checks. They do not replace a final hands-on playtest on physical iOS/Android devices or a manual review of the deployed website.

## Reference basis and scope

- BlitWise's Pocket Tanks weapon depot documents the original Core Pack's 30 weapons and individual weapon behaviors: https://classic.blitwise.com/ptanksdepot.html.
- The 2003 PC FAQ is a community-authored reference for classic match flow, weapon selection, score, and movement details; it is not an official BlitWise manual: https://gamefaqs.gamespot.com/pc/582344-pocket-tanks/faqs/22955.

This project follows the referenced classic match structure. It is not a bit-for-bit reproduction of the original proprietary physics, balance values, art, or animation timing; several weapon effects remain original approximations implemented in this codebase.
