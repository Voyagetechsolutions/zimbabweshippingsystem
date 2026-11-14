import React from 'react';
import { act, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';

const mocks=vi.hoisted(()=>({shipment:{} as any,focus:[] as Array<()=>any>,reads:vi.fn()}));
vi.mock('react-native',()=>({
  StyleSheet:{create:(styles:any)=>styles},Share:{share:vi.fn()},Alert:{alert:vi.fn()},
  View:({children}:any)=><div>{children}</div>,Text:({children}:any)=><span>{children}</span>,ScrollView:({children}:any)=><div>{children}</div>,ImageBackground:({children}:any)=><div>{children}</div>,ActivityIndicator:()=>null,
  Pressable:({children,onPress}:any)=><button onClick={onPress}>{children}</button>,
}));
vi.mock('react-native-safe-area-context',()=>({SafeAreaView:({children}:any)=><div>{children}</div>}));
vi.mock('@react-navigation/native',()=>({useNavigation:()=>({goBack:vi.fn(),navigate:vi.fn()}),useRoute:()=>({params:{id:'shipment'}}),useFocusEffect:(callback:any)=>{React.useEffect(()=>{mocks.focus.push(callback);return callback();},[callback]);}}));
vi.mock('@expo/vector-icons',()=>({Ionicons:()=>null}));
vi.mock('react-native-qrcode-svg',()=>({default:()=>null}));
vi.mock('../context/ThemeContext',()=>({useAppTheme:()=>({palette:{}}),useThemedStyles:(styles:any)=>styles}));
vi.mock('../lib/documents',()=>({buildInvoiceHtml:vi.fn(),buildDeliveryNoteHtml:vi.fn(),sharePdf:vi.fn()}));
vi.mock('../img',()=>({IMG:{trackBanner:null}}));
vi.mock('../lib/businessConfig',()=>({useBusinessConfig:()=>({config:{company:{},payments:{methods:[]}}})}));
vi.mock('../lib/collectionSlots',()=>({loadSlot:async()=>null,slotState:()=>null,effectiveWindow:()=>null,windowLabel:()=>''}));
vi.mock('../lib/supabase',()=>({supabase:{
  from:()=>{const q:any={select:()=>q,eq:()=>q,maybeSingle:async()=>{mocks.reads();return {data:mocks.shipment,error:null};}};return q;},
  channel:()=>{const channel:any={on:()=>channel,subscribe:()=>channel};return channel;},removeChannel:vi.fn(),
}}));
import ShipmentDetailScreen from './ShipmentDetailScreen';

beforeEach(()=>{vi.clearAllMocks();mocks.focus=[];mocks.shipment={id:'shipment',tracking_number:'TEST',status:'Pending',created_at:'2026-10-10',metadata:{sender:{firstName:'Sender'},recipient:{name:'Original Receiver',phone:'1'},invoice:{items:[{description:'Plastic shipping drum',quantity:1}]}}};});

it('reopens with saved contacts and item quantities when realtime sends no update',async()=>{
  render(<ShipmentDetailScreen/>);await screen.findByText('Original Receiver',{exact:false});expect(mocks.reads).toHaveBeenCalledTimes(1);
  mocks.shipment={...mocks.shipment,metadata:{...mocks.shipment.metadata,recipient:{name:'Updated Receiver',phone:'2'},pricing:{paymentMethod:'Cash on Collection'},invoice:{items:[{description:'Plastic shipping drum',quantity:1},{description:'Plastic shipping drum',quantity:2},{description:'Metal drum purchased from us',quantity:1},{description:'Plastic barrel purchased from us',quantity:2}]}}};
  await act(async()=>{for(const refocus of mocks.focus)refocus();});
  await waitFor(()=>expect(mocks.reads).toHaveBeenCalledTimes(2));
  expect(screen.getByText('Updated Receiver',{exact:false})).toBeInTheDocument();expect(screen.queryByText('Original Receiver',{exact:false})).not.toBeInTheDocument();
  expect(screen.getByText('3 × Plastic shipping drum')).toBeInTheDocument();expect(screen.getByText('Cash on Collection',{exact:false})).toBeInTheDocument();
});

it('shows issued invoice totals and the actual recorded payment history',async()=>{
 mocks.shipment.metadata.invoice={invoiceNumber:'INV-QA',currency:'GBP',items:[{description:'Goods',quantity:1,unitPrice:650}],payments:[{id:'cash',amount:250,date:'2026-10-19',method:'Cash',reference:'RCPT-250'}]};
 render(<ShipmentDetailScreen/>);expect(await screen.findByText('Recorded payments')).toBeInTheDocument();
 expect(screen.getByText(/£250[.,]00 · Cash/)).toBeInTheDocument();expect(screen.getByText(/RCPT-250/)).toBeInTheDocument();expect(screen.getByText(/£400[.,]00/)).toBeInTheDocument();
 expect(screen.getByRole('button',{name:'Download invoice (PDF)'})).toBeInTheDocument();
});
