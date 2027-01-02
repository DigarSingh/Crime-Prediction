import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { LanguageProvider } from '../context/LanguageContext';
import AccountPlaces, { SavedDestinations } from '../components/AccountPlaces';
import * as neon from '../lib/neon';

vi.mock('../lib/neon', () => ({
  isNeonAuthEnabled: true,
  isNeonFunctionEnabled: true,
  getNeonAuthClient: vi.fn(),
  fetchWatchlist: vi.fn(),
  addWatchlistItem: vi.fn(),
  deleteWatchlistItem: vi.fn(),
}));

const user = { id: 'test', email: 'test@example.invalid' };
const item = { id: 7, label: 'Library', latitude: 30, longitude: 78 };
const auth = {
  getSession: vi.fn(),
  signIn: { email: vi.fn().mockResolvedValue({ data: { user } }) },
  signOut: vi.fn().mockResolvedValue({}),
  token: vi.fn().mockResolvedValue({ data: { token: 'test-token' } }),
};

afterEach(() => { cleanup(); localStorage.clear(); vi.clearAllMocks(); });

it('shows account places after login, deletes by owner token and clears on logout', async () => {
  auth.getSession.mockResolvedValueOnce({ data: null }).mockResolvedValue({ data: { user } });
  neon.getNeonAuthClient.mockReturnValue(auth);
  neon.fetchWatchlist.mockResolvedValue({ success: true, items: [item, { ...item, id: 8, label: 'Museum' }] });
  neon.deleteWatchlistItem.mockResolvedValue({ success: true });
  render(<MemoryRouter><LanguageProvider><AccountPlaces /></LanguageProvider></MemoryRouter>);
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: user.email } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'fake-test' } });
  fireEvent.submit(screen.getByLabelText('Email').form);
  fireEvent.click(await screen.findByRole('button', { name: 'Remove Library' }));
  await waitFor(() => expect(neon.deleteWatchlistItem).toHaveBeenCalledWith(7, 'test-token'));
  expect(screen.getByText('Museum')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
  await waitFor(() => expect(screen.queryByText('Museum')).toBeNull());
});

it('requires an explicit opt-in to send a saved destination to the account', async () => {
  auth.getSession.mockResolvedValue({ data: { user } });
  neon.getNeonAuthClient.mockReturnValue(auth);
  neon.fetchWatchlist.mockResolvedValue({ success: true, items: [] });
  neon.addWatchlistItem.mockResolvedValue({ success: true, item });
  render(<MemoryRouter><SavedDestinations point={{ label: 'Library', lat: 30, lng: 78 }} /></MemoryRouter>);
  fireEvent.click(screen.getByText('Saved places'));
  const optIn = await screen.findByRole('checkbox');
  fireEvent.click(screen.getByText('Save destination'));
  expect(neon.addWatchlistItem).not.toHaveBeenCalled();
  fireEvent.click(optIn);
  fireEvent.click(screen.getByText('Save destination'));
  await screen.findByText('Saved to your account.');
  expect(neon.addWatchlistItem).toHaveBeenCalledWith({ label: 'Library', latitude: 30, longitude: 78 }, 'test-token');
});
