import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import SuperAdminDashboard from './SuperAdminDashboard';

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), access: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: mocks.rpc } }));
vi.mock('@/hooks/useSuperAdmin', () => ({ useSuperAdmin: mocks.access }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'owner' } }) }));
vi.mock('@/components/admin/CompanyActivity', () => ({ default: () => <h2>Company Activity &amp; Access</h2> }));

const attention = {
  readOnly: false,
  canManage: true,
  collectionCount: 1,
  paymentCount: 1,
  collections: [{ stop_id: 'stop-1', tracking_number: 'ZS-COLLECT', reported_at: '2026-12-20T10:00:00Z' }],
  payments: [{ id: 'payment-1', tracking_number: 'ZS-PAYMENT', amount: 50, currency: 'GBP', created_at: '2026-12-20T10:00:00Z' }],
};

function renderPage() {
  return render(<MemoryRouter initialEntries={['/super-admin']}><SuperAdminDashboard /></MemoryRouter>);
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.access.mockReturnValue({ allowed: true, loading: false });
  mocks.rpc.mockImplementation(async (name, args) => ({
    data: name === 'system_admin_attention' ? attention : name === 'set_staff_read_only' ? args.p_enabled : null,
    error: null,
  }));
});

describe('System Admin dashboard', () => {
  it('shows the two alert queues before staff controls and company history', async () => {
    renderPage();
    const alerts = screen.getByRole('region', { name: 'Needs Attention' });
    expect(await within(alerts).findByText('ZS-COLLECT')).toBeInTheDocument();
    expect(within(alerts).getByText('ZS-PAYMENT')).toBeInTheDocument();
    expect(screen.getAllByRole('heading')[1]).toHaveTextContent('Needs Attention');
    expect(screen.getByRole('heading', { name: 'Company Activity & Access' })).toBeInTheDocument();
  });

  it('requires confirmation before saving and reflects the returned state', async () => {
    renderPage();
    const toggle = await screen.findByRole('switch', { name: 'Staff read-only mode' });
    fireEvent.click(toggle);
    expect(mocks.rpc).not.toHaveBeenCalledWith('set_staff_read_only', expect.anything());
    fireEvent.click(screen.getByRole('button', { name: 'Turn on read-only mode' }));
    await waitFor(() => expect(toggle).toHaveAttribute('aria-checked', 'true'));
    expect(mocks.rpc).toHaveBeenCalledWith('set_staff_read_only', { p_enabled: true });
  });

  it('denies ordinary admin access before loading dashboard data', () => {
    mocks.access.mockReturnValue({ allowed: false, loading: false });
    renderPage();
    expect(screen.getByRole('heading', { name: 'Super admin access required' })).toBeInTheDocument();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});
