import { draftRequiresReview,draftFinancialPayload,collectionDraftPayment } from '../lib/collectionDraft';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, Keyboard, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
// Alert via lib/alerts: identical to the native dialog for three buttons or
// fewer, but visible on web and scrollable when Android would drop the rest.
import { Alert } from '../lib/alerts';
import * as ImagePicker from 'expo-image-picker';
import { CameraView, useCameraPermissions } from 'expo-camera';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import { readCollectionJSON, writeCollectionJSON, removeCollectionRecord } from '../lib/collectionStorage';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { colors, radius, spacing } from '../theme';
import type { DriverStackParams } from '../navigation/types';
import SignaturePad from '../components/SignaturePad';
import CollectionPaymentFields, { type PaymentFieldsRef } from '../components/CollectionPaymentFields';
import { latestProof } from '../../../src/utils/runPlanning';
import { getDriverLocation } from '../lib/driverLocation';
import { getStaffBusinessConfig } from '../lib/businessConfig';
import { calculateTotals, invoiceSymbol } from '../lib/invoice';
import {
  deliveryAddress, pickupAddress, receiverName, receiverPhone,
  senderName, senderPhone, shippedItems, type Shipment,
} from '../lib/shipment';
import { enqueue, isMissingBackend, isNetworkError } from '../lib/offlineQueue';
import { submitCollection, pendingCollection, requestId, pauseCollectionRetry, archiveRejectedCollection, pendingLoyalty, savePendingLoyalty, syncPendingLoyalty, clearPendingLoyalty } from '../lib/collectionSubmission';
import { flushPhotoQueue, queuePhoto, pendingPhotos } from '../lib/photoQueue';
import { loadDriverProofs } from '../lib/driverProofs';

// React Native bundles local images as numeric module references.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const collectionBoxesImage = require('../../assets/driver/collection-boxes.png');

type Props = NativeStackScreenProps<DriverStackParams, 'StopWorkflow'>;
type ProofType = 'pickup_departure' | 'depot_arrival' | 'depot_departure' | 'delivery_arrival' | 'seal';

interface Proof { id: string; proof_type: ProofType; storage_path: string; signedUrl?: string; }
interface LineItem { itemId?: string; description: string; quantity: string; unitPrice: string; }
function qrToken(value:string){const text=value.trim();try{const url=new URL(text);return url.searchParams.get('token')||url.searchParams.get('qr')||url.pathname.split('/').filter(Boolean).pop()||text}catch{return text}}

function base64Bytes(value: string) {
  const binary = globalThis.atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

export default function CollectionScannerScreen({ route, navigation }: Props) {
  const { stop } = route.params;
  const { session } = useAuth();
  const pickup = stop.kind === 'collection';
  const [items, setItems] = useState<LineItem[]>([{ description: 'Shipping and collection service', quantity: '1', unitPrice: '' }]);
  const [discount, setDiscount] = useState('0');
  const [taxRate, setTaxRate] = useState('0');
  const [currency, setCurrency] = useState('GBP');
  const [notes, setNotes] = useState('');
  const [code, setCode] = useState('');
  const [invoiceId, setInvoiceId] = useState<string | null>(null);
  const [proofs, setProofs] = useState<Proof[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [qrVerified,setQrVerified]=useState(false);const[manualQr,setManualQr]=useState('');const[permission,requestPermission]=useCameraPermissions();
  // The shipment opens on the scan OR on the six-digit code. A customer with a
  // flat phone, or one who left the parcels with a neighbour and read the code
  // out, must not be an uncollectable job.
  const [codeVerified, setCodeVerified] = useState(false);
  // The whole shipment, so the driver can check the address, the receiver and
  // the items against what is actually in front of them.
  const [shipmentRow, setShipmentRow] = useState<Shipment | null>(null);
  const [openCode, setOpenCode] = useState('');
  const [detailsConfirmed, setDetailsConfirmed] = useState(false);
  const [financialConfirmed,setFinancialConfirmed] = useState(false);
  const [showVerification, setShowVerification] = useState(false);
  const [showExtras, setShowExtras] = useState(false);
  const [completionError, setCompletionError] = useState<string | null>(null);
  const unlocked = pickup || qrVerified || codeVerified;
  // Once the driver confirms, the invoice is theirs no longer.
  const [invoiceLocked, setInvoiceLocked] = useState(false);
  const invoiceLockedRef = useRef(false);
  const [loyalty, setLoyalty] = useState<{ scanned: boolean; ready?: boolean; discount?: number; paidBefore?: number; prepaidEligible?: boolean } | null>(null);
  const [loyaltyPending, setLoyaltyPending] = useState(false);
  const [loyaltyCamera, setLoyaltyCamera] = useState(false);
  const [loyaltyRedeem, setLoyaltyRedeem] = useState(false);
  const scanningLoyalty = useRef(false);
  const paymentFields = useRef<PaymentFieldsRef>(null);
  const restoredPayment = useRef<{amount:string;method:string}|null>(null);
  useEffect(()=>{setFinancialConfirmed(false);},[items,discount,taxRate,currency]);
  const expectedInvoice = useRef<any>(null);
  const completing = useRef(false);
  const refreshProofs = useCallback(async () => {
    try { const local=await pendingPhotos(stop.id,session?.user.id);setProofs([...local.map(p=>({id:p.proofId!,proof_type:p.proofType as ProofType,storage_path:'',signedUrl:p.uri})),...await loadDriverProofs(stop.id)]); }
    catch (error: any) { Alert.alert('Photo preview unavailable', 'The uploaded photos are saved. Reopen the collection to refresh their previews. ' + (error.message || '')); }
  }, [stop.id]);
  const qrBusy = useRef(false);
  const photoBusy = useRef(false);
  const [scanning, setScanning] = useState(false);
  const [pendingSave, setPendingSave] = useState(false);
  const [pendingState,setPendingState]=useState<'pending'|'failed'|null>(null);
  useEffect(()=>session?.user.id?pauseCollectionRetry(session.user.id,stop.id):undefined,[session?.user.id,stop.id]);
  const [draftConflict,setDraftConflict]=useState<any>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [photoWarning, setPhotoWarning] = useState<string | null>(null);
  // Booked shipments carry a server-priced invoice — the driver can correct
  // wording only; quantities, prices, tax and totals are locked.
  const [serverPriced, setServerPriced] = useState(false);
  const [goodsDescription, setGoodsDescription] = useState<string>('');
  const [savedCorrection, setSavedCorrection] = useState<string>('');
  const [correction, setCorrection] = useState('');
  const [sealsRequested, setSealsRequested] = useState(0);
  const [sealsUsed, setSealsUsed] = useState(false);
  const [sealCodes, setSealCodes] = useState<string[]>([]);
  const sealConditions=getStaffBusinessConfig()?.operations.sealConditions||[];
  const [sealCondition, setSealCondition] = useState<string>(sealConditions[0]||'');
  const [sealNotes, setSealNotes] = useState('');
  const [sealsSaved, setSealsSaved] = useState(false);
  const [draftReady, setDraftReady] = useState(false);
  useEffect(()=>{if(draftReady && restoredPayment.current && paymentFields.current){paymentFields.current.restore(restoredPayment.current);}},[draftReady,shipmentRow,invoiceLocked,showExtras]);
  const [recipientName, setRecipientName] = useState(stop.customerName || '');
  const [signatureSvg, setSignatureSvg] = useState<string | null>(null);
  const [signatureAccepted, setSignatureAccepted] = useState(false);
  const [signatureSaved, setSignatureSaved] = useState(false);
  const draftKey = `driver_handover_draft:${session?.user.id || 'signed-out'}:${stop.id}`;

  useEffect(() => { navigation.setOptions({ title: pickup ? 'Proof of Collection' : 'Proof of Delivery' }); }, [navigation, pickup]);

  // Anything photographed in a dead zone goes up as soon as this screen opens
  // with signal. Best effort on purpose — a driver mid-collection should never
  // be interrupted by an old photo failing to upload.
  useEffect(() => {
    let cancelled = false;
    flushPhotoQueue()
      .then((result) => { if (!cancelled && result.uploaded > 0) void refreshProofs(); })
      .catch(() => undefined);
    return () => { cancelled = true; };
    // load is stable enough here; re-running on every load identity change
    // would retry the queue on each refresh for no benefit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const load = useCallback(async () => {
    let [invoiceResult, proofResult, stopResult, shipmentResult, sealResult, signatureResult] = await Promise.all([
      supabase.from('driver_invoices').select('id,currency,line_items,discount,tax,notes').eq('stop_id', stop.id).maybeSingle(),
      supabase.from('driver_proofs').select('id,proof_type,storage_path').eq('stop_id', stop.id).is('deleted_at', null).order('captured_at', { ascending: false }),
      supabase.from('driver_run_stops').select('qr_verified_at,code_verified_at').eq('id',stop.id).maybeSingle(),
      supabase.from('shipments').select('id,tracking_number,customer_reference,origin,destination,status,created_at,goods_description,driver_description_correction,seals_requested,metadata').eq('id', stop.shipmentId).maybeSingle(),
      supabase.from('shipment_seals').select('*').eq('shipment_id', stop.shipmentId).maybeSingle(),
      supabase.from('driver_signatures').select('recipient_name').eq('stop_id', stop.id).maybeSingle(),
    ]);

    const failure = [invoiceResult, proofResult, stopResult, shipmentResult, sealResult, signatureResult].find(r => r.error)?.error;
    const cacheKey=`driver-collection-screen:${session!.user.id}:${stop.id}`;
    if (failure) {
      const saved=isNetworkError(failure)?await readCollectionJSON<any[]>(session!.user.id,cacheKey):null;
      if(!saved){setLoadError(failure.message);throw new Error(failure.message);}
      [invoiceResult,proofResult,stopResult,shipmentResult,sealResult,signatureResult]=saved;
      setPhotoWarning('Offline: using the last saved collection details. Final prices are rechecked when your submission syncs.');
    }else await writeCollectionJSON(session!.user.id,cacheKey,[invoiceResult,proofResult,stopResult,shipmentResult,sealResult,signatureResult]);
    setLoadError(null);
    if (session?.user.id) { const pending=await pendingCollection(session.user.id, stop.id);setPendingSave(Boolean(pending));setPendingState(pending?(pending.state||'pending'):null); }
    const shipment: any = shipmentResult.data || {};
    setShipmentRow(shipmentResult.data ? (shipmentResult.data as Shipment) : null);
    const metaInvoice = shipment.metadata?.invoice;
    expectedInvoice.current = metaInvoice || null;
    const metaItems = Array.isArray(metaInvoice?.items) ? metaInvoice.items : [];
    setGoodsDescription(shipment.goods_description || shipment.metadata?.shipment?.description || '');
    setSavedCorrection(shipment.driver_description_correction || '');
    setSealsRequested(Number(shipment.seals_requested || shipment.metadata?.sealsRequested || 0));

    if (invoiceResult.data && !metaItems.length) {
      const inv: any = invoiceResult.data;
      const savedItems = Array.isArray(inv.line_items) ? inv.line_items : [];
      setInvoiceId(inv.id); if (savedItems.length) setItems(savedItems.map((item:any,index:number) => ({ itemId:item.itemId || `booking-line-${index}`, description:item.description || '', quantity:String(item.quantity || 1), unitPrice:String(item.unitPrice ?? '') })));
      setTaxRate(String(metaInvoice?.taxRate || 0)); setDiscount(String(inv.discount || 0)); setCurrency(inv.currency || 'GBP'); setNotes(inv.notes || '');
      setServerPriced(metaItems.length > 0);
    } else if (metaItems.length > 0) {
      setInvoiceId(invoiceResult.data?.id || null);
      setServerPriced(true);
      setItems(metaItems.map((item: any,index:number) => ({ itemId:item.itemId || `booking-line-${index}`, description: item.description || '', quantity: String(item.quantity || 1), unitPrice: String(item.unitPrice ?? 0) })));
      setDiscount(String(metaInvoice.discount || 0));
      setTaxRate(String(metaInvoice.taxRate || 0));
      setCurrency(metaInvoice.currency || 'GBP');
      setNotes(metaInvoice.notes || '');
    }

    if (sealResult.data) {
      const seal: any = sealResult.data;
      setSealsUsed(Boolean(seal.seals_used));
      setSealCodes(Array.isArray(seal.seal_codes) ? seal.seal_codes : []);
      setSealCondition(sealConditions.includes(seal.condition) ? seal.condition : (sealConditions[0]||''));
      setSealNotes(seal.notes || '');
      setSealsSaved(true);
    } else if (Number(shipment.seals_requested || 0) > 0) {
      setSealsUsed(true);
      setSealCodes((current) => current.length ? current : Array(Number(shipment.seals_requested)).fill(''));
    }

    const rows = (proofResult.data || []) as Proof[];
    setPhotoWarning(null);
    const withUrls = await Promise.all(rows.map(async (proof) => {
      const { data, error } = await supabase.storage.from('driver-proofs').createSignedUrl(proof.storage_path, 3600);
      if (error) setPhotoWarning('A saved photograph preview is unavailable. Its record is still linked to this collection.');
      return { ...proof, signedUrl: data?.signedUrl };
    }));
    const local=await pendingPhotos(stop.id,session!.user.id);
    setProofs([...local.map(p=>({id:p.proofId!,proof_type:p.proofType as ProofType,storage_path:'',signedUrl:p.uri})),...withUrls]);
    setQrVerified(Boolean((stopResult.data as any)?.qr_verified_at));
    setCodeVerified(Boolean((stopResult.data as any)?.code_verified_at));
    invoiceLockedRef.current = Boolean(metaInvoice?.driverConfirmedAt);
    setInvoiceLocked(invoiceLockedRef.current);
    if (signatureResult.data) { setRecipientName((signatureResult.data as any).recipient_name || stop.customerName); setSignatureSaved(true); setSignatureAccepted(true); }
  }, [stop.id, stop.shipmentId]);

  /** Open the shipment with the customer's six-digit code instead of the scan. */
  const verifyCode = async (value: string) => {
    const digits = value.trim();
    if (digits.length !== 6) {
      Alert.alert('Six digits needed', 'Ask the customer for the six-digit code shown on this shipment in their app.');
      return;
    }
    setBusy('code');
    try {
      const { error } = await supabase.rpc('verify_driver_stop_code', { p_stop_id: stop.id, p_code: digits });
      if (error) throw error;
      setCodeVerified(true);
      setCode(digits);
      Alert.alert('Shipment opened', 'The code matches this shipment. Carry on with the handover.');
    } catch (e: any) {
      Alert.alert('Code did not match', e?.message || 'Check the code on the customer’s shipment and try again.');
    } finally { setBusy(null); }
  };

  async function readLoyalty(code?: string) {
    if (scanningLoyalty.current) return;
    scanningLoyalty.current = true;
    if (code !== undefined) setLoyaltyCamera(false);
    try {
      if (!session?.user.id) return;
      const userId = session.user.id;
      if (code !== undefined) await savePendingLoyalty(userId, stop.id, code.trim());
      const pending = await pendingLoyalty(userId, stop.id);
      if (pending) {
        setLoyaltyPending(true);
        setLoyalty(await syncPendingLoyalty(userId, stop.id));
        setLoyaltyPending(false);
      } else {
        const { data, error } = await supabase.rpc('loyalty_scan', { p_stop_id: stop.id, p_code: null });
        if (error) throw error;
        setLoyalty(data);
        setLoyaltyPending(false);
      }
    } catch (error: any) {
      const userId = session?.user.id;
      const saved = userId ? await pendingLoyalty(userId, stop.id).catch(() => null) : null;
      const rejected = error.code === 'P0001' || error.code === '42501';
      if (rejected && saved && userId) await clearPendingLoyalty(userId, stop.id).catch(() => undefined);
      setLoyaltyPending(Boolean(saved && !rejected));
      if (code !== undefined || rejected) Alert.alert('Loyalty scan not confirmed', saved && !rejected
        ? 'The scan is saved on this device. It will be checked before collection sync.'
        : error.message || 'Check the card and scan again.');
    } finally { scanningLoyalty.current = false; }
  }
  useEffect(() => { if (pickup) void readLoyalty(); }, [pickup, stop.id, session?.user.id]);
  const verifyQr=async(value:string)=>{if(!value.trim() || qrBusy.current)return;qrBusy.current=true;setScanning(false);setBusy('qr');try{const{error}=await supabase.rpc('verify_driver_stop_qr',{p_stop_id:stop.id,p_qr_token:qrToken(value)});if(error)throw error;setQrVerified(true);Alert.alert('Customer signature verified','The shipment QR matches this assigned stop.');}catch(e:any){Alert.alert('QR verification failed',e?.message||'Scan the customer shipment QR code again.');}finally{qrBusy.current=false;setBusy(null);}};

  useEffect(() => { (async () => {
    await load();
    const saved = await readCollectionJSON(session!.user.id,draftKey);
    if (saved) {
      try {
        const draft = saved;
        const needsReview=draftRequiresReview(draft,expectedInvoice.current);
        // Office corrections to a confirmed invoice always take precedence.
        if (!invoiceLockedRef.current && !needsReview) {
          if (Array.isArray(draft.items) && draft.items.length) setItems(draft.items);
          if (typeof draft.discount === 'string') setDiscount(draft.discount);
          if (typeof draft.taxRate === 'string') setTaxRate(draft.taxRate);
          if (typeof draft.currency === 'string') setCurrency(draft.currency);
          if (typeof draft.notes === 'string') setNotes(draft.notes);
        }
        if (draft.payment && !needsReview) restoredPayment.current=draft.payment;
        if (typeof draft.correction === 'string') setCorrection(draft.correction);
        if (typeof draft.sealsUsed === 'boolean') setSealsUsed(draft.sealsUsed);
        if (Array.isArray(draft.sealCodes)) setSealCodes(draft.sealCodes);
        if (sealConditions.includes(draft.sealCondition)) setSealCondition(draft.sealCondition);
        if (typeof draft.sealNotes === 'string') setSealNotes(draft.sealNotes);
        if(needsReview){setDraftConflict(draft);setLoadError('A saved device draft needs review against the current office invoice. It has been kept intact.');return;}
      } catch {
        setLoadError('The saved draft could not be read. Keep this app installed and ask the office for help.');
        // Do not enable the writer below: it would overwrite the damaged original.
        return;
      }
    }
    setDraftReady(true);
  })().catch(()=>setLoadError('Encrypted collection data could not be read. Keep this app and its data intact and contact the office.')); }, [draftKey, load]);

  useEffect(() => {
    if (!draftReady || completing.current || pendingState==='pending') return;
    const timer = setTimeout(() => { if (completing.current) return; void writeCollectionJSON(session!.user.id,draftKey, { items, discount, taxRate, currency, notes, correction, sealsUsed, sealCodes, sealCondition, sealNotes, payment:collectionDraftPayment(paymentFields.current?.read(),restoredPayment.current), expectedInvoice:expectedInvoice.current }).catch(()=>setLoadError('The phone could not save the encrypted draft. Keep this screen open and retry.')); }, 350);
    return () => clearTimeout(timer);
  }, [correction, currency, discount, draftKey, draftReady, pendingState, items, notes, sealCodes, sealCondition, sealNotes, sealsUsed, taxRate]);

  const resolveDraft = async (sendToOffice:boolean) => {
    if(!session?.user.id||!draftConflict||busy!==null)return;setBusy('draft-review');
    try {
      const payload=draftFinancialPayload(draftConflict);
      if(sendToOffice){const {error}=await supabase.rpc('report_collection_sync',{p_stop_id:stop.id,p_submission_id:'draft-review-'+requestId(),p_state:'failed',p_error_code:'DRAFT_CONFLICT',p_error_message:'Device draft differs from the current office invoice or has an unknown legacy version.',p_request:payload});if(error)throw error;Alert.alert('Office review requested','The device values were sent as unconfirmed evidence. No invoice amount was changed.');}
      else {await writeCollectionJSON(session.user.id,`driver-collection-archive:${session.user.id}:${stop.id}:draft-${requestId()}`,{invoice:payload,originalDraft:draftConflict,lastError:'Preserved while using the latest office invoice'});setDraftReady(false);await archiveRejectedCollection(session.user.id,stop.id);await load();await removeCollectionRecord(draftKey);paymentFields.current?.clear();restoredPayment.current=null;setDraftConflict(null);setLoadError(null);setDraftReady(true);setFinancialConfirmed(false);}
    }catch(error:any){Alert.alert('Draft remains on this device',error.message);}finally{setBusy(null);}
  };

  const reviewRejectedSubmission = async () => {
    if(!session?.user.id || busy!==null)return;
    setBusy('review');setDraftReady(false);
    try {
      const rejected=await pendingCollection(session.user.id,stop.id);
      const draft=await readCollectionJSON(session.user.id,draftKey);
      if(draft)await writeCollectionJSON(session.user.id,`driver-collection-archive:${session.user.id}:${stop.id}:draft-${requestId()}`,draft);
      await archiveRejectedCollection(session.user.id,stop.id);
      await load();await removeCollectionRecord(draftKey);
      paymentFields.current?.clear();restoredPayment.current=null;
      setDraftConflict(null);setCompletionError(null);setFinancialConfirmed(false);setDetailsConfirmed(false);setShowExtras(true);setDraftReady(true);
      Alert.alert('Review the latest invoice',`The previous device values are preserved in history. Their entered payment was ${rejected?.invoice.amountPaid ?? draft?.payment?.amount ?? 0}. Check the current invoice and recorded payments, then enter any money still needing to be recorded before completing the collection.`);
    }catch(error:any){setLoadError(error.message);Alert.alert('Review could not finish',error.message);}
    finally{setBusy(null);}
  };

  const saveCorrection = async () => {
    if (!correction.trim()) { Alert.alert('Nothing to save', 'Type the correction or collection note first.'); return; }
    setBusy('correction');
    try {
      const { error } = await supabase.rpc('driver_correct_goods_description', { p_stop_id: stop.id, p_correction: correction.trim() });
      if (error) throw error;
      setSavedCorrection(correction.trim());
      setCorrection('');
      Alert.alert('Correction saved', "Your note is stored alongside the customer's original description — the original is never overwritten.");
    } catch (e: any) { Alert.alert('Could not save correction', e?.message || 'Try again.'); }
    finally { setBusy(null); }
  };

  const saveSeals = async () => {
    const codes = sealCodes.map((c) => c.trim()).filter(Boolean);
    if (sealsUsed && codes.length === 0) { Alert.alert('Seal codes required', 'Enter the code stamped on every seal you fitted.'); return; }
    setBusy('seals');
    try {
      const { error } = await supabase.rpc('record_shipment_seals', {
        p_stop_id: stop.id,
        p_seals_used: sealsUsed,
        p_seal_count: codes.length,
        p_seal_codes: codes,
        p_condition: sealCondition,
        p_notes: sealNotes.trim() || null,
        p_photo_path: latestProof(proofs, 'seal')?.storage_path || null,
      });
      if (error) throw error;
      setSealsSaved(true);
      Alert.alert('Seals recorded', sealsUsed ? `${codes.length} seal code(s) saved to the shipment, invoice and delivery note.` : 'Recorded: no seals used.');
    } catch (e: any) {
      if (isNetworkError(e) || isMissingBackend(e)) {
        await enqueue({
          fn: 'record_shipment_seals',
          stopId: stop.id,
          args: {
            p_stop_id: stop.id, p_seals_used: sealsUsed, p_seal_count: codes.length,
            p_seal_codes: codes, p_condition: sealCondition, p_notes: sealNotes.trim() || null,
            p_photo_path: latestProof(proofs, 'seal')?.storage_path || null,
          },
        });
        // Treated as saved: the codes are on the drums either way, and blocking
        // the collection would strand the driver at the door over signal.
        setSealsSaved(true);
        Alert.alert('Seals saved on this phone', 'No signal — the codes will sync by themselves once you are back in coverage.');
      } else {
        Alert.alert('Could not record seals', e?.message || 'Try again.');
      }
    }
    finally { setBusy(null); }
  };

  const saveInvoice = async (confirm = false) => {
    if(!draftReady || loadError){Alert.alert('Review saved collection details','Resolve the saved device draft or refresh the current invoice before saving prices or payments.');return;}
    if (confirm && !financialConfirmed) { Alert.alert('Confirm the total','Check quantities, prices and the final total, then tick the financial confirmation.'); return; }
    if (busy !== null || completing.current || pendingState==='pending') return;
    const lineItems = items.map((item,index) => ({ itemId:item.itemId || `booking-line-${index}`, description:item.description.trim(), quantity:Number(item.quantity), unitPrice:Number(item.unitPrice) }));
    if (items.some(item => !item.unitPrice.trim()) || lineItems.some((item) => !item.description)) { Alert.alert('Invoice details required', 'Every line needs a description and a price. Enter 0 only for an agreed free item.'); return; }
    if (lineItems.some((item) => !Number.isFinite(item.quantity) || item.quantity <= 0 || !Number.isFinite(item.unitPrice) || item.unitPrice < 0)) { Alert.alert('Invoice details required', 'Every line needs a description, quantity and valid unit price.'); return; }

    Keyboard.dismiss();
    setScanning(false);
    const { amount: amountPaid, method: paymentMethod } = collectionDraftPayment(paymentFields.current?.read(),restoredPayment.current);
    if (loyaltyRedeem) { Alert.alert('Finish the collection to apply loyalty', 'Use Complete collection after checking payment.'); return; }
    const paymentOnly = invoiceLocked && confirm;
    const paid = Number(amountPaid || 0);
    if (amountPaid.trim() && (!Number.isFinite(paid) || paid < 0)) {
      Alert.alert('Check the amount paid', 'Enter what the customer handed over, or leave it blank if they paid nothing.');
      return;
    }

    const send = async () => {
      setBusy('invoice'); setPendingState('pending');
      try {
        if (!session?.user.id) throw new Error('Sign in before saving.');
        const data = await submitCollection(session.user.id, stop.id, {
          items: lineItems, discount: Number(discount || 0), taxRate: Number(taxRate || 0),
          currency, notes: notes.trim() || null, amountPaid: paid, paymentMethod: paymentMethod.trim(), confirm,
          validationVersion:2, quantitiesConfirmed:financialConfirmed,totalConfirmed:financialConfirmed,confirmedTotal:total.toFixed(2),expectedInvoice:expectedInvoice.current,
        });
        setPendingSave(false); setPendingState(null);
        expectedInvoice.current = (data as any)?.invoice || expectedInvoice.current;
        setInvoiceId((data as any)?.id || 'saved');
        if (confirm) setInvoiceLocked(true);
        // Payment is on the invoice now; clearing the box stops a second tap
        // recording the same money twice.
        paymentFields.current?.clear(); restoredPayment.current=null;
        Alert.alert(
          paymentOnly ? 'Payment recorded' : confirm ? 'Invoice confirmed' : 'Invoice saved',
          paymentOnly ? 'The payment has been synchronized with the office and the customer.' : confirm
            ? 'The office can see the confirmed invoice. The collection is still unfinished. Use Complete collection in the final step to record the handover.'
            : 'Prices saved. The collection is still unfinished. Review the total and use Complete collection in the final step.',
        );
      } catch (e: any) { const pending=session?.user.id ? await pendingCollection(session.user.id,stop.id).catch(()=>null) : null;setPendingSave(Boolean(pending));setPendingState(pending?(pending.state||'pending'):null); Alert.alert('Invoice not synchronized', e?.message || 'Please try again.'); }
      finally { setBusy(null); }
    };

    if (!confirm || paymentOnly) { await send(); return; }

    // Confirming is one-way for the driver, so it gets a deliberate second tap.
    Alert.alert(
      'Confirm this invoice?',
      `${invoiceSymbol(currency)}${total.toFixed(2)} total${paid > 0 ? `, ${invoiceSymbol(currency)}${paid.toFixed(2)} paid now` : ', nothing paid yet'}.\n\nOnce confirmed you cannot change it — only the office can.`,
      [{ text: 'Not yet', style: 'cancel' }, { text: 'Confirm', onPress: () => { void send(); } }],
    );
  };

  const takePhoto = async (proofType: ProofType) => {
    if (photoBusy.current || busy !== null || !session?.user.id) return;
    photoBusy.current=true;setScanning(false);Keyboard.dismiss();setBusy(proofType);
    try {
      const permission=await ImagePicker.requestCameraPermissionsAsync();
      if(!permission.granted){Alert.alert('Camera permission required','Allow camera access to photograph collection evidence.');return;}
      const result=await ImagePicker.launchCameraAsync({mediaTypes:['images'],quality:0.65,exif:false});
      if(result.canceled||!result.assets[0]?.uri)return;
      const photo=await queuePhoto({uri:result.assets[0].uri,proofType,stopId:stop.id,shipmentId:stop.shipmentId,driverId:session.user.id});
      setProofs(current=>[{id:photo.proofId!,proof_type:proofType,storage_path:'',signedUrl:photo.uri},...current]);
      setPhotoWarning('Photo saved on this phone. Upload pending.');
      const synced=await flushPhotoQueue();
      if(synced.uploaded){await refreshProofs();setPhotoWarning(synced.remaining?'Some photos still need synchronization.':null);}
    }catch(error:any){Alert.alert('Photo needs attention',error.message||'The photo could not be saved. Retake it before leaving.');}
    finally{photoBusy.current=false;setBusy(null);}
  };

  const complete = async () => {
    if (busy !== null || completing.current || pendingState==='pending') return;
    if (pickup && !draftReady) { setCompletionError('Review the saved device details before completing this collection.'); return; }
    // Scanning the QR already proved which shipment this is, so the six digits
    // are only asked for when nothing was scanned and no code was checked when
    // the shipment was opened.
    if (!unlocked && code.trim().length !== 6) {
      Alert.alert('Customer code required', 'Scan the customer QR code, or ask them for the six-digit code shown in their app.');
      return;
    }
    if (pickup && (!shipmentRow || !detailsConfirmed)) { setCompletionError('Check the customer, pickup address and goods, then tick the confirmation below.'); return; }
    if (!pickup && !signatureSaved) { Alert.alert('Recipient signature required', 'Ask the recipient to sign and save the signature before completing this delivery.'); return; }
    if (pickup && !financialConfirmed) { setCompletionError('Confirm the quantities and final invoice total before collecting.'); return; }
    if (pickup && loadError) { setCompletionError('Refresh the collection to load its current prices before completing.'); return; }
    const lineItems = items.map((item,index) => ({ itemId:item.itemId || `booking-line-${index}`, description:item.description.trim(), quantity:Number(item.quantity), unitPrice:Number(item.unitPrice) }));
    const payment = collectionDraftPayment(paymentFields.current?.read(),restoredPayment.current);
    if (pickup && (!lineItems.length || items.some(item => !item.unitPrice.trim()) || lineItems.some(item => !item.description || !Number.isFinite(item.quantity) || item.quantity <= 0 || !Number.isFinite(item.unitPrice) || item.unitPrice < 0)
      || !Number.isFinite(Number(payment.amount || 0)) || Number(payment.amount || 0) < 0)) {
      setCompletionError('Check each item description, quantity and price, and enter a valid amount paid before collecting.'); return;
    }
    if (pickup && loyaltyRedeem) {
      const amount = Number(payment.amount || 0);
      const paidBefore = Number(loyalty?.paidBefore || 0);
      const paidInFull = loyalty?.prepaidEligible === true && amount === 0;
      const cashInFull = paidBefore === 0 && amount === total && /^(cash|cash on collection)$/i.test(payment.method.trim());
      if (!paidInFull && !cashInFull) {
        setCompletionError('Enter the full discounted cash amount, or turn off the reward to keep it for a later shipment.');
        return;
      }
    }
    Keyboard.dismiss();
    setLoyaltyCamera(false);
    setScanning(false);
    completing.current = true;
    setBusy('complete');
    try {
      setCompletionError(null);
      if (pickup) {
        if (!session?.user.id) throw new Error('Sign in before completing.');
        const confirmed = await submitCollection(session.user.id, stop.id, {
          items:lineItems, discount:effectiveDiscount, loyaltyRedeem, taxRate:Number(taxRate || 0),
          currency, notes:notes.trim() || null, amountPaid:Number(payment.amount || 0),
          paymentMethod:payment.method.trim(), confirm:true, expectedInvoice:expectedInvoice.current,
          validationVersion:2,quantitiesConfirmed:financialConfirmed,totalConfirmed:financialConfirmed,confirmedTotal:total.toFixed(2),
        }, false, { detailsConfirmed, notes:notes.trim() || null });
        paymentFields.current?.clear(); restoredPayment.current=null;
        Alert.alert('Completed — synced','Server receipt: '+confirmed.completionReceiptId);
        setPendingSave(false); setPendingState(null);
      } else {
        const { error } = await supabase.rpc('complete_driver_handover', { p_stop_id: stop.id, p_customer_code: code.trim(), p_notes: notes.trim() || null });
        if (error) throw error;
      }
      await removeCollectionRecord(draftKey).catch(() => undefined);
      navigation.goBack();
    } catch (e: any) {
      completing.current = false;
      const pending=session?.user.id?await pendingCollection(session.user.id,stop.id).catch(()=>null):null;setPendingSave(Boolean(pending));setPendingState(pending?(pending.state||'pending'):null);
      setCompletionError(isMissingBackend(e) ? 'The office must apply the driver database update before this collection can be completed.' : e?.message || 'Could not save. Your request remains on this phone. Check your connection and retry.');
    }
    finally { setBusy(null); }
  };

  const saveSignature = async () => {
    if (!recipientName.trim()) { Alert.alert('Recipient name required', 'Enter the full name of the person receiving the packages.'); return; }
    if (!signatureSvg) { Alert.alert('Signature required', 'Ask the recipient to sign inside the box.'); return; }
    if (!signatureAccepted) { Alert.alert('Confirmation required', 'The recipient must confirm they received the listed packages.'); return; }
    setBusy('signature');
    try {
      const location = await getDriverLocation().catch(() => ({ point: null }));
      const { error } = await supabase.from('driver_signatures').upsert({
        shipment_id: stop.shipmentId, stop_id: stop.id, driver_id: session?.user.id,
        recipient_name: recipientName.trim(), signature_svg: signatureSvg,
        confirmation_accepted: true, latitude: location.point?.latitude ?? null,
        longitude: location.point?.longitude ?? null,
      }, { onConflict: 'stop_id' });
      if (error) throw error;
      setSignatureSaved(true);
      Alert.alert('Signature saved', 'The recipient signature is securely attached to this delivery.');
    } catch (e: any) {
      console.warn('Signature save failed', e?.message || e);
      Alert.alert('Signature not saved', 'Check your connection and try again.');
    } finally { setBusy(null); }
  };

  // Totals computed with the same helper the website, admin and customer use,
  // so the figure the driver reads out at the door is the figure on every
  // other screen rather than a fourth opinion.
  const effectiveDiscount = loyaltyRedeem ? Number(loyalty?.discount || 0) : Number(discount || 0);
  const { subtotal, tax, total } = calculateTotals({
    items: items.map((i) => ({
      description: i.description,
      quantity: Number(i.quantity) || 0,
      unitPrice: Number(i.unitPrice) || 0,
    })),
    discount: effectiveDiscount,
    taxRate: Number(taxRate) || 0,
    currency,
  });

  const photoButtons: Array<[ProofType, string]> = pickup
    ? [['pickup_departure', 'Goods leaving pickup'], ['depot_arrival', 'Goods arriving at depot']]
    : [['depot_departure', 'Goods leaving depot'], ['delivery_arrival', 'Goods at drop-off']];

  const sealPhoto = latestProof(proofs, 'seal');

  return (
    <ScrollView style={styles.safe} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}>
      <View style={styles.hero}><Text style={styles.stepEyebrow}>{pickup ? 'COLLECTION UNFINISHED' : 'DELIVERY HANDOVER'}</Text><Text style={styles.customer}>{stop.customerName}</Text><Text style={styles.ref}>{stop.trackingNumber}</Text><Text style={styles.draftNote}>{pickup ? 'Arrival recorded. Use Complete collection in the final step to save the handover and receive a server receipt.' : 'Arrival recorded. Finish the handover below.'}</Text></View>
      {photoWarning ? <Text style={styles.help}>{photoWarning}</Text> : null}

      {pickup && <View style={styles.card}>
        <Text style={styles.sectionTitle}>Loyalty Program</Text>
        <Text style={styles.help}>{loyalty?.scanned ? 'Card matched. The scan will count once the collection is confirmed.' : 'Ask the customer if they have a loyalty card. They can join in the customer app, or you can continue collecting.'}</Text>
        {loyaltyPending && <>
          <Text style={styles.help}>Scan pending sync. A stamp or discount can be confirmed once the card has been checked by the server.</Text>
          <Pressable accessibilityRole="button" style={styles.outline} onPress={() => void readLoyalty()}><Text style={styles.outlineText}>Retry loyalty scan</Text></Pressable>
          <Pressable accessibilityRole="button" style={styles.outline} onPress={() => {
            const userId = session?.user.id;
            if (!userId) return;
            void clearPendingLoyalty(userId, stop.id).then(() => setLoyaltyPending(false)).catch(() => Alert.alert('Cannot clear scan', 'Try again before completing the collection.'));
          }}><Text style={styles.outlineText}>Discard pending loyalty scan</Text></Pressable>
        </>}
        {loyaltyCamera ? <>
          <View style={styles.qrFrame}><CameraView style={StyleSheet.absoluteFill} barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={({ data }) => void readLoyalty(data)} /></View>
          <Pressable style={styles.outline} accessibilityRole="button" onPress={() => setLoyaltyCamera(false)}><Text style={styles.outlineText}>Close scanner</Text></Pressable>
        </> : !loyaltyPending && !loyalty?.scanned && <Pressable accessibilityRole="button" style={styles.outline} onPress={async () => {
          if (permission?.granted || (await requestPermission()).granted) { setScanning(false); setShowVerification(false); setLoyaltyCamera(true); }
        }}><Text style={styles.outlineText}>Scan loyalty card</Text></Pressable>}
        {loyalty?.ready && <Text style={styles.help}>20% reward ready. Apply it for full cash at collection or verified full advance payment. Advance payments may require an office refund.</Text>}
        {loyalty?.ready && invoiceLocked && <Text style={styles.help}>This invoice was already confirmed. Ask the office to review the reward before completing the collection.</Text>}
        {loyalty?.ready && Number(loyalty.paidBefore) > 0 && !loyalty.prepaidEligible && <Text style={styles.help}>The recorded payment does not qualify. The reward will stay available for a later eligible shipment.</Text>}
        {loyalty?.ready && Number(loyalty.discount) > 0 && (Number(loyalty.paidBefore || 0) === 0 || loyalty.prepaidEligible) && !invoiceLocked && Number(discount || 0) === 0 && <View style={styles.confirmRow}>
          <Switch accessibilityLabel="Apply loyalty reward" value={loyaltyRedeem} onValueChange={value => { setLoyaltyRedeem(value); setFinancialConfirmed(false); setShowExtras(true); }} disabled={busy !== null || pendingState === 'pending'} />
          <Text style={styles.confirmText}>Apply {invoiceSymbol(currency)}{Number(loyalty.discount).toFixed(2)} off shipping</Text>
        </View>}
      </View>}
      {pickup ? <View style={styles.card}><Text style={styles.sectionTitle}>Verify details → collect</Text><Text style={styles.help}>Check the name, pickup address and goods with the person handing them over. No customer app is required. Check quantities and prices before collecting. QR, codes and photos are optional. Record cash separately from the total charge.</Text><Pressable style={styles.outline} onPress={() => { setLoyaltyCamera(false); setShowVerification(!showVerification); }}><Text style={styles.outlineText}>{showVerification ? 'Hide optional QR / code' : 'Use QR / code (optional)'}</Text></Pressable></View> : null}
      {!pickup || showVerification ? <View style={styles.card}>
        <View style={styles.sectionHead}><Ionicons name="qr-code-outline" size={21} color={colors.primary}/><View style={{flex:1}}><Text style={styles.stepEyebrow}>STEP 1 · OPEN SHIPMENT</Text><Text style={styles.sectionTitle}>Verify the customer shipment QR</Text></View></View>
        {qrVerified || codeVerified ? <View style={styles.verified}><Ionicons name="shield-checkmark" size={24} color={colors.primary}/><Text style={styles.saved}>{qrVerified ? 'Correct shipment opened by QR — continue with the handover details below' : 'Shipment opened with the customer code — continue with the handover details below'}</Text></View> : <>
          <Text style={styles.help}>Ask the customer to open this shipment in their app and show its QR code. Scan it before handling or recording the goods.</Text>
          {permission?.granted && scanning ? <View style={styles.qrCamera}><CameraView style={StyleSheet.absoluteFill} barcodeScannerSettings={{barcodeTypes:['qr']}} onBarcodeScanned={({data})=>void verifyQr(data)}/><View style={styles.qrFrame}/></View> : <Pressable accessibilityRole="button" accessibilityLabel="Allow camera to scan customer QR" style={styles.outline} onPress={async () => { Keyboard.dismiss(); if (permission?.granted || (await requestPermission()).granted) setScanning(true); }}><Text style={styles.outlineText}>Scan customer QR</Text></Pressable>}
          <Text style={styles.orText}>OR ENTER THE QR TOKEN MANUALLY</Text>
          <TextInput style={styles.input} value={manualQr} onChangeText={setManualQr} placeholder="Customer shipment QR token"/>
          <Pressable accessibilityRole="button" accessibilityLabel="Verify customer shipment QR" style={[styles.primary, (!manualQr.trim() || busy==='qr') && styles.disabled]} onPress={()=>verifyQr(manualQr)} disabled={!manualQr.trim() || busy==='qr'}>{busy==='qr'?<ActivityIndicator color={colors.white}/>:<Text style={styles.primaryText}>Verify and open shipment</Text>}</Pressable>

          {/* Starting the collection by hand needs the code instead of the
              scan. Scanning already proves which shipment this is, so a driver
              who scanned is never asked for the code as well. */}
          <Text style={styles.orText}>OR START WITH THE CUSTOMER'S SIX-DIGIT CODE</Text>
          <TextInput
            style={styles.input}
            value={openCode}
            onChangeText={(v) => setOpenCode(v.replace(/\D/g, '').slice(0, 6))}
            placeholder="000000"
            placeholderTextColor={colors.textFaint}
            keyboardType="number-pad"
            maxLength={6}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Start collection with the customer code"
            style={[styles.outline, (openCode.length !== 6 || busy === 'code') && styles.disabled]}
            onPress={() => verifyCode(openCode)}
            disabled={openCode.length !== 6 || busy === 'code'}
          >
            {busy === 'code'
              ? <ActivityIndicator color={colors.primary} />
              : <Text style={styles.outlineText}>Start collection with code</Text>}
          </Pressable>
        </>}
      </View> : null}

      {!unlocked ? <View style={styles.lockedCard}><Ionicons name="lock-closed-outline" size={24} color={colors.textMuted}/><View style={{flex:1}}><Text style={styles.lockedTitle}>Shipment details are locked</Text><Text style={styles.lockedText}>Scan the customer's shipment QR above, or enter their six-digit code. The goods, invoice, seals and photos will then open.</Text></View></View> : <>

      {/* Everything the driver has to check against what is in front of them:
          where they are, who it is going to, and what is being shipped. */}
      {shipmentRow ? <View style={styles.card}>
        <View style={styles.sectionHead}><Ionicons name="cube-outline" size={21} color={colors.primary} /><View style={{flex:1}}><Text style={styles.stepEyebrow}>SHIPMENT DETAILS</Text><Text style={styles.sectionTitle}>Check these with the customer</Text></View></View>

        <View style={styles.detailBlock}>
          <Text style={styles.detailLabel}>COLLECTING FROM</Text>
          <Text style={styles.detailName}>{senderName(shipmentRow)}</Text>
          <Text style={styles.detailText}>{pickupAddress(shipmentRow)}</Text>
          {senderPhone(shipmentRow) !== 'No Phone' ? <Text style={styles.detailText}>{senderPhone(shipmentRow)}</Text> : null}
        </View>

        <View style={styles.detailBlock}>
          <Text style={styles.detailLabel}>DELIVERING TO</Text>
          <Text style={styles.detailName}>{receiverName(shipmentRow)}</Text>
          <Text style={styles.detailText}>{deliveryAddress(shipmentRow)}</Text>
          {receiverPhone(shipmentRow) !== 'No Phone' ? <Text style={styles.detailText}>{receiverPhone(shipmentRow)}</Text> : null}
        </View>

        {shippedItems(shipmentRow).length ? (
          <View style={styles.detailBlock}>
            <Text style={styles.detailLabel}>ITEMS BEING SHIPPED</Text>
            {shippedItems(shipmentRow).map((item, index) => (
              <View key={`${item.label}-${index}`} style={styles.detailItemRow}>
                <Text style={styles.detailText}>
                  {item.quantity ? `${item.quantity} × ` : ''}{item.label}
                </Text>
                {item.detail ? <Text style={styles.detailFaint}>{item.detail}</Text> : null}
              </View>
            ))}
          </View>
        ) : null}
      </View> : null}

      {pickup ? <View style={styles.card}>
        <View style={styles.sectionHead}><Ionicons name="document-text-outline" size={21} color={colors.primary}/><View style={{flex:1}}><Text style={styles.stepEyebrow}>STEP 2 · CHECK GOODS</Text><Text style={styles.sectionTitle}>Customer's goods description</Text></View></View>
        <Text style={styles.help}>Check the goods against what the customer declared. The original description stays on record — add a correction if anything differs.</Text>
        <View style={styles.descriptionBox}><Text style={styles.descriptionText}>{goodsDescription || 'No description was provided — add a collection note describing the goods.'}</Text></View>
        {savedCorrection ? <View style={styles.correctionBox}><Text style={styles.correctionLabel}>YOUR CORRECTION ON RECORD</Text><Text style={styles.descriptionText}>{savedCorrection}</Text></View> : null}
        <Label text={savedCorrection ? 'Update correction / collection note' : 'Correction or collection note (optional)'} />
        <TextInput style={[styles.input, styles.notes]} value={correction} onChangeText={setCorrection} multiline placeholder="e.g. Actually 3 drums not 2; TV box already dented on arrival…" placeholderTextColor={colors.textFaint} />
        <Pressable style={styles.outline} onPress={saveCorrection} disabled={busy === 'correction'}>{busy === 'correction' ? <ActivityIndicator color={colors.primary} /> : <Text style={styles.outlineText}>Save correction</Text>}</Pressable>
      </View> : null}

      {pickup ? <Pressable style={styles.outline} onPress={() => setShowExtras(!showExtras)}><Text style={styles.outlineText}>{showExtras ? 'Hide invoice, seals & photos' : 'Review prices, payment, seals & photos'}</Text></Pressable> : null}
      {loadError ? <Text style={styles.help}>Could not load collection details: {loadError}. Refresh before editing.</Text> : null}
      {loadError && !draftConflict && !pendingSave ? <Pressable style={styles.outline} disabled={busy!==null} onPress={()=>Alert.alert('Reload current invoice?','Device prices and payment values will be preserved in encrypted history. Check the latest invoice and enter any outstanding cash before completing.',[{text:'Cancel',style:'cancel'},{text:'Reload and review',onPress:()=>void reviewRejectedSubmission()}])}><Text style={styles.outlineText}>Reload and review current invoice</Text></Pressable> : null}
      {draftConflict?<View style={styles.card}><Text style={styles.sectionTitle}>Review saved device prices</Text><Text style={styles.help}>The current office invoice is shown above. These local values have not been applied over it.</Text>{(draftConflict.items||[]).map((item:any,i:number)=><Text key={i}>{item.description} × {item.quantity}: {item.unitPrice} each</Text>)}<Text>Cash entered locally: {draftConflict.payment?.amount||draftConflict.amountPaid||0}</Text><Pressable style={styles.outline} disabled={busy!==null||pendingState==='pending'} onPress={()=>void resolveDraft(false)}><Text style={styles.outlineText}>Keep latest office invoice; preserve local draft in history</Text></Pressable><Pressable style={styles.outline} disabled={busy!==null} onPress={()=>void resolveDraft(true)}><Text style={styles.outlineText}>Send local values for office review</Text></Pressable></View>:null}
      {pickup ? <View style={styles.confirmRow}><Switch value={financialConfirmed} onValueChange={setFinancialConfirmed} disabled={busy !== null || pendingState==='pending'}/><Text style={styles.confirmText}>I checked the item quantities and prices and confirm the final total of {invoiceSymbol(currency)}{total.toFixed(2)}. Zero-price items require office approval.</Text></View> : null}
      {pendingSave ? <View style={styles.card}><Text style={styles.help}>Pending Sync / failed submission. This collection is not confirmed complete without a server receipt. Review any error and retry the saved request.</Text><Pressable style={styles.outline} disabled={busy !== null} onPress={async () => { setBusy('invoice'); try { if (!session?.user.id) return; const result = await submitCollection(session.user.id, stop.id, {}, true); paymentFields.current?.clear(); restoredPayment.current=null; if (result?.completionReceiptId) { completing.current = true; await removeCollectionRecord(draftKey).catch(() => undefined); navigation.goBack(); return; } setPendingSave(false); setPendingState(null); await load(); Alert.alert('Collection synchronized','The saved prices and payment are now available to the office.'); } catch (e:any) { if(session?.user.id){const saved=await pendingCollection(session.user.id,stop.id).catch(()=>null);setPendingState(saved?.state||'pending');} Alert.alert('Submission not confirmed',e.message); } finally { setBusy(null); } }}><Text style={styles.outlineText}>Retry pending submission</Text></Pressable></View> : null}
      {pendingState==='failed' ? <Pressable style={styles.outline} disabled={busy!==null} onPress={()=>Alert.alert('Review rejected submission?','The rejected prices and cash values will be preserved in encrypted device history. Load the current office invoice and review it before submitting again.',[{text:'Cancel',style:'cancel'},{text:'Review latest invoice',onPress:()=>void reviewRejectedSubmission()}])}><Text style={styles.outlineText}>Review latest invoice and correct rejected submission</Text></Pressable> : null}
      {!pickup || showExtras ? <>
      {pickup ? <View style={styles.card}>
        <View style={styles.sectionHead}><Ionicons name="receipt-outline" size={21} color={colors.primary} /><Text style={styles.sectionTitle}>Collection invoice</Text></View>
        {invoiceLocked ? (
          <View>
            <Ionicons name="lock-closed" size={22} color={colors.primary} />
            <Text style={styles.saved}>
              Invoice confirmed and sent — {invoiceSymbol(currency)}{total.toFixed(2)}. Only admin or finance can change it now.
            </Text>
            <CollectionPaymentFields onDraft={payment => { restoredPayment.current=payment; if (session?.user.id && draftReady && !completing.current && pendingState!=='pending') void writeCollectionJSON(session.user.id,draftKey,{items,discount,taxRate,currency,notes,correction,sealsUsed,sealCodes,sealCondition,sealNotes,payment,expectedInvoice:expectedInvoice.current}).catch(()=>setLoadError('Payment draft could not be saved on this device.')); }} onFocus={() => setScanning(false)} ref={paymentFields} locked busy={busy !== null || pendingState==='pending'} onRecord={() => void saveInvoice(true)} />
          </View>
        ) : (
          <>
            <Text style={styles.help}>
              {serverPriced
                ? 'Prices came from the customer’s booking. Correct anything that does not match what you are actually collecting, then record what they paid.'
                : 'Build the invoice from what you are actually collecting, then record what the customer paid.'}
            </Text>

            {items.map((item,index) => <View key={index} style={styles.lineItem}>
              <View style={styles.lineHead}><Text style={styles.lineTitle}>Item {index+1}</Text>{items.length>1?<Pressable accessibilityLabel={`Remove item ${index+1}`} disabled={busy !== null || pendingState==='pending'} onPress={() => setItems((current)=>current.filter((_,i)=>i!==index))}><Ionicons name="trash-outline" size={18} color={colors.danger}/></Pressable>:null}</View>
              <Label text="Description" /><TextInput style={styles.input} editable={busy === null && pendingState!=='pending'} value={item.description} onChangeText={(value)=>setItems((current)=>current.map((row,i)=>i===index?{...row,description:value}:row))} multiline />
              <View style={styles.row}><View style={styles.flex}><Label text="Quantity" /><TextInput style={styles.input} editable={busy === null && pendingState!=='pending'} value={item.quantity} onChangeText={(value)=>setItems((current)=>current.map((row,i)=>i===index?{...row,quantity:value}:row))} keyboardType="decimal-pad" /></View><View style={styles.flex}><Label text="Unit price" /><TextInput style={styles.input} editable={busy === null && pendingState!=='pending'} value={item.unitPrice} onChangeText={(value)=>setItems((current)=>current.map((row,i)=>i===index?{...row,unitPrice:value}:row))} keyboardType="decimal-pad" placeholder="0.00" /></View></View>
            </View>)}

            <Pressable style={styles.addItem} disabled={busy !== null || pendingState==='pending'} onPress={()=>setItems((current)=>[...current,{itemId:requestId(),description:'',quantity:'1',unitPrice:''}])}><Ionicons name="add-circle-outline" size={18} color={colors.primary}/><Text style={styles.addItemText}>Add invoice item</Text></Pressable>

            <View style={styles.row}><View style={styles.flex}><Label text="Discount" /><TextInput style={styles.input} editable={!loyaltyRedeem && busy === null && pendingState!=='pending'} value={loyaltyRedeem ? effectiveDiscount.toFixed(2) : discount} onChangeText={setDiscount} keyboardType="decimal-pad" /></View><View style={styles.flex}><Label text="Tax %" /><TextInput style={styles.input} editable={busy === null && pendingState!=='pending'} value={taxRate} onChangeText={setTaxRate} keyboardType="decimal-pad" /></View><View style={styles.flex}><Label text="Currency" /><TextInput style={styles.input} editable={busy === null && pendingState!=='pending'} value={currency} onChangeText={setCurrency} autoCapitalize="characters" /></View></View>

            <View style={styles.totalsBox}>
              <View style={styles.totalsRow}><Text style={styles.totalsLabel}>Subtotal</Text><Text style={styles.totalsValue}>{invoiceSymbol(currency)}{subtotal.toFixed(2)}</Text></View>
              {effectiveDiscount > 0 ? <View style={styles.totalsRow}><Text style={styles.totalsLabel}>{loyaltyRedeem ? 'Loyalty discount' : 'Discount'}</Text><Text style={styles.totalsValue}>-{invoiceSymbol(currency)}{effectiveDiscount.toFixed(2)}</Text></View> : null}
              {tax > 0 ? <View style={styles.totalsRow}><Text style={styles.totalsLabel}>Tax</Text><Text style={styles.totalsValue}>{invoiceSymbol(currency)}{tax.toFixed(2)}</Text></View> : null}
              <View style={styles.totalsRow}><Text style={styles.totalsTotal}>Total</Text><Text style={styles.totalsTotal}>{invoiceSymbol(currency)}{total.toFixed(2)}</Text></View>
            </View>

            {/* Money at the door. Left blank when nothing was paid — the
                customer settles later from their own app, and the invoice
                simply stays unpaid. */}
            <CollectionPaymentFields onDraft={payment => { restoredPayment.current=payment; if (session?.user.id && draftReady && !completing.current && pendingState!=='pending') void writeCollectionJSON(session.user.id,draftKey,{items,discount,taxRate,currency,notes,correction,sealsUsed,sealCodes,sealCondition,sealNotes,payment,expectedInvoice:expectedInvoice.current}).catch(()=>setLoadError('Payment draft could not be saved on this device.')); }} onFocus={() => setScanning(false)} ref={paymentFields} locked={false} busy={busy !== null || pendingState==='pending'} onRecord={() => {}} />

            <Pressable style={styles.outline} onPress={() => saveInvoice(false)} disabled={busy !== null || pendingState==='pending'}>{busy === 'invoice' ? <ActivityIndicator color={colors.primary} /> : <Text style={styles.outlineText}>{invoiceId ? 'Save changes' : 'Save draft'}</Text>}</Pressable>
            <Pressable style={[styles.primary, busy === 'invoice' && styles.disabled]} onPress={() => saveInvoice(true)} disabled={busy !== null || pendingState==='pending'}><Text style={styles.primaryText}>Confirm invoice</Text></Pressable>
            <Text style={styles.lockedNote}>Confirming sends the invoice to the office and the customer, and closes it to you.</Text>
          </>
        )}
      </View> : null}

      {pickup ? <View style={styles.card}>
        <View style={styles.sectionHead}><Ionicons name="shield-outline" size={21} color={colors.primary} /><Text style={styles.sectionTitle}>Metal coded seals</Text></View>
        {sealsRequested > 0 ? <Text style={styles.helpStrong}>The customer paid for {sealsRequested} seal(s) — fit them and record every code.</Text> : <Text style={styles.help}>Record any metal coded seals fitted to drums, trunks or boxes.</Text>}
        <View style={styles.switchRow}><Text style={styles.switchLabel}>Seals used on this shipment</Text><Switch value={sealsUsed} onValueChange={(v) => { setSealsUsed(v); setSealsSaved(false); if (v && sealCodes.length === 0) setSealCodes(['']); }} trackColor={{ true: colors.primary }} /></View>
        {sealsUsed ? (
          <>
            {sealCodes.map((codeValue, index) => (
              <View key={index} style={styles.row}>
                <View style={styles.flex}>
                  <Label text={`Seal code ${index + 1}`} />
                  <TextInput style={styles.input} value={codeValue} autoCapitalize="characters" placeholder="e.g. ZS-04521"
                    onChangeText={(value) => { setSealsSaved(false); setSealCodes((current) => current.map((c, i) => i === index ? value : c)); }} />
                </View>
                {sealCodes.length > 1 ? <Pressable style={styles.removeSeal} onPress={() => setSealCodes((current) => current.filter((_, i) => i !== index))}><Ionicons name="trash-outline" size={18} color={colors.danger} /></Pressable> : null}
              </View>
            ))}
            <Pressable style={styles.addItem} disabled={busy !== null || pendingState==='pending'} onPress={() => setSealCodes((current) => [...current, ''])}><Ionicons name="add-circle-outline" size={18} color={colors.primary} /><Text style={styles.addItemText}>Add another seal code</Text></Pressable>
            <Label text="Seal condition" />
            <View style={styles.chipRow}>{sealConditions.map((c) => (
              <Pressable key={c} style={[styles.chip, sealCondition === c && styles.chipActive]} onPress={() => { setSealCondition(c); setSealsSaved(false); }}>
                <Text style={[styles.chipText, sealCondition === c && styles.chipTextActive]}>{c}</Text>
              </Pressable>
            ))}</View>
            <Label text="Seal notes (optional)" />
            <TextInput style={styles.input} value={sealNotes} onChangeText={(v) => { setSealNotes(v); setSealsSaved(false); }} placeholder="Anything unusual about the seals" placeholderTextColor={colors.textFaint} />

          </>
        ) : null}
            <Pressable style={[styles.photoButton, sealPhoto && styles.photoDone, { minHeight: 90 }]} onPress={() => takePhoto('seal')} disabled={busy !== null}>
              {sealPhoto?.signedUrl ? <Image source={{ uri: sealPhoto.signedUrl }} style={styles.thumbnail} /> : <Ionicons name="camera" size={23} color={colors.textMuted} />}
              <Text style={styles.photoLabel}>{sealPhoto ? 'Retake seal photo' : 'Photograph the seal codes'}</Text>
            </Pressable>
        <Pressable style={styles.primary} onPress={saveSeals} disabled={busy === 'seals'}>{busy === 'seals' ? <ActivityIndicator color={colors.white} /> : <Text style={styles.primaryText}>{sealsSaved ? 'Update seal record' : 'Record seals'}</Text>}</Pressable>
        {sealsSaved ? <Text style={styles.saved}>Seal record saved</Text> : null}
      </View> : null}

      <View style={styles.card}>
        <View style={styles.sectionHead}><Ionicons name="camera-outline" size={21} color={colors.primary} /><Text style={styles.sectionTitle}>Proof of goods</Text></View>
        <Text style={styles.help}>Photographs are timestamped, linked to this run and stop, visible to admins, and automatically deleted 48 hours after a verified delivery.</Text>
        <Pressable disabled={busy !== null} style={styles.proofPreview} onPress={() => takePhoto(photoButtons[0][0])}>
          <Image source={latestProof(proofs, photoButtons[0][0])?.signedUrl ? { uri: latestProof(proofs, photoButtons[0][0])!.signedUrl! } : collectionBoxesImage} style={styles.proofImage} />
          <View style={styles.cameraBadge}><Ionicons name="camera" size={18} color={colors.white} /></View>
        </Pressable>
        <View style={styles.photoGrid}>{photoButtons.map(([type, label]) => {
          const proof = latestProof(proofs, type);
          return <Pressable key={type} style={[styles.photoButton, proof && styles.photoDone]} onPress={() => takePhoto(type)} disabled={busy !== null}>
            {proof?.signedUrl ? <Image source={{ uri: proof.signedUrl }} style={styles.thumbnail} /> : <Ionicons name="camera" size={25} color={proof ? colors.primary : colors.textMuted} />}
            <Text style={styles.photoLabel}>{proof ? `Retake: ${label}` : label}</Text>
          </Pressable>;
        })}</View>
      </View>

      {!pickup ? <View style={styles.card}>
        <View style={styles.sectionHead}><Ionicons name="create-outline" size={21} color={colors.primary} /><Text style={styles.sectionTitle}>Recipient signature</Text></View>
        <Text style={styles.help}>The recipient signs for the packages listed on this delivery. Do not photograph their identity document.</Text>
        <Label text="Received by" />
        <TextInput style={styles.input} value={recipientName} onChangeText={(value) => { setRecipientName(value); setSignatureSaved(false); }} placeholder="Recipient full name" placeholderTextColor={colors.textFaint} />
        {signatureSaved ? <View style={styles.verified}><Ionicons name="shield-checkmark" size={23} color={colors.primary} /><Text style={styles.saved}>Signature captured securely</Text></View> : <SignaturePad onChange={(value) => { setSignatureSvg(value); setSignatureSaved(false); }} />}
        <Pressable style={styles.confirmRow} onPress={() => { setSignatureAccepted((value) => !value); setSignatureSaved(false); }}><Ionicons name={signatureAccepted ? 'checkbox' : 'square-outline'} size={22} color={signatureAccepted ? colors.primary : colors.textMuted} /><Text style={styles.confirmText}>I confirm that I received the packages listed above.</Text></Pressable>
        {!signatureSaved ? <Pressable style={[styles.primary, busy === 'signature' && styles.disabled]} onPress={saveSignature} disabled={busy === 'signature'}>{busy === 'signature' ? <ActivityIndicator color={colors.white} /> : <Text style={styles.primaryText}>Save recipient signature</Text>}</Pressable> : null}
      </View> : null}

      </> : null}
      <View style={styles.card}>
        <Text style={styles.stepEyebrow}>FINAL STEP · HANDOVER</Text>
        <Text style={styles.sectionTitle}>{pickup ? 'Ready to mark collected?' : 'Enter the customer code'}</Text>
        {pickup ? <View style={styles.confirmRow}><Switch accessibilityLabel="Customer, address and goods checked" value={detailsConfirmed} onValueChange={setDetailsConfirmed}/><Text style={styles.confirmText}>I have checked the customer, pickup address and goods, and have received the goods.</Text></View> : <>
          <Text style={styles.help}>Ask the recipient for their delivery code if it has not already been verified.</Text>
          <TextInput style={[styles.input, styles.code]} value={code} onChangeText={(value) => setCode(value.replace(/\D/g, '').slice(0, 6))} keyboardType="number-pad" maxLength={6} placeholder="000000" />
        </>}
        {pickup && sealsRequested > 0 && !sealsSaved ? <Text style={styles.helpStrong}>This booking includes {sealsRequested} seals. If they cannot be fitted or recorded, explain in the driver notes for the office.</Text> : null}
        <Label text="Driver notes (optional)" /><TextInput style={[styles.input, styles.notes]} editable={busy === null && pendingState!=='pending'} value={notes} onChangeText={setNotes} multiline />
        {pickup ? <Text style={styles.help}>This saves and confirms the current prices and any payment before marking collected. Only the office can change confirmed prices.</Text> : null}
        {completionError ? <Text accessibilityRole="alert" style={styles.helpStrong}>{completionError}</Text> : null}
        <Pressable style={[styles.primary, busy !== null && styles.disabled]} onPress={complete} disabled={busy !== null || pendingState==='pending'}>{busy === 'complete' ? <ActivityIndicator color={colors.white} /> : <Text style={styles.primaryText}>{pickup ? 'Save prices & mark collected' : 'Verify code & mark delivered'}</Text>}</Pressable>
      </View>  </>}
    </ScrollView>
  );
}

function Label({ text }: { text: string }) { return <Text style={styles.label}>{text}</Text>; }
const styles = StyleSheet.create({
  safe:{flex:1,backgroundColor:colors.bg},content:{padding:spacing.lg,gap:spacing.md,paddingBottom:48},hero:{paddingBottom:spacing.sm},stepEyebrow:{fontSize:9.5,fontWeight:'900',color:colors.primary,letterSpacing:.8,marginBottom:3},title:{fontSize:22,fontWeight:'800',color:colors.text},customer:{fontSize:16,fontWeight:'700',color:colors.text,marginTop:4},ref:{fontSize:12,fontWeight:'700',color:colors.primary,marginTop:2},draftNote:{fontSize:10.5,color:colors.textMuted,marginTop:5},card:{backgroundColor:colors.surface,borderWidth:1,borderColor:colors.border,borderRadius:radius.lg,padding:spacing.lg,gap:spacing.sm},lockedCard:{backgroundColor:'#F4F6F8',borderWidth:1,borderColor:colors.border,borderRadius:radius.lg,padding:spacing.lg,flexDirection:'row',alignItems:'center',gap:spacing.md},lockedTitle:{fontSize:14,fontWeight:'800',color:colors.text},lockedText:{fontSize:11.5,lineHeight:17,color:colors.textMuted,marginTop:3},sectionHead:{flexDirection:'row',alignItems:'center',gap:spacing.sm},sectionTitle:{fontSize:16,fontWeight:'800',color:colors.text},help:{fontSize:12,lineHeight:17,color:colors.textMuted,marginBottom:4},helpStrong:{fontSize:12,lineHeight:17,color:colors.amber,fontWeight:'800',marginBottom:4},orText:{fontSize:9.5,fontWeight:'900',letterSpacing:.7,color:colors.textMuted,textAlign:'center',marginTop:4},label:{fontSize:11,fontWeight:'700',color:colors.textMuted,marginTop:4},input:{borderWidth:1,borderColor:colors.border,borderRadius:radius.sm,backgroundColor:colors.bg,paddingHorizontal:12,paddingVertical:10,color:colors.text,fontSize:14},row:{flexDirection:'row',gap:spacing.sm},flex:{flex:1},primary:{backgroundColor:colors.primary,borderRadius:radius.sm,paddingVertical:13,alignItems:'center',marginTop:4},primaryText:{color:colors.white,fontWeight:'800',fontSize:13},outline:{borderWidth:1.5,borderColor:colors.primary,borderRadius:radius.sm,paddingVertical:11,alignItems:'center',marginTop:4},outlineText:{color:colors.primary,fontWeight:'800',fontSize:13},saved:{textAlign:'center',color:colors.primary,fontWeight:'700',fontSize:12},proofPreview:{height:190,borderRadius:radius.md,overflow:'hidden',position:'relative'},proofImage:{width:'100%',height:'100%'},cameraBadge:{position:'absolute',right:10,bottom:10,width:38,height:38,borderRadius:19,backgroundColor:'rgba(15,23,42,.72)',alignItems:'center',justifyContent:'center'},photoGrid:{flexDirection:'row',gap:spacing.sm},photoButton:{flex:1,minHeight:120,borderWidth:1,borderStyle:'dashed',borderColor:colors.border,borderRadius:radius.md,alignItems:'center',justifyContent:'center',padding:spacing.sm,overflow:'hidden'},photoDone:{borderColor:colors.primary,backgroundColor:colors.primarySoft},thumbnail:{width:'100%',height:72,borderRadius:radius.sm,marginBottom:5},photoLabel:{fontSize:11,fontWeight:'700',color:colors.textMuted,textAlign:'center'},code:{fontSize:26,fontWeight:'800',letterSpacing:8,textAlign:'center'},notes:{minHeight:68,textAlignVertical:'top'},disabled:{opacity:.55},confirmRow:{flexDirection:'row',alignItems:'flex-start',gap:8,paddingVertical:6},confirmText:{flex:1,color:colors.text,fontSize:12,lineHeight:17,fontWeight:'600'},
  lineItem:{borderWidth:1,borderColor:colors.border,borderRadius:radius.md,padding:spacing.sm,gap:4},lineHead:{flexDirection:'row',justifyContent:'space-between',alignItems:'center'},lineTitle:{fontSize:11,fontWeight:'800',color:colors.textMuted},addItem:{flexDirection:'row',alignItems:'center',justifyContent:'center',gap:6,paddingVertical:8},addItemText:{fontSize:12,fontWeight:'800',color:colors.primary},
  lockedPrice:{fontSize:12,fontWeight:'800',color:colors.text},lockedRow:{flexDirection:'row',alignItems:'center',gap:6,marginTop:2},lockedNote:{flex:1,fontSize:11,color:colors.textMuted,lineHeight:15},
  detailBlock:{borderTopWidth:StyleSheet.hairlineWidth,borderTopColor:colors.border,paddingTop:spacing.sm,gap:2},
  detailLabel:{fontSize:10,fontWeight:'800',color:colors.textMuted,letterSpacing:0.6},
  detailName:{fontSize:15,fontWeight:'800',color:colors.text},
  detailText:{fontSize:13,color:colors.text,lineHeight:18},
  detailFaint:{fontSize:11,color:colors.textMuted,lineHeight:15},
  detailItemRow:{paddingVertical:2},
  totalsBox:{borderTopWidth:StyleSheet.hairlineWidth,borderTopColor:colors.border,paddingTop:spacing.sm,gap:4,marginTop:spacing.xs},
  totalsRow:{flexDirection:'row',justifyContent:'space-between',alignItems:'center'},
  totalsLabel:{fontSize:12,color:colors.textMuted},
  totalsValue:{fontSize:12,color:colors.text,fontWeight:'600'},
  totalsTotal:{fontSize:15,color:colors.text,fontWeight:'800'},
  descriptionBox:{backgroundColor:colors.bg,borderWidth:1,borderColor:colors.border,borderRadius:radius.md,padding:spacing.md},descriptionText:{fontSize:13,lineHeight:19,color:colors.text},correctionBox:{backgroundColor:'#fffbeb',borderWidth:1,borderColor:'#fcd34d',borderRadius:radius.md,padding:spacing.md},correctionLabel:{fontSize:9.5,fontWeight:'800',color:'#b45309',letterSpacing:.5,marginBottom:3},
  switchRow:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:spacing.md},switchLabel:{fontSize:13,fontWeight:'700',color:colors.text},removeSeal:{alignSelf:'flex-end',padding:10},chipRow:{flexDirection:'row',gap:spacing.sm,flexWrap:'wrap'},chip:{borderWidth:1,borderColor:colors.border,borderRadius:radius.pill,paddingHorizontal:13,paddingVertical:7,backgroundColor:colors.bg},chipActive:{backgroundColor:colors.primary,borderColor:colors.primary},chipText:{fontSize:12,fontWeight:'700',color:colors.textMuted,textTransform:'capitalize'},chipTextActive:{color:colors.white},
  qrCamera:{height:220,borderRadius:radius.md,overflow:'hidden',backgroundColor:'#000'},qrFrame:{position:'absolute',width:150,height:150,borderWidth:3,borderColor:'#fff',borderRadius:radius.md,alignSelf:'center',top:35},verified:{flexDirection:'row',alignItems:'center',justifyContent:'center',gap:8,padding:spacing.md},
});
