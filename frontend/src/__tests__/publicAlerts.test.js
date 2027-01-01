import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import PublicAlerts from '../components/PublicAlerts';

const push = vi.hoisted(() => ({ status: vi.fn(), setEnabled: vi.fn(), permission: vi.fn() }));
vi.mock('@capacitor/core', () => ({
  Capacitor: { isPluginAvailable: () => true },
  registerPlugin: () => push,
}));
vi.mock('../lib/journeyDevice', () => ({ enableAlerts: push.permission }));

beforeEach(() => {
  vi.resetAllMocks();
  let state = 'off';
  push.status.mockImplementation(async () => ({ configured: true, allowed: true, state }));
  push.permission.mockResolvedValue(true);
  push.setEnabled.mockImplementation(async ({ enabled }) => {
    state = enabled ? 'on' : 'off';
    return push.status();
  });
});
afterEach(cleanup);

test('opening the app never subscribes and disabling does not prompt again', async () => {
  render(<PublicAlerts />);
  const enable = await screen.findByRole('button', { name: 'Enable' });
  expect(push.permission).not.toHaveBeenCalled();
  expect(push.setEnabled).not.toHaveBeenCalled();
  fireEvent.click(enable);
  const disable = await screen.findByRole('button', { name: 'Disable' });
  fireEvent.click(disable);
  await screen.findByRole('button', { name: 'Enable' });
  expect(push.permission).toHaveBeenCalledTimes(1);
  expect(push.setEnabled.mock.calls).toEqual([[{ enabled: true }], [{ enabled: false }]]);
});

test('denied permission leaves Firebase registration off', async () => {
  push.permission.mockResolvedValue(false);
  render(<PublicAlerts />);
  fireEvent.click(await screen.findByRole('button', { name: 'Enable' }));
  await screen.findByText(/Allow notifications in Android settings/);
  expect(push.setEnabled).not.toHaveBeenCalled();
});

test('a failed request does not claim the device is subscribed', async () => {
  push.setEnabled.mockRejectedValue(new Error('Unavailable'));
  render(<PublicAlerts />);
  fireEvent.click(await screen.findByRole('button', { name: 'Enable' }));
  await screen.findByText(/Change unconfirmed/);
  expect(screen.queryByText(/Subscribed to public/)).toBeNull();
});

test('unconfigured builds hide public alerts', async () => {
  push.status.mockResolvedValue({ configured: false });
  render(<PublicAlerts />);
  await waitFor(() => expect(push.status).toHaveBeenCalled());
  expect(screen.queryByRole('button')).toBeNull();
});
