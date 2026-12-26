// Utility to detect user locale and currency without external APIs
// Falls back gracefully to en-US / USD

export function detectUserLocale(defaultLocale: string = 'en-US'): string {
  if (typeof navigator !== 'undefined') {
    const nav = navigator as Partial<Navigator> & {
      languages?: readonly string[]
      language?: string
    }
    const primary = nav.languages?.[0] || nav.language
    return primary || defaultLocale
  }
  return defaultLocale
}

export function getRegionFromLocale(locale: string): string | null {
  try {
    // Prefer Intl.Locale when available
    type LocaleCtor = new (tag: string) => {
      maximize?: () => { region?: string } | undefined
      region?: string
    }
    type IntlWithLocale = typeof Intl & { Locale?: LocaleCtor }
    const intlWithLocale = Intl as unknown as IntlWithLocale
    if (intlWithLocale && typeof intlWithLocale.Locale === 'function') {
      const loc = new intlWithLocale.Locale(locale)
      const maximized =
        typeof loc.maximize === 'function' ? loc.maximize() : loc
      const region =
        maximized && 'region' in maximized
          ? (maximized as { region?: string }).region
          : (loc as { region?: string }).region
      return region || null
    }
  } catch {
    // Ignore and try regex fallback
  }

  // Fallback: parse BCP-47 tag for region subtag (e.g., en-US -> US)
  const match = locale.match(/-([A-Za-z]{2}|\d{3})\b/)
  if (match && match[1]) {
    return match[1].toUpperCase()
  }
  return null
}

const EUR_REGIONS = new Set<string>([
  'AT',
  'BE',
  'BG',
  'HR',
  'CY',
  'EE',
  'FI',
  'FR',
  'DE',
  'GR',
  'IE',
  'IT',
  'LV',
  'LT',
  'LU',
  'MT',
  'NL',
  'PT',
  'SK',
  'SI',
  'ES'
])

const REGION_TO_CURRENCY: Record<string, string> = {
  // North America
  US: 'USD',
  CA: 'CAD',
  MX: 'MXN',

  // South America
  BR: 'BRL',
  AR: 'ARS',
  CL: 'CLP',
  CO: 'COP',
  PE: 'PEN',
  UY: 'UYU',
  PY: 'PYG',
  BO: 'BOB',
  VE: 'VES',

  // Europe (non-euro)
  GB: 'GBP',
  CH: 'CHF',
  NO: 'NOK',
  SE: 'SEK',
  DK: 'DKK',
  CZ: 'CZK',
  PL: 'PLN',
  HU: 'HUF',
  RO: 'RON',
  IS: 'ISK',
  RU: 'RUB',
  UA: 'UAH',
  BY: 'BYN',
  TR: 'TRY',

  // Middle East
  IL: 'ILS',
  AE: 'AED',
  SA: 'SAR',
  QA: 'QAR',
  KW: 'KWD',
  OM: 'OMR',
  BH: 'BHD',
  IR: 'IRR',
  IQ: 'IQD',

  // Africa
  ZA: 'ZAR',
  EG: 'EGP',
  MA: 'MAD',
  DZ: 'DZD',
  TN: 'TND',
  NG: 'NGN',
  KE: 'KES',
  TZ: 'TZS',
  UG: 'UGX',
  GH: 'GHS',
  ET: 'ETB',

  // Asia
  JP: 'JPY',
  CN: 'CNY',
  HK: 'HKD',
  TW: 'TWD',
  KR: 'KRW',
  SG: 'SGD',
  MY: 'MYR',
  ID: 'IDR',
  TH: 'THB',
  PH: 'PHP',
  VN: 'VND',
  IN: 'INR',
  PK: 'PKR',
  BD: 'BDT',
  LK: 'LKR',
  NP: 'NPR',
  MM: 'MMK',
  KH: 'KHR',
  LA: 'LAK',

  // Oceania
  AU: 'AUD',
  NZ: 'NZD'
}

export function getCurrencyForRegion(
  region: string | null | undefined
): string {
  if (!region) return 'USD'
  if (EUR_REGIONS.has(region)) return 'EUR'
  return REGION_TO_CURRENCY[region] || 'USD'
}

export function detectUserCurrency(): { locale: string; currency: string } {
  const locale = detectUserLocale()
  const region = getRegionFromLocale(locale)
  const currency = getCurrencyForRegion(region)
  return { locale, currency }
}

export function formatCurrencyAmount(
  amount: number,
  locale: string,
  currency: string
): string {
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      currencyDisplay: 'narrowSymbol'
    }).format(amount || 0)
  } catch {
    // Fallback to USD formatting string
    const value = Number.isFinite(amount) ? amount : 0
    return `$${value.toFixed(2)}`
  }
}

/** Returns the number of decimals that `Intl` shows for the currency. */
export function currencyDigits(currency: string): number {
  try {
    const format = new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency
    })
    return format.resolvedOptions().maximumFractionDigits ?? 2
  } catch {
    return 2
  }
}

export const CURRENCY_OPTIONS: readonly { label: string; value: string }[] = [
  { label: 'US Dollar (USD)', value: 'USD' },
  { label: 'Euro (EUR)', value: 'EUR' },
  { label: 'British Pound (GBP)', value: 'GBP' },
  { label: 'Japanese Yen (JPY)', value: 'JPY' },
  { label: 'Australian Dollar (AUD)', value: 'AUD' },
  { label: 'Canadian Dollar (CAD)', value: 'CAD' },
  { label: 'Singapore Dollar (SGD)', value: 'SGD' },
  { label: 'Indonesian Rupiah (IDR)', value: 'IDR' },
  { label: 'Malaysian Ringgit (MYR)', value: 'MYR' },
  { label: 'Thai Baht (THB)', value: 'THB' },
  { label: 'Philippine Peso (PHP)', value: 'PHP' },
  { label: 'Indian Rupee (INR)', value: 'INR' },
  { label: 'Chinese Yuan (CNY)', value: 'CNY' },
  { label: 'Korean Won (KRW)', value: 'KRW' },
  { label: 'Hong Kong Dollar (HKD)', value: 'HKD' },
  { label: 'New Taiwan Dollar (TWD)', value: 'TWD' },
  { label: 'New Zealand Dollar (NZD)', value: 'NZD' },
  { label: 'Swiss Franc (CHF)', value: 'CHF' },
  { label: 'Swedish Krona (SEK)', value: 'SEK' },
  { label: 'Norwegian Krone (NOK)', value: 'NOK' },
  { label: 'Danish Krone (DKK)', value: 'DKK' },
  { label: 'Polish Zloty (PLN)', value: 'PLN' },
  { label: 'Czech Koruna (CZK)', value: 'CZK' },
  { label: 'Hungarian Forint (HUF)', value: 'HUF' },
  { label: 'Turkish Lira (TRY)', value: 'TRY' },
  { label: 'South African Rand (ZAR)', value: 'ZAR' },
  { label: 'Brazilian Real (BRL)', value: 'BRL' },
  { label: 'Mexican Peso (MXN)', value: 'MXN' },
  { label: 'Israeli Shekel (ILS)', value: 'ILS' },
  { label: 'UAE Dirham (AED)', value: 'AED' },
  { label: 'Saudi Riyal (SAR)', value: 'SAR' },
  { label: 'Vietnamese Dong (VND)', value: 'VND' }
]
