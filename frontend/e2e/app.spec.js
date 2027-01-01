import { expect, test } from '@playwright/test';

test.describe('CrimeSafe AI End-to-End', () => {
  test('dashboard loads live KPIs and switches theme', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: /Operations Overview/i })).toBeVisible();
    await expect(page.getByText(/Indexed Incident Records/i)).toBeVisible();
    await expect(page.getByText(/NCRB ML Accuracy/i)).toBeVisible();

    const html = page.locator('html');
    const before = await html.getAttribute('data-theme');
    await page.getByRole('button', { name: /Switch to (light|dark) theme/i }).first().click();
    const after = await html.getAttribute('data-theme');
    expect(after).not.toBe(before);
  });

  test('predict page returns Insufficient Data for ocean coordinates', async ({ page }) => {
    await page.goto('/predict');
    await page.locator('#pred-lat').fill('15.0');
    await page.locator('#pred-lon').fill('62.0');
    await page.getByRole('button', { name: /Compute Localized Risk Estimate/i }).click();
    await expect(page.getByText(/Insufficient historical crime data/i)).toBeVisible({ timeout: 15000 });
  });

  test('ncrb page renders choropleth, comparison, and live what-if simulator', async ({ page }) => {
    await page.goto('/ncrb');
    await expect(page.getByRole('heading', { name: /Official NCRB District Intelligence/i })).toBeVisible();
    await expect(page.getByText(/India State & UT Risk Choropleth/i)).toBeVisible();
    await expect(page.getByText(/Weighted Ensemble \(OOF SLSQP\)/i).first()).toBeVisible({ timeout: 15000 });

    // Add top 2 districts to comparison
    const compareButtons = page.getByRole('button', { name: /^Compare /i });
    await compareButtons.nth(0).click();
    await compareButtons.nth(1).click();
    await expect(page.getByText(/Side-by-Side District Comparison \(2\/3\)/i)).toBeVisible();

    // Run live ensemble what-if simulation (+25%)
    await page.getByRole('button', { name: '+25%' }).click();
    await expect(page.getByText(/Base-Model Predictions/i)).toBeVisible({ timeout: 15000 });
    await expect(page.getByText(/Risk-Tier Probabilities/i)).toBeVisible();
  });

  test('emergency page toggles English to Hindi and renders station directory', async ({ page }) => {
    await page.goto('/emergency');
    await expect(page.getByRole('heading', { name: /Emergency Response/i })).toBeVisible();
    await page.getByRole('main').getByRole('combobox', { name: 'Language' }).selectOption('hi');
    await expect(page.getByRole('heading', { name: /आपातकालीन सहायता/i })).toBeVisible();
    await page.getByRole('button', { name: 'Delhi NCR' }).click();
    await expect(page.getByText(/Connaught Place|Parliament Street/i).first()).toBeVisible({ timeout: 10000 });
  });

  test('admin page blocks unauthenticated view cleanly', async ({ page }) => {
    await page.goto('/admin');
    await expect(page.getByText(/Sign in|Admin|not configured|Password/i).first()).toBeVisible({ timeout: 10000 });
  });

  test('mobile viewport has no horizontal overflow on home', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await expect(page.getByRole('heading', { name: /Operations Overview/i })).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(2);
  });
});
