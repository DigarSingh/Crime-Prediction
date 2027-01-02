import { expect, it, vi } from 'vitest';
import { accountFetch } from '../lib/androidAccountTransport';

const host = 'https://crime-prediction-india.vercel.app';

it('leaves other origins, unrelated endpoints, and browser traffic alone', async () => {
  const native = vi.fn(), browser = vi.fn();
  const send = accountFetch(browser, native);
  for (const url of [host + '.invalid/neon-auth/token', host + '/neon-auth/reset-password',
    host + '/neon-api/watchlist/23', '/api/journeys/start', host + '/neon-api/other']) {
    await send(url);
  }
  expect(native).not.toHaveBeenCalled();
  expect(browser).toHaveBeenCalledTimes(5);
});

it('passes only account headers and JSON and keeps response cookies native', async () => {
  const native = vi.fn().mockResolvedValue({ status: 200, data: { user: { id: '1' } },
    headers: { 'Set-Cookie': 'private' } });
  const send = accountFetch(vi.fn(), native);
  const response = await send(host + '/neon-auth/sign-in/email', {
    method: 'POST', headers: { Cookie: 'private', Extra: 'unused' },
    body: JSON.stringify({ email: 'test@example.invalid' }),
  });
  expect(native.mock.calls[0][0]).toMatchObject({ method: 'POST', disableRedirects: true,
    data: { email: 'test@example.invalid' } });
  expect(Object.keys(native.mock.calls[0][0].headers)).toEqual(['Accept', 'Content-Type']);
  expect(response.headers.get('Set-Cookie')).toBeNull();
  expect(await response.json()).toEqual({ user: { id: '1' } });
});

it('preserves authorization and backend errors and refuses redirected account calls', async () => {
  const native = vi.fn().mockResolvedValueOnce({ status: 401, data: { success: false } })
    .mockResolvedValueOnce({ status: 302 });
  const send = accountFetch(vi.fn(), native);
  const response = await send(host + '/neon-api/watchlist/1', {
    method: 'DELETE', headers: { Authorization: 'Bearer test' },
  });
  expect(response.status).toBe(401);
  expect(native.mock.calls[0][0].headers.Authorization).toBe('Bearer test');
  await expect(send(host + '/neon-auth/get-session')).rejects.toThrow(/redirect/);
});
