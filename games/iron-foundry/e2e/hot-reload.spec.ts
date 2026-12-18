import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';

// The promise behind the Workshop (#28): an edit shows up without restarting
// the level. Edits a render module on disk, then checks the page was hot
// reloaded in place and GameState carried on instead of resetting.
const DEV = 'http://localhost:5173/';
const target = join(import.meta.dirname, '..', 'src', 'render', 'palette.ts');

test('an edit hot-reloads without resetting the game state', async ({ page }) => {
  const original = readFileSync(target, 'utf8');
  try {
    await page.goto(DEV);
    await expect.poll(() => page.evaluate(() => window.__game?.state.tick ?? -1), { timeout: 15000 }).toBeGreaterThan(60);
    await page.evaluate(() => {
      (window as unknown as { __pageMarker: string }).__pageMarker = 'same page';
    });
    const before = await page.evaluate(() => window.__game!.state.tick);

    writeFileSync(target, `${original}\n// hot-reload test edit\n`);

    await expect.poll(() => page.evaluate(() => window.__game?.reloads ?? 0)).toBe(1);
    expect(await page.evaluate(() => (window as unknown as { __pageMarker?: string }).__pageMarker)).toBe(
      'same page',
    );
    await expect.poll(() => page.evaluate(() => window.__game!.state.tick)).toBeGreaterThan(before);
    await expect(page.locator('#app canvas')).toHaveCount(1);
  } finally {
    writeFileSync(target, original);
  }
});
