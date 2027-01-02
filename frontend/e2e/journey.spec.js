import { test, expect } from '@playwright/test';

const origin = process.env.JOURNEY_E2E_URL || 'http://127.0.0.1:3000';
const route = {
  summary: 'Test road', distance: '2 km', duration: '5 min',
  waypoints: [[30.32, 78.04], [30.31, 78.04], [30.30, 78.04]],
  steps: [{ point: [30.31, 78.04], instruction: 'Turn left on Park Road' }],
};

test('voice cues change with distance, replay on request and pause on bad GPS', async ({ page }) => {
  await prepare(page);
  await page.addInitScript(() => {
    window.spoken = [];
    window.speechSynthesis.speak = cue => window.spoken.push(cue.text);
  });
  await page.goto(origin + '/safe-route?bLat=30.30&bLon=78.04');
  await page.getByRole('button', { name: 'Start navigation' }).click();
  await expect(page.getByText(/km · Turn left/)).toBeVisible();
  await page.getByRole('button', { name: 'Enable voice' }).click();
  for (const lat of [30.3106, 30.3105, 30.3106, 30.31005]) {
    await page.evaluate(x => window.fix(x, 78.04), lat);
  }
  await expect(page.getByText('Now · Turn left on Park Road')).toBeVisible();
  const replay = page.getByRole('button', { name: 'Replay cue' });
  await replay.click();
  expect(await page.evaluate(() => window.spoken)).toEqual([
    'In 1.1 kilometres, Turn left on Park Road', 'In 65 metres, Turn left on Park Road',
    'In 55 metres, Turn left on Park Road', 'Turn left on Park Road', 'Turn left on Park Road',
  ]);
  await page.evaluate(() => window.fix(30.30985, 78.04));
  await expect(page.getByRole('status').filter({ hasText: /Approach the destination/ })).toBeVisible();
  await page.evaluate(() => window.fix(30.30985, 78.04, 95));
  await expect(replay).toBeDisabled();
});

test('save a destination, reopen from Account and remove it without exposing it in the URL', async ({ page }) => {
  await prepare(page);
  await page.goto(origin + '/safe-route?bLat=30.30&bLon=78.04');
  await page.locator('summary').filter({ hasText: 'Saved places' }).click();
  await page.getByLabel('Destination name').fill('Library');
  await page.getByRole('button', { name: 'Save destination' }).click();
  await expect(page.getByText('Saved on this device.')).toBeVisible();
  await page.getByRole('link', { name: 'Manage places' }).click();
  await page.reload();
  await expect(page.getByText('Library', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Plan route' }).click();
  await expect(page).toHaveURL(origin + '/safe-route');
  await expect(page.locator('#sr-point-b')).toHaveValue('Library');
  await page.goto(origin + '/account');
  await page.getByRole('button', { name: 'Remove Library' }).click();
  await expect(page.getByText('Place removed.')).toBeVisible();
  await page.reload();
  await expect(page.getByText('Library', { exact: true })).toHaveCount(0);
});

test('voice preview plays a sample and releases speech without starting GPS', async ({ page }) => {
  await prepare(page);
  await page.addInitScript(() => {
    window.speechSynthesis.speak = cue => { window.sampleCue = cue; };
  });
  await page.goto(origin + '/safe-route');
  const preview = page.getByRole('button', { name: 'Preview voice guidance' });
  await preview.click();
  await expect(page.getByText('Playing sample…')).toBeVisible();
  expect(await page.evaluate(() => window.sampleCue.text)).toBe('Sample directions. In 50 metres, turn left');
  expect(await page.evaluate(() => window.fix)).toBeUndefined();
  await page.evaluate(() => window.sampleCue.onend());
  await expect(page.getByText(/Sample finished/)).toBeVisible();
  await preview.click();
  await page.getByRole('button', { name: 'Stop sample' }).click();
  await page.evaluate(() => window.sampleCue.onerror());
  await expect(preview).toBeVisible();
  await expect(page.getByText(/Could not play voice/)).toHaveCount(0);
});

async function prepare(page, road = true) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'geolocation', { value: {
      watchPosition(fn) {
        window.fix = (latitude, longitude, accuracy = 10) => fn({
          coords: { latitude, longitude, accuracy }, timestamp: Date.now(),
        });
        window.fix(30.32, 78.04);
        return 1;
      },
      clearWatch() { window.fix = null; },
    } });
  });
  await page.route('**/*', async handler => {
    const url = new URL(handler.request().url());
    const path = url.pathname;
    if (url.origin === origin && !path.startsWith('/neon-')) return handler.continue();
    if (path.includes('tile') || url.hostname.includes('openstreetmap')) return handler.abort();
    const mocks = {
      '/api/safe-route': { route: { provider: road ? 'osrm_open_source' : 'local_geodesic_estimate',
        safest_route: road ? route : { ...route, steps: [] }, alternative_routes: [] } },
      '/api/nearby-insights': { recent: [1], recent_500m: [1], total: 1, within_500m: 1, hours: Array(24).fill(0), days: Array(7).fill(0), stations: [] },
      '/api/journeys/start': { viewer: 'v'.repeat(43), owner: 'o'.repeat(43), due: Date.now() / 1000 + 300 },
      '/api/journeys/view': { status: 'missed', due: Date.now() / 1000 - 70 },
      '/api/journeys/check': { due: Date.now() / 1000 + 300 },
    };
    await handler.fulfill({ json: mocks[path] || {}, headers: {
      'access-control-allow-origin': origin, 'access-control-allow-credentials': 'true',
    } });
  });
}

test('mobile navigation, weak GPS, private viewer link, check-in and stop', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await prepare(page);
  await page.goto(origin + '/safe-route?bLat=30.30&bLon=78.04');
  await expect(page.getByText('Unrated', { exact: true })).toBeVisible();
  await page.getByLabel('Question about destination').fill('Any reports?');
  await page.getByRole('button', { name: 'Look up locally' }).click();
  await expect(page.getByRole('status').filter({ hasText: '1 verified submission' })).toBeVisible();
  await page.getByRole('button', { name: 'Start navigation' }).click();
  await expect(page.getByRole('heading', { name: 'Journey Guardian' })).toBeVisible();
  await expect(page.getByText(/km · Turn left/)).toBeVisible();
  const feed = page.getByRole('region', { name: 'Nearby reports' });
  await expect(feed).toContainText('1 within 500 m');
  const map = page.locator('.leaflet-container');
  await expect(map).toBeInViewport({ ratio: 0.99 });
  const bounds = await map.boundingBox();
  expect(bounds.y + bounds.height).toBeLessThanOrEqual((await feed.boundingBox()).y);
  const x = bounds.x + bounds.width / 3;
  const y = bounds.y + bounds.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 60, y + 60, { steps: 6 });
  await page.mouse.up();
  const recenter = page.getByRole('button', { name: 'Recenter' });
  await recenter.click();
  await expect(recenter).toHaveCount(0);
  await page.evaluate(() => window.fix(30.32, 78.04, 100));
  await expect(page.getByText(/Guidance paused/)).toBeVisible();
  await expect(feed).toContainText('Waiting for accurate GPS');
  await page.evaluate(() => window.fix(30.32, 78.04));
  let starts = 0;
  page.on('request', req => {
    if (req.method() === 'POST' && req.url().endsWith('/api/journeys/start')) starts++;
  });
  await page.getByRole('button', { name: 'Share live location' }).click();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  expect(starts).toBe(0);
  const draft = page.getByRole('link', { name: 'Draft SMS' });
  await expect(draft).toHaveCount(0);
  await page.getByRole('button', { name: 'Share live location' }).click();
  await page.getByRole('button', { name: 'Start sharing' }).click();
  const url = await page.getByLabel('Private viewer link').inputValue();
  expect(starts).toBe(1);
  expect(url).toContain('/journey#' + 'v'.repeat(43));
  expect(url).not.toContain('o'.repeat(43));
  const sms = new URL(await draft.getAttribute('href'));
  expect(sms.protocol).toBe('sms:');
  expect(sms.pathname).toBe('');
  expect(sms.searchParams.get('body').endsWith(url)).toBe(true);
  expect(sms.searchParams.get('body')).not.toContain('o'.repeat(43));
  await page.getByRole('button', { name: 'Check in now' }).click();
  await expect(page.getByText(/Checked in/)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('button', { name: 'End journey' }).click();
  await expect(page.getByText('Journey ended')).toBeVisible();
  await expect(draft).toHaveCount(0);
  expect(await page.evaluate(() => window.fix)).toBeNull();
  expect(errors).toEqual([]);
  await page.goto(url);
  await expect(page.getByText(/Missed check-in. Contact/)).toBeVisible();
});

test('trusted contacts stay local and only populate a draft after confirmation', async ({ page }) => {
  await prepare(page);
  const requests = [];
  page.on('request', r => requests.push(r.url() + (r.postData() || '')));
  const click = name => page.getByRole('button', { name, exact: true }).click();
  await page.goto(origin + '/contacts');
  await click('Add trusted contact');
  await page.getByLabel('Contact name').fill('Demo contact');
  await page.getByLabel('Phone number').fill('+1 (202) 555-0143');
  await click('Save contact');
  await expect(page.getByRole('link', { name: 'Call Demo contact' })).toHaveAttribute('href', 'tel:+12025550143');
  await page.reload();
  await click('Edit');
  await page.getByLabel('Contact name').fill('Test recipient');
  await click('Save contact');
  await page.goto(origin + '/safe-route?bLat=30.30&bLon=78.04');
  await click('Start navigation');
  await click('Share live location');
  const draft = page.getByRole('link', { name: 'Draft SMS' });
  await expect(draft).toHaveCount(0);
  expect(requests.some(r => r.includes('/api/journeys/start'))).toBe(false);
  await click('Start sharing');
  const picker = page.getByLabel('SMS recipient');
  await expect(picker).toHaveValue('');
  await picker.selectOption('+12025550143');
  const sms = new URL(await draft.getAttribute('href'));
  expect(sms.pathname).toBe('+12025550143');
  expect(sms.searchParams.get('body')).toContain('/journey#' + 'v'.repeat(43));
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('v'.repeat(43));
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await click('Stop sharing');
  await expect(draft).toHaveCount(0);
  await page.getByText('Manage contacts', { exact: true }).click();
  await click('Remove');
  await click('Confirm removal');
  await expect(page.getByText('Test recipient')).toHaveCount(0);
  expect(requests.join(' ')).not.toMatch(/2025550143|Test.recipient|Demo.contact/);
});

test('reroutes on sustained deviation and ends sharing on arrival', async ({ page }) => {
  await prepare(page);
  await page.clock.install();
  await page.goto(origin + '/safe-route?bLat=30.30&bLon=78.04');
  await page.getByRole('button', { name: 'Start navigation' }).click();
  await page.getByRole('button', { name: 'Share live location' }).click();
  await page.getByRole('button', { name: 'Start sharing' }).click();
  await expect(page.getByLabel('Private viewer link')).toBeVisible();
  const rerouted = page.waitForRequest(req => req.url().endsWith('/api/safe-route') && req.method() === 'POST');
  for (let i = 0; i < 3; i++) {
    await page.clock.fastForward(2200);
    await page.evaluate(() => window.fix(30.32, 78.06));
  }
  expect((await rerouted).postDataJSON()).toMatchObject({ origin_lon: 78.06, dest_lon: 78.04 });
  await expect(page.getByText(/left the planned route/)).toBeVisible();
  await page.getByRole('button', { name: "I'm okay" }).click();
  await expect(page.getByText(/Checked in/)).toBeVisible();
  const end = page.waitForRequest(req => req.url().endsWith('/api/journeys/arrived') && req.method() === 'POST');
  await page.evaluate(() => window.fix(30.30, 78.04));
  await page.clock.fastForward(3400);
  await page.evaluate(() => window.fix(30.30, 78.04));
  await end;
  await expect(page.getByText('Arrived near destination')).toBeVisible();
});

test('geometric fallback offers no driving guidance or safety rank', async ({ page }) => {
  await prepare(page, false);
  await page.goto(origin + '/safe-route?bLat=30.30&bLon=78.04');
  await expect(page.getByText(/Driving directions unavailable/)).toBeVisible();
  await expect(page.getByText('Start navigation')).toHaveCount(0);
  await expect(page.getByText(/Recommended safest|96\/100/)).toHaveCount(0);
});

test('production offline shell retains only the explicitly saved route', async ({ page, context }) => {
  test.skip(!process.env.JOURNEY_E2E_URL, 'Run against a production preview with a service worker.');
  await prepare(page);
  await page.goto(origin + '/safe-route?bLat=30.30&bLon=78.04');
  await page.getByRole('button', { name: 'Save route on device' }).click();
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await page.waitForFunction(() => navigator.serviceWorker.controller != null);
  await page.unrouteAll();
  await context.setOffline(true);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.getByText('Turn left on Park Road', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Remove offline copy' }).click();
  await expect(page.getByText('Offline copy removed.')).toBeVisible();
});
