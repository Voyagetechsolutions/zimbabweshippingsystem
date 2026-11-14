import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
const mocks=vi.hoisted(()=>({rpc:vi.fn(),channel:vi.fn(),remove:vi.fn()}));
vi.mock('../lib/supabase',()=>({supabase:{rpc:mocks.rpc,channel:mocks.channel,removeChannel:mocks.remove}}));
vi.mock('../lib/alerts',()=>({Alert:{alert:vi.fn()}}));
vi.mock('./CalendarModal',()=>({default:()=>null}));
vi.mock('react-native',()=>({
  View:({children}:any)=><div>{children}</div>, Text:({children}:any)=><span>{children}</span>,
  TextInput:({accessibilityLabel,value,onChangeText}:any)=><input aria-label={accessibilityLabel} value={value} onChange={e=>onChangeText(e.target.value)} />,
  Pressable:({children,onPress,disabled}:any)=><button onClick={onPress} disabled={disabled}>{children}</button>,
}));
import MissedCollections from './MissedCollections';

it('keeps the background dispatch summary and rescheduling screen on independent subscriptions',async()=>{
  const channels=new Map<string,any>();
  mocks.rpc.mockResolvedValue({data:[],error:null});
  mocks.channel.mockImplementation(name=>{
    if(channels.has(name)) return channels.get(name);
    let subscribed=false;
    const channel={on:()=>{if(subscribed) throw new Error('Cannot add callbacks after subscribe');return channel;},subscribe:()=>{subscribed=true;return channel;}};
    channels.set(name,channel);return channel;
  });
  mocks.remove.mockResolvedValue('ok');
  const {unmount}=render(<><MissedCollections compact onOpen={()=>{}} /><MissedCollections /></>);
  await screen.findByText('No collections need rescheduling.');
  await waitFor(()=>expect(screen.getByRole('button',{name:'Reschedule missed collections (0)'})).toBeInTheDocument());
  expect(channels.size).toBe(2);
  unmount();
  expect(mocks.remove).toHaveBeenCalledTimes(2);
});
