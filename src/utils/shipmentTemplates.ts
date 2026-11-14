/** Saved shipment details contain reusable fields, never dates, quotes or receipts. */
export function reusableShipment(
  draft: any,
  deliveryMethod = "door",
  depotId: string | null = null,
) {
  const {
    country,
    collectionAddress,
    collectionCity,
    collectionPostcode,
    sender,
    recipient,
    deliveryAddressIds,
    items,
    otherItems,
    goodsDescription,
    sealsRequested,
    returningResident,
    purchaseDrums,
    paymentMethod,
  } = draft;
  return {
    country,
    collectionAddress,
    collectionCity,
    collectionPostcode,
    sender,
    recipient,
    deliveryAddressIds,
    items,
    otherItems,
    goodsDescription,
    sealsRequested,
    returningResident,
    purchaseDrums,
    paymentMethod,
    deliveryMethod,
    depotId,
  };
}
export function templateFromWeb(f: any) {
  const canonical = reusableShipment(
    {
      country: /ireland/i.test(f.pickupCountry) ? "Ireland" : "United Kingdom",
      collectionAddress: f.pickupAddress,
      collectionCity: f.pickupCity,
      collectionPostcode: f.pickupPostcode,
      sender: {
        firstName: f.senderFirstName,
        lastName: f.senderLastName,
        email: f.senderEmail,
        phone: f.senderPhone,
      },
      recipient: {
        name: f.receiverName,
        phone: f.receiverPhone,
        address: f.deliveryAddress,
        city: f.deliveryCity,
      },
      items: {
        plastic_drum: f.includeDrums ? f.drumQuantity : 0,
        trunk: f.includeTrunks ? f.trunkQuantity : 0,
      },
      otherItems: (f.otherItems || [])
        .filter((i: any) => i.description?.trim())
        .map((i: any) => `${i.quantity} × ${i.description}`)
        .join("; "),
      goodsDescription: f.drumsDescription,
      sealsRequested:
        f.wantMetalSeal && f.sealOption === "need" ? f.sealQuantity : 0,
      purchaseDrums: f.purchaseDrums
        ? { type: f.purchaseDrumType, quantity: f.purchaseDrumQuantity }
        : null,
      paymentMethod: f.paymentMethod,
      returningResident: false,
    },
    f.deliveryMethod,
    f.selfCollectionDepotId,
  );
  const fields = [
    "senderPhone2",
    "receiverPhone2",
    "deliveryAddresses",
    "otherItems",
    "boxesDescription",
    "trunksDescription",
    "sealOption",
    "sealCodes",
    "wantMetalSeal",
    "pickupCountry",
  ];
  return {
    ...canonical,
    webDetails: Object.fromEntries(
      fields.filter((key) => f[key] !== undefined).map((key) => [key, f[key]]),
    ),
  };
}
export function webFromTemplate(t: any) {
  return {
    pickupCountry: t.country === "Ireland" ? "Ireland" : "England",
    pickupAddress: t.collectionAddress || "",
    pickupCity: t.collectionCity || "",
    pickupPostcode: t.collectionPostcode || "",
    senderFirstName: t.sender?.firstName || "",
    senderLastName: t.sender?.lastName || "",
    senderEmail: t.sender?.email || "",
    senderPhone: t.sender?.phone || "",
    receiverName: t.recipient?.name || "",
    receiverPhone: t.recipient?.phone || "",
    deliveryAddress: t.recipient?.address || "",
    deliveryCity: t.recipient?.city || "",
    includeDrums: Number(t.items?.plastic_drum || t.items?.metal_drum || 0) > 0,
    drumQuantity:
      Number(t.items?.plastic_drum || 0) + Number(t.items?.metal_drum || 0),
    drumsDescription: t.goodsDescription || "",
    includeTrunks: t.country === "Ireland" && Number(t.items?.trunk || 0) > 0,
    trunkQuantity: Number(t.items?.trunk || 0),
    includeBoxes: Boolean(t.otherItems),
    otherItems: [{ description: t.otherItems || "", quantity: 1 }],
    wantMetalSeal: Number(t.sealsRequested || 0) > 0,
    sealOption: "need" as const,
    sealCodes: [] as string[],
    sealQuantity: Number(t.sealsRequested || 0),
    purchaseDrums: Boolean(t.purchaseDrums),
    purchaseDrumType: t.purchaseDrums?.type || null,
    purchaseDrumQuantity: Number(t.purchaseDrums?.quantity || 0),
    paymentMethod: (/arrival/i.test(t.paymentMethod)
      ? "payOnArrival"
      : /cash/i.test(t.paymentMethod)
        ? "cashOnCollection"
        : "standard") as "payOnArrival" | "cashOnCollection" | "standard",
    deliveryMethod: t.deliveryMethod || "door",
    doorToDoor: t.deliveryMethod !== "self_collection",
    selfCollectionDepotId: t.depotId || null,
    deliveryAddresses: [],
    ...Object.fromEntries(
      [
        "senderPhone2",
        "receiverPhone2",
        "deliveryAddresses",
        "otherItems",
        "boxesDescription",
        "trunksDescription",
        "sealOption",
        "sealCodes",
        "wantMetalSeal",
        "pickupCountry",
      ]
        .filter((key) => t.webDetails?.[key] !== undefined)
        .map((key) => [key, t.webDetails[key]]),
    ),
    usePaymentSchedule: false,
    paymentSchedule: [],
  };
}
