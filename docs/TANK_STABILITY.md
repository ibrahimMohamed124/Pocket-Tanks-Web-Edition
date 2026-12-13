# Tank stability across terrain deformation

## Defect

The previous tank solver averaged terrain heights at the left and right ends of the tracks. In a narrow U-shaped trench, those two samples can lie on the upper side walls while the tank's centre is over the lower floor. The averaged placement moved the tank upward; the old support-fraction check also mistook terrain intersecting the tank from the side for ground support. This caused repeated grounded/airborne transitions and visible vertical bouncing.

## Fix

`Tank._getSupportPose()` samples the full track width, fits a least-squares support slope, and offsets that line to the highest non-penetrating terrain contact. It is now the shared contact calculation for initial settling, grounded movement, and airborne landing. Narrow trenches are bridged by the tank's track footprint instead of alternately snapping to the floor and walls.

## Regression coverage

`test/tank-trench-stability.test.js` covers the trench solver, support-line clearance, normal landing, a grounded tank following a large direct terrain-melt update, and an already-airborne tank continuing to fall.

`test/game-scene-terrain-deformation.test.js` exercises the actual `GameScene.update()` orchestration:

- Sends a 100ms render-frame delta through `GameScene.update()` and verifies that the fixed-step clock runs five 60Hz simulation steps.
- Verifies that every step updates terrain melting before tank physics, and that the grounded tank remains on its support pose throughout the crater deformation.
- Verifies that a tank which started airborne continues falling instead of being attached to the changing surface.

## Fixed-step behavior and scope

The direct `Terrain.updateMelt(100)` unit test is defensive coverage for callers that pass a long interval straight to the terrain. It is not the normal gameplay update path. `GameScene.update()` caps a 100ms render-frame delta to five fixed steps and calls `Terrain.updateMelt(1000 / 60)` immediately before `Tank.update()` in each step. The integration test now protects that real execution order.

The solver is deterministic for a fixed terrain height map. These are targeted stability fixes for narrow-trench contact and moving terrain; they do not claim to reproduce every detail of the proprietary original game's suspension or collision physics.


## Bottom control-bar boundary

The canvas fills the viewport, but `#bottom-bar` is a responsive DOM overlay. `GameScene` now reads the bar's live top edge relative to the canvas and passes that boundary to every tank. The tank support solver reserves the visual lower extent of the hull/shadow (and shield when active), so the tank is held above the controls rather than following a deep crater behind them. The boundary is refreshed during fixed-step updates, game start, and canvas resize. When the terrain support pose would extend behind the controls, the tank now transitions to a level virtual floor: the solver uses the highest terrain sample under the tracks to avoid clipping, then clamps the horizontal pose to the visible boundary. A steep off-screen slope therefore cannot leave the tank hanging at an awkward angle against the HUD. Natural terrain tilt is retained while the complete tank remains inside the playfield.

`test/tank-playfield-boundary.test.js` covers repeated deep blasts, a responsive bar moving upward, terrain that remains safely above the controls, a falling tank reaching the playfield limit, a steep off-screen slope transitioning to level support without penetrating terrain, and a normal visible slope retaining its natural tilt.
