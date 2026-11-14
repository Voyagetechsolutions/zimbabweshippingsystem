import React from 'react';
import { act, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ from: vi.fn(), sign: vi.fn(), subscribe: vi.fn(), channel: vi.fn(), removeChannel: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { from: mocks.from, storage: { from: () => ({ createSignedUrl: mocks.sign }) }, channel: mocks.channel, removeChannel: mocks.removeChannel } }));
import CollectionSyncPanel from './CollectionSyncPanel';
let metadata: any;
let photographs: any[];
let receipt: any;
beforeEach(() => {
  vi.clearAllMocks(); receipt=null;
  photographs = [{id:'photo',storage_path:'private/photo.jpg',proof_type:'pickup_departure',captured_at:'2026-10-09T10:00:00Z'}];
  metadata = { invoice: { currency:'GBP',items:[{description:'Chair',quantity:1,unitPrice:650}],payments:[{id:'receipt-1',amount:500,currency:'GBP',method:'Cash',recordedBy:'driver-1',status:'confirmed',reconciliationStatus:'pending',recordedAt:'2026-10-09T10:00:00Z'}] }, driverCollection: { driverId:'driver-1',recordedAt:'2026-10-09T10:00:00Z',currency:'GBP',total:650,items:[{itemId:'chair',description:'Chair',quantity:1,unitPrice:650}],bookingInvoice:{items:[{itemId:'chair',description:'Chair',quantity:1,unitPrice:0}]} } };
  mocks.from.mockImplementation(table => {
    const response = table === 'shipments' ? { data:{ metadata },error:null } : table === 'profiles' ? { data:{full_name:'Test Driver'},error:null } : table === 'collection_completion_receipts' ? {data:receipt,error:null} : {data:photographs,error:null};
    const builder: any = { select: () => builder, eq: () => builder, is: () => builder, order: () => table === 'collection_completion_receipts' ? builder : Promise.resolve(response), limit: () => builder, single: () => Promise.resolve(response), maybeSingle: () => Promise.resolve(response) };return builder;
  });
  mocks.sign.mockResolvedValue({data:{signedUrl:'https://example.test/signed-photo'},error:null});
  const channel: any = { on: () => channel, subscribe: (fn: any) => { mocks.subscribe(fn); return channel; } };
  mocks.channel.mockReturnValue(channel);
});
it('shows collected prices, cash receipt, balance, driver and private signed photographs', async () => {
  render(<CollectionSyncPanel shipmentId="shipment-1" />);
  await screen.findByText('Chair × 1');
  expect(screen.getByText('Not specified')).toBeInTheDocument();
  expect(screen.getByText(/Outstanding: GBP 150.00/)).toBeInTheDocument();
  expect(screen.getByText(/Reconciliation: pending/)).toBeInTheDocument();
  expect(screen.getByAltText('Collection pickup departure')).toHaveAttribute('src','https://example.test/signed-photo');
});
it('recovers a missed update on reconnect by reading current database records', async () => {
  render(<CollectionSyncPanel shipmentId="shipment-1" />);
  await screen.findByText(/Outstanding: GBP 150.00/);
  metadata = { ...metadata, invoice:{ ...metadata.invoice, payments:[...metadata.invoice.payments,{id:'receipt-2',amount:100,method:'Cash'}] } };
  act(() => window.dispatchEvent(new Event('online')));
  await waitFor(() => expect(screen.getByText(/Outstanding: GBP 50.00/)).toBeInTheDocument());
});
it('shows signing failures instead of falsely reporting no photographs', async () => {
  mocks.sign.mockResolvedValue({data:null,error:{message:'Permission denied'}});
  render(<CollectionSyncPanel shipmentId="shipment-1" />);
  expect(await screen.findByRole('alert')).toHaveTextContent('Permission denied');
  expect(screen.queryByText('No collection photographs recorded.')).not.toBeInTheDocument();
});

it('shows seal and goods photographs with separate labels and separate private URLs', async () => {
  photographs = [{id:'seal',storage_path:'private/seal.jpg',proof_type:'seal',captured_at:'2026-10-10T10:00:00Z'},{id:'goods',storage_path:'private/goods.jpg',proof_type:'pickup_departure',captured_at:'2026-10-10T10:01:00Z'}];
  mocks.sign.mockImplementation((path: string) => Promise.resolve({data:{signedUrl:`https://example.test/${path}`},error:null}));
  render(<CollectionSyncPanel shipmentId="shipment-1" />);
  expect(await screen.findByAltText('Collection seal')).toHaveAttribute('src','https://example.test/private/seal.jpg');
  expect(screen.getByAltText('Collection pickup departure')).toHaveAttribute('src','https://example.test/private/goods.jpg');
  expect(screen.getByText(/Seal codes/)).toBeInTheDocument();
  expect(screen.getByText(/Goods collected/)).toBeInTheDocument();
});

it('keeps the permanent driver price separate from a later office correction',async()=>{
 receipt={id:'permanent-receipt',driver_id:'driver-1',created_at:'2026-10-19T10:00:00Z',invoice_snapshot:{currency:'GBP',items:[{description:'Chair',quantity:1,unitPrice:600}]},booking_snapshot:{items:[]}};
 metadata.invoice.items[0].unitPrice=700;metadata.driverCollection.items[0].unitPrice=700;metadata.driverCollection.total=700;
 render(<CollectionSyncPanel shipmentId="shipment-1"/>);
 expect(await screen.findByText('Permanent driver receipt: permanent-receipt')).toBeInTheDocument();
 expect(screen.getByText('Saved collection total: GBP 600.00')).toBeInTheDocument();
 expect(screen.getByText(/Outstanding: GBP 200.00/)).toBeInTheDocument();
});
