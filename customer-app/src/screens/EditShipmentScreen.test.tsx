import React from 'react';
import '@testing-library/jest-dom/vitest';
import { beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const mocks=vi.hoisted(()=>({
  rpc:vi.fn(),back:vi.fn(),alert:vi.fn(),shipment:{} as any,
  business:{catalogue:[{id:'metal_drum',label:'Metal shipping drum',active:true,price_uk:280,price_ie:360},{id:'plastic_drum',label:'Plastic shipping drum',active:true,price_uk:280,price_ie:360}],payments:{methods:[{id:'cash',label:'Cash on Collection'}],otherProviders:[]}},
}));
vi.mock('react-native',()=>({
  Platform:{OS:'android'},Alert:{alert:mocks.alert},StyleSheet:{create:(s:any)=>s},
  View:({children}:any)=><div>{children}</div>,Text:({children}:any)=><span>{children}</span>,ActivityIndicator:()=>null,
  Pressable:({children,onPress,disabled,accessibilityLabel}:any)=><button aria-label={accessibilityLabel} onClick={onPress} disabled={disabled}>{children}</button>,
  TextInput:({accessibilityLabel,value,onChangeText,onBlur}:any)=><input aria-label={accessibilityLabel} value={value} onChange={e=>onChangeText(e.target.value)} onBlur={onBlur}/>,
}));
vi.mock('react-native-safe-area-context',()=>({SafeAreaView:({children}:any)=><div>{children}</div>,useSafeAreaInsets:()=>({bottom:0})}));
vi.mock('@react-navigation/native',()=>({useNavigation:()=>({goBack:mocks.back}),useRoute:()=>({params:{id:'shipment'}})}));
vi.mock('@expo/vector-icons',()=>({Ionicons:()=>null}));
vi.mock('../context/ThemeContext',()=>({useAppTheme:()=>({palette:{}})}));
vi.mock('../components/KeyboardAwareScroll',()=>({KeyboardAwareScroll:({children}:any)=><div>{children}</div>}));
vi.mock('../lib/businessConfig',()=>({useBusinessConfig:()=>({config:mocks.business,loading:false,error:null})}));
vi.mock('../lib/supabase',()=>({supabase:{rpc:mocks.rpc,from:(table:string)=>{const q:any={select:()=>q,eq:()=>q,is:()=>q,gte:()=>q,order:()=>q,limit:async()=>({data:[]}),single:async()=>({data:mocks.shipment})};return q;}}}));
import EditShipmentScreen from './EditShipmentScreen';

beforeEach(()=>{
  vi.clearAllMocks();mocks.rpc.mockResolvedValue({data:{id:'shipment'},error:null});
  mocks.shipment={id:'shipment',status:'Pending',collection_status:'Awaiting Collection',metadata:{sender:{country:'Ireland',firstName:'Old',lastName:'Sender',phone:'1',address:'Dublin',city:'Dublin'},recipient:{name:'Receiver',phone:'2',address:'Road',city:'Harare'},bookingDraft:{items:{metal_drum:1},purchaseDrums:{type:'metal',quantity:1}}}};
});

it('adds plastic without losing metal and submits the current values from every section',async()=>{
  render(<EditShipmentScreen/>);await screen.findByLabelText('First name');
  fireEvent.change(screen.getByLabelText('First name'),{target:{value:'Updated'}});
  fireEvent.click(screen.getByRole('button',{name:'Items'}));
  fireEvent.click(screen.getByRole('button',{name:'Add one Plastic drum to buy'}));
  expect(screen.getByLabelText('Metal drum to buy quantity')).toHaveValue('1');expect(screen.getByLabelText('Plastic drum to buy quantity')).toHaveValue('1');
  fireEvent.click(screen.getByRole('button',{name:'Add one Plastic shipping drum'}));
  fireEvent.click(screen.getByRole('button',{name:'Receiver'}));fireEvent.change(screen.getByLabelText('Full name'),{target:{value:'New Receiver'}});
  fireEvent.click(screen.getByRole('button',{name:'SAVE CHANGES'}));
  await waitFor(()=>expect(mocks.rpc).toHaveBeenCalledWith('update_customer_shipment',expect.objectContaining({p:expect.objectContaining({sender:expect.objectContaining({firstName:'Updated'}),recipient:expect.objectContaining({name:'New Receiver'}),purchaseDrums:{metal:1,plastic:1},items:{metal_drum:1,plastic_drum:1}})})));
  expect(mocks.alert).toHaveBeenCalledWith('Booking updated',expect.any(String),expect.any(Array));
});

it('exposes add-item controls on issued invoices and retains current billed quantities',async()=>{
  mocks.shipment.metadata.invoice={invoiceNumber:'INV-1',items:[{description:'Metal shipping drum',quantity:2},{description:'Metal drum purchased from us',quantity:1}]};
  render(<EditShipmentScreen/>);await screen.findByLabelText('First name');fireEvent.click(screen.getByRole('button',{name:'Items'}));
  expect(screen.getByLabelText('Metal shipping drum quantity')).toHaveValue('2');
  expect(screen.getByRole('button',{name:'Remove one Metal shipping drum'})).toBeDisabled();
  fireEvent.click(screen.getByRole('button',{name:'Add one Metal shipping drum'}));fireEvent.click(screen.getByRole('button',{name:'SAVE CHANGES'}));
  await waitFor(()=>expect(mocks.rpc).toHaveBeenCalledWith('update_customer_shipment',expect.objectContaining({p:expect.objectContaining({items:{metal_drum:3,plastic_drum:0}})})));
});

it('keeps unsaved edits available when saving fails and rejects empty success responses',async()=>{
  mocks.rpc.mockResolvedValueOnce({error:{message:'Connection failed'}}).mockResolvedValueOnce({data:null,error:null});
  render(<EditShipmentScreen/>);await screen.findByLabelText('First name');fireEvent.change(screen.getByLabelText('First name'),{target:{value:'Still here'}});
  fireEvent.click(screen.getByRole('button',{name:'SAVE CHANGES'}));await waitFor(()=>expect(mocks.alert).toHaveBeenCalledWith('Could not save changes','Connection failed'));
  expect(screen.getByLabelText('First name')).toHaveValue('Still here');expect(mocks.back).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button',{name:'SAVE CHANGES'}));await waitFor(()=>expect(mocks.alert).toHaveBeenCalledWith('Could not save changes','The booking was not updated. Please try again.'));
});

it('omits placeholder collection fields on ordinary edits',async()=>{
  mocks.shipment.metadata.collection={route:'To be assigned',date:'To be confirmed'};
  render(<EditShipmentScreen/>);await screen.findByLabelText('First name');
  fireEvent.click(screen.getByRole('button',{name:'SAVE CHANGES'}));
  await waitFor(()=>expect(mocks.rpc).toHaveBeenCalledWith('update_customer_shipment',expect.any(Object)));
  const payload=mocks.rpc.mock.calls[0][1].p;
  expect(payload.route).toBeUndefined();
  expect(payload.collectionDate).toBeUndefined();
  expect(payload.scheduleId).toBeUndefined();
});
