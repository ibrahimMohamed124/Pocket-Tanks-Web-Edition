// ==========================================
// MAIN ENTRY POINT — Bootstraps the new modular architecture
// ==========================================

import { EventBus } from './core/EventBus.js';
import { StateManager } from './core/StateManager.js';
import { CanvasManager } from './core/CanvasManager.js';
import { TerrainSystem } from './systems/TerrainSystem.js';
import { RenderSystem } from './systems/RenderSystem.js';
import { InputSystem } from './systems/InputSystem.js';
import { UISystem } from './systems/UISystem.js';
import { AudioSystem } from './systems/AudioSystem.js';
import { WeaponSystem } from './systems/WeaponSystem.js';
import { GameScene } from './scenes/GameScene.js';

async function main() {
    const eventBus = new EventBus();
    const stateManager = new StateManager(eventBus);
    const canvasManager = new CanvasManager('gameCanvas');
    const terrainSystem = new TerrainSystem(canvasManager);
    const renderSystem = new RenderSystem(canvasManager);
    const inputSystem = new InputSystem(eventBus);
    const uiSystem = new UISystem(eventBus);
    const audioSystem = new AudioSystem(eventBus);
    const weaponSystem = new WeaponSystem(eventBus, audioSystem);

    const gameScene = new GameScene(
        canvasManager, eventBus, stateManager,
        terrainSystem, renderSystem, inputSystem,
        uiSystem, audioSystem, weaponSystem
    );

    // Wire up start / restart
    const openWeaponShop = () => {
        uiSystem.showWeaponShop(weaponSystem.createDraft(), (loadouts) => gameScene.start(loadouts));
    };
    eventBus.on('game:startRequested', openWeaponShop);
    eventBus.on('game:restartRequested', openWeaponShop);

    // Show start screen
    uiSystem.showStartScreen();

    let lastFrameTime = performance.now();
    function loop(now = performance.now()) {
        requestAnimationFrame(loop);
        const deltaMs = Math.min(40, Math.max(0, now - lastFrameTime));
        lastFrameTime = now;

        gameScene.update(deltaMs);
        gameScene.draw();
    }
    loop();
}

main().catch(console.error);
