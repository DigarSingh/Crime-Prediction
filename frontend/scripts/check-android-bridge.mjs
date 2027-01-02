// Run after npm run android:sync. The production Android assets and the real Neon
// client run here. Native plugin responses are simulated and all network is blocked.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { fileURLToPath } from 'node:url';
import { resolve, sep } from 'node:path';

const assets = fileURLToPath(new URL('../dist-android/', import.meta.url));
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 360, height: 804 }, serviceWorkers: 'block' });
  page.setDefaultTimeout(6000);
  const leaks = [];
  await page.route('**/*', handler => {
    const url = new URL(handler.request().url());
    if (url.origin !== 'https://localhost') {
      if (url.pathname.startsWith('/neon-auth/') || url.pathname.includes('/watchlist')) leaks.push(url.pathname);
      return handler.abort();
    }
    const file = url.pathname.startsWith('/assets/') ? url.pathname.slice(1) : 'index.html';
    const path = resolve(assets, file);
    assert(path.startsWith(resolve(assets) + sep));
    return handler.fulfill({ path });
  });
  await page.addInitScript(() => {
    window.androidBridge = {};
    let signedIn = false;
    const user = { id: 'test-user', name: 'Test', email: 'test@example.invalid' };
    const session = { id: 'test-session', userId: user.id, expiresAt: new Date(Date.now() + 600000).toISOString() };
    const places = [];
    window.calls = [];
    window.Capacitor = {
      PluginHeaders: Object.entries({ CapacitorHttp: ['request'], TextToSpeech: ['speak', 'stop'] })
        .map(([name, methods]) => ({ name, methods: methods.map(name => ({ name, rtype: 'promise' })) })),
      async nativePromise(plugin, method, options) {
        if (plugin === 'TextToSpeech') {
          if (method === 'speak') window.preview = options;
          return;
        }
        const url = new URL(options.url);
        if (url.origin !== 'https://crime-prediction-india.vercel.app') throw Error('Unexpected host');
        const path = url.pathname;
        window.calls.push(options.method + ' ' + path);
        const ok = data => ({ status: 200, data });
        if (path === '/neon-auth/get-session') return ok(signedIn ? { user, session } : null);
        if (path === '/neon-auth/sign-in/email' && options.data.email === user.email) {
          signedIn = true;
          return ok({ user, token: 'session-fixture' });
        }
        if (path === '/neon-auth/sign-out') { signedIn = false; return ok({ success: true }); }
        if (signedIn && path === '/neon-auth/token') return ok({ token: 'test-token' });
        if (!signedIn || options.headers.Authorization !== 'Bearer test-token') throw Error('Missing test session');
        if (path === '/neon-api/watchlist' && options.method === 'GET') return ok({ success: true, items: places });
        if (path === '/neon-api/watchlist' && options.method === 'POST') {
          places.push({ ...options.data, id: 1 });
          return ok({ success: true, item: places[0] });
        }
        if (path === '/neon-api/watchlist/1' && options.method === 'DELETE') {
          places.pop();
          return ok({ success: true });
        }
        throw Error('Unexpected test endpoint');
      },
    };
  });
  try {
    await page.goto('https://localhost/account');
    await page.getByLabel('Email', { exact: true }).fill('test@example.invalid');
    await page.getByLabel('Password', { exact: true }).fill('test-only');
    await page.locator('form button[type=submit]').click();
    await page.getByRole('button', { name: 'Sign out' }).waitFor();
    await page.getByRole('link', { name: 'Open Safe Route' }).click();
    await page.getByRole('button', { name: 'Preview voice guidance' }).click();
    await page.getByText(/Sample finished/).waitFor();
    const sample = await page.evaluate(() => window.preview);
    assert.equal(sample.lang, 'en-IN');
    assert.match(sample.text, /50 metres, turn left/);
    await page.locator('summary').filter({ hasText: 'Saved places' }).click();
    await page.getByLabel('Destination name').fill('Library');
    await page.getByLabel('Save name and coordinates to my account').check();
    await page.getByRole('button', { name: 'Save destination' }).click();
    await page.getByText('Saved to your account.').waitFor();
    await page.getByRole('link', { name: 'Manage places' }).click();
    await page.getByRole('button', { name: 'Remove Library' }).click();
    await page.getByText('Place removed.').waitFor();
    await page.getByRole('button', { name: 'Sign out' }).click();
    await page.getByLabel('Email', { exact: true }).waitFor();
    assert.deepEqual(leaks, []);
    console.log('Android web assets passed mocked sign-in, voice, cloud save, list, delete and sign-out.');
  } catch (error) {
    console.error('Native paths', await page.evaluate(() => window.calls), 'Unexpected browser paths', leaks);
    throw error;
  }
} finally {
  await browser.close();
}
