import { LEGAL_VERSION } from '@/utils/serviceAccess';
import { catalogueUnitPrice } from '@/utils/cataloguePricing';
import { doorDeliveryFee } from '@/utils/bookingRules';
import React, { useState, useRef } from 'react';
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
  User,
  MapPin,
  CreditCard,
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
import { irelandCities } from '@/utils/postalCodeUtils';
import { collectionSelectionChanged, useBookingCollections, validPickupPostcode } from '@/utils/bookingCollections';
import CollectionChoice from '@/components/booking/CollectionChoice';
import { useBusinessConfiguration } from '@/hooks/useBusinessConfiguration';

const loadBookingCollections = (country: string, postcode: string, city: string) =>
  (supabase.rpc as any)('booking_collection_options', { p_country: country, p_postcode: postcode, p_city: city });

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
  const currency = selectedCountry === 'Ireland' ? 'EUR' : 'GBP';
  const currencySymbol = currency === 'EUR' ? '€' : '£';
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [legalConfirmed, setLegalConfirmed] = useState(false);
  const requestRef = useRef<string>();
  const saving = useRef(false);
  const [bookingSuccess, setBookingSuccess] = useState(false);
  const [trackingNumber, setTrackingNumber] = useState('');
  const cataloguePrice=(id:string)=>{const item=business.catalogue.find((row)=>row.id===id);return Number(selectedCountry==='Ireland'?item?.priceIE:item?.priceUK)||0;};
  const getDrumPrice=(quantity:number)=>catalogueUnitPrice(business.catalogue.find(row=>row.id==='plastic_drum'),selectedCountry,quantity) ?? 0;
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

  const collection = useBookingCollections(loadBookingCollections, selectedCountry, formData.pickupPostcode, formData.pickupCity);
  const chosenCollection = collection.date;
  const collectionRoute = collection.route?.name ?? null;
  const collectionDate = chosenCollection?.label ?? null;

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
    setLegalConfirmed(false);
    setBookingSuccess(false);
    setTrackingNumber('');
  };

  const handleSubmit = async () => {
    if (saving.current || collection.loading || collection.failed) return;
    if (!validPickupPostcode(formData.pickupPostcode, selectedCountry)) {
      toast({ title: 'Pickup postcode required', description: 'Enter the complete postcode or Eircode for the pickup address.', variant: 'destructive' });
      return;
    }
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

    if (!formData.receiverName.trim() || !formData.receiverPhone.trim() || !formData.deliveryAddress.trim() || !formData.deliveryCity.trim()) {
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

    saving.current = true;
    setIsSubmitting(true);

    try {
      const reference = requestRef.current ?? crypto.randomUUID().replace(/-/g, '').slice(0, 16).toUpperCase();
      requestRef.current = reference;
      const newTrackingNumber = `ZSN${reference}`;
      const receiptNumber = `RCP-${reference}`;
      const finalAmount = calculateFinalTotal();

      const shipmentMetadata = {
        ...(legalConfirmed && { legalAcknowledgement: { version: LEGAL_VERSION, terms: true, privacy: true } }),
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
          date: chosenCollection?.date ?? null,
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

      const { data, error } = await (supabase.rpc as any)('create_staff_booking', {
        p_booking: {
          tracking_number: newTrackingNumber,
          collection_schedule_id: chosenCollection ? collection.route?.id : null,
          origin: `${formData.pickupCity}, ${selectedCountry}`,
          destination: `${formData.deliveryCity}, Zimbabwe`,
          status: 'Booking Confirmed',
          metadata: shipmentMetadata,
        },
        p_payment: {
          amount: finalAmount,
          currency,
          payment_method: formData.paymentMethod,
          transaction_id: `TXN-${reference}`,
        },
        p_receipt: {
          receipt_number: receiptNumber,
          sender_details: shipmentMetadata.sender,
          recipient_details: shipmentMetadata.recipient,
          shipment_details: shipmentMetadata.items,
          payment_info: shipmentMetadata.pricing,
          collection_info: shipmentMetadata.collection,
        },
      });
      if (error) throw error;
      if (!data?.shipmentId) throw new Error('The server did not return a booking confirmation.');
      requestRef.current = undefined;

      setTrackingNumber(data.trackingNumber);
      setBookingSuccess(true);

      toast({
        title: 'Booking Created',
        description: `Tracking number: ${newTrackingNumber}`,
      });

    } catch (error: any) {
      if (collectionSelectionChanged(error?.message ?? '')) collection.reload();
      console.error('Error creating booking:', error);
      toast({
        title: 'Booking Failed',
        description: error.message || 'Something went wrong. Please try again.',
        variant: 'destructive',
      });
    } finally {
      saving.current = false;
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
              <p><strong>Total:</strong> {currencySymbol}{calculateFinalTotal().toFixed(2)}</p>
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
                  <Label htmlFor="postcode" className="block mt-3">Postal code / Eircode *</Label>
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

              <CollectionChoice selection={collection} />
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
                  Price: {currencySymbol}{getDrumPrice(formData.drumQuantity)} per drum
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
                        <Label htmlFor="mb-sealNeed" className="text-sm cursor-pointer">Supply seals (+{currencySymbol}{sealPrice} each)</Label>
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
                  Door-to-Door Delivery in Zimbabwe (+{currencySymbol}{DOOR_TO_DOOR_PRICE})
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
                  <span>Drums ({formData.drumQuantity} x {currencySymbol}{getDrumPrice(formData.drumQuantity)})</span>
                  <span>{currencySymbol}{(formData.drumQuantity * getDrumPrice(formData.drumQuantity)).toFixed(2)}</span>
                </div>
                {formData.wantMetalSeal && formData.sealOption === 'need' && formData.sealQuantity > 0 && (
                  <div className="flex justify-between text-sm">
                    <span>Metal Seal ({formData.sealQuantity} x {currencySymbol}{sealPrice})</span>
                    <span>{currencySymbol}{(formData.sealQuantity * sealPrice).toFixed(2)}</span>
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
                    <span>{currencySymbol}{DOOR_TO_DOOR_PRICE.toFixed(2)}</span>
                  </div>
                )}

                {formData.paymentMethod === 'payOnArrival' && (
                  <div className="flex justify-between text-sm text-orange-600">
                    <span>Pay on Arrival Premium ({business.fees.payOnArrivalPremiumPercent}%)</span>
                    <span>+{currencySymbol}{(calculateBaseTotal() * business.fees.payOnArrivalPremiumPercent / 100).toFixed(2)}</span>
                  </div>
                )}
                <div className="flex justify-between font-bold text-lg pt-2 border-t">
                  <span>Total</span>
                  <span>{currencySymbol}{calculateFinalTotal().toFixed(2)}</span>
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
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={legalConfirmed} onChange={event => setLegalConfirmed(event.target.checked)} /><span>Customer accepted the <a href="/terms-and-conditions" target="_blank" rel="noreferrer" className="underline">Terms</a> and acknowledged the <a href="/privacy-policy" target="_blank" rel="noreferrer" className="underline">Privacy Notice</a> for this booking</span></label>
          <Button
            onClick={handleSubmit}
            disabled={collection.loading || collection.failed || isSubmitting}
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
