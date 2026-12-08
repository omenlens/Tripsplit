import type { CurrencyCode } from '../types/trip';

const CURRENCY_DECIMALS: Record<CurrencyCode, number> = {
  INR: 2,
  USD: 2,
  EUR: 2,
  GBP: 2,
  AED: 2,
  JPY: 0,
  SGD: 2,
};

export function getCurrencyDecimals(currency: CurrencyCode): number {
  return CURRENCY_DECIMALS[currency] ?? 2;
}

export function getCurrencySymbol(currency: CurrencyCode): string {
  switch (currency) {
    case 'INR':
      return '₹';
    case 'USD':
      return '$';
    case 'EUR':
      return '€';
    case 'GBP':
      return '£';
    case 'JPY':
      return '¥';
    case 'AED':
      return 'AED ';
    case 'SGD':
      return 'S$';
    default:
      return `${currency} `;
  }
}

export function parseMajorToMinor(raw: string, currency: CurrencyCode): number | null {
  const cleaned = raw.replace(/,/g, '').trim();
  if (!cleaned) return null;
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num <= 0) return null;
  const factor = 10 ** getCurrencyDecimals(currency);
  return Math.round(num * factor);
}

export function minorToMajorInput(minor: number, currency: CurrencyCode): string {
  const decimals = getCurrencyDecimals(currency);
  const factor = 10 ** decimals;
  const val = minor / factor;
  return decimals === 0 ? String(Math.round(val)) : val.toFixed(decimals);
}

export function formatMinorCurrency(minor: number, currency: CurrencyCode): string {
  const decimals = getCurrencyDecimals(currency);
  const factor = 10 ** decimals;
  const value = minor / factor;
  try {
    return new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en-US', {
      style: 'currency',
      currency,
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    }).format(value);
  } catch {
    return `${getCurrencySymbol(currency)}${value.toFixed(decimals)}`;
  }
}

/**
 * Deterministic integer minor-unit equal split.
 * Example: 10000 minor units (₹100.00) / 3 => [3334, 3333, 3333].
 */
export function computeEqualSplitMinor(totalMinor: number, count: number): number[] {
  if (count <= 0) return [];
  const base = Math.floor(totalMinor / count);
  const remainder = totalMinor - base * count;
  return Array.from({ length: count }, (_, idx) => (idx < remainder ? base + 1 : base));
}

// Approximate reference rates relative to 1 INR (major unit) for deterministic local conversion
const RATES_PER_INR: Record<CurrencyCode, number> = {
  INR: 1,
  USD: 0.0118,
  EUR: 0.0109,
  GBP: 0.0093,
  AED: 0.0433,
  JPY: 1.78,
  SGD: 0.0158,
};

export function convertMinorCurrency(
  amountMinor: number,
  fromCurrency: CurrencyCode,
  toCurrency: CurrencyCode
): number {
  if (fromCurrency === toCurrency) return amountMinor;
  const fromFactor = 10 ** getCurrencyDecimals(fromCurrency);
  const toFactor = 10 ** getCurrencyDecimals(toCurrency);
  const majorFrom = amountMinor / fromFactor;
  const inInr = majorFrom / (RATES_PER_INR[fromCurrency] || 1);
  const majorTo = inInr * (RATES_PER_INR[toCurrency] || 1);
  return Math.round(majorTo * toFactor);
}

export function formatMultiCurrencyTotals(
  totalsByCurrency: Partial<Record<CurrencyCode, number>>
): string {
  const entries = (Object.entries(totalsByCurrency) as Array<[CurrencyCode, number]>).filter(
    ([, amt]) => amt > 0
  );
  if (entries.length === 0) return formatMinorCurrency(0, 'INR');
  return entries.map(([cur, amt]) => formatMinorCurrency(amt, cur)).join(' + ');
}
