import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { EditBookingDialog } from './EditBookingDialog';
import CollectionWindowDialog from './CollectionWindowDialog';

const mocks = vi.hoisted(() => ({ business:{catalogue:[] as any[],payments:{methods:[],otherProviders:[]}}, shipment: {} as any, slot: null as any, rpc: vi.fn(), toast: vi.fn() }));
vi.mock('@/hooks/useBusinessConfiguration',()=>({useBusinessConfiguration:()=>({config:mocks.business})}));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: mocks.toast }) }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {
  rpc: mocks.rpc,
  from: () => { const query = { select: () => query, eq: () => query, is:()=>query,gte:()=>query,order:async()=>({data:[],error:null}),
    single: async () => ({ data: mocks.shipment, error: null }),
    maybeSingle: async () => ({ data: mocks.slot, error: null }) }; return query; },
} }));

beforeEach(() => {
  vi.clearAllMocks(); mocks.rpc.mockResolvedValue({ data: mocks.slot, error: null });
  mocks.business.catalogue=[];
  mocks.shipment = { id: 'shipment', status: 'Pending', metadata: { sender: { phone: '123', address: 'London' },
    recipient: { name: 'Receiver', phone: '456', address: 'Harare' }, confirmation: { confirmedAt: '2026-10-01' } } };
  mocks.slot = { shipment_id: 'shipment', requested_start: '09:00', requested_end: '11:00', requested_at: '2026-10-02T08:00:00Z',
    requested_flexible: false, dispatch_start: '13:00', dispatch_end: '15:00', dispatch_set_at: '2026-10-03T09:00:00Z' };
});

describe('customer booking corrections', () => {
  it('adds plastic purchases without replacing metal and saves updated addresses', async()=>{
    mocks.shipment.metadata.bookingDraft={purchaseDrums:{type:'metal',quantity:1}};
    render(<EditBookingDialog shipmentId="shipment" open onOpenChange={vi.fn()}/>);
    const plastic=await screen.findByLabelText('plastic drums to buy');
    fireEvent.click(screen.getByRole('button',{name:'Add one plastic drums to buy'}));
    expect(screen.getByLabelText('metal drums to buy')).toHaveValue(1);expect(plastic).toHaveValue(1);
    fireEvent.change(screen.getByLabelText('Delivery address'),{target:{value:'New road'}});
    fireEvent.change(screen.getByLabelText('Collection address'),{target:{value:'New collection'}});
    fireEvent.click(screen.getByRole('button',{name:'Save changes'}));
    await waitFor(()=>expect(mocks.rpc).toHaveBeenCalledWith('update_customer_shipment',expect.objectContaining({p:expect.objectContaining({purchaseDrums:{metal:1,plastic:1},origin:expect.stringContaining('New collection'),destination:expect.stringContaining('New road')})})));
  });
  it('permits additions to issued items while preventing removal below the billed quantity',async()=>{
    mocks.business.catalogue=[{id:'plastic_drum',label:'Drum shipping',priceUK:280,priceIE:360}];
    mocks.shipment.metadata.invoice={invoiceNumber:'INV-1',items:[{description:'Drum shipping',quantity:2}]};
    render(<EditBookingDialog shipmentId="shipment" open onOpenChange={vi.fn()}/>);
    await screen.findByLabelText('Drum shipping quantity');
    expect(screen.getByRole('button',{name:'Remove one Drum shipping quantity'})).toBeDisabled();
    fireEvent.click(screen.getByRole('button',{name:'Add one Drum shipping quantity'}));fireEvent.click(screen.getByRole('button',{name:'Save changes'}));
    await waitFor(()=>expect(mocks.rpc).toHaveBeenCalledWith('update_customer_shipment',expect.objectContaining({p:expect.objectContaining({items:{plastic_drum:3}})})));
  });
  it('allows collected receiver correction while hiding operational fields', async () => {
    mocks.shipment.collection_status='Collected';
    render(<EditBookingDialog shipmentId="shipment" open onOpenChange={vi.fn()} />);
    const field = await screen.findByLabelText("Receiver's name");
    expect(screen.queryByLabelText('Collection address')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Delivery address')).not.toBeInTheDocument();
    fireEvent.change(field, { target: { value: 'Corrected Receiver' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith('update_customer_receiver', {
      p_shipment_id: 'shipment', p: { name: 'Corrected Receiver', phone: '456' },
    }));
  });
  it('preserves the collection assignment on an unconfirmed website edit', async () => {
    delete mocks.shipment.metadata.confirmation;
    mocks.shipment.metadata.collection = { scheduleId: 'schedule', route: 'London', date: 'October 6th, 2026' };
    render(<EditBookingDialog shipmentId="shipment" open onOpenChange={vi.fn()} />);
    await screen.findByLabelText('Collection address');
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith('update_customer_shipment', expect.objectContaining({
      p: expect.objectContaining({ scheduleId: 'schedule', route: 'London', collectionDate: 'October 6th, 2026' }),
    })));
  });
  it('omits placeholder collection values instead of overwriting them on edit', async () => {
    delete mocks.shipment.metadata.confirmation;
    mocks.shipment.metadata.collection = { route: 'To be assigned', date: 'To be confirmed' };
    render(<EditBookingDialog shipmentId="shipment" open onOpenChange={vi.fn()} />);
    await screen.findByLabelText('Collection address');
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith('update_customer_shipment', expect.any(Object)));
    const payload = mocks.rpc.mock.calls[0][1].p;
    expect(payload.route).toBeUndefined();
    expect(payload.collectionDate).toBeUndefined();
    expect(payload.scheduleId).toBeUndefined();
  });
  it('shows the cutoff instead of editable fields after delivery starts', async () => {
    mocks.shipment.status = 'Out for Delivery';
    render(<EditBookingDialog shipmentId="shipment" open onOpenChange={vi.fn()} />);
    await screen.findByText(/Delivery has started or this booking is closed/);
    expect(screen.queryByRole('button', { name: 'Save changes' })).not.toBeInTheDocument();
  });
});

describe('collection details',()=>{
 it('shows the assigned window without customer time controls',async()=>{
  render(<CollectionWindowDialog shipmentId="shipment" onClose={vi.fn()}/>);
  await screen.findByText('Planned window: 13:00–15:00');
  expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
  expect(screen.queryByRole('button',{name:/Accept|Save availability/})).not.toBeInTheDocument();
  expect(mocks.rpc).not.toHaveBeenCalled();
 });
});
