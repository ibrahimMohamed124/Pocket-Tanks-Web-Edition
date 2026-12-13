import { test, expect } from '@playwright/test';
import { activate, preparePage, startMatch } from './helpers.js';

test.beforeEach(async ({ page }) => {
    await preparePage(page);
});

test('the start screen opens a 20-weapon draft and creates two 10-weapon loadouts', async ({ page }, testInfo) => {
    const isMobile = testInfo.project.name.startsWith('mobile-');
    await page.goto('/');

    await expect(page).toHaveTitle('Pocket Tanks');
    await expect(page.locator('#overlay h1')).toHaveText('Pocket Tanks');
    await activate(page.locator('#start-btn'), isMobile);

    await expect(page.locator('.weapon-shop')).toBeVisible();
    await expect(page.locator('.shop-weapon')).toHaveCount(20);
    await expect(page.locator('#shop-p1-count')).toContainText('0 / 10');
    await expect(page.locator('#shop-p2-count')).toContainText('0 / 10');

    await activate(page.locator('#shop-random'), isMobile);
    await expect(page.locator('#overlay')).toBeHidden();
    await expect(page.locator('#weapon-select option')).toHaveCount(10);
    await expect(page.locator('#fire-btn')).toBeEnabled();
});
 
test('in-match weapon dropdown keeps its themed appearance and selection behavior', async ({ page }, testInfo) => {
    const isMobile = testInfo.project.name.startsWith('mobile-');
    await startMatch(page, isMobile);

    const select = page.locator('#weapon-select');
    await expect(select).toHaveCount(1);
    await expect(select.locator('option')).toHaveCount(10);

    const appearance = await select.evaluate(element => getComputedStyle(element).appearance);
    expect(appearance).toBe('none');

    const nextWeaponName = (await select.locator('option').nth(1).textContent()).trim();
    await select.selectOption({ index: 1 });
    await expect(page.locator('#weapon-display')).toHaveText(nextWeaponName);
});

test('players can move, adjust aim and power, fire and advance a complete volley', async ({ page }, testInfo) => {
    test.setTimeout(90_000);
    const isMobile = testInfo.project.name.startsWith('mobile-');
    const pageErrors = [];
    page.on('pageerror', error => pageErrors.push(error.message));

    await startMatch(page, isMobile);

    await activate(page.locator('#move-right'), isMobile);
    await expect(page.locator('#p1-moves')).toHaveText('MOVES 3/4');

    const angle = page.locator('#angle');
    await angle.focus();
    await angle.press('Home');
    await expect(angle).toHaveValue('0');
    await expect(page.locator('#angle-val')).toHaveText('0');

    const power = page.locator('#power');
    await power.focus();
    await power.press('End');
    await expect(power).toHaveValue('100');
    await expect(page.locator('#power-val')).toHaveText('100');
    await power.press('Home');
    await expect(power).toHaveValue('1');

    await activate(page.locator('#fire-btn'), isMobile);
    await expect(page.locator('#turn-indicator')).toHaveText("PLAYER 2'S TURN", { timeout: 35_000 });
    await expect(page.locator('#fire-btn')).toBeEnabled();
    await expect(page.locator('#round-display')).toHaveText('VOLLEY 1 / 10');
    await expect(page.locator('#p1-moves')).toHaveText('MOVES 3/4');

    await activate(page.locator('#fire-btn'), isMobile);
    await expect(page.locator('#round-display')).toHaveText('VOLLEY 2 / 10', { timeout: 35_000 });
    await expect(page.locator('#turn-indicator')).toHaveText("PLAYER 1'S TURN");
    await expect(page.locator('#p1-moves')).toHaveText('MOVES 3/4');
    await expect(page.locator('#p2-moves')).toHaveText('MOVES 4/4');
    expect(pageErrors).toEqual([]);
});
