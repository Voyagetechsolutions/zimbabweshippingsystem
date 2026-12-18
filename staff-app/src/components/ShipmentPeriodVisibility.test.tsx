import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  navigate: vi.fn(),
  goBack: vi.fn(),
  setOptions: vi.fn(),
  alert: vi.fn(),
  routeParams: {} as Record<string, any>,
  shipments: [] as any[],
  periods: [] as any[],
  schedules: [] as any[],
  periodSummary: [] as any[],
  singleShipment: null as any,
}));

vi.mock('react-native', () => ({
  Platform: { OS: 'web' },
  StyleSheet: { create: (s: any) => s, hairlineWidth: 1 },
  View: ({ children }: any) => <div>{children}</div>,
  ScrollView: ({ children }: any) => <div>{children}</div>,
  FlatList: ({ data, renderItem, ListHeaderComponent, ListEmptyComponent, ListFooterComponent }: any) => (
    <div>
      {ListHeaderComponent}
      {data?.length ? data.map((item: any, idx: number) => <div key={item.id || idx}>{renderItem({ item })}</div>) : ListEmptyComponent}
      {ListFooterComponent}
    </div>
  ),
  Text: ({ children }: any) => <span>{children}</span>,
  TextInput: ({ value, onChangeText, placeholder, accessibilityLabel }: any) => (
    <input aria-label={accessibilityLabel || placeholder || 'input'} placeholder={placeholder} value={value ?? ''} onChange={(e) => onChangeText?.(e.target.value)} />
  ),
  Pressable: ({ children, onPress, disabled, accessibilityLabel }: any) => (
    <button aria-label={accessibilityLabel} onClick={onPress} disabled={disabled}>{children}</button>
  ),
  ActivityIndicator: () => <span>Loading...</span>,
  RefreshControl: () => null,
  Image: () => null,
  Linking: { openURL: vi.fn() },
  Modal: ({ visible, children }: any) => (visible ? <div>{children}</div> : null),
  AppState: { addEventListener: () => ({ remove: vi.fn() }) },
}));

vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: ({ children }: any) => <div>{children}</div>,
}));

vi.mock('@expo/vector-icons', () => ({
  Ionicons: () => null,
}));

vi.mock('@react-navigation/native', () => ({
  useNavigation: () => ({
    navigate: mocks.navigate,
    goBack: mocks.goBack,
    setOptions: mocks.setOptions,
    getState: () => ({ routeNames: ['Periods', 'PeriodShipments', 'ShipmentsList'] }),
    getParent: () => ({ navigate: mocks.navigate, goBack: mocks.goBack }),
  }),
  useRoute: () => ({ params: mocks.routeParams }),
  useFocusEffect: (cb: any) => {
    React.useEffect(() => cb(), [cb]);
  },
}));

vi.mock('../lib/alerts', () => ({ Alert: { alert: mocks.alert } }));
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ dashboardRole: 'admin', session: { user: { id: 'admin-1', email: 'admin@test.com' } }, profile: { full_name: 'Admin' } }),
}));
vi.mock('../context/AdminRegionContext', () => ({ useAdminRegion: () => null }));
vi.mock('../components/adminui', () => ({ BackButton: () => null }));
vi.mock('../components/ui', () => ({ StageDots: () => null }));
vi.mock('../components/RecordPaymentButton', () => ({ default: () => null }));
vi.mock('../lib/documents', () => ({ buildInvoiceHtml: () => '', buildDeliveryNoteHtml: () => '', sharePdf: vi.fn() }));
vi.mock('../lib/postcodeRoutes', () => ({ loadRouteCoverage: async () => {}, routeForAddress: () => null }));
vi.mock('../lib/collectionSchedule', async () => {
  const actual = await vi.importActual<any>('../lib/collectionSchedule');
  return { ...actual, loadSchedules: async () => mocks.schedules };
});

vi.mock('../lib/supabase', () => {
  const makeQuery = (table: string) => {
    let filterCol: string | null = null;
    let filterVal: unknown = undefined;
    const isNullCols: string[] = [];
    const rowsFor = () => {
      let data =
        table === 'shipments' ? mocks.shipments
          : table === 'collection_periods' ? mocks.periods
            : table === 'collection_schedules' ? mocks.schedules
              : [];
      if (filterCol === 'id' && filterVal) {
        data = data.filter((r) => r.id === filterVal);
      } else if (filterCol === 'collection_period_id') {
        data = data.filter((r) => r.collection_period_id === filterVal);
      }
      for (const col of isNullCols) {
        data = data.filter((r) => r[col] == null);
      }
      return data;
    };
    const q: any = {
      select: () => q,
      eq: (col: string, val: unknown) => { filterCol = col; filterVal = val; return q; },
      neq: () => q,
      is: (col: string, val: unknown) => { if (val === null) isNullCols.push(col); return q; },
      order: () => q,
      limit: () => q,
      maybeSingle: async () => ({
        data: table === 'shipments' ? (mocks.singleShipment ?? rowsFor()[0] ?? null) : (rowsFor()[0] ?? null),
        error: null,
      }),
      single: async () => ({
        data: table === 'shipments' ? (mocks.singleShipment ?? rowsFor()[0] ?? null) : (rowsFor()[0] ?? null),
        error: null,
      }),
      then: (resolve: any, reject?: any) => Promise.resolve({ data: rowsFor(), error: null }).then(resolve, reject),
    };
    return q;
  };
  return {
    supabase: {
      rpc: mocks.rpc,
      from: (table: string) => makeQuery(table),
      channel: () => {
        const ch: any = { on: () => ch, subscribe: () => ch };
        return ch;
      },
      removeChannel: async () => {},
      storage: { from: () => ({ createSignedUrl: async () => ({ data: null, error: null }) }) },
      functions: { invoke: async () => ({ data: null, error: null }) },
    },
  };
});

import ShipmentPeriodsScreen, { UNASSIGNED_PERIOD_ID } from '../screens/admin/ShipmentPeriodsScreen';
import PeriodShipmentsScreen from '../screens/admin/PeriodShipmentsScreen';
import ShipmentsListScreen from '../screens/ShipmentsListScreen';
import ShipmentDetailScreen from '../screens/ShipmentDetailScreen';

beforeEach(() => {
  vi.clearAllMocks();
  mocks.routeParams = {};
  mocks.singleShipment = null;
  mocks.schedules = [{ id: 'sched-1', route: 'NORTHAMPTON', pickup_date: '2026-12-18' }];
  mocks.periods = [{ id: 'period-dec', name: 'December 2026', month: 'December', year: 2026, status: 'active' }];
  mocks.periodSummary = [{
    periodId: 'period-dec', name: 'December 2026', month: 'December', year: 2026, status: 'active',
    routes: ['NORTHAMPTON'], firstCollection: null, lastCollection: null, shipments: 1, collected: 0,
    invoiced: 280, paid: 0, outstanding: 280, cleared: 0, unpaid: 1, currency: 'GBP',
  }];
  mocks.shipments = [
    {
      id: 'ship-assigned',
      tracking_number: 'ZS-ASSIGNED',
      customer_reference: 'ASS-1001',
      status: 'Booking Confirmed',
      created_at: '2026-12-05T10:00:00Z',
      updated_at: '2026-12-05T10:00:00Z',
      collection_period_id: 'period-dec',
      collection_schedule_id: 'sched-1',
      deleted_at: null,
      metadata: {
        sender: { firstName: 'Cathy', lastName: 'Lindsay-White', country: 'United Kingdom', postcode: 'NN3 2RQ', address: '10 High St', city: 'Northampton', phone: '07111111111' },
        recipient: { name: 'Rudo M', phone: '0772222222', address: '1 Harare Rd', city: 'Harare' },
        collection: { route: 'NORTHAMPTON', date: '2026-12-18' },
        invoice: { currency: 'GBP', items: [{ description: 'Drum', quantity: 1, unitPrice: 280 }] },
      },
    },
    {
      id: 'ship-missing-period',
      tracking_number: 'ZS-MISSING',
      customer_reference: 'ZEB-2002',
      status: 'Booking Confirmed',
      created_at: '2026-12-06T10:00:00Z',
      updated_at: '2026-12-06T10:00:00Z',
      collection_period_id: null,
      collection_schedule_id: null,
      deleted_at: null,
      metadata: {
        sender: { firstName: 'Zeb', lastName: 'Mapara', country: 'United Kingdom', postcode: 'ZZ1 1AA', address: '5 Test Rd', city: 'Unknown', phone: '07222222222' },
        recipient: { name: 'Tafadzwa M', phone: '0773333333', address: '2 Harare Rd', city: 'Harare' },
        collection: { requiresConfirmation: true },
        invoice: { currency: 'GBP', items: [{ description: 'Drum', quantity: 1, unitPrice: 280 }] },
      },
    },
  ];
  mocks.rpc.mockImplementation(async (name: string) => {
    if (name === 'collection_period_summary') return { data: mocks.periodSummary, error: null };
    if (name === 'period_schedules') return { data: mocks.schedules, error: null };
    return { data: null, error: null };
  });
});

describe('Staff app shipment visibility and partial updates', () => {
  it('surfaces Unassigned shipments and All shipments on ShipmentPeriodsScreen', async () => {
    render(<ShipmentPeriodsScreen />);
    await screen.findByText('Unassigned shipments');
    expect(screen.getByText(/Missing collection period/)).toBeInTheDocument();

    fireEvent.click(screen.getByText('Unassigned shipments'));
    expect(mocks.navigate).toHaveBeenCalledWith('PeriodShipments', {
      periodId: UNASSIGNED_PERIOD_ID,
      name: 'Unassigned shipments',
      unassigned: true,
    });

    fireEvent.click(screen.getByText('All shipments'));
    expect(mocks.navigate).toHaveBeenCalledWith('ShipmentsList');
  });

  it('lists unassigned shipments with warnings and lets staff assign a period', async () => {
    mocks.routeParams = { periodId: UNASSIGNED_PERIOD_ID, name: 'Unassigned shipments', unassigned: true };
    render(<PeriodShipmentsScreen />);
    await screen.findByText('Zeb Mapara');
    expect(screen.queryByText('Cathy Lindsay-White')).not.toBeInTheDocument();
    expect(screen.getByText(/Missing period, route & date/)).toBeInTheDocument();
  });

  it('filters All Shipments by Unassigned and warns when collection period is missing', async () => {
    render(<ShipmentsListScreen navigation={{ navigate: mocks.navigate } as any} route={{} as any} />);
    await screen.findByText('Cathy Lindsay-White');
    expect(screen.getByText('Zeb Mapara')).toBeInTheDocument();
    expect(screen.getByText('No collection period assigned')).toBeInTheDocument();

    fireEvent.click(screen.getByText('Unassigned'));
    expect(screen.queryByText('Cathy Lindsay-White')).not.toBeInTheDocument();
    expect(screen.getByText('Zeb Mapara')).toBeInTheDocument();
  });

  it('sends only changed fields when editing receiver or pricing on ShipmentDetailScreen', async () => {
    const target = mocks.shipments[0];
    mocks.routeParams = { shipment: target };
    mocks.singleShipment = target;
    mocks.rpc.mockResolvedValue({ data: target, error: null });

    render(<ShipmentDetailScreen navigation={{ navigate: mocks.navigate, goBack: mocks.goBack, setOptions: mocks.setOptions, canGoBack: () => true } as any} route={{ params: { shipment: target } } as any} />);
    await screen.findByText('Cathy Lindsay-White');
    fireEvent.click(screen.getByText('Edit shipment'));

    // Change only the receiver name — sender and collection must NOT be included in p_patch
    const inputs = screen.getAllByRole('textbox');
    const receiverNameInput = inputs.find((el) => (el as HTMLInputElement).value === 'Rudo M');
    expect(receiverNameInput).toBeTruthy();
    fireEvent.change(receiverNameInput!, { target: { value: 'Rudo Mapfumo' } });
    fireEvent.click(screen.getByText('Save details'));

    await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith('save_staff_shipment_details', expect.any(Object)));
    const call = mocks.rpc.mock.calls.find(([fn]) => fn === 'save_staff_shipment_details');
    expect(call?.[1].p_patch).toEqual({
      recipient: expect.objectContaining({ name: 'Rudo Mapfumo' }),
    });
    expect(call?.[1].p_patch.collection).toBeUndefined();
    expect(call?.[1].p_patch.sender).toBeUndefined();
  });
});
