# Tank stability in narrow trenches

## Defect

The previous tank solver averaged terrain heights at the left and right ends of the tracks. In a narrow U-shaped trench, those two samples can lie on the upper side walls while the tank's centre is over the lower floor. The averaged placement moved the tank upward; the old support-fraction check also mistook terrain intersecting the tank from the side for ground support. This caused repeated grounded/airborne transitions and visible vertical bouncing.

## Fix

`Tank._getSupportPose()` samples the full track width, fits a least-squares support slope, and offsets that line to the highest non-penetrating terrain contact. It is now the shared contact calculation for initial settling, grounded movement, and airborne landing. Narrow trenches are bridged by the tank's track footprint instead of alternately snapping to the floor and walls.

## Regression coverage

`test/tank-trench-stability.test.js` includes three checks:

- Simulates 600 frames in a narrow U-shaped trench and asserts zero grounded/airborne transitions, zero vertical velocity, and less than 0.01 px of vertical drift.
- Verifies the tank's support line does not penetrate terrain anywhere across the tracks.
- Drops a tank from above the trench and checks that it lands once and remains stable.

The solver is deterministic for a fixed terrain height map. This is a targeted fix for narrow trench contact; it does not claim to reproduce every detail of the proprietary original game's suspension or collision physics.
