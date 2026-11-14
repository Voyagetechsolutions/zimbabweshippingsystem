import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import userEvent from '@testing-library/user-event';
import { SimplifiedBookingForm } from './SimplifiedBookingForm';

const mocks = vi.hoisted(() => ({ user: null as any, toast: vi.fn(), rpc: vi.fn(), route: vi.fn(), offer: vi.fn(), profile: null as any }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: mocks.user }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: mocks.toast }) }));
vi.mock('./SavedShipmentDetails', () => ({ default: () => null }));
vi.mock('@/utils/postalCodeUtils', () => ({ initializeRouteCache: vi.fn(), getRouteForPostalCode: mocks.route, getIrelandRouteForCity: () => null, irelandCities: [] }));
vi.mock('@/utils/collectionOptions', async () => ({ ...(await vi.importActual<any>('@/utils/collectionOptions')), fetchCollectionOffer: mocks.offer }));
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
  mocks.route.mockReturnValue(null);
  mocks.offer.mockResolvedValue({ route: null, scheduleId: null, options: [] });
  vi.clearAllMocks();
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
    await screen.findByText(/Collection route needs confirmation/);
    expect(mocks.route).toHaveBeenCalledWith('ZZ1 1AA','England');
    const calls=mocks.route.mock.calls.length;
    enter('City','Nottingham');
    await act(async () => {});
    expect(mocks.route.mock.calls).toHaveLength(calls);
    expect(mocks.offer).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button',{name:'Continue'}));
    expect(screen.getByLabelText('Pickup Address')).toHaveAccessibleDescription(/Pickup address: enter the street/);
  });

  it('ignores an old postcode response after the customer changes or clears the postcode', async () => {
    const pending = new Map<string, (value: any) => void>();
    mocks.route.mockImplementation((code: string) => code.startsWith('NN') ? 'NORTHAMPTON ROUTE' : 'NOTTINGHAM ROUTE');
    mocks.offer.mockImplementation((route: string) => new Promise(resolve => pending.set(route, resolve)));
    await mount();
    enter('Postal Code', 'NN17 1AA');
    await waitFor(() => expect(pending.has('NORTHAMPTON ROUTE')).toBe(true));
    enter('Postal Code', 'NG1 1AA');
    await waitFor(() => expect(pending.has('NOTTINGHAM ROUTE')).toBe(true));
    await act(async () => pending.get('NOTTINGHAM ROUTE')!({ route: 'NOTTINGHAM ROUTE', scheduleId: 'ng', options: [] }));
    expect(screen.getAllByText('NOTTINGHAM ROUTE').length).toBeGreaterThan(0);
    enter('Postal Code', '');
    await act(async () => pending.get('NORTHAMPTON ROUTE')!({ route: 'NORTHAMPTON ROUTE', scheduleId: 'nn', options: [] }));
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
  it('asks guests to sign in for Other Items instead of asking for a hidden description', async () => {
    await itemsStep();
    fireEvent.click(screen.getByLabelText('Other Items', { exact: true }));
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.getByText(/Other Items: sign in or create an account/)).toBeVisible();
    expect(screen.queryByText(/Other Items, item 1:/)).not.toBeInTheDocument();
    expect(mocks.toast).not.toHaveBeenCalled();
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
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});

it('shows a separate country choice before the booking form',async()=>{
 render(<MemoryRouter><SimplifiedBookingForm/></MemoryRouter>);
 const button=await screen.findByRole('button',{name:'Start booking from Ireland'});
 expect(screen.queryByLabelText('First Name')).not.toBeInTheDocument();
 fireEvent.click(button);expect(await screen.findByLabelText('First Name')).toBeInTheDocument();
 expect(screen.getByLabelText('Postal code / Eircode (optional)')).toBeInTheDocument();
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
 enter('First Name','Ireland');enter('Last Name','Test');enter('Email Address','ireland@example.test');enter('Phone Number','+353850000001');enter('Pickup Address','1 Test Road');enter('City','Dublin');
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
