import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import AdminWorkspace from './AdminWorkspace';

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), signOut: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: mocks.rpc } }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ signOut: mocks.signOut }) }));

const overview = { finance: [], periods: [], response: [], performance: [], unassigned: 0 };

afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('regional admin dashboards', () => {
  it('does not expose company access controls in a regional workspace', async () => {
    mocks.rpc.mockResolvedValue({ data: overview, error: null });
    render(<MemoryRouter><AdminWorkspace role="Ireland" /></MemoryRouter>);
    expect(await screen.findByText('Finance by currency')).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Ireland Admin' })).toBeVisible();
    expect(screen.queryByText('Regional access')).not.toBeInTheDocument();
    expect(screen.queryByText('Needs assignment')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('View region')).not.toBeInTheDocument();
  });

  it('lets Company Admin filter oversight and open the assignment queue', async () => {
    mocks.rpc.mockImplementation((_name, args) => Promise.resolve({
      data: args.p_view === 'overview' ? overview : [], error: null,
    }));
    render(<MemoryRouter><AdminWorkspace role="Company" /></MemoryRouter>);
    fireEvent.change(screen.getByLabelText('View region'), { target: { value: 'UK' } });
    await screen.findByText('Finance by currency');
    expect(mocks.rpc).toHaveBeenCalledWith('staff_regional_workspace', { p_view: 'overview', p_region: 'UK', p_offset: 0 });
    fireEvent.change(screen.getByLabelText('View region'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Needs assignment' }));
    expect(await screen.findByRole('heading', { name: 'Needs assignment' })).toBeVisible();
    expect(mocks.rpc).toHaveBeenCalledWith('staff_regional_workspace', { p_view: 'unassigned', p_region: null, p_offset: 0 });
  });
});
