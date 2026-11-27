import { test, expect } from '@playwright/test';

// §11.3: reset → bushfire scenario at 30× → within 60 s real time: ≥1 Act now; Margaret K. in Act now
// with the device reason; zone expansion re-ranks; metrics non-zero.
test('bushfire demo run', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Password').fill('rollcall');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByText('● live')).toBeVisible({ timeout: 15_000 });

  page.on('dialog', (d) => d.accept());
  await page.getByRole('button', { name: /Reset/ }).click();
  await expect(page.getByText('No warning declared')).toBeVisible({ timeout: 15_000 });

  await page.getByLabel('speed').selectOption('30');
  await page.getByRole('button', { name: /Start bushfire/ }).click();
  const started = Date.now();

  await expect(page.getByRole('heading', { name: 'Wattle Creek Bushfire – Watch and Act' })).toBeVisible({ timeout: 10_000 });
  const actNow = page.getByRole('region', { name: 'Act now' });
  await expect(actNow).toBeVisible({ timeout: 60_000 });

  const margaret = actNow.getByRole('listitem').filter({ hasText: 'Margaret K.' });
  const left = () => Math.max(1000, 60_000 - (Date.now() - started));
  await expect(margaret).toContainText('possible power loss at home', { timeout: left() });
  await expect(margaret).toContainText('no network outage');

  // Zone expansion (T+5m sim = 10 s real at 30×): zone v2 and people in the new area re-ranked
  await expect(page.getByText(/zone v2/)).toBeVisible({ timeout: left() });
  await expect(page.getByText(/home is in the newly expanded part of the zone/).first()).toBeVisible({ timeout: left() });

  const metrics = page.getByRole('contentinfo', { name: 'Live metrics' });
  await expect(metrics).toContainText('Checked');
  const checked = await metrics.locator('div', { hasText: /^Checked/ }).first().locator('div').nth(1).innerText();
  expect(Number(checked)).toBeGreaterThan(0);
  expect(Date.now() - started).toBeLessThan(60_000);
});
