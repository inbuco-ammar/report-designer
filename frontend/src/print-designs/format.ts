import { isEmpty } from './data'
import type { Format, Label } from './model'
import { amountInWords } from './words'

export type Lang = 'ar' | 'en'
export type PageLang = Lang | 'both'

// Latin digits in both languages, the way the main project shows them.
const LOCALE = { ar: 'ar-u-nu-latn-ca-gregory', en: 'en-GB-u-nu-latn' }

export function format(value: unknown, as: Format, lang: Lang, currency = 'SAR'): string {
  if (isEmpty(value)) return ''
  if (as === 'date') {
    const [y, m, d] = String(value).slice(0, 10).split('-').map(Number)
    if (!y || !m || !d) return String(value)
    return new Intl.DateTimeFormat(LOCALE[lang], { dateStyle: 'medium', timeZone: 'UTC' }).format(Date.UTC(y, m - 1, d))
  }
  if (as === 'text') return String(value)
  const n = Number(value)
  if (!Number.isFinite(n)) return String(value)
  if (as === 'percent') return new Intl.NumberFormat(LOCALE[lang], { style: 'percent', maximumFractionDigits: 2 }).format(n)
  if (as === 'number') return new Intl.NumberFormat(LOCALE[lang], { maximumFractionDigits: 3 }).format(n)
  if (as === 'words') return amountInWords(n, lang, currency) ?? format(n, 'currency', lang, currency)
  const digits = new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits
  return new Intl.NumberFormat(LOCALE[lang], { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(n)
}

export const compact = (n: number, lang: Lang) =>
  new Intl.NumberFormat(LOCALE[lang], Math.abs(n) >= 10_000 ? { notation: 'compact', maximumFractionDigits: 1 } : { maximumFractionDigits: 2 }).format(n)

export function pick(l: Label, lang: PageLang): string {
  if (lang !== 'both') return l[lang] || l[lang === 'ar' ? 'en' : 'ar']
  return l.ar && l.en && l.ar !== l.en ? `${l.ar} / ${l.en}` : l.ar || l.en
}
