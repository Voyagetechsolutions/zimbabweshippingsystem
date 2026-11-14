export interface BookingIssue {
  fieldId: string;
  message: string;
}

interface BookingFields {
  senderFirstName: string; senderLastName: string; senderEmail: string; senderPhone: string;
  pickupAddress: string; pickupCity: string; pickupPostcode: string; pickupCountry: string;
  receiverName: string; receiverPhone: string; deliveryAddress: string; deliveryCity: string;
  includeDrums: boolean; drumQuantity: number; drumsDescription: string;
  includeBoxes: boolean; otherItems: Array<{ description: string; quantity: number }>;
  includeTrunks: boolean; trunkQuantity: number; trunksDescription: string;
}

/** Only validate fields visible in this step; never ask guests to fill hidden item rows. */
export function bookingStepIssues(step: number, data: BookingFields, signedIn: boolean, coverage: string): BookingIssue[] {
  const issues: BookingIssue[] = [];
  const required = (fieldId: string, value: string, message: string) => {
    if (!value.trim()) issues.push({ fieldId, message });
  };
  const ireland = /ireland/i.test(data.pickupCountry);
  if (step === 1) {
    required('firstName', data.senderFirstName, 'First name: enter your first name.');
    required('lastName', data.senderLastName, 'Last name: enter your last name.');
    required('email', data.senderEmail, 'Email address: enter the email where we can send your booking details.');
    if (data.senderEmail.trim() && !/^\S+@\S+\.\S+$/.test(data.senderEmail.trim())) {
      issues.push({ fieldId: 'email', message: 'Email address: use a complete address, for example name@example.com.' });
    }
    required('phone', data.senderPhone, 'Phone number: enter a number we can contact you on.');
    required('address', data.pickupAddress, 'Pickup address: enter the street and house or building number.');
    required(ireland ? 'irelandCity' : 'city', data.pickupCity, 'Pickup city: enter your town or city.');
    if (!ireland) {
      required('postcode', data.pickupPostcode, 'Pickup postcode: enter the postcode for the collection address.');
      if (data.pickupPostcode.trim() && coverage === 'not_covered') {
        issues.push({ fieldId: 'postcode', message: 'Pickup postcode: this address is outside our collection routes. Check the postcode, or contact us to arrange an alternative.' });
      }
    }
  }
  if (step === 2) {
    required('receiverName', data.receiverName, "Receiver name: enter the name of the person receiving the shipment.");
    required('receiverPhone', data.receiverPhone, 'Receiver phone: enter a number we can contact them on.');
    required('deliveryAddress', data.deliveryAddress, 'Delivery address: enter the receiver’s street and house or building number.');
    required('deliveryCity', data.deliveryCity, 'Delivery city: enter the receiver’s town or city.');
  }
  if (step === 3) {
    if (!data.includeDrums && !data.includeBoxes && !data.includeTrunks) {
      issues.push({ fieldId: 'shipmentItems', message: 'Shipment items: select Drum shipping or Other Items to continue.' });
    }
    if (data.includeDrums) {
      if (!Number.isInteger(data.drumQuantity) || data.drumQuantity < 1) issues.push({ fieldId: 'drumQty', message: 'Drum quantity: enter a whole number of at least 1.' });
      if (data.drumsDescription.trim().length < 3) issues.push({ fieldId: 'drumsDesc', message: 'Drum description: add a colour or marking (at least 3 characters) so the driver can identify your drums.' });
    }
    if (data.includeTrunks) {
      if (!Number.isInteger(data.trunkQuantity) || data.trunkQuantity < 1) issues.push({ fieldId: 'trunkQty', message: 'Trunk quantity: enter a whole number of at least 1.' });
      if (data.trunksDescription.trim().length < 3) issues.push({ fieldId: 'trunksDesc', message: 'Trunk description: add a colour or marking (at least 3 characters) so the driver can identify your trunks or storage boxes.' });
    }
    if (data.includeBoxes && !signedIn) {
      issues.push({ fieldId: 'otherItemsAccount', message: 'Other Items: sign in or create an account so we can send you a quote. Your drum booking can continue without an account if you deselect Other Items.' });
    } else if (data.includeBoxes) {
      data.otherItems.forEach((item, index) => {
        if (item.description.trim().length < 3) issues.push({ fieldId: `otherItemDescription-${index}`, message: `Other Items, item ${index + 1}: add a description of at least 3 characters, e.g. “Camp chairs”, or remove this unused row.` });
        if (!Number.isInteger(item.quantity) || item.quantity < 1) issues.push({ fieldId: `otherItemQuantity-${index}`, message: `Other Items, item ${index + 1} quantity: enter a whole number of at least 1.` });
      });
    }
  }
  return issues;
}
