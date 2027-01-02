import { expect, test } from '@playwright/test';

test.describe('CrimeSafe AI End-to-End', () => {
  test('public privacy and deletion pages work on a narrow screen without signing in', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 720 });
    await page.goto('/account');
    await page.getByRole('link', { name: 'Delete account' }).click();
    await expect(page.getByRole('heading', { name: 'Delete your CrimeSafe AI account' })).toBeVisible();
    const draft = await page.getByRole('link', { name: 'Open email draft' }).getAttribute('href');
    const mail = new URL(draft);
    expect(mail.protocol).toBe('mailto:');
    expect(mail.pathname).toBe('shivakoranga2004@gmail.com');
    expect(mail.searchParams.get('subject')).toBe('Delete my CrimeSafe AI account');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
    await page.getByRole('link', { name: 'Read the privacy policy' }).click();
    await expect(page.getByRole('heading', { name: 'CrimeSafe AI privacy policy' })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('link', { name: 'Request account and data deletion' })).toBeVisible();
  });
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

  test('mobile top navigation stays accessible across widths and languages', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 804 });
    await page.goto('/');
    await expect(page.getByRole('heading', { name: /Operations Overview/i })).toBeVisible();
    const header = page.locator('.mobile-header');
    await expect(header.getByText('112 SOS')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Plan route' })).toBeInViewport();
    await expect(page.locator('.home-map-view')).toBeInViewport({ ratio: 1 });
    for (const width of [320, 360, 390, 430]) {
      await page.setViewportSize({ width, height: 804 });
      // Font loading and chart resize observers can settle on the next frame.
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
      expect(await header.locator('.mobile-toolbar').evaluate(el =>
        el.scrollWidth <= el.clientWidth && el.clientHeight <= 60)).toBe(true);
    }
    await page.setViewportSize({ width: 320, height: 720 });
    for (const locale of ['bn', 'mr', 'ta', 'te', 'gu', 'kn', 'pa', 'ml', 'hi']) {
      await header.getByRole('combobox').selectOption(locale);
      await expect(page.locator('html')).toHaveAttribute('lang', locale);
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
    }
    await expect(header.getByRole('link', { name: 'नक्शा' })).toBeVisible();
    await header.getByRole('combobox').selectOption('en');
    await page.setViewportSize({ width: 360, height: 750 });
    await page.evaluate(() => window.scrollTo({ top: 600, behavior: 'instant' }));
    await header.getByRole('button', { name: 'More' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();
    await header.getByRole('link', { name: 'Map', exact: true }).click();
    await expect(page.locator('.leaflet-container')).toBeInViewport({ ratio: 0.95 });
    await page.getByRole('button', { name: 'Filters', exact: true }).click();
    await expect(page.locator('#heatmap-region')).toBeVisible();
    await page.getByRole('button', { name: 'Route', exact: true }).click();
    await expect(page.locator('#map-planner')).toBeVisible();
    await header.getByRole('link', { name: 'Routes' }).click();
    await expect(page.locator('#sr-point-a')).toBeInViewport();
    await expect(header.getByRole('link', { name: 'Routes' })).toHaveAttribute('aria-current', 'page');
    await header.getByRole('button', { name: 'More' }).click();
    await page.getByRole('dialog').locator('a[href="/about"]').click();
    await expect(page.getByRole('dialog')).toBeHidden();
    await expect(page).toHaveURL(/\/about$/);
  });
});
