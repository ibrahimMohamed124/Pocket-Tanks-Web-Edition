// ==========================================
// CONSTANTS — All game-wide constants in one place
// ==========================================

export const GRAVITY = 0.2;
export const MAX_HP = 1; // Tanks are scored, not destroyed, in classic Pocket Tanks matches.
export const MAX_SHIELD = 30;
export const MAX_FUEL = 40; // Four movement actions per player for the entire match.
export const FUEL_PER_STEP = 10;
export const MOVE_STEP = 15;
export const TANK_WIDTH = 40;
export const TANK_HEIGHT = 15;
export const TANK_UI_GAP = 2; // Keep the tank's visible bottom edge clear of the control bar.
export const MAX_PARTICLES = 300;
export const MAX_PROJECTILES = 240;
export const HAIL_PELLET_COUNT = 160;
export const MAX_TEXTS = 24;
export const TERRAIN_SMOOTHING_PASSES = 3;
export const TERRAIN_SLOPE_PASSES = 3;
export const MAX_TERRAIN_STEP = 9;
export const TERRAIN_RELAX_MARGIN = 36;
export const TERRAIN_MELT_ACCEL = 0.035;
export const TERRAIN_MELT_PULL = 0.009;
export const TERRAIN_MELT_MAX_SPEED = 1.4;
export const TERRAIN_MELT_EPSILON = 0.05;
export const GRASS_DEPTH = 22;

export const TANK_SLIDE_START_DEG = 52;
export const TANK_WALL_DETACH_DEG = 74;
export const TANK_AIR_DRIFT_DEG = 58;

export const COLORS = {
    P1: '#ff2222',
    P2: '#2266ff',
    P1_UI: '#ff5555',
    P2_UI: '#55aaff',
};
