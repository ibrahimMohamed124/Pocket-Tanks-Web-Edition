# Tank stability across terrain deformation

## Defect

The previous tank solver averaged terrain heights at the left and right ends of the tracks. In a narrow U-shaped trench, those two samples can lie on the upper side walls while the tank's centre is over the lower floor. The averaged placement moved the tank upward; the old support-fraction check also mistook terrain intersecting the tank from the side for ground support. This caused repeated grounded/airborne transitions and visible vertical bouncing.

## Fix

`Tank._getSupportPose()` samples the full track width, fits a least-squares support slope, and offsets that line to the highest non-penetrating terrain contact. It is now the shared contact calculation for initial settling, grounded movement, and airborne landing. Narrow trenches are bridged by the tank's track footprint instead of alternately snapping to the floor and walls.

## Regression coverage

`test/tank-trench-stability.test.js` includes three checks:

- Simulates 600 frames in a narrow U-shaped trench and asserts zero grounded/airborne transitions, zero vertical velocity, and less than 0.01 px of vertical drift.
- Verifies the tank's support line does not penetrate terrain anywhere across the tracks.
- Drops a tank from above the trench and checks that it lands once and remains stable.

## Terrain deformation

The live terrain can move farther than the two-pixel contact tolerance in a single update
when `updateMelt` processes a long elapsed interval. Previously, a tank that had been
grounded was then treated as airborne and gravity tried to catch up with the receding
surface. The tank could visibly lag behind the ground and appear embedded in it.

`Tank.update()` now remembers whether the tank was grounded before it samples the new
support pose. If that support has moved down beyond the contact tolerance, the tank stays
attached to the updated support pose. Tanks that were already airborne are not carried by
the changing terrain and continue to fall normally.

Two regression tests cover both sides of this behavior using the real `Terrain` mutation
and melt methods: a grounded tank follows a crater that recedes by more than two pixels in
one update, while an airborne tank remains airborne and continues under gravity.

The solver is deterministic for a fixed terrain height map. These are targeted stability
fixes for narrow-trench contact and moving terrain; they do not claim to reproduce every
detail of the proprietary original game's suspension or collision physics.
