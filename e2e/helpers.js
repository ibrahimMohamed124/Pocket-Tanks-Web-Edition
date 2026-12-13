import { expect } from '@playwright/test';

export async function preparePage(page) {
    // Keep UI screenshots deterministic across reloads and CI runs.
    await page.route('https://fonts.googleapis.com/**', route => route.abort());
    await page.route('https://fonts.gstatic.com/**', route => route.abort());
    await page.addInitScript(() => {
        let seed = 0x4f1bbcdc;
        Math.random = () => {
            seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
            return seed / 0x100000000;
        };
    });
}

export async function activate(element, isMobile) {
    if (isMobile) {
        await element.tap();
    } else {
        await element.click();
    }
}

export async function startMatch(page, isMobile = false) {
    await page.goto('/');
    const startButton = page.locator('#start-btn');
    await expect(startButton).toBeVisible();
    await activate(startButton, isMobile);

    const shop = page.locator('.weapon-shop');
    await expect(shop).toBeVisible();
    await expect(page.locator('.shop-weapon')).toHaveCount(20);

    await activate(page.locator('#shop-random'), isMobile);
    await expect(page.locator('#overlay')).toBeHidden();
    await expect(page.locator('#weapon-select option')).toHaveCount(10);
    await expect(page.locator('#fire-btn')).toBeEnabled();
}
