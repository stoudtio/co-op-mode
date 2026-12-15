import { test, expect } from '@playwright/test'
test('offline desk, reference import and durable highlight', async ({
  page,
}) => {
  await page.goto('/')
  await expect(page.getByText('GitHub #49 · offline')).toBeVisible()
  await expect(page.getByText('Start recording')).toBeDisabled()
  await page.getByText('Import plain OBS footage').click()
  await page.getByLabel('File inside library').fill('fixture.mp4')
  await page.getByLabel('Local start').fill('2026-01-01T10:00:00')
  await page.getByLabel('Duration in seconds').fill('90')
  await page.getByText('Import by reference').click()
  await page.getByLabel('Seconds into clip').fill('15')
  await page.getByText('Highlight at seconds').click()
  await expect(page.getByText('Clip 1 + 00:00:15')).toBeVisible()
  await page.reload()
  await page.getByText('Clip 1 + 00:00:15').click()
  await expect(page.locator('video')).toHaveAttribute('src', /#t=15$/)
  await page.setViewportSize({ width: 390, height: 844 })
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390)
})
