import JsBarcode from 'jsbarcode'

export const BARCODES = ['code128', 'ean13'] as const
export type BarcodeKind = (typeof BARCODES)[number]

/** Empty space that a scanner needs on both sides, in bars. */
export const QUIET = 10
/** Thinner bars are hard to read for most scanners. */
export const THINNEST_MM = 0.19

/** The bars as ones and zeros, or nothing when the value cannot be written in this kind of barcode. */
export function encode(value: string, kind: BarcodeKind): { bits: string; text: string } | undefined {
  const target: { encodings?: { data: string }[] } = {}
  let ok = false
  try { JsBarcode(target, value, { format: kind === 'ean13' ? 'EAN13' : 'CODE128', flat: true, valid: (v: boolean) => { ok = v } }) } catch { return undefined }
  const bits = target.encodings?.map((e) => e.data).join('')
  // EAN-13 adds its check digit when twelve digits are given, and that digit belongs in the text too.
  return ok && bits ? { bits, text: kind === 'ean13' && value.length === 12 ? value + checkDigit(value) : value } : undefined
}

const checkDigit = (twelve: string) => (10 - ([...twelve].reduce((s, d, i) => s + Number(d) * (i % 2 ? 3 : 1), 0) % 10)) % 10

/** One path with a rectangle for each bar, in units of one bar. */
export function barPath(bits: string): string {
  let d = ''
  for (const m of bits.matchAll(/1+/g)) d += `M${m.index + QUIET} 0h${m[0].length}v1h-${m[0].length}z`
  return d
}
