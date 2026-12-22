import { expect, test, type Page } from '@playwright/test';

const PREVIEW = 'http://localhost:4173/';

function collectErrors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    // SwiftShader can report a readback stall while Chromium composites a frame.
    const stall = /^\[\.WebGL-0x[0-9a-f]+\]GL Driver Message \(OpenGL, Performance, GL_CLOSE_PATH_NV, High\): GPU stall due to ReadPixels( \(this message will no longer repeat\))?$/i;
    if (m.type() === 'warning' && stall.test(m.text())) {
      test.info().annotations.push({ type: 'driver-warning', description: m.text() });
      return;
    }
    if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text());
  });
  return errors;
}

const tick = (page: Page) => page.evaluate(() => window.__game?.state.tick ?? -1);

test('the built game loop runs headless', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto(`${PREVIEW}?headless`);
  await expect.poll(() => tick(page), { timeout: 15000 }).toBeGreaterThan(30);
  expect(await page.evaluate(() => window.__game?.headless)).toBe(true);
  expect(await page.locator('canvas').count()).toBe(0);
  expect(errors).toEqual([]);
});

test('the built game renders the foundry with WebGL', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto(PREVIEW);
  await expect(page.locator('#app canvas')).toBeVisible();
  await expect.poll(() => tick(page), { timeout: 15000 }).toBeGreaterThan(30);
  expect(errors).toEqual([]);
});

test('the game starts even when the first graphics contexts arrive already lost', async ({ page }) => {
  await page.addInitScript(() => {
    const real = HTMLCanvasElement.prototype.getContext;
    let lose = 2;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...args: unknown[]) {
      const context = Reflect.apply(real, this, args);
      if (args[0] === 'webgl2' && lose > 0 && !context.isContextLost()) {
        lose--;
        context.getExtension('WEBGL_lose_context').loseContext();
      }
      return context;
    } as typeof real;
  });
  await page.goto(PREVIEW);
  await expect.poll(() => tick(page), { timeout: 15000 }).toBeGreaterThan(10);
  await expect(page.locator('#app canvas')).toHaveCount(1);
});
