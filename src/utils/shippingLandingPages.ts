export const canonicalHost = 'https://www.zimbabweshipping.com';

export const shippingLandingPages = {
  '/uk-to-zimbabwe-shipping': {
    title: 'UK to Zimbabwe shipping',
    description: 'Check pickup from your UK postcode, compare shipping prices and request a collection to Zimbabwe.',
    sections: [
      ['Check collection coverage', 'Enter the postcode of the pickup address to find the available route and collection dates. The booking form displays published dates for that route.'],
      ['Plan your shipment', 'Choose the goods you are sending and the delivery option in Zimbabwe. Check current UK rates for standard items and request a quote for anything else.'],
    ],
  },
  '/ireland-to-zimbabwe-shipping': {
    title: 'Ireland to Zimbabwe shipping',
    description: 'Find collection dates in Ireland and get a price in euros for shipping drums, trunks and other goods to Zimbabwe.',
    sections: [
      ['Find your Ireland collection route', 'Choose Ireland in the booking form and enter the pickup address and Eircode. Select a published collection date when one is available for your route.'],
      ['Get your shipping price in euros', 'Use Ireland pricing for the items you plan to send. For non-standard cargo, ask for a quote and include the dimensions and the delivery destination in Zimbabwe.'],
    ],
  },
  '/drum-shipping-to-zimbabwe': {
    title: 'Drum shipping to Zimbabwe',
    description: 'Compare drum shipping prices for collections in the UK and Ireland and request a pickup to Zimbabwe.',
    sections: [
      ['Choose the right drum type and quantity', 'Select the pickup country, enter the number of plastic and metal drums, and use the current shipping estimate to plan your booking. Drum purchases and optional seals are shown separately where available.'],
      ['Prepare your drums for collection', 'Check the shipping guidelines before packing. Have the pickup postcode or Eircode and the recipient’s details ready when you request a collection.'],
    ],
  },
} as const;
