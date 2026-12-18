import { collectionPostcodeRoute, irelandPostcodeCoverage, routeKey } from '@/utils/postcodeRoute';
import { useBusinessConfiguration } from '@/hooks/useBusinessConfiguration';
import { bookingQuantityProblem, drumQuantities, setDrumQuantity } from '@/utils/drumPurchases';
import { editableBooking } from '@/utils/editableBooking';
import { bookableCatalogueItem } from '@/utils/bookingRules';
import React, { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import { Loader2 } from 'lucide-react';
import { receiverOnlyEdit, receiverEditClosed } from '@/lib/bookingEditPolicy';
const db = supabase as any;

/**
 * Let a customer correct their own booking from the website.
 *
 * The customer app has had this since bookings could be edited at all; the
 * website never did, so anyone who booked on the site had to message us to fix
 * a postcode they had mistyped seconds earlier. Those messages are the same
 * corrections admin then made by hand.
 *
 * The rules are the database's, not this form's: `update_customer_shipment`
 * protects operational details after confirmation or collection. The narrow
 * receiver endpoint still allows name/phone corrections until delivery starts.
 */

type Party = { email?: string; name?: string; firstName?: string; lastName?: string; phone?: string; address?: string; city?: string; postalCode?: string; postcode?: string; country?: string };

function EditQuantity({label,value,onChange,minimum=0}:{label:string;value:number;onChange:(value:number)=>void;minimum?:number}) {
  const id=React.useId();
  return <div className="space-y-1"><Label htmlFor={id}>{label}</Label><div className="flex items-center gap-2">
    <Button type="button" variant="outline" aria-label={`Remove one ${label}`} disabled={value<=minimum} onClick={()=>onChange(Math.max(minimum,value-1))}>−</Button>
    <Input id={id} type="number" min={minimum} max="500" step="1" value={value} onChange={e=>onChange(Number(e.target.value))} onBlur={()=>{if(value<minimum)onChange(minimum);}}/>
    <Button type="button" variant="outline" aria-label={`Add one ${label}`} disabled={value>=500} onClick={()=>onChange(Math.min(500,value+1))}>+</Button>
  </div></div>;
}

const PLACEHOLDER_TEXT = /^(to be (confirmed|assigned)|not (set|assigned)|tbc|n\/?a|none|unknown|-|—)$/i;
const cleanCollectionValue = (value: unknown): string | undefined => {
  const text = String(value ?? '').trim();
  if (!text || PLACEHOLDER_TEXT.test(text)) return undefined;
  return text;
};

export const EditBookingDialog: React.FC<{
  shipmentId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved?: () => void;
}> = ({ shipmentId, open, onOpenChange, onSaved }) => {
  const { toast } = useToast();
  const {config:business}=useBusinessConfiguration();
  const [details,setDetails]=useState<any>({items:{}}),[invoiceIssued,setInvoiceIssued]=useState(false),[paymentMethod,setPaymentMethod]=useState('Bank Transfer');
  const [originalDetails,setOriginalDetails]=useState<any>({items:{}});
  const [dates,setDates]=useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [blocked, setBlocked] = useState<string | null>(null);
  const [sender, setSender] = useState<Party>({});
  const [recipient, setRecipient] = useState<Party>({});
  const [origin, setOrigin] = useState('');
  const [destination, setDestination] = useState('');
  const [receiverOnly, setReceiverOnly] = useState(false);
  const [collection, setCollection] = useState<any>({});

  useEffect(() => {
    if (!open || !shipmentId) return;
    let cancelled = false;
    setLoading(true);
    setBlocked(null);
    (async () => {
      const { data, error } = await db
        .from('shipments')
        .select('id,origin,destination,status,metadata,collection_schedule_id,collection_status,driver_status')
        .eq('id', shipmentId)
        .single();
      if (cancelled) return;
      if (error || !data) {
        setBlocked('We could not open this booking. Please refresh and try again.');
        setLoading(false);
        return;
      }
      const meta: any = data.metadata || {};
      const editable=editableBooking(meta,business.catalogue);setDetails(editable);setOriginalDetails(editable);setInvoiceIssued(Boolean(meta.invoice?.invoiceNumber));setPaymentMethod(meta.pricing?.paymentMethod||'Bank Transfer');
      const choices=await db.from('route_collection_dates').select('id,pickup_on,collection_schedules!inner(id,route,country,areas)').eq('published',true).is('deleted_at',null).gte('pickup_on',new Date().toISOString().slice(0,10)).order('pickup_on');
      if(cancelled)return;setDates(choices.data||[]);
      setSender({...meta.sender || meta.senderDetails || {},postalCode:meta.sender?.postalCode||meta.sender?.postcode||meta.senderDetails?.postalCode||''});
      setRecipient(meta.recipient || meta.recipientDetails || {});
      setCollection(meta.collection || {});
      setOrigin(data.origin || '');
      setDestination(data.destination || '');
      setReceiverOnly(receiverOnlyEdit(data));
      if (receiverEditClosed(data)) setBlocked('Delivery has started or this booking is closed. Contact the team to correct receiver details.');
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [open, shipmentId,business.catalogue]);

  const save = async () => {
    if (!shipmentId || busy) return;
    const quantityProblem=bookingQuantityProblem(details);
    if(!receiverOnly&&quantityProblem){toast({title:'Check quantities',description:quantityProblem,variant:'destructive'});return;}
    if (!recipient.name?.trim() || !recipient.phone?.trim()) {
      toast({ title: 'Complete receiver details', description: 'Receiver name and phone are required.', variant: 'destructive' }); return;
    }
    setBusy(true);
    try {
      const routeVal = cleanCollectionValue(collection.route);
      const dateVal = cleanCollectionValue(collection.date);
      const scheduleVal = cleanCollectionValue(collection.scheduleId);
      const { error } = receiverOnly ? await db.rpc('update_customer_receiver', {
        p_shipment_id: shipmentId, p: { name: recipient.name, phone: recipient.phone },
      }) : await db.rpc('update_customer_shipment', {
        p_shipment_id: shipmentId,
        p: {
          // The same payload the app sends, so one function validates both.
          ...details, paymentMethod,
          sender: { ...sender, postalCode: sender.postalCode ?? sender.postcode ?? '' },
          recipient,
          ...(routeVal ? { route: routeVal } : {}),
          ...(dateVal ? { collectionDate: dateVal } : {}),
          ...(scheduleVal ? { scheduleId: scheduleVal } : {}),
          origin: `${sender.country || 'United Kingdom'}: ${sender.address || ''}, ${sender.city || ''} ${sender.postalCode ?? sender.postcode ?? ''}`,
          destination: `${recipient.address || ''}, ${recipient.city || ''}`,
        } as any,
      });
      if (error) throw error;
      toast({ title: 'Booking updated', description: receiverOnly ? 'Your receiver details have been corrected.' : 'Your booking details have been changed.' });
      onSaved?.();
      onOpenChange(false);
    } catch (err: any) {
      // The database owns the "can this still be edited" rule and explains
      // itself; repeating that judgement here would let the two drift.
      toast({ title: 'Could not save', description: err?.message || 'Please try again.', variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Edit your booking</DialogTitle>
          <DialogDescription>
            {receiverOnly ? 'Correct the receiver name and phone until delivery starts. Contact the team for address, date or price changes.' : 'Edit sender, receiver, shipment and payment details before collection starts. Receiver contact corrections remain available until delivery starts.'}
          </DialogDescription>
        </DialogHeader>

        {loading ? (
          <div className="flex items-center justify-center py-10">
            <Loader2 className="h-5 w-5 animate-spin" />
          </div>
        ) : blocked ? (
          <p className="rounded-md bg-amber-50 p-4 text-sm text-amber-900">{blocked}</p>
        ) : (
          <div className="space-y-4">
            {!receiverOnly ? <div>
              <h4 className="mb-2 text-sm font-semibold">Collection from you</h4>
              <div className="space-y-3">
                <Label>Sender first name<Input value={sender.firstName||sender.name||''} onChange={e=>setSender({...sender,firstName:e.target.value,name:undefined})}/></Label>
                <Label>Sender last name<Input value={sender.lastName||''} onChange={e=>setSender({...sender,lastName:e.target.value})}/></Label>
                <Label>Email<Input type="email" value={sender.email||''} onChange={e=>setSender({...sender,email:e.target.value})}/></Label>
                <div className="space-y-1.5">
                  <Label htmlFor="edit-pickup">Collection address</Label>
                  <Textarea
                    id="edit-pickup"
                    value={sender.address || ''}
                    onChange={(e) => setSender({ ...sender, address: e.target.value })}
                  />
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="edit-pickup-city">Town / city</Label>
                    <Input
                      id="edit-pickup-city"
                      value={sender.city || ''}
                      onChange={(e) => setSender({ ...sender, city: e.target.value })}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="edit-pickup-postcode">Postcode / Eircode</Label>
                    <Input
                      id="edit-pickup-postcode"
                      value={sender.postalCode ?? sender.postcode ?? ''}
                      onChange={(e) => setSender({ ...sender, postalCode: e.target.value.toUpperCase() })}
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="edit-pickup-phone">Your phone</Label>
                  <Input
                    id="edit-pickup-phone"
                    value={sender.phone || ''}
                    onChange={(e) => setSender({ ...sender, phone: e.target.value })}
                  />
                </div>
              </div>
            </div> : null}

            <div>
              <h4 className="mb-2 text-sm font-semibold">Delivery in Zimbabwe</h4>
              <div className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="edit-recipient">Receiver's name</Label>
                    <Input
                      id="edit-recipient"
                      value={recipient.name || ''}
                      onChange={(e) => setRecipient({ ...recipient, name: e.target.value })}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="edit-recipient-phone">Receiver's phone</Label>
                    <Input
                      id="edit-recipient-phone"
                      value={recipient.phone || ''}
                      onChange={(e) => setRecipient({ ...recipient, phone: e.target.value })}
                    />
                  </div>
                </div>
                {!receiverOnly ? <><div className="space-y-1.5">
                  <Label htmlFor="edit-delivery">Delivery address</Label>
                  <Textarea
                    id="edit-delivery"
                    value={recipient.address || ''}
                    onChange={(e) => setRecipient({ ...recipient, address: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="edit-delivery-city">Town / city</Label>
                  <Input
                    id="edit-delivery-city"
                    value={recipient.city || ''}
                    onChange={(e) => setRecipient({ ...recipient, city: e.target.value })}
                  />
                </div></> : null}
              </div>
            </div>
            {!receiverOnly && <section className="space-y-3">
              <Label>Collection date<select className="block w-full border rounded p-2" value={collection.dateId||''} onChange={e=>{const d=dates.find(r=>r.id===e.target.value);if(d)setCollection({...collection,dateId:d.id,date:d.pickup_on,scheduleId:d.collection_schedules.id,route:d.collection_schedules.route});}}><option value="">Keep current date: {collection.date}</option>{dates.filter(d=>{const r=d.collection_schedules;const assigned=collectionPostcodeRoute(sender.postalCode||sender.postcode,sender.country,business.routeCoverage,irelandPostcodeCoverage(business.routeTemplates),sender.city);return Boolean(assigned.route && routeKey(assigned.route)===routeKey(r.route));}).map(d=><option key={d.id} value={d.id}>{d.pickup_on} — {d.collection_schedules.route}</option>)}</select></Label>
              <h4 className="font-semibold">Shipment details</h4>
              {invoiceIssued&&<p className="text-sm">You can add items before collection. Contact the team to reduce quantities already invoiced.</p>}<>
                <p className="text-sm text-muted-foreground">Use + to add items. Metal and plastic drum purchases are saved separately from shipping.</p>
                <h5 className="font-medium">Buy drums from us</h5>
                {(['metal','plastic'] as const).map(type=><EditQuantity key={type} label={`${type} drums to buy`} value={drumQuantities(details.purchaseDrums)[type]} minimum={invoiceIssued?drumQuantities(originalDetails.purchaseDrums)[type]:0} onChange={quantity=>setDetails((current:any)=>({...current,purchaseDrums:setDrumQuantity(current.purchaseDrums,type,quantity)}))}/>)}
                <h5 className="font-medium">Items to ship</h5>
                {business.catalogue.filter(c=>bookableCatalogueItem(c,sender.country||'United Kingdom')).map(c=><EditQuantity key={c.id} label={`${c.label} quantity`} value={Number(details.items?.[c.id]||0)} minimum={invoiceIssued?Number(originalDetails.items?.[c.id]||0):0} onChange={quantity=>setDetails((current:any)=>({...current,items:{...current.items,[c.id]:quantity}}))}/>)}
                <EditQuantity label="Metal coded seals" value={Number(details.sealsRequested||0)} minimum={invoiceIssued?Number(originalDetails.sealsRequested||0):0} onChange={sealsRequested=>setDetails((current:any)=>({...current,sealsRequested}))}/>
              </>
              <Label className="block">Goods description<Textarea value={details.goodsDescription||''} onChange={e=>setDetails({...details,goodsDescription:e.target.value})}/></Label>
              <Label>Payment method<select className="block w-full border rounded p-2" value={paymentMethod} onChange={e=>setPaymentMethod(e.target.value)}>{[...new Set([paymentMethod,...business.payments.methods.filter(m=>m.id!=='other_payment'&&m.id!=='pay_on_arrival').map(m=>m.label),...business.payments.otherProviders.map(m=>m.label)])].filter(m=>!/arrival/i.test(m)).map(m=><option key={m}>{m}</option>)}</select></Label>
            </section>}

          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>Close</Button>
          {!blocked && !loading ? (
            <Button onClick={save} disabled={busy}>
              {busy ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Saving…</> : 'Save changes'}
            </Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default EditBookingDialog;
