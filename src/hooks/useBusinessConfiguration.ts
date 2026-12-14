import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import type { CataloguePrices } from '@/utils/cataloguePricing';

export type WebBusinessConfiguration = {
  catalogue: Array<CataloguePrices & { label: string; note?: string; description?: string }>;
  fees: { doorDeliveryPerAddress: number; doorDeliveryIreland?: number; doorCollection: number; referralDiscount: number; payOnArrivalPremiumPercent: number; metalDrumPurchase?: number; plasticDrumPurchase?: number; quoteValidityDays?: number; /** Total at or above which the standard method is split. */ depositThreshold?: number; /** Percentage payable upfront above that threshold. */ depositPercent?: number };
  payments: { methods: Array<{ id: string; label: string; note?: string }>; otherProviders: Array<{ id: string; label: string }>; otherPaymentInstructions?: { sendTo?: string; reference?: string } };
  company: Record<string, string>;
  routeCoverage: { restrictedPrefixes: string[]; routes: Array<{ route: string; prefixes: string[]; areas: string[] }> };
  coveredZimbabwePlaces: string[];
  routeTemplates: { england: Array<{ route: string; cities: string[]; postcodes: string[] }>; ireland: Array<{ route: string; cities: string[]; postcodes: string[] }> };
  operations: { failedStopReasons: Array<{ id: string; label: string }> };
};

const EMPTY: WebBusinessConfiguration = {
  catalogue: [], fees: { doorDeliveryPerAddress: 0, doorCollection: 0, referralDiscount: 0, payOnArrivalPremiumPercent: 0, metalDrumPurchase: 0, plasticDrumPurchase: 0, depositThreshold: 1000, depositPercent: 50 },
  payments: { methods: [], otherProviders: [] }, company: {}, routeCoverage: { restrictedPrefixes: [], routes: [] }, coveredZimbabwePlaces: [], routeTemplates: { england: [], ireland: [] }, operations: { failedStopReasons: [] },
};

let cachedPublic: WebBusinessConfiguration | null = null;
let cachedStaff: WebBusinessConfiguration | null = null;

const pending=new Map<boolean,Promise<WebBusinessConfiguration>>();
export async function loadWebBusinessConfiguration(includeStaff=false):Promise<WebBusinessConfiguration> {
  const running=pending.get(includeStaff);if(running)return running;
  const request=(async()=>{
    const {data,error}=await supabase.rpc('get_app_configuration' as any);if(error)throw error;
    const c:any=(data as any)?.configuration||{};
    const next:WebBusinessConfiguration={catalogue:(data as any)?.catalogue||[],fees:{...EMPTY.fees,...(c.booking_fees||{})},payments:{...EMPTY.payments,...(c.payment_methods||{})},company:c.company_profile||{},routeCoverage:{...EMPTY.routeCoverage,...(c.uk_route_coverage||{})},coveredZimbabwePlaces:c.zimbabwe_delivery_places?.places||[],routeTemplates:{...EMPTY.routeTemplates,...(c.route_templates||{})},operations:{...EMPTY.operations,...(c.operations||{})}};
    if(!next.catalogue.length)throw new Error('Current catalogue is unavailable.');
    const previous=includeStaff?cachedStaff:cachedPublic;
    const resolved=previous&&JSON.stringify(previous)===JSON.stringify(next)?previous:next;
    if(includeStaff)cachedStaff=resolved;else cachedPublic=resolved;
    return resolved;
  })();pending.set(includeStaff,request);
  try{return await request;}finally{pending.delete(includeStaff);}
}

export function useBusinessConfiguration(includeStaff=false) {
  const [refreshGeneration,setRefreshGeneration]=useState(0);
  const initial=includeStaff?cachedStaff:cachedPublic;
  const [config,setConfig]=useState(initial||EMPTY);
  const [loading,setLoading]=useState(!initial);
  const [error,setError]=useState<string|null>(null);
  useEffect(()=>{
    let active=true;
    const refresh=async()=>{try{const next=await loadWebBusinessConfiguration(includeStaff);if(active){setConfig(next);setError(null);}}catch(e:any){if(active)setError(e?.message||'Could not load current shipping settings.');}finally{if(active)setLoading(false);}};
    const refreshVisible=()=>{if(document.visibilityState==='visible')void refresh();};
    void refresh();const timer=window.setInterval(refreshVisible,60000);
    window.addEventListener('focus',refreshVisible);document.addEventListener('visibilitychange',refreshVisible);
    return()=>{active=false;window.clearInterval(timer);window.removeEventListener('focus',refreshVisible);document.removeEventListener('visibilitychange',refreshVisible);};
  },[includeStaff,refreshGeneration]);
  return {config,loading,error,reload:()=>setRefreshGeneration(v=>v+1)};
}
