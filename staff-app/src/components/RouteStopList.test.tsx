import React from 'react';
import {render,screen,fireEvent,cleanup} from '@testing-library/react';
import {afterEach,expect,it,vi} from 'vitest';
vi.mock('react-native',()=>({ScrollView:({children}:any)=><section>{children}</section>}));
import RouteStopList from './RouteStopList';
afterEach(cleanup);
const data=[{stopId:'a',customerName:'QA first collection'},{stopId:'b',customerName:'QA second collection'},{stopId:'c',customerName:'QA third collection'}] as any;
it('dragging changes only the sequence and retains every collection exactly once',()=>{
 const save=vi.fn();render(<RouteStopList data={data} enabled onReorder={save} header={null} footer={null} renderRow={row=><span>{row.customerName}</span>}/>);
 const first=screen.getByText('QA first collection').closest('div')!,last=screen.getByText('QA third collection').closest('div')!;
 fireEvent.dragStart(first);fireEvent.dragOver(last);fireEvent.drop(last);
 expect(save).toHaveBeenCalledTimes(1);expect(save.mock.calls[0][0].map((r:any)=>r.stopId)).toEqual(['b','c','a']);expect(data.map((r:any)=>r.stopId)).toEqual(['a','b','c']);
});
it('parked/closed-route protection disables drag before a save callback is called',()=>{
 const save=vi.fn();render(<RouteStopList data={data} enabled={false} onReorder={save} header={null} footer={null} renderRow={row=><span>{row.customerName}</span>}/>);
 const first=screen.getByText('QA first collection').closest('div')!,last=screen.getByText('QA third collection').closest('div')!;
 fireEvent.dragStart(first);fireEvent.drop(last);expect(save).not.toHaveBeenCalled();
});
