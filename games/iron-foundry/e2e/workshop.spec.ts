import { expect, test } from '@playwright/test';

const consoleUrl = 'http://localhost:4174/';
test('public build ignores private flags and bridge messages', async ({ page }) => {
  await page.goto('http://localhost:4173/?workshop&training');
  await expect(page.locator('header')).toHaveText('Iron Foundry');
  await expect(page.locator('footer')).toHaveCount(0);
  expect(await page.evaluate(() => typeof window.__game?.previewFrame)).toBe('undefined');
  expect(
    await page.evaluate(() => {
      window.dispatchEvent(new CustomEvent('spark-change', { detail: { bounce: 1 } }));
      return window.__game!.state.bounce;
    }),
  ).toBe(0);
});

test('rehearsal accepts a name, allows free input and resets on reload', async ({ page }) => {
  // Two cold WebGL starts can exceed 30 seconds on software-rendered CI.
  test.setTimeout(75_000);
  await page.goto(consoleUrl + '?workshop');
  await expect(page.locator('header')).toBeVisible();
  await page.evaluate(() => {
    Object.assign(window.__game!.state.position, { z: -6, y: 0.65 });
  });
  await page.getByPlaceholder('Robot name').fill('Test');
  await page.getByText('Meet', { exact: true }).click();
  await expect(page.locator('.badge')).toHaveText('Test');
  await page.locator('#type').click();
  await page.getByLabel('Command').fill('A test idea');
  const result = await page.evaluate(() => {
    let detail;
    window.addEventListener(
      'spark-request',
      (e) => {
        detail = (e as CustomEvent).detail;
      },
      { once: true },
    );
    document.querySelector<HTMLButtonElement>('footer form button')!.click();
    return detail;
  });
  expect(result).toEqual({ text: 'A test idea', target: null });
  await page.reload();
  await expect(page.locator('header')).toBeVisible();
  expect(await page.evaluate(() => window.__game!.state.discovered)).toBe(false);
  await expect(page.locator('.badge')).toHaveCount(0);
});

test('practice points, holds, releases and mirrors only confirmed changes', async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 600 });
  await page.goto(consoleUrl + '?training&workshop');
  await expect(page).toHaveTitle('Practice room');
  await expect(page.locator('header')).toHaveText('Practice room');
  await page.waitForFunction(() => window.__game!.state.tick > 2);
  const events: string[] = [];
  await page.exposeFunction('captureEvent', (text: string) => events.push(text));
  await page.evaluate(() => {
    for (const name of ['spark-request', 'spark-mic']) {
      window.addEventListener(name, (e) => {
        const { text, held, target } = (e as CustomEvent).detail;
        (window as unknown as { captureEvent: (text: string) => void }).captureEvent(
          [text ?? held, target?.id ?? 'world'].join('/'),
        );
      });
    }
  });
  await page.mouse.click(640, 302);
  await expect(page.locator('#target')).toContainText('block');
  await page.keyboard.down('v');
  await expect(page.locator('article')).toContainText('Listening');
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await page.keyboard.up('v');
  await page.evaluate(() =>
    window.dispatchEvent(new CustomEvent('spark-transcript', { detail: { text: 'Test speech' } })),
  );
  await expect(page.locator('article')).toHaveText('Test speech');
  await page.mouse.click(330, 396);
  await page.locator('#type').click();
  await page.getByLabel('Command').fill('Build a trampoline');
  await page.keyboard.press('Enter');
  await expect(page.locator('article')).toContainText('Building');
  const bounce = () => page.evaluate(() => window.__game!.state.bounce);
  expect(await bounce()).toBe(0);
  const change = (bounce: number) =>
    page.evaluate(
      (bounce) => window.dispatchEvent(new CustomEvent('spark-change', { detail: { bounce } })),
      bounce,
    );
  await change(1);
  expect(await bounce()).toBe(1);
  expect(await page.evaluate(() => window.__game!.state.pad.x)).toBeLessThan(-0.5);
  await change(10);
  expect(await bounce()).toBe(10);
  await page.locator('#undo').click();
  await change(1);
  expect(await bounce()).toBe(1);
  await page.locator('#redo').click();
  await change(10);
  await page.locator('#cancel').click();
  await expect(page.locator('article')).toContainText('Cancelling');
  await page.evaluate(() =>
    window.dispatchEvent(
      new CustomEvent('spark-reply', { detail: { kind: 'error', say: 'Target changed. Point again.' } }),
    ),
  );
  await expect(page.locator('article')).toContainText('Point again');
  await expect(page.locator('#target')).toHaveText('World');
  expect(await bounce()).toBe(10);
  await expect
    .poll(() => events)
    .toEqual([
      'true/block',
      'false/block',
      'Build a trampoline/floor',
      'undo/world',
      'redo/world',
      'cancel/world',
    ]);
  await page.reload();
  await expect(page.locator('header')).toBeVisible();
  expect(await bounce()).toBe(0);
});

test('ready restores the scene immediately and updates are independent and bounded', async ({
  page,
}, info) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => {
    window.addEventListener('spark-ready', () => {
      const scene = ['box', 'cone', 'torus', 'sphere', 'cylinder'].map((shape, i) => ({
        group: i + 1,
        shape,
        color: '#915cff',
        x: i * 2 - 4,
        y: 1,
        z: -1,
        width: 1.5,
        height: 1.5,
        depth: 1.5,
        spin: 0.5,
        bob: 0.2,
        speed: 2,
        spring: 12,
      }));
      window.dispatchEvent(new CustomEvent('spark-change', { detail: { scene, bounce: 1 } }));
    });
  });
  await page.goto(consoleUrl + '?training&workshop');
  await page.waitForFunction(() => window.__game!.state.tick > 5);
  const read = () => page.evaluate(() => [window.__game!.state.scene.length, window.__game!.state.bounce]);
  expect(await read()).toEqual([5, 1]);
  await page.screenshot({ path: info.outputPath('practice.png') });
  const send = (detail: unknown) =>
    page.evaluate((detail) => window.dispatchEvent(new CustomEvent('spark-change', { detail })), detail);
  await send({ bounce: 10 });
  expect(await read()).toEqual([5, 10]);
  await send({ scene: [{}], bounce: 0 });
  expect(await read()).toEqual([5, 10]);
  await send({ scene: [] });
  expect(await read()).toEqual([0, 10]);
  expect(errors).toEqual([]);
});

test('keyboard crosses the gap in the fixed-step public loop', async ({ page }) => {
  await page.goto('http://localhost:4173/?headless');
  await page.waitForFunction(() => window.__game?.state.grounded);
  await page.keyboard.down('w');
  await page.waitForFunction(() => window.__game!.state.position.z < -1.4);
  await page.keyboard.press('Space');
  await page.waitForFunction(() => window.__game!.state.position.z < -5.4);
  await page.keyboard.up('w');
  await page.waitForFunction(() => window.__game!.state.discovered);
  expect(await page.evaluate(() => window.__game!.state.position.y)).toBe(0.65);
});
