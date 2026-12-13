# Playwright browser testing

## Tooling

The game remains dependency-free at runtime. Browser automation is a development-only dependency pinned to `@playwright/test@1.66.0`.

Install the test tooling and browser engines:

```bash
npm install
npx playwright install chromium firefox webkit
```

On Linux CI, install browser system dependencies as well:

```bash
npx playwright install --with-deps chromium firefox webkit
```

## Commands

```bash
npm test                 # Node.js unit and regression tests
npm run test:e2e         # Playwright browser tests
npm run test:e2e:ui      # Playwright interactive test runner
npm run test:e2e:update  # Intentionally regenerate visual baselines
```

Playwright starts the built application through `npm run build && npm run preview`, so E2E tests exercise the same static `dist/` output that is deployed to GitHub Pages.

## Browser and device projects

| Project | Browser/device | Coverage |
|---|---|---|
| `chromium` | Desktop Chrome | Gameplay flow and visual snapshots |
| `firefox` | Desktop Firefox | Gameplay flow |
| `webkit` | Desktop Safari engine | Gameplay flow |
| `mobile-chromium` | Pixel 7 emulation | Gameplay, mobile layout and visual snapshots |
| `mobile-webkit` | iPhone 13 emulation | Gameplay and mobile layout |

Playwright uses its matching browser binaries for Chromium, Firefox and WebKit. Mobile tests are viewport/device emulation; they are not physical-device tests.

## Gameplay coverage

The E2E suite checks:

- Start screen and 20-weapon draft.
- Randomized completion into two distinct 10-weapon loadouts.
- Movement credits, aim and power controls.
- Firing by both players, turn handoff and progression into the next volley.
- Presence and viewport bounds of all mobile gameplay controls.
- Weapon-shop visibility and usability at mobile dimensions.
- Runtime page errors during the core gameplay flow.

## Screenshot regression

Six PNG reference images are committed under `e2e/__screenshots__/`:

- Desktop Chromium: start screen, weapon shop and active gameplay.
- Pixel 7 Chromium: start screen, weapon shop and active gameplay.

Screenshots use seeded random values and block remote Google Fonts requests so the reference captures are repeatable and do not depend on external font availability. The gameplay screenshot hides the transient turn notification, while leaving the canvas, terrain, tanks and controls visible.

The screenshot tests use Playwright's `toHaveScreenshot` matcher with a maximum 1.5% pixel-difference ratio. Firefox, WebKit and iPhone emulation run functional tests but do not maintain separate visual image baselines.

To intentionally update the approved images after reviewing a UI change:

```bash
npm run test:e2e:update
git diff -- e2e/__screenshots__
```

Review the PNG changes before committing them. Do not run the update command in normal CI; standard CI compares against the committed baselines and fails on unexpected visual changes.

## CI and releases

The GitHub Actions CI workflow runs unit tests/build and the full Playwright suite. GitHub Pages deployment waits for both jobs to succeed. The tag-triggered release workflow runs the same browser suite before publishing a GitHub Release.

Playwright HTML reports and failure artifacts are uploaded from CI and retained for 14 days.
