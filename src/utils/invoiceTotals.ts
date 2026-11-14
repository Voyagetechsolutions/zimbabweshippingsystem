/**
 * Invoice arithmetic, in one place.
 *
 * Invoices live on `shipment.metadata.invoice` and are read by the admin
 * invoices tab, the customer web dashboard and the customer mobile app. Totals
 * are always recomputed from the line items rather than read from a stored
 * total, because editing an invoice would otherwise leave a stale figure behind.
 *
 * This was extracted from BillingInvoiceGenerator once a second copy appeared in
 * the customer dashboard — the copy silently dropped the legacy `paid` rule
 * below and showed settled invoices as unpaid.
 */

export interface InvoiceLineItemLike {
  description?: string;
  quantity?: number;
  unitPrice?: number;
}

export interface PaymentEntryLike {
  amount?: number;
}

export interface InvoiceLike {
  items?: InvoiceLineItemLike[];
  discount?: number;
  taxRate?: number;
  payments?: PaymentEntryLike[];
  paid?: boolean;
  dueDate?: string;
}

export type InvoiceStatusValue = 'draft' | 'sent' | 'partial' | 'paid' | 'overdue';

/**
 * Whether an invoice has actually been raised against this shipment.
 *
 * `getInvoiceData` deliberately synthesises a draft from the booking whenever
 * `metadata.invoice` is absent, so that the editor always has something to open.
 * That is useful for editing and wrong for counting: treating every shipment as
 * an invoice made the admin totals report money that was never billed, and an
 * unissued draft cannot be "overdue".
 *
 * Anything that totals, chases or sends invoices must gate on this.
 */
export function hasStoredInvoice(shipment: { metadata?: unknown } | null | undefined): boolean {
  const invoice = (shipment?.metadata as Record<string, unknown> | undefined)?.invoice as
    | { items?: unknown[] }
    | undefined;
  if (!invoice) return false;
  // A stored invoice with no line items has nothing to bill for.
  return Array.isArray(invoice.items) && invoice.items.length > 0;
}

export function calculateInvoiceTotals(invoice: InvoiceLike) {
  const rawSubtotal = (invoice.items || []).reduce(
    (sum, item) => sum + (Number(item.quantity) || 0) * (Number(item.unitPrice) || 0),
    0,
  );
  const subtotal = Math.round((rawSubtotal + Number.EPSILON) * 100) / 100;
  const discount = Number(invoice.discount) || 0;
  const taxable = Math.max(0, subtotal - discount);
  const tax = Math.round((taxable * ((Number(invoice.taxRate) || 0) / 100) + Number.EPSILON) * 100) / 100;
  return { subtotal, discount, tax, total: taxable + tax };
}

/** Sum of recorded offline payments and the remaining balance. */
export function getInvoicePaymentSummary(invoice: InvoiceLike) {
  const { total } = calculateInvoiceTotals(invoice);
  const paidAmount = (invoice.payments || []).reduce((sum, payment) => sum + (Number(payment.amount) || 0), 0);
  return { total, paidAmount, balance: Math.max(0, total - paidAmount) };
}

/**
 * Whether an invoice reads as settled.
 *
 * The `paid` flag is honoured for legacy invoices that predate itemised payment
 * entries — without it, an invoice marked paid but carrying no payment rows
 * shows as outstanding to the customer.
 */
export function isInvoiceSettled(invoice: InvoiceLike): boolean {
  const { total, paidAmount, balance } = getInvoicePaymentSummary(invoice);
  return (total > 0 && balance <= 0.005) || (Boolean(invoice.paid) && paidAmount === 0);
}

export function getInvoiceStatusValue(invoice: InvoiceLike, hasBeenSent = false): InvoiceStatusValue {
  const { paidAmount } = getInvoicePaymentSummary(invoice);
  if (isInvoiceSettled(invoice)) return 'paid';
  if (paidAmount > 0) return 'partial';
  const overdue = Boolean(invoice.dueDate) && new Date(invoice.dueDate as string) < new Date(new Date().toDateString());
  if (overdue) return 'overdue';
  return hasBeenSent ? 'sent' : 'draft';
}

/**
 * Whether a person has raised this invoice.
 *
 * The invoice number is the gate, as it is for issue_shipment_invoice and the
 * staff app's isIssued(): a booking prices itself and writes line items long
 * before anybody agrees them, so items alone do not make an invoice. Deleted
 * invoices still count as raised; callers check deletedAt separately.
 */
export function isInvoiceRaised(shipment: { metadata?: unknown } | null | undefined): boolean {
  const invoice = (shipment?.metadata as Record<string, unknown> | undefined)?.invoice as
    | { invoiceNumber?: unknown }
    | undefined;
  return String(invoice?.invoiceNumber ?? '').trim().length > 0;
}

export type InvoicePaymentState = 'paid' | 'partial' | 'unpaid';

/** Paid, partially paid or unpaid — what the stamps show. */
export function getInvoicePaymentState(invoice: InvoiceLike): InvoicePaymentState {
  if (isInvoiceSettled(invoice)) return 'paid';
  return getInvoicePaymentSummary(invoice).paidAmount > 0 ? 'partial' : 'unpaid';
}
