import { test, expect } from '@playwright/test';
import { preparePage, startMatch } from './helpers.js';

test.beforeEach(async ({ page }) => {
    test.skip(!test.info().project.name.startsWith('mobile-'), 'Mobile viewport coverage runs in mobile emulation projects.');
    await preparePage(page);
});

test('mobile layout keeps all gameplay controls within the viewport', async ({ page }, testInfo) => {
    const isMobile = testInfo.project.name.startsWith('mobile-');
    const viewport = page.viewportSize();
    expect(viewport).not.toBeNull();

    await startMatch(page, isMobile);

    const controls = ['#move-left', '#move-right', '#weapon-select', '#angle', '#power', '#fire-btn'];
    for (const selector of controls) {
        const control = page.locator(selector);
        await expect(control).toBeVisible();
        await control.scrollIntoViewIfNeeded();
        const box = await control.boundingBox();
        expect(box, `${selector} should have a rendered box`).not.toBeNull();
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(viewport.width + 1);
        expect(box.y).toBeGreaterThanOrEqual(0);
        expect(box.y + box.height).toBeLessThanOrEqual(viewport.height + 1);
    }

    const dimensions = await page.evaluate(() => ({
        viewportWidth: window.innerWidth,
        documentWidth: document.documentElement.scrollWidth,
    }));
    expect(dimensions.documentWidth).toBeLessThanOrEqual(dimensions.viewportWidth + 1);
});

test('weapon shop remains usable at mobile dimensions', async ({ page }, testInfo) => {
    const viewport = page.viewportSize();
    expect(viewport.width).toBeLessThanOrEqual(430);
    await page.goto('/');
    await page.locator('#start-btn').tap();
    await expect(page.locator('.weapon-shop')).toBeVisible();

    const shop = await page.locator('.weapon-shop').boundingBox();
    expect(shop).not.toBeNull();
    expect(shop.x).toBeGreaterThanOrEqual(0);
    expect(shop.x + shop.width).toBeLessThanOrEqual(viewport.width + 1);
    await expect(page.locator('.shop-weapon')).toHaveCount(20);
    await page.locator('#shop-random').tap();
    await expect(page.locator('#fire-btn')).toBeVisible();
});
