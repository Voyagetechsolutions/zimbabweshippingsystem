/** Collection payment policy, shared by the website and mobile apps. */
export type PaymentMethodId = 'standard' | 'cashOnCollection' | 'payOnArrival';

export interface PaymentPolicy {
  /** Booking total at or above which a deposit applies. */
  depositThreshold: number;
  /** Percentage payable on collection above the threshold. */
  depositPercent: number;
  /** Surcharge for choosing to pay when the goods arrive. */
  payOnArrivalPremiumPercent: number;
}

export const DEFAULT_PAYMENT_POLICY: PaymentPolicy = {
  depositThreshold: 1000,
  depositPercent: 50,
  payOnArrivalPremiumPercent: 0,
};

export interface PaymentBreakdown {
  /** Total after any pay-on-arrival premium. */
  total: number;
  /** Premium added for paying on arrival; 0 otherwise. */
  premium: number;
  /** Payable immediately when booking (zero). */
  dueNow: number;
  /** Amount payable on collection. */
  dueOnCollection: number;
  dueWithin30Days: number;
  /** True when the deposit rule applied. */
  isSplit: boolean;
  /** One line a customer can read, e.g. "50% (£600) on collection; £600 within 30 days". */
  summary: string;
}

const round2 = (value: number) => Math.round((Number(value) || 0) * 100) / 100;

export function paymentBreakdown(
  baseTotal: number,
  method: PaymentMethodId,
  symbol = '£',
  policy: Partial<PaymentPolicy> = {},
): PaymentBreakdown {
  const { depositThreshold, depositPercent, payOnArrivalPremiumPercent } = {
    ...DEFAULT_PAYMENT_POLICY,
    ...policy,
  };

  const base = Math.max(0, Number(baseTotal) || 0);
  const premium = method === 'payOnArrival'
    ? round2(base * (payOnArrivalPremiumPercent / 100))
    : 0;
  const total = round2(base + premium);

  const money = (value: number) => `${symbol}${value.toFixed(2)}`;

  const splits = (method === 'payOnArrival' ? base >= depositThreshold : total > depositThreshold) && depositThreshold > 0;
  const dueOnCollection = splits ? round2(total * depositPercent / 100) : total;
  const dueWithin30Days = round2(total - dueOnCollection);
  return { total, premium, dueNow: 0, dueOnCollection, dueWithin30Days, isSplit: splits,
    summary: splits
      ? `${depositPercent}% (${money(dueOnCollection)}) on collection; balance ${money(dueWithin30Days)} within 30 days of collection.`
      : `${money(total)} payable in full on collection.`,
  };
}

/** The policy as the app configuration holds it, with sane fallbacks. */
export function policyFromConfig(fees: any): PaymentPolicy {
  const num = (value: unknown, fallback: number) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
  };
  return {
    depositThreshold: num(fees?.depositThreshold, DEFAULT_PAYMENT_POLICY.depositThreshold),
    depositPercent: num(fees?.depositPercent, DEFAULT_PAYMENT_POLICY.depositPercent),
    payOnArrivalPremiumPercent: num(
      fees?.payOnArrivalPremiumPercent,
      DEFAULT_PAYMENT_POLICY.payOnArrivalPremiumPercent,
    ),
  };
}

export const VERIFY_PAYMENT_DETAILS = 'Always confirm the payment details with our Accounts team before making each payment.';

export function collectionPaymentPolicy(symbol = '£') {
  return `Invoices of ${symbol}1,000 or less must be paid in full on collection. For invoices over ${symbol}1,000, you may pay 50% on collection and the remaining 50% within 30 days of collection.`;
}

export function isPayOnArrival(method: string | null | undefined) {
  return (method || '').replace(/[^a-z]/gi, '').toLowerCase() === 'payonarrival';
}
