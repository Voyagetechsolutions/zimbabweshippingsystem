import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import userEvent from '@testing-library/user-event';
import { SimplifiedBookingForm } from './SimplifiedBookingForm';

const mocks = vi.hoisted(() => ({ user: null as any, toast: vi.fn(), rpc: vi.fn(), profile: null as any }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: mocks.user }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: mocks.toast }) }));
vi.mock('./SavedShipmentDetails', () => ({ default: () => null }));
vi.mock('@/utils/postalCodeUtils', () => ({ initializeRouteCache: vi.fn(), getIrelandRouteForCity: () => null, irelandCities: [] }));
vi.mock('@/utils/addressLookup', () => ({
  coverageForPostcode: () => ({ status: 'unknown', route: null, message: '' }),
  autocompletePostcode: async () => [], lookupPostcode: async () => null,
  searchAddresses: async () => [], prettyPostcode: (value: string) => value,
}));
vi.mock('@/hooks/useBusinessConfiguration', () => ({ useBusinessConfiguration: () => ({ config: {
  catalogue: [{ id: 'plastic_drum', priceUK: 280, priceIE: 360 },{id:'seal',priceUK:3,priceIE:6}],
  fees: { doorDeliveryPerAddress: 25, metalDrumPurchase: 40, plasticDrumPurchase: 50 }, company: {},
}, loading: false, error: null }) }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: mocks.rpc, from: () => {
  const query = { select: () => query, eq: () => query, order: () => query, limit: async()=>({data:[],error:null}), maybeSingle: async () => ({ data: mocks.profile, error: null }), then:(resolve:any)=>Promise.resolve({data:[],error:null}).then(resolve) };
  return query;
} } }));

beforeEach(() => {
  mocks.user = null; mocks.profile=null;
  vi.clearAllMocks();
  mocks.rpc.mockResolvedValue({ data: [], error: null });
  Element.prototype.scrollIntoView = vi.fn();
});
const mount = async () => {const r=render(<MemoryRouter><SimplifiedBookingForm /></MemoryRouter>);fireEvent.click(await screen.findByRole('button',{name:'Start booking from United Kingdom'}));return r;};
const enter = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label, { exact: true }), { target: { value } });
async function itemsStep() {
  await mount();
  await screen.findByLabelText('First Name');
  enter('First Name', 'Test'); enter('Last Name', 'Customer'); enter('Email Address', 'test@example.com');
  enter('Phone Number', '07123456789'); enter('Pickup Address', '10 Example Street');
  enter('City', 'London'); enter('Postal Code', 'SW1A 1AA');
  await screen.findByText(/There is no collection route for this address/);
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
  enter('Full Name', 'Receiver'); enter('Phone Number', '+263771234567');
  enter('Delivery Address', '10 Example Road'); enter('City', 'Harare');
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
}

describe('booking field feedback', () => {
  it('requires the pickup address and never uses a city edit to assign an unmapped postcode', async () => {
    await mount();
    enter('City','Corby');
    enter('Postal Code','ZZ1 1AA');
    await screen.findByText(/There is no collection route for this address/);
    expect(mocks.rpc).toHaveBeenCalledWith('booking_collection_options', {p_country:'England', p_postcode:'ZZ11AA', p_city:''});
    const calls=mocks.rpc.mock.calls.length;
    enter('City','Nottingham');
    await act(async () => {});
    expect(mocks.rpc.mock.calls).toHaveLength(calls);
    fireEvent.click(screen.getByRole('button',{name:'Continue'}));
    expect(screen.getByLabelText('Pickup Address')).toHaveAccessibleDescription(/Pickup address: enter the street/);
  });

  it('ignores an old postcode response after the customer changes or clears the postcode', async () => {
    const pending = new Map<string, (value: unknown) => void>();
    mocks.rpc.mockImplementation((_name, input) => new Promise(resolve => pending.set(input.p_postcode, resolve)));
    await mount();
    enter('Postal Code', 'NN17 1AA');
    await waitFor(() => expect(pending.has('NN171AA')).toBe(true));
    enter('Postal Code', 'NG1 1AA');
    await waitFor(() => expect(pending.has('NG11AA')).toBe(true));
    await act(async () => pending.get('NG11AA')!({ data:[{ name: 'NOTTINGHAM ROUTE', id: 'ng', dates: [] }], error: null }));
    expect(screen.getByRole('combobox', { name:'Collection route' })).toHaveValue('ng');
    enter('Postal Code', '');
    await act(async () => pending.get('NN171AA')!({ data:[{ name: 'NORTHAMPTON ROUTE', id: 'nn', dates: [] }], error: null }));
    expect(screen.queryAllByText('NORTHAMPTON ROUTE')).toHaveLength(0);
    expect(screen.queryAllByText('NOTTINGHAM ROUTE')).toHaveLength(0);
  });

  it('shows precise inline messages, focuses the first field and clears corrected errors without a red toast', async () => {
    await mount();
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.getByRole('alert')).toHaveTextContent('highlighted details');
    const first = screen.getByLabelText('First Name');
    expect(first).toHaveAttribute('aria-invalid', 'true');
    expect(first).toHaveAccessibleDescription('First name: enter your first name.');
    await waitFor(() => expect(first).toHaveFocus());
    enter('First Name', 'Test');
    expect(first).toHaveAttribute('aria-invalid', 'false');
    expect(screen.queryByText('First name: enter your first name.')).not.toBeInTheDocument();
    expect(mocks.toast).not.toHaveBeenCalled();
  });
  it('lets guests describe other items without signing in', async () => {
    await itemsStep();
    fireEvent.click(screen.getByLabelText('Other Items', { exact: true }));
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.getByLabelText('Description for item 1')).toHaveAccessibleDescription(/add a description/);
    enter('Description for item 1', 'Camp chairs');
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.getByText('Step 4 of 6')).toBeVisible();
  });

  it('filters the collection date dropdown to the selected route', async () => {
    const option = (id: string, date: string) => ({ id, date, label: date, periodId: 'period', period: 'December' });
    mocks.rpc.mockResolvedValue({data: [
      {id:'nn', name:'Northampton', dates:[option('nn-19','2026-12-19'), option('nn-20','2026-12-20')]},
      {id:'nn-alt', name:'Northampton alternate', dates:[option('alt-22','2026-12-22')]},
    ], error:null});
    await mount();
    enter('Postal Code', 'NN17 1AA');
    const route = await screen.findByRole('combobox', { name:'Collection route' });
    const date = screen.getByRole('combobox', { name:'Collection date' });
    fireEvent.change(date, { target:{ value:'nn-20' } });
    expect(date).toHaveValue('nn-20');
    fireEvent.change(route, { target:{ value:'nn-alt' } });
    expect(date).toHaveValue('alt-22');
    expect(screen.queryByRole('option', { name:'2026-12-20' })).not.toBeInTheDocument();
  });
  it('keeps a typed chairs description, identifies a blank second row, and continues when that row is removed', async () => {
    mocks.user = { id: 'test-customer', email: 'test@example.com' };
    await itemsStep();
    fireEvent.click(screen.getByText('Drum shipping (200-220 L)'));
    enter('How many drums?', '1');
    enter('Describe your drum', 'Blue plastic drum');
    fireEvent.click(screen.getByLabelText('Other Items', { exact: true }));
    await userEvent.click(screen.getByLabelText('Description for item 1'));
    expect(screen.getByLabelText('Description for item 1')).toHaveFocus();
    expect(screen.getByLabelText('Description for item 1').closest('label')).toBeNull();
    enter('Description for item 1', '4 camp chairs');
    fireEvent.click(screen.getByRole('button', { name: '+ Add another item' }));
    expect(screen.getByLabelText('Other Items', { exact: true })).toBeChecked();
    expect(screen.getByLabelText('Description for item 1')).toHaveValue('4 camp chairs');
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.getByLabelText('Description for item 2')).toHaveAccessibleDescription(/Other Items, item 2: add a description/);
    expect(screen.getByLabelText('Description for item 1')).toHaveAttribute('aria-invalid', 'false');
    fireEvent.click(screen.getByRole('button', { name: 'Remove item 2' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.getByText('Step 4 of 6')).toBeVisible();
    expect(mocks.rpc.mock.calls.some(([name]) => name === 'create_public_booking')).toBe(false);
  });
});

it('shows a separate country choice before the booking form',async()=>{
 render(<MemoryRouter><SimplifiedBookingForm/></MemoryRouter>);
 const button=await screen.findByRole('button',{name:'Start booking from Ireland'});
 expect(screen.queryByLabelText('First Name')).not.toBeInTheDocument();
 fireEvent.click(button);expect(await screen.findByLabelText('First Name')).toBeInTheDocument();
 expect(screen.getByLabelText('Postal code / Eircode *')).toBeInTheDocument();
});
it('starts from the saved Irish pickup address without a country prompt',async()=>{
 mocks.user={id:'customer',email:'customer@example.test'};mocks.profile={pickup_address:'1 Dublin Road',pickup_city:'Dublin',country:'Ireland'};
 render(<MemoryRouter><SimplifiedBookingForm/></MemoryRouter>);
 expect(await screen.findByLabelText('Pickup Address')).toHaveValue('1 Dublin Road');
 expect(screen.queryByRole('button',{name:'Start booking from Ireland'})).not.toBeInTheDocument();
});

it('uses Ireland purchase prices in both drum choices and their totals',async()=>{
 render(<MemoryRouter><SimplifiedBookingForm/></MemoryRouter>);
 fireEvent.click(await screen.findByRole('button',{name:'Start booking from Ireland'}));
 enter('First Name','Ireland');enter('Last Name','Test');enter('Email Address','ireland@example.test');enter('Phone Number','+353850000001');enter('Pickup Address','1 Test Road');enter('City','Dublin');enter('Postal code / Eircode *','D01 F2P8');
 await screen.findByText(/There is no collection route for this address/);
 fireEvent.click(screen.getByRole('button',{name:'Continue'}));
 enter('Full Name','Receiver');enter('Phone Number','+263771234567');enter('Delivery Address','2 Test Road');enter('City','Harare');
 fireEvent.click(screen.getByRole('button',{name:'Continue'}));
 fireEvent.click(screen.getByText('Buy drums from us'));
 expect(screen.getByRole('radio',{name:'Metal Drum €60 each'})).toBeVisible();
 expect(screen.getByRole('radio',{name:'Plastic Barrel €60 each'})).toBeVisible();
 fireEvent.click(screen.getByRole('radio',{name:'Metal Drum €60 each'}));enter('How many drums to purchase?','2');expect(screen.getByText('Total: €120')).toBeVisible();
 fireEvent.click(screen.getByRole('radio',{name:'Plastic Barrel €60 each'}));expect(screen.getByLabelText('How many drums to purchase?')).toHaveValue(2);expect(screen.getByText('Total: €120')).toBeVisible();
 fireEvent.click(screen.getByText('Drum shipping (200-220 L)'));enter('How many drums?','1');enter('Describe your drum','Blue plastic drum in good condition');
 fireEvent.click(screen.getByRole('button',{name:'Continue'}));
 expect(screen.getByText(/2 x Plastic Barrel/)).toHaveTextContent('€60 each');expect(screen.getByText('+€120')).toBeVisible();expect(screen.getByText('Total').parentElement).toHaveTextContent('€480');
 fireEvent.click(screen.getByRole('button',{name:'Continue'}));
 expect(screen.getByText(/Invoices of €1,000 or less/)).toBeVisible();
 expect(screen.queryByText('Payment Method')).not.toBeInTheDocument();
 fireEvent.click(screen.getByRole('button',{name:'Continue'}));
 expect(screen.getByText('On collection (100%):')).toBeVisible();
 expect(screen.queryByText('Pay on Arrival')).not.toBeInTheDocument();
 const submit=screen.getByRole('button',{name:'Submit Booking Request'});
 fireEvent.click(screen.getByLabelText(/I agree to the/));
 expect(submit).toBeDisabled();
 fireEvent.click(screen.getByLabelText(/I will confirm the payment details/));
 await waitFor(() => expect(submit).toBeEnabled());
});
