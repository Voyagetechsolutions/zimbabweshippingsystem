import { doorDeliveryFee } from '@/utils/bookingRules';
import React, { useState, useEffect } from 'react';
import TabHeader from '@/components/admin/TabHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Package,
  Truck,
  User,
  MapPin,
  CreditCard,
  CalendarClock,
  CheckCircle2,
  AlertCircle,
  Info,
  Phone,
  Mail,
  Loader2,
  Plus,
  Trash2,
} from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { supabase } from '@/integrations/supabase/client';
import { useAdminCountry } from '@/contexts/AdminCountryContext';
import { getRouteForPostalCode, irelandCities, initializeRouteCache } from '@/utils/postalCodeUtils';
import {
  fetchCollectionOffer,
  reconcileChoice,
  EMPTY_OFFER,
  type CollectionOffer,
} from '@/utils/collectionOptions';
import { useBusinessConfiguration } from '@/hooks/useBusinessConfiguration';

interface FormData {
  // Sender Details
  senderFirstName: string;
  senderLastName: string;
  senderEmail: string;
  senderPhone: string;
  senderPhone2: string;
  pickupAddress: string;
  pickupCity: string;
  pickupPostcode: string;

  // Receiver Details
  receiverName: string;
  receiverPhone: string;
  receiverPhone2: string;
  deliveryAddress: string;
  deliveryCity: string;

  // Shipment Items
  drumQuantity: number;
  boxesDescription: string;
  wantMetalSeal: boolean;
  sealOption: 'have' | 'need';
  sealCodes: string[];
  sealQuantity: number;
  doorToDoor: boolean;

  // Payment
  paymentMethod: 'standard' | 'cashOnCollection' | 'payOnArrival';

  // Admin notes
  adminNotes: string;
  bookingSource: string;
}

const ManualBookingTab: React.FC = () => {
  const {config:business,loading:businessLoading,error:businessError}=useBusinessConfiguration();
  const { toast } = useToast();
  const { selectedCountry } = useAdminCountry();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [collectionRoute, setCollectionRoute] = useState<string | null>(null);
  // Every collection this route still has open, and which one was picked.
  // `collectionDate` stays the single string the booking payload has always used.
  const [collectionOffer, setCollectionOffer] = useState<CollectionOffer>(EMPTY_OFFER);
  const [chosenDateId, setChosenDateId] = useState<string | null>(null);
  const [loadingSchedule, setLoadingSchedule] = useState(false);
  const chosenCollection = reconcileChoice(collectionOffer.options, chosenDateId);
  const collectionDate = chosenCollection?.label ?? null;
  const [bookingSuccess, setBookingSuccess] = useState(false);
  const [trackingNumber, setTrackingNumber] = useState('');
  const cataloguePrice=(id:string)=>{const item=business.catalogue.find((row)=>row.id===id);return Number(selectedCountry==='Ireland'?item?.priceIE:item?.priceUK)||0;};
  const getDrumPrice=(_quantity:number)=>cataloguePrice('plastic_drum');
  const sealPrice=cataloguePrice('seal');


  const [formData, setFormData] = useState<FormData>({
    senderFirstName: '',
    senderLastName: '',
    senderEmail: '',
    senderPhone: '',
    senderPhone2: '',
    pickupAddress: '',
    pickupCity: '',
    pickupPostcode: '',
    receiverName: '',
    receiverPhone: '',
    receiverPhone2: '',
    deliveryAddress: '',
    deliveryCity: '',
    drumQuantity: 1,
    boxesDescription: '',
    wantMetalSeal: false,
    sealOption: 'need',
    sealCodes: [''],
    sealQuantity: 1,
    doorToDoor: false,
    paymentMethod: 'standard',
    adminNotes: '',
    bookingSource: 'WhatsApp',
  });

  const DOOR_TO_DOOR_PRICE=doorDeliveryFee(selectedCountry,business.fees);
  const updateField = (field: keyof FormData, value: any) => {
    setFormData(prev => ({ ...prev, [field]: value }));
  };

  /**
   * Which route covers this address, and which of its collections are open.
   *
   * One RPC in place of three chained `.single()` queries guessing at the
   * " ROUTE" suffix. `.single()` errors on anything but exactly one row, so
   * that shape could only ever surface a single date — the same reason a
   * customer taking a phone booking could not be offered next month's van.
   */
  const fetchCollectionSchedule = async (postcodeOrCity: string) => {
    if (!postcodeOrCity || postcodeOrCity.length < 2) {
      setCollectionRoute(null);
      setCollectionOffer(EMPTY_OFFER);
      return;
    }

    const isIreland = selectedCountry === 'Ireland';

    setLoadingSchedule(true);
    try {
      await initializeRouteCache();
      const route = getRouteForPostalCode(formData.pickupPostcode, selectedCountry, formData.pickupCity);

      if (!route) {
        setCollectionRoute(null);
        setCollectionOffer(EMPTY_OFFER);
        return;
      }

      const offer = await fetchCollectionOffer(route);
      setCollectionRoute(offer.route || route);
      setCollectionOffer(offer);
      setChosenDateId((prev) => (offer.options.some((o) => o.id === prev) ? prev : null));
    } catch (error) {
      console.error('Could not load the collection dates for this address:', error);
      setCollectionOffer(EMPTY_OFFER);
    } finally {
      setLoadingSchedule(false);
    }
  };

  // Initialize route cache on component mount
  useEffect(() => {
    initializeRouteCache();
  }, []);

  // City/address edits never select a different route.
  useEffect(() => { fetchCollectionSchedule(selectedCountry === 'Ireland' ? formData.pickupCity : formData.pickupPostcode); }, [formData.pickupPostcode, formData.pickupCity, selectedCountry]);

  const calculateBaseTotal = () => {
    let total = 0;
    if (formData.drumQuantity > 0) {
      const drumPrice = getDrumPrice(formData.drumQuantity);
      total = formData.drumQuantity * drumPrice;
    }
    // Metal coded seal — charged only when we supply seals (not customer's own)
    if (formData.wantMetalSeal && formData.sealOption === 'need' && formData.sealQuantity > 0) {
      total += formData.sealQuantity * sealPrice;
    }
    if (formData.doorToDoor) {
      total += DOOR_TO_DOOR_PRICE;
    }
    return total;
  };

  const calculateFinalTotal = () => {
    const baseTotal = calculateBaseTotal();

    if (formData.paymentMethod === 'payOnArrival') {
      return baseTotal * (1 + business.fees.payOnArrivalPremiumPercent / 100);
    }
    return baseTotal;
  };

  const resetForm = () => {
    setFormData({
      senderFirstName: '',
      senderLastName: '',
      senderEmail: '',
      senderPhone: '',
      senderPhone2: '',
      pickupAddress: '',
      pickupCity: '',
      pickupPostcode: '',
      receiverName: '',
      receiverPhone: '',
      receiverPhone2: '',
      deliveryAddress: '',
      deliveryCity: '',
      drumQuantity: 1,
      boxesDescription: '',
      wantMetalSeal: false,
      sealOption: 'need',
      sealCodes: [''],
      sealQuantity: 1,
      doorToDoor: false,
      paymentMethod: 'standard',
      adminNotes: '',
      bookingSource: 'WhatsApp',
    });
    setCollectionRoute(null);
    setCollectionOffer(EMPTY_OFFER);
    setChosenDateId(null);
    setBookingSuccess(false);
    setTrackingNumber('');
  };

  const handleSubmit = async () => {
    // Validation
    if (!formData.senderFirstName || !formData.senderLastName || !formData.senderPhone) {
      toast({
        title: 'Missing Information',
        description: 'Please fill in sender name and phone number.',
        variant: 'destructive',
      });
      return;
    }

    if (!formData.pickupAddress || !formData.pickupCity) {
      toast({
        title: 'Missing Information',
        description: 'Please fill in pickup address and city.',
        variant: 'destructive',
      });
      return;
    }

    if (!formData.receiverName || !formData.receiverPhone || !formData.deliveryCity) {
      toast({
        title: 'Missing Information',
        description: 'Please fill in receiver details.',
        variant: 'destructive',
      });
      return;
    }

    if (formData.drumQuantity < 1 && !formData.boxesDescription) {
      toast({
        title: 'Missing Items',
        description: 'Please add at least drums or boxes to the shipment.',
        variant: 'destructive',
      });
      return;
    }

    setIsSubmitting(true);

    try {
      const timestamp = Date.now().toString();
      const newTrackingNumber = `ZSN${timestamp.slice(-8)}`;
      const receiptNumber = `RCP-${timestamp.slice(-10)}`;
      const finalAmount = calculateFinalTotal();

      const shipmentMetadata = {
        sender: {
          firstName: formData.senderFirstName,
          lastName: formData.senderLastName,
          email: formData.senderEmail,
          phone: formData.senderPhone,
          phone2: formData.senderPhone2,
          address: formData.pickupAddress,
          city: formData.pickupCity,
          postcode: formData.pickupPostcode,
          country: selectedCountry
        },
        recipient: {
          name: formData.receiverName,
          phone: formData.receiverPhone,
          phone2: formData.receiverPhone2,
          address: formData.deliveryAddress,
          city: formData.deliveryCity,
          country: 'Zimbabwe'
        },
        items: {
          drums: formData.drumQuantity > 0 ? {
            quantity: formData.drumQuantity,
            pricePerDrum: getDrumPrice(formData.drumQuantity),
            totalPrice: formData.drumQuantity * getDrumPrice(formData.drumQuantity)
          } : null,
          boxes: formData.boxesDescription ? {
            description: formData.boxesDescription
          } : null,
          addOns: {
            metalSeal: formData.wantMetalSeal,
            metalSealOption: formData.wantMetalSeal ? formData.sealOption : null,
            metalSealCodes: formData.wantMetalSeal && formData.sealOption === 'have'
              ? formData.sealCodes.map(c => c.trim()).filter(Boolean) : [],
            metalSealQuantity: formData.wantMetalSeal
              ? (formData.sealOption === 'need' ? formData.sealQuantity : formData.sealCodes.map(c => c.trim()).filter(Boolean).length)
              : 0,
            doorToDoor: formData.doorToDoor,
            doorToDoorPrice: formData.doorToDoor ? DOOR_TO_DOOR_PRICE : 0
          }
        },
        pricing: {
          baseAmount: calculateBaseTotal(),
          finalAmount: finalAmount,
          paymentMethod: formData.paymentMethod
        },
        collection: {
          route: collectionRoute,
          date: collectionDate,
          dateId: chosenCollection?.id ?? null,
          periodId: chosenCollection?.periodId ?? null,
          period: chosenCollection?.period ?? null,
        },
        admin: {
          manualBooking: true,
          bookingSource: formData.bookingSource,
          notes: formData.adminNotes,
          createdBy: 'admin'
        }
      };

      // Create shipment
      const { data: shipmentData, error: shipmentError } = await supabase
        .from('shipments')
        .insert({
          tracking_number: newTrackingNumber,
          user_id: null,
          origin: `${formData.pickupCity}, ${selectedCountry}`,
          destination: `${formData.deliveryCity}, Zimbabwe`,
          status: 'pending',
          metadata: shipmentMetadata,
          can_modify: true,
          can_cancel: true
        })
        .select()
        .single();

      if (shipmentError) throw shipmentError;

      // Create payment record
      await supabase
        .from('payments')
        .insert({
          shipment_id: shipmentData.id,
          user_id: null,
          amount: finalAmount,
          currency: 'GBP',
          payment_method: formData.paymentMethod,
          payment_status: 'pending',
          transaction_id: `TXN-${timestamp.slice(-8)}`
        });

      // Create receipt
      await supabase
        .from('receipts')
        .insert({
          shipment_id: shipmentData.id,
          receipt_number: receiptNumber,
          sender_details: shipmentMetadata.sender,
          recipient_details: shipmentMetadata.recipient,
          shipment_details: shipmentMetadata.items,
          payment_info: shipmentMetadata.pricing,
          collection_info: shipmentMetadata.collection,
          status: 'pending'
        });

      setTrackingNumber(newTrackingNumber);
      setBookingSuccess(true);

      toast({
        title: 'Booking Created',
        description: `Tracking number: ${newTrackingNumber}`,
      });

    } catch (error: any) {
      console.error('Error creating booking:', error);
      toast({
        title: 'Booking Failed',
        description: error.message || 'Something went wrong. Please try again.',
        variant: 'destructive',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  if(businessLoading||businessError||!business.catalogue.length)return <Card><CardContent className="p-8 text-center">{businessLoading?'Loading current catalogue…':businessError||'Current catalogue unavailable.'}</CardContent></Card>;
  if (bookingSuccess) {
    return (
      <Card className="max-w-2xl mx-auto">
        <CardContent className="pt-6">
          <div className="text-center space-y-4">
            <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mx-auto">
              <CheckCircle2 className="h-8 w-8 text-green-600" />
            </div>
            <h2 className="text-2xl font-bold text-green-800">Booking Created Successfully!</h2>
            <div className="bg-gray-50 rounded-lg p-4">
              <p className="text-sm text-gray-600">Tracking Number</p>
              <p className="text-2xl font-mono font-bold text-gray-900">{trackingNumber}</p>
            </div>
            <div className="space-y-2 text-sm text-gray-600">
              <p><strong>Customer:</strong> {formData.senderFirstName} {formData.senderLastName}</p>
              <p><strong>Phone:</strong> {formData.senderPhone}</p>
              <p><strong>Route:</strong> {collectionRoute || 'Not assigned'}</p>
              <p><strong>Collection Date:</strong> {collectionDate || 'To be confirmed'}</p>
              <p><strong>Total:</strong> £{calculateFinalTotal().toFixed(2)}</p>
            </div>
            <Button onClick={resetForm} className="mt-4">
              Create Another Booking
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <TabHeader
        title="Manual Booking"
        description={`Create a booking for ${selectedCountry} (WhatsApp/Phone orders)`}
        actions={
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 border border-gray-200 dark:border-gray-700">
            <span>{selectedCountry === 'Ireland' ? '🇮🇪' : '🇬🇧'}</span>
            {selectedCountry}
          </span>
        }
      />

      {/* Info Banner */}
      <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 rounded-md p-3">
        <div className="flex items-start gap-2">
          <Info className="h-4 w-4 text-amber-600 dark:text-amber-400 mt-0.5 shrink-0" />
          <p className="text-xs text-amber-900 dark:text-amber-200">
            Use this form to enter bookings received via WhatsApp, phone calls, or other channels.
            The booking source will be recorded for tracking purposes.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Left Column - Sender & Receiver */}
        <div className="space-y-4">
          {/* Sender Details */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <User className="h-5 w-5 text-blue-600" />
                Sender Details
              </CardTitle>
              <CardDescription>Customer pickup information</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="firstName">First Name *</Label>
                  <Input
                    id="firstName"
                    placeholder="John"
                    value={formData.senderFirstName}
                    onChange={(e) => updateField('senderFirstName', e.target.value)}
                  />
                </div>
                <div>
                  <Label htmlFor="lastName">Last Name *</Label>
                  <Input
                    id="lastName"
                    placeholder="Smith"
                    value={formData.senderLastName}
                    onChange={(e) => updateField('senderLastName', e.target.value)}
                  />
                </div>
              </div>

              <div>
                <Label htmlFor="email">Email</Label>
                <Input
                  id="email"
                  type="email"
                  placeholder="john@example.com"
                  value={formData.senderEmail}
                  onChange={(e) => updateField('senderEmail', e.target.value)}
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="phone">Phone *</Label>
                  <Input
                    id="phone"
                    type="tel"
                    placeholder="07123 456789"
                    value={formData.senderPhone}
                    onChange={(e) => updateField('senderPhone', e.target.value)}
                  />
                </div>
                <div>
                  <Label htmlFor="phone2">Second Phone</Label>
                  <Input
                    id="phone2"
                    type="tel"
                    placeholder="Optional"
                    value={formData.senderPhone2}
                    onChange={(e) => updateField('senderPhone2', e.target.value)}
                  />
                </div>
              </div>

              <div>
                <Label htmlFor="address">Pickup Address *</Label>
                <Input
                  id="address"
                  placeholder="123 Main Street"
                  value={formData.pickupAddress}
                  onChange={(e) => updateField('pickupAddress', e.target.value)}
                />
              </div>

              {/* City field - different for Ireland vs England */}
              {selectedCountry === 'Ireland' ? (
                <div>
                  <Label htmlFor="city">City *</Label>
                  <Input
                    id="city"
                    list="ireland-cities"
                    placeholder="Start typing city name..."
                    value={formData.pickupCity}
                    onChange={(e) => {
                      updateField('pickupCity', e.target.value);

                    }}
                  />
                  <datalist id="ireland-cities">
                    {irelandCities.map((item) => (
                      <option key={item.city} value={item.city} />
                    ))}
                  </datalist>
                  <Label htmlFor="postcode" className="block mt-3">Postal code / Eircode</Label>
                  <Input id="postcode" value={formData.pickupPostcode} placeholder="D01 F2P8 or BT1 1AA" onChange={(e) => updateField('pickupPostcode', e.target.value)} />
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <Label htmlFor="city">City *</Label>
                    <Input
                      id="city"
                      placeholder="London"
                      value={formData.pickupCity}
                      onChange={(e) => updateField('pickupCity', e.target.value)}
                    />
                  </div>
                  <div>
                    <Label htmlFor="postcode">Postal Code *</Label>
                    <Input
                      id="postcode"
                      placeholder="SW1"
                      value={formData.pickupPostcode}
                      onChange={(e) => updateField('pickupPostcode', e.target.value)}
                    />
                  </div>
                </div>
              )}

              {!loadingSchedule && !collectionRoute && formData.pickupPostcode.trim() && <p role="status" className="text-sm text-amber-800">Collection route needs confirmation. No route is mapped to this postal code.</p>}
              {/* Collection Info */}
              {collectionRoute && (
                <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3">
                  <div className="flex items-center gap-2 text-emerald-800">
                    <Truck className="h-4 w-4" />
                    <span className="font-medium">{collectionRoute}</span>
                  </div>
                  {/* More than one consignment is normally open, so staff
                      taking a phone booking get the same choice the customer
                      gets on the website. */}
                  {loadingSchedule ? (
                    <div className="flex items-center gap-2 text-emerald-700 mt-1">
                      <CalendarClock className="h-4 w-4" />
                      <span>Loading...</span>
                    </div>
                  ) : collectionOffer.options.length === 0 ? (
                    <div className="flex items-center gap-2 text-amber-800 mt-1">
                      <CalendarClock className="h-4 w-4" />
                      <span>No collection date published for this route yet</span>
                    </div>
                  ) : (
                    <div className="mt-2 space-y-1.5">
                      {collectionOffer.options.map((option) => {
                        const selected = chosenCollection?.id === option.id;
                        return (
                          <label
                            key={option.id}
                            className={`flex items-center gap-2 rounded-md border px-2 py-1.5 text-sm cursor-pointer ${
                              selected
                                ? 'border-emerald-500 bg-white font-medium text-emerald-900'
                                : 'border-emerald-200 text-emerald-800 hover:border-emerald-400'
                            }`}
                          >
                            <input
                              type="radio"
                              name="manualCollectionDate"
                              className="accent-emerald-600"
                              checked={selected}
                              onChange={() => setChosenDateId(option.id)}
                            />
                            <span>{option.label}</span>
                            <span className="ml-auto text-xs opacity-70">{option.period}</span>
                          </label>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Receiver Details */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <MapPin className="h-5 w-5 text-red-600" />
                Receiver Details
              </CardTitle>
              <CardDescription>Delivery to Zimbabwe</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <Label htmlFor="receiverName">Full Name *</Label>
                <Input
                  id="receiverName"
                  placeholder="Jane Doe"
                  value={formData.receiverName}
                  onChange={(e) => updateField('receiverName', e.target.value)}
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="receiverPhone">Phone *</Label>
                  <Input
                    id="receiverPhone"
                    type="tel"
                    placeholder="+263 123 456789"
                    value={formData.receiverPhone}
                    onChange={(e) => updateField('receiverPhone', e.target.value)}
                  />
                </div>
                <div>
                  <Label htmlFor="receiverPhone2">Second Phone</Label>
                  <Input
                    id="receiverPhone2"
                    type="tel"
                    placeholder="Optional"
                    value={formData.receiverPhone2}
                    onChange={(e) => updateField('receiverPhone2', e.target.value)}
                  />
                </div>
              </div>

              <div>
                <Label htmlFor="deliveryAddress">Delivery Address</Label>
                <Input
                  id="deliveryAddress"
                  placeholder="456 High Street"
                  value={formData.deliveryAddress}
                  onChange={(e) => updateField('deliveryAddress', e.target.value)}
                />
              </div>

              <div>
                <Label htmlFor="deliveryCity">City *</Label>
                <Input
                  id="deliveryCity"
                  placeholder="Harare"
                  list="zim-cities"
                  value={formData.deliveryCity}
                  onChange={(e) => updateField('deliveryCity', e.target.value)}
                />
                <datalist id="zim-cities">
                  <option value="Harare" />
                  <option value="Bulawayo" />
                  <option value="Chitungwiza" />
                  <option value="Mutare" />
                  <option value="Gweru" />
                  <option value="Kwekwe" />
                  <option value="Kadoma" />
                  <option value="Masvingo" />
                  <option value="Chinhoyi" />
                  <option value="Marondera" />
                </datalist>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Right Column - Items & Payment */}
        <div className="space-y-4">
          {/* Shipment Items */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Package className="h-5 w-5 text-yellow-600" />
                Shipment Items
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <Label htmlFor="drumQty">Number of Drums</Label>
                <Input
                  id="drumQty"
                  type="number"
                  min="0"
                  max="20"
                  value={formData.drumQuantity}
                  onChange={(e) => updateField('drumQuantity', parseInt(e.target.value) || 0)}
                />
                <p className="text-xs text-gray-500 mt-1">
                  Price: £{getDrumPrice(formData.drumQuantity)} per drum
                  {formData.drumQuantity >= 5 && ' (bulk discount)'}
                </p>
              </div>

              <div>
                <Label htmlFor="boxes">Boxes & Other Items</Label>
                <Textarea
                  id="boxes"
                  placeholder="Describe any boxes or other items..."
                  value={formData.boxesDescription}
                  onChange={(e) => updateField('boxesDescription', e.target.value)}
                />
              </div>

              <div className="space-y-3 rounded-lg border p-3">
                <div className="flex items-center space-x-2">
                  <input
                    type="checkbox"
                    id="metalSeal"
                    checked={formData.wantMetalSeal}
                    onChange={(e) => updateField('wantMetalSeal', e.target.checked)}
                    className="h-4 w-4"
                  />
                  <Label htmlFor="metalSeal" className="text-sm font-medium">
                    Metal Coded Seal (whole shipment)
                  </Label>
                </div>

                {formData.wantMetalSeal && (
                  <div className="space-y-3 pl-6">
                    <RadioGroup
                      value={formData.sealOption}
                      onValueChange={(value) => updateField('sealOption', value)}
                      className="flex gap-4"
                    >
                      <div className="flex items-center space-x-2">
                        <RadioGroupItem value="have" id="mb-sealHave" />
                        <Label htmlFor="mb-sealHave" className="text-sm cursor-pointer">Customer has own seal(s)</Label>
                      </div>
                      <div className="flex items-center space-x-2">
                        <RadioGroupItem value="need" id="mb-sealNeed" />
                        <Label htmlFor="mb-sealNeed" className="text-sm cursor-pointer">Supply seals (+£{sealPrice} each)</Label>
                      </div>
                    </RadioGroup>

                    {formData.sealOption === 'have' ? (
                      <div className="space-y-2">
                        {formData.sealCodes.map((code, i) => (
                          <div key={i} className="flex gap-2">
                            <Input
                              placeholder={`Seal code #${i + 1}`}
                              value={code}
                              onChange={(e) => {
                                const next = [...formData.sealCodes];
                                next[i] = e.target.value;
                                updateField('sealCodes', next);
                              }}
                            />
                            {formData.sealCodes.length > 1 && (
                              <Button
                                type="button" variant="ghost" size="icon"
                                onClick={() => updateField('sealCodes', formData.sealCodes.filter((_, j) => j !== i))}
                              >
                                <Trash2 className="h-4 w-4 text-red-500" />
                              </Button>
                            )}
                          </div>
                        ))}
                        <Button
                          type="button" variant="outline" size="sm"
                          onClick={() => updateField('sealCodes', [...formData.sealCodes, ''])}
                        >
                          <Plus className="h-4 w-4 mr-1" /> Add seal code
                        </Button>
                      </div>
                    ) : (
                      <div>
                        <Label htmlFor="mb-sealQty" className="text-sm">How many seals?</Label>
                        <Input
                          id="mb-sealQty" type="number" min="1"
                          value={formData.sealQuantity || ''}
                          onChange={(e) => updateField('sealQuantity', parseInt(e.target.value) || 0)}
                          className="max-w-[140px] mt-1"
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="flex items-center space-x-2">
                <input
                  type="checkbox"
                  id="doorToDoor"
                  checked={formData.doorToDoor}
                  onChange={(e) => updateField('doorToDoor', e.target.checked)}
                  className="h-4 w-4"
                />
                <Label htmlFor="doorToDoor" className="text-sm">
                  Door-to-Door Delivery in Zimbabwe (+£{DOOR_TO_DOOR_PRICE})
                </Label>
              </div>
            </CardContent>
          </Card>

          {/* Payment */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <CreditCard className="h-5 w-5 text-green-600" />
                Payment Method
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <RadioGroup
                value={formData.paymentMethod}
                onValueChange={(value) => updateField('paymentMethod', value)}
              >
                <div className="flex items-center space-x-2 p-3 rounded-lg border hover:bg-gray-50">
                  <RadioGroupItem value="standard" id="standard" />
                  <Label htmlFor="standard" className="flex-1 cursor-pointer">
                    <div className="font-medium">Standard Payment</div>
                    <div className="text-sm text-gray-500">Full payment via bank transfer</div>
                  </Label>
                </div>
                <div className="flex items-center space-x-2 p-3 rounded-lg border hover:bg-gray-50">
                  <RadioGroupItem value="cashOnCollection" id="cash" />
                  <Label htmlFor="cash" className="flex-1 cursor-pointer">
                    <div className="font-medium">Cash on Collection</div>
                    <div className="text-sm text-gray-500">Pay cash when items are collected</div>
                  </Label>
                </div>
                <div className="flex items-center space-x-2 p-3 rounded-lg border hover:bg-gray-50">
                  <RadioGroupItem value="payOnArrival" id="arrival" />
                  <Label htmlFor="arrival" className="flex-1 cursor-pointer">
                    <div className="font-medium">Pay on Arrival</div>
                    <div className="text-sm text-orange-600">+{business.fees.payOnArrivalPremiumPercent}% premium</div>
                  </Label>
                </div>
              </RadioGroup>

              {/* Price Summary */}
              <div className="bg-gray-50 rounded-lg p-4 space-y-2">
                <div className="flex justify-between text-sm">
                  <span>Drums ({formData.drumQuantity} x £{getDrumPrice(formData.drumQuantity)})</span>
                  <span>£{(formData.drumQuantity * getDrumPrice(formData.drumQuantity)).toFixed(2)}</span>
                </div>
                {formData.wantMetalSeal && formData.sealOption === 'need' && formData.sealQuantity > 0 && (
                  <div className="flex justify-between text-sm">
                    <span>Metal Seal ({formData.sealQuantity} x £{sealPrice})</span>
                    <span>£{(formData.sealQuantity * sealPrice).toFixed(2)}</span>
                  </div>
                )}
                {formData.wantMetalSeal && formData.sealOption === 'have' && (
                  <div className="flex justify-between text-sm text-gray-500">
                    <span>Metal Seal (customer's own)</span>
                    <span>No charge</span>
                  </div>
                )}
                {formData.doorToDoor && (
                  <div className="flex justify-between text-sm">
                    <span>Door-to-Door Delivery</span>
                    <span>£{DOOR_TO_DOOR_PRICE.toFixed(2)}</span>
                  </div>
                )}

                {formData.paymentMethod === 'payOnArrival' && (
                  <div className="flex justify-between text-sm text-orange-600">
                    <span>Pay on Arrival Premium ({business.fees.payOnArrivalPremiumPercent}%)</span>
                    <span>+£{(calculateBaseTotal() * business.fees.payOnArrivalPremiumPercent / 100).toFixed(2)}</span>
                  </div>
                )}
                <div className="flex justify-between font-bold text-lg pt-2 border-t">
                  <span>Total</span>
                  <span>£{calculateFinalTotal().toFixed(2)}</span>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Admin Notes */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Info className="h-5 w-5 text-purple-600" />
                Admin Notes
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <Label htmlFor="source">Booking Source</Label>
                <Select
                  value={formData.bookingSource}
                  onValueChange={(value) => updateField('bookingSource', value)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="WhatsApp">WhatsApp</SelectItem>
                    <SelectItem value="Phone Call">Phone Call</SelectItem>
                    <SelectItem value="In Person">In Person</SelectItem>
                    <SelectItem value="Email">Email</SelectItem>
                    <SelectItem value="Facebook">Facebook</SelectItem>
                    <SelectItem value="Other">Other</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label htmlFor="notes">Internal Notes</Label>
                <Textarea
                  id="notes"
                  placeholder="Any special instructions or notes..."
                  value={formData.adminNotes}
                  onChange={(e) => updateField('adminNotes', e.target.value)}
                />
              </div>
            </CardContent>
          </Card>

          {/* Submit Button */}
          <Button
            onClick={handleSubmit}
            disabled={isSubmitting}
            className="w-full h-11 text-sm bg-emerald-600 hover:bg-emerald-700"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="h-5 w-5 mr-2 animate-spin" />
                Creating Booking...
              </>
            ) : (
              <>
                <CheckCircle2 className="h-5 w-5 mr-2" />
                Create Booking
              </>
            )}
          </Button>
        </div>
      </div>
    </div>
  );
};

export default ManualBookingTab;
