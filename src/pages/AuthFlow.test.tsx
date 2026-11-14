import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import Auth from './Auth';
import ResetPassword from './ResetPassword';
import AuthCallback from './AuthCallback';
import { authNext, safeAuthNext } from '@/utils/authNavigation';
import { RedirectIfAuthenticated } from '@/components/RouteGuard';

const mocks = vi.hoisted(() => ({ session: null as any, signIn: vi.fn(), signUp: vi.fn(), reset: vi.fn(), getSession: vi.fn(), update: vi.fn(), signOut: vi.fn() }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ session: mocks.session, user: mocks.session?.user, loading: false }) }));
vi.mock('@/contexts/RoleContext', () => ({ useRole: () => ({ hasPermission: () => false }) }));
vi.mock('@/utils/csrf', () => ({ generateCSRFToken: () => 'test-token', validateCSRFToken: () => true }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { auth: {
  signInWithPassword: mocks.signIn, signUp: mocks.signUp, resetPasswordForEmail: mocks.reset,
  getSession: mocks.getSession, updateUser: mocks.update, signOut: mocks.signOut,
} } }));
beforeEach(() => {
  vi.clearAllMocks(); mocks.session = null;
  mocks.signIn.mockResolvedValue({ data: { session: { user: { id: 'qa' } } }, error: null });
  mocks.signUp.mockResolvedValue({ data: { session: null, user: { id: 'qa' } }, error: null });
  mocks.reset.mockResolvedValue({ error: null }); mocks.update.mockResolvedValue({ error: null }); mocks.signOut.mockResolvedValue({ error: null });
  mocks.getSession.mockResolvedValue({ data: { session: null }, error: null });
});
function mount(page = '/auth', guarded = false) {
  return render(<MemoryRouter initialEntries={[page]}><Routes>
    <Route path="/auth" element={guarded ? <RedirectIfAuthenticated><Auth /></RedirectIfAuthenticated> : <Auth />} />
    <Route path="/auth/callback" element={<AuthCallback />} />
    <Route path="/reset-password" element={<ResetPassword />} />
    <Route path="/book" element={<p>Returned to booking</p>} />
    <Route path="/dashboard" element={<p>Dashboard destination</p>} />
  </Routes></MemoryRouter>);
}
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label, { exact: true }), { target: { value } });

describe('customer authentication flow', () => {
  it.each(['?signup=true', '?mode=signup&next=/book', '?mode=register'])('opens registration from %s', query => {
    mount('/auth' + query); expect(screen.getByLabelText('Full Name')).toBeVisible();
    expect(screen.getByRole('tab', { name: 'Register' })).toHaveAttribute('aria-selected', 'true');
  });
  it('switches both the form and tab using the bottom links', () => {
    mount(); fireEvent.click(screen.getByRole('button', { name: 'Sign up' }));
    expect(screen.getByLabelText('Full Name')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(screen.queryByLabelText('Full Name')).not.toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Login' })).toHaveAttribute('aria-selected', 'true');
  });
  it('signs in and returns to the booking destination', async () => {
    mount('/auth?next=/book'); type('Email Address', 'customer@example.com'); type('Password', 'Example!234');
    fireEvent.click(screen.getByRole('button', { name: 'Sign In' }));
    expect(await screen.findByText('Returned to booking')).toBeVisible();
    expect(mocks.signIn).toHaveBeenCalledWith({ email: 'customer@example.com', password: 'Example!234' });
  });
  it('preserves the destination for a customer who is already signed in', async () => {
    mocks.session = { user: { id: 'qa' } }; mount('/auth?next=/book', true);
    expect(await screen.findByText('Returned to booking')).toBeVisible();
  });
  it('preserves the booking destination through sign-up confirmation and returns the form to login', async () => {
    mount('/auth?mode=signup&next=/book'); type('Full Name', 'Test Customer'); type('Email Address', 'customer@example.com'); type('Password', 'Example!234');
    fireEvent.click(screen.getByRole('button', { name: 'Create Account' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Check your email');
    expect(mocks.signUp).toHaveBeenCalledWith(expect.objectContaining({ options: expect.objectContaining({ emailRedirectTo: expect.stringContaining('/auth/callback?next=%2Fbook') }) }));
    expect(screen.getByRole('tab', { name: 'Login' })).toHaveAttribute('aria-selected', 'true');
  });
  it('requests a reset link pointing to the working reset page', async () => {
    mount(); type('Email Address', 'customer@example.com'); fireEvent.click(screen.getByRole('button', { name: 'Forgot Password?' }));
    await waitFor(() => expect(mocks.reset).toHaveBeenCalledWith('customer@example.com', { redirectTo: window.location.origin + '/reset-password' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('if an account exists');
  });
  it('explains invalid credentials without a generic red notification', async () => {
    mocks.signIn.mockResolvedValue({ error: { message: 'Invalid login credentials' } });
    mount(); type('Email Address', 'customer@example.com'); type('Password', 'Example!234'); fireEvent.click(screen.getByRole('button', { name: 'Sign In' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('email or password is incorrect');
  });
  it('shows how to request a fresh link when no recovery session exists', async () => {
    mount('/reset-password'); expect(await screen.findByRole('alert')).toHaveTextContent('missing, expired or already used');
    expect(screen.queryByLabelText('New password')).not.toBeInTheDocument(); expect(mocks.update).not.toHaveBeenCalled();
  });
  it('requires matching strong passwords, saves through Auth and ends the recovery session', async () => {
    mocks.getSession.mockResolvedValue({ data: { session: { user: { id: 'qa' } } }, error: null });
    mount('/reset-password'); await screen.findByLabelText('New password');
    type('New password', 'Example!234'); type('Confirm password', 'Different!234'); fireEvent.click(screen.getByRole('button', { name: 'Save new password' }));
    expect(screen.getByRole('alert')).toHaveTextContent('both passwords must match'); expect(mocks.update).not.toHaveBeenCalled();
    type('Confirm password', 'Example!234'); fireEvent.click(screen.getByRole('button', { name: 'Save new password' }));
    expect(await screen.findByText('Password updated')).toBeVisible(); expect(mocks.update).toHaveBeenCalledWith({ password: 'Example!234' });
    expect(mocks.signOut).toHaveBeenCalledWith({ scope: 'local' });
  });
  it('waits for SDK initialization before handling an email confirmation callback', async () => {
    let finish: (value: any) => void;
    mocks.getSession.mockReturnValue(new Promise(resolve => { finish = resolve; }));
    mount('/auth/callback?code=test-code&next=/book');
    expect(screen.getByText('Confirming your account')).toBeVisible();
    finish!({ data: { session: { user: { id: 'qa' } } }, error: null });
    expect(await screen.findByText('Returned to booking')).toBeVisible();
  });
  it.each(['https://example.org', '//example.org', '/\\example.org', '/auth?next=/auth', '/%61uth', '/AUTH', '/reset-password'])('rejects unsafe or looping destinations: %s', next => {
    expect(safeAuthNext(next)).toBe('/dashboard');
  });
  it('preserves local destinations including query parameters', () => {
    expect(authNext('?next=%2Fbook%3Fsource%3Dquote')).toBe('/book?source=quote');
  });
});
