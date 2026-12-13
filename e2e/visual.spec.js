import { test, expect } from '@playwright/test';
import { preparePage, startMatch, activate } from './helpers.js';

const screenshotProjects = new Set(['chromium', 'mobile-chromium']);
const screenshotOptions = { animations: 'disabled', caret: 'hide', scale: 'css' };

test.beforeEach(async ({ page }) => {
    test.skip(!screenshotProjects.has(test.info().project.name), 'Approved screenshots are maintained for Chromium desktop and Pixel mobile.');
    await preparePage(page);
});

test('start screen matches the approved screenshot', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#start-btn')).toBeVisible();
    await expect(page).toHaveScreenshot('start-screen.png', screenshotOptions);
});

test('weapon draft matches the approved screenshot', async ({ page }, testInfo) => {
    const isMobile = testInfo.project.name.startsWith('mobile-');
    await page.goto('/');
    await activate(page.locator('#start-btn'), isMobile);
    await expect(page.locator('.weapon-shop')).toBeVisible();
    await expect(page).toHaveScreenshot('weapon-shop.png', screenshotOptions);
});

test('active match HUD and terrain match the approved screenshot', async ({ page }, testInfo) => {
    const isMobile = testInfo.project.name.startsWith('mobile-');
    await startMatch(page, isMobile);
    await page.addStyleTag({
        content: '#turn-indicator { opacity: 0 !important; transition: none !important; }',
    });
    await expect(page.locator('#fire-btn')).toBeEnabled();
    await expect(page).toHaveScreenshot('gameplay-screen.png', screenshotOptions);
});
