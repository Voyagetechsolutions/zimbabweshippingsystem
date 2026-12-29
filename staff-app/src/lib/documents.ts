// Invoice + delivery-note PDF generation for the staff app. The HTML
// mirrors the website's BillingInvoiceTemplate / DeliveryNoteTemplate 1:1
// (same company block, table styling, totals maths and footer) so a customer
// downloading from the app gets the identical document the office produces.
import { Platform } from 'react-native';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import type { Shipment } from './shipment';
import { COMPANY } from '../config/company';

type InvoiceItem = { description?: string; quantity?: number; unitPrice?: number };

function esc(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtMoney(amount: number, currency?: string): string {
  const sym = currency === 'EUR' ? '€' : currency === 'USD' ? '$' : '£';
  return `${sym}${(Number(amount) || 0).toFixed(2)}`;
}

function invoiceTotals(invoice: any) {
  const items: InvoiceItem[] = Array.isArray(invoice?.items) ? invoice.items : [];
  const subtotal = items.reduce((sum, it) => sum + (Number(it.quantity) || 0) * (Number(it.unitPrice) || 0), 0);
  const discount = Number(invoice?.discount) || 0;
  const taxable = Math.max(0, subtotal - discount);
  const tax = taxable * ((Number(invoice?.taxRate) || 0) / 100);
  const paidAmount = (invoice?.payments || []).reduce((sum: number, p: any) => sum + (Number(p.amount) || 0), 0);
  const total = taxable + tax;
  return { items, subtotal, discount, tax, total, paidAmount, balance: Math.max(0, total - paidAmount) };
}

function headerHtml(title: string, refLines: string) {
  return `
    <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:24px">
      <div>
        <img src="${esc(COMPANY.logoUrl)}" style="height:80px" />
        <div style="font-size:18px;font-weight:700;color:#046A38;margin-top:4px">${esc(COMPANY.name)}</div>
      </div>
      <div style="text-align:right">
        <div style="font-size:30px;font-weight:bold;letter-spacing:1px">${title}</div>
        <div style="font-size:12px;color:#444;line-height:1.6;margin-top:8px">${refLines}</div>
      </div>
    </div>
    <div style="border-top:2px solid #111;margin-bottom:24px"></div>`;
}

function sealsBlock(shipment: Shipment): string {
  const seals = shipment.metadata?.seals;
  const requested = Number(shipment.metadata?.sealsRequested || (shipment as any).seals_requested || 0);
  const sealed = seals ? Boolean(seals.used) : requested > 0;
  const codes = Array.isArray(seals?.codes) ? seals.codes.filter(Boolean) : [];
  return `
    <div style="margin-bottom:20px;padding:10px 14px;border-radius:4px;border:2px solid ${sealed ? '#2563eb' : '#94a3b8'};background:${sealed ? '#eff6ff' : '#f8fafc'};font-size:13px">
      <strong style="text-transform:uppercase;letter-spacing:.5px;color:${sealed ? '#1d4ed8' : '#475569'}">Metal Coded Seal: ${sealed ? 'Yes' : 'None'}</strong>
      ${sealed ? `<div style="color:#444;margin-top:2px">${
        codes.length
          ? `Seal code(s): <strong style="color:#111">${codes.map(esc).join(', ')}</strong>${seals?.condition ? ` — condition: ${esc(seals.condition)}` : ''}`
          : requested > 0
            ? `${requested} seal(s) to be supplied — codes recorded on sealing.`
            : 'Codes to be recorded on sealing.'
      }${seals?.notes ? `<div>Driver notes: ${esc(seals.notes)}</div>` : ''}</div>` : ''}
    </div>`;
}

export type DocumentCollection = { route: string | null; date: Date | null };

/** Collection line for a document, resolved by the caller against the schedule. */
function collectionLine(fallback: any, resolved?: DocumentCollection | null): string {
  const route = resolved?.route || realText(fallback?.route);
  const date = resolved?.date
    ? resolved.date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' })
    : realText(fallback?.date);
  if (!route && !date) return '';
  return [route, date].filter(Boolean).join(' — ');
}

/** The literal placeholders older bookings wrote are not values. */
function realText(value: unknown): string {
  const text = String(value ?? '').trim();
  return !text || /^(to be (confirmed|assigned)|not (set|assigned)|tbc|n\/?a|none|unknown)$/i.test(text) ? '' : text;
}

export function buildInvoiceHtml(shipment: Shipment, resolved?: DocumentCollection | null): string {
  const m: any = shipment.metadata || {};
  const invoice = m.invoice || {};
  const { items, subtotal, discount, tax, total, paidAmount, balance } = invoiceTotals(invoice);
  const sender = m.sender || m.senderDetails || {};
  const recipient = m.recipient || m.recipientDetails || {};
  const status = total > 0 && balance <= 0.005 ? 'paid' : paidAmount > 0 ? 'partial' : null;
  const description = (shipment as any).goods_description || m.shipment?.description || '';
  const correction = (shipment as any).driver_description_correction || m.driverDescriptionCorrection?.text || '';
  const collection = m.collection || {};

  const rows = items.map((it, i) => `
    <tr style="background:${i % 2 === 0 ? '#f8fafc' : '#fff'};border-bottom:1px solid #e2e8f0">
      <td style="padding:10px 12px">${i + 1}</td>
      <td style="padding:10px 12px">${esc(it.description)}</td>
      <td style="padding:10px 12px;text-align:right">${Number(it.quantity) || 0}</td>
      <td style="padding:10px 12px;text-align:right">${fmtMoney(Number(it.unitPrice) || 0, invoice.currency)}</td>
      <td style="padding:10px 12px;text-align:right">${fmtMoney((Number(it.quantity) || 0) * (Number(it.unitPrice) || 0), invoice.currency)}</td>
    </tr>`).join('');

  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>body{margin:0}</style></head>
  <body style="font-family:Arial,Helvetica,sans-serif;font-size:13px;color:#111;background:#fff;padding:40px 48px;position:relative">
    ${status === 'paid' ? `<div style="position:absolute;top:120px;right:60px;transform:rotate(-12deg);border:4px solid #16a34a;color:#16a34a;padding:6px 18px;font-size:32px;font-weight:bold;letter-spacing:2px;opacity:.8">PAID</div>` : ''}
    ${status === 'partial' ? `<div style="position:absolute;top:120px;right:60px;transform:rotate(-12deg);border:4px solid #d97706;color:#d97706;padding:6px 18px;font-size:28px;font-weight:bold;letter-spacing:2px;opacity:.8">PART PAID</div>` : ''}
    ${headerHtml('INVOICE', `
      <div>Invoice #: <strong style="font-size:15px;color:#111">${esc(invoice.invoiceNumber || `INV-${shipment.customer_reference || shipment.tracking_number || ''}`)}</strong></div>
      <div>Issue Date: <strong>${esc(invoice.issueDate || '')}</strong></div>
      <div>Due Date: <strong>${esc(invoice.dueDate || '')}</strong></div>
      <div>Customer Ref: <strong>${esc(shipment.customer_reference || '')}</strong></div>
      <div>Tracking #: <strong>${esc(shipment.tracking_number || '')}</strong></div>`)}
    <div style="display:flex;gap:40px;margin-bottom:28px">
      <div style="flex:1">
        <div style="font-weight:bold;font-size:11px;text-transform:uppercase;letter-spacing:.5px;color:#666;margin-bottom:6px">FROM</div>
        <div style="font-weight:600">${esc(COMPANY.name)}</div>
        <div style="color:#444;line-height:1.6">${esc(COMPANY.websiteLabel)}</div>
        <div style="color:#444;line-height:1.6">UK: ${esc(COMPANY.supportPhone)}</div>
        <div style="color:#444;line-height:1.6">Ireland: ${esc(COMPANY.irelandPhone)}</div>
      </div>
      <div style="flex:1">
        <div style="font-weight:bold;font-size:11px;text-transform:uppercase;letter-spacing:.5px;color:#666;margin-bottom:6px">BILL TO</div>
        <div style="font-weight:600">${esc(sender.name || `${sender.firstName || ''} ${sender.lastName || ''}`.trim())}</div>
        ${sender.email ? `<div style="color:#444">${esc(sender.email)}</div>` : ''}
        ${sender.phone ? `<div style="color:#444">${esc(sender.phone)}</div>` : ''}
        ${sender.address ? `<div style="color:#444">${esc(sender.address)}</div>` : ''}
        ${sender.city ? `<div style="color:#444">${esc(sender.city)} ${esc(sender.postalCode || '')}</div>` : ''}
      </div>
    </div>
    <div style="background:#f1f5f9;padding:10px 14px;font-size:12px;margin-bottom:12px;display:flex;justify-content:space-between;border-radius:4px">
      <span><strong>Tracking:</strong> ${esc(shipment.tracking_number || '')}</span>
      <span><strong>Recipient:</strong> ${esc(recipient.name || '')}</span>
      <span><strong>Route:</strong> ${esc(shipment.origin || '')} → ${esc(shipment.destination || '')}</span>
    </div>
    ${collectionLine(collection, resolved) ? `<div style="font-size:12px;color:#444;margin-bottom:8px"><strong>Collection:</strong> ${esc(collectionLine(collection, resolved))}</div>` : ''}
    ${description ? `<div style="font-size:12px;color:#444;margin-bottom:8px"><strong>Goods description:</strong> ${esc(description)}</div>` : ''}
    ${correction ? `<div style="font-size:12px;color:#b45309;margin-bottom:8px"><strong>Driver correction:</strong> ${esc(correction)}</div>` : ''}
    ${sealsBlock(shipment)}
    <table style="width:100%;border-collapse:collapse;font-size:12px;margin-bottom:12px">
      <thead><tr style="background:#2563eb;color:#fff">
        <th style="padding:10px 12px;text-align:left;width:40px">#</th>
        <th style="padding:10px 12px;text-align:left">Description</th>
        <th style="padding:10px 12px;text-align:right;width:60px">Qty</th>
        <th style="padding:10px 12px;text-align:right;width:110px">Unit Price</th>
        <th style="padding:10px 12px;text-align:right;width:110px">Amount</th>
      </tr></thead>
      <tbody>${rows}</tbody>
    </table>
    <div style="display:flex;justify-content:flex-end;margin-bottom:24px">
      <table style="font-size:13px"><tbody>
        <tr><td style="padding:4px 16px;text-align:right">Subtotal</td><td style="padding:4px 0;text-align:right;min-width:110px">${fmtMoney(subtotal, invoice.currency)}</td></tr>
        ${discount > 0 ? `<tr><td style="padding:4px 16px;text-align:right;color:#dc2626">Discount</td><td style="padding:4px 0;text-align:right;color:#dc2626">− ${fmtMoney(discount, invoice.currency)}</td></tr>` : ''}
        ${Number(invoice.taxRate) > 0 ? `<tr><td style="padding:4px 16px;text-align:right">Tax (${invoice.taxRate}%)</td><td style="padding:4px 0;text-align:right">${fmtMoney(tax, invoice.currency)}</td></tr>` : ''}
        <tr style="border-top:2px solid #111;font-weight:bold;font-size:15px"><td style="padding:8px 16px;text-align:right">Total</td><td style="padding:8px 0;text-align:right">${fmtMoney(total, invoice.currency)}</td></tr>
        ${paidAmount > 0 ? `<tr style="color:#16a34a"><td style="padding:4px 16px;text-align:right">Amount Paid</td><td style="padding:4px 0;text-align:right">− ${fmtMoney(paidAmount, invoice.currency)}</td></tr>
        <tr style="font-weight:bold;font-size:15px;color:${balance <= 0.005 ? '#16a34a' : '#b91c1c'}"><td style="padding:8px 16px;text-align:right">Balance Due</td><td style="padding:8px 0;text-align:right">${fmtMoney(balance, invoice.currency)}</td></tr>` : ''}
      </tbody></table>
    </div>
    ${invoice.paymentTerms ? `<div style="margin-bottom:12px"><div style="font-weight:bold;font-size:11px;text-transform:uppercase;letter-spacing:.5px;color:#666;margin-bottom:4px">Payment Method</div><div style="color:#333;line-height:1.6">${esc(invoice.paymentTerms)}</div></div>` : ''}
    ${invoice.notes ? `<div style="margin-bottom:12px"><div style="font-weight:bold;font-size:11px;text-transform:uppercase;letter-spacing:.5px;color:#666;margin-bottom:4px">Notes</div><div style="color:#333;line-height:1.6">${esc(invoice.notes)}</div></div>` : ''}
    <div style="margin-top:32px;border-top:1px solid #ddd;padding-top:12px;display:flex;justify-content:space-between;font-size:11px;color:#888">
      <span>Ref: ${esc(shipment.customer_reference || shipment.tracking_number || '')}</span>
      <span>Generated: ${new Date().toLocaleString('en-GB')}</span>
    </div>
  </body></html>`;
}

export function buildDeliveryNoteHtml(shipment: Shipment, extras?: {
  deliveryNote?: any; seals?: any; proofSummary?: { count: number; capturedAt?: string | null } | null;
  collection?: DocumentCollection | null;
}): string {
  const m: any = shipment.metadata || {};
  const edits: any = m.deliveryNoteOverrides || {};
  const senderBase = m.sender || m.senderDetails || {};
  const recipientBase = m.recipient || m.recipientDetails || {};
  const sender = {
    ...senderBase,
    name: edits.senderName ?? senderBase.name ?? [senderBase.firstName, senderBase.lastName].filter(Boolean).join(' '),
    phone: edits.senderPhone ?? senderBase.phone,
    address: edits.senderAddress ?? senderBase.address,
  };
  const recipient = {
    ...recipientBase,
    name: edits.recipientName ?? recipientBase.name ?? [recipientBase.firstName, recipientBase.lastName].filter(Boolean).join(' '),
    phone: edits.recipientPhone ?? recipientBase.phone,
    address: edits.recipientAddress ?? recipientBase.address,
  };
  const ship = m.shipment || m.shipmentDetails || {};
  const invoice = m.invoice || {};
  const rows: Array<{ item: string; description: string; qty: string; uom: string }> = [];
  const drumQty = Number(ship.drums ?? ship.drumQuantity ?? (ship.includeDrums ? ship.quantity : 0) ?? 0);
  if (drumQty > 0) rows.push({ item: 'DRUMS', description: String(ship.drumsDescription || m.items?.drums?.description || 'Plastic barrels'), qty: String(drumQty), uom: 'item' });
  const boxQty = Number(ship.boxes ?? ship.trunkQuantity ?? 0);
  if (boxQty > 0) rows.push({ item: boxQty > 1 ? 'BOXES' : 'BOX', description: String(ship.trunksDescription || m.items?.trunks?.description || 'Storage boxes'), qty: String(boxQty), uom: 'item' });
  const otherDescription = ship.boxesDescription || ship.category || ship.description || ship.otherItemDescription || m.items?.boxes?.description;
  if (otherDescription && !drumQty && !boxQty) rows.push({ item: 'GOODS', description: String(otherDescription), qty: '1', uom: 'item' });
  if (!rows.length && Array.isArray(invoice.items)) {
    invoice.items.forEach((item: any) => rows.push({
      item: String(item.description || 'GOODS').toUpperCase(),
      description: String(item.description || 'General goods'),
      qty: String(Number(item.quantity) || 1),
      uom: 'item',
    }));
  }
  const seals = m.seals || {};
  const sealCodes = Array.isArray(seals.codes) ? seals.codes.filter(Boolean) : [];
  const sealRequested = Number(m.sealsRequested || (shipment as any).seals_requested || 0);
  if (seals.used || sealCodes.length || sealRequested > 0) {
    rows.push({
      item: 'SEALS',
      description: sealCodes.length ? sealCodes.join(', ') : 'Codes to be recorded on sealing',
      qty: String(sealCodes.length || sealRequested || 1),
      uom: 'item',
    });
  }
  const doorToDoor = Boolean(m.pricing?.doorDelivery || m.delivery?.doorToDoor || m.doorToDoor || m.items?.addOns?.doorToDoor || (Array.isArray(m.deliveryAddresses) && m.deliveryAddresses.length > 0));
  const destination = String(recipient.city || shipment.destination || 'Zimbabwe');
  rows.push({
    item: doorToDoor ? 'DELIVERY' : 'COLLECTION',
    description: destination,
    qty: '1',
    uom: 'trip',
  });
  const finalRows = Array.isArray(edits.items) && edits.items.length ? edits.items : rows;
  const addressLines = (value: unknown) => String(value || '').split(/\n+/).map(line => line.trim()).filter(Boolean);
  const party = (person: any, includeCity: boolean) => [
    person.phone ? '<div>' + esc(person.phone) + '</div>' : '',
    ...addressLines(person.address).map(line => '<div>' + esc(line) + '</div>'),
    includeCity && person.city ? '<div>' + esc(person.city) + '</div>' : '',
  ].join('');
  const reference = String(shipment.customer_reference || m.customerReference || '').trim();
  const itemRows = finalRows.map((row: any, index: number) => '<tr>' +
    '<td style="padding:10px 12px;border-bottom:1px solid #e5e7eb;vertical-align:top">' + (index + 1) + '</td>' +
    '<td style="padding:10px 12px;border-bottom:1px solid #e5e7eb;font-weight:700;vertical-align:top">' + esc(row.item || 'GOODS') + '</td>' +
    '<td style="padding:10px 12px;border-bottom:1px solid #e5e7eb;vertical-align:top;white-space:pre-line">' + esc(row.description || '') + '</td>' +
    '<td style="padding:10px 12px;border-bottom:1px solid #e5e7eb;vertical-align:top;text-align:center">' + esc(row.qty || '') + '</td>' +
    '<td style="padding:10px 12px;border-bottom:1px solid #e5e7eb;vertical-align:top">' + esc(row.uom || 'item') + '</td>' +
    '</tr>').join('');
  return '<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<style>@page{size:A4;margin:12mm}body{margin:0;font-family:Arial,Helvetica,sans-serif;color:#25313b;background:#fff}</style></head>' +
    '<body style="padding:12px 0;background:#fff">' +
    '<main style="max-width:794px;margin:0 auto;padding:32px 34px;box-sizing:border-box;background:#fff">' +
    '<header style="display:flex;justify-content:space-between;align-items:flex-start;gap:24px;margin-bottom:22px">' +
    '<div style="width:112px;height:100px;display:flex;align-items:flex-start"><img src="' + esc(COMPANY.logoUrl) + '" alt="Zimbabwe Shipping" style="max-width:112px;max-height:100px;object-fit:contain" onerror="this.style.display=\\'none\\'"></div>' +
    '<div style="text-align:right"><h1 style="margin:0;color:#173f5b;font-size:32px;line-height:1.15;letter-spacing:.4px">DELIVERY NOTE</h1>' +
    '<div style="margin-top:8px;font-size:12px;color:#3d4650">Customer Reference: <strong>' + esc(reference || '—') + '</strong></div></div></header>' +
    '<div style="border-top:3px solid #2b6f9e;margin-bottom:24px"></div>' +
    '<section style="display:flex;gap:32px;margin-bottom:30px">' +
    '<div style="flex:1;min-width:0"><h2 style="font-size:12px;color:#2b6f9e;margin:0 0 10px;padding-bottom:8px;border-bottom:1px solid #cbd5dc;letter-spacing:.4px">SHIPPER</h2>' +
    '<div style="font-size:12px;line-height:1.75;color:#32617f"><strong style="font-size:13px">' + esc(sender.name || '—') + '</strong>' + party(sender, false) + '</div></div>' +
    '<div style="flex:1;min-width:0"><h2 style="font-size:12px;color:#2b6f9e;margin:0 0 10px;padding-bottom:8px;border-bottom:1px solid #cbd5dc;letter-spacing:.4px">RECIPIENT</h2>' +
    '<div style="font-size:12px;line-height:1.75;color:#32617f"><strong style="font-size:13px">' + esc(recipient.name || '—') + '</strong>' + party(recipient, true) + '</div></div></section>' +
    '<table style="width:100%;border-collapse:collapse;font-size:12px"><thead><tr style="background:#236fa3;color:#fff">' +
    '<th style="padding:11px 10px;text-align:left;width:34px">#</th><th style="padding:11px 10px;text-align:left;width:112px">Item</th>' +
    '<th style="padding:11px 10px;text-align:left">Description</th><th style="padding:11px 10px;text-align:center;width:48px">Qty</th>' +
    '<th style="padding:11px 10px;text-align:left;width:58px">UOM</th></tr></thead><tbody>' + itemRows + '</tbody></table>' +
    '<footer style="margin-top:28px;border-top:1px solid #ddd;padding-top:12px;font-size:10px;color:#888">Zimbabwe Shipping | Tshakmo Removals</footer>' +
    '</main></body></html>';
}

/**
 * Save a document to the device.
 *
 * On a phone that means printing the HTML to a PDF in the cache and handing it
 * to the system share sheet, which is where "Save to Files" and "Download"
 * live — there is no direct write to Downloads without pulling in
 * expo-file-system and, on Android, the Storage Access Framework.
 *
 * `printToFileAsync` cannot write a file in a browser, so the web build goes
 * straight to the print dialog instead, whose "Save as PDF" is the browser's
 * own download path. The old code called it with a `uri` that never existed on
 * web, so downloading a document there did nothing at all.
 *
 * One known rough edge: the share sheet shows the cache file's generated name
 * rather than `fileName`. Renaming it needs expo-file-system, which is not
 * installed here.
 */
export async function sharePdf(html: string, fileName: string) {
  if (Platform.OS === 'web') {
    await Print.printAsync({ html });
    return;
  }
  const { uri } = await Print.printToFileAsync({ html });
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: fileName, UTI: 'com.adobe.pdf' });
  } else {
    await Print.printAsync({ uri });
  }
}
