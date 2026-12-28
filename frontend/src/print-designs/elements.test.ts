import { describe, expect, it } from 'vitest'
import { barPath, encode, QUIET } from './barcode'
import { createBlock } from './designer/create'
import { checkDesign, missingFields } from './designer/check'
import { lockedData, uses } from './designer/tree'
import { emptyDesign, REPORT, type Block, type Field, type Format } from './model'
import { piecesOf, strayBraces, tokensOf, withNames, withPaths } from './tokens'
import { amountInWords } from './words'

const ar = (n: number, c = 'SAR') => amountInWords(n, 'ar', c)!.replace(/^فقط | لا غير$/g, '')
const en = (n: number, c = 'SAR') => amountInWords(n, 'en', c)!

describe('amounts in words', () => {
  it.each([
    [0, 'صفر ريال سعودي'], [1, 'ريال سعودي واحد'], [2, 'ريالان سعوديان'], [3, 'ثلاثة ريالات سعودية'], [10, 'عشرة ريالات سعودية'],
    [11, 'أحد عشر ريالاً سعودياً'], [12, 'اثنا عشر ريالاً سعودياً'], [21, 'واحد وعشرون ريالاً سعودياً'], [100, 'مائة ريال سعودي'], [105, 'مائة وخمسة ريالات سعودية'],
    [200, 'مائتا ريال سعودي'], [215, 'مائتان وخمسة عشر ريالاً سعودياً'], [1000, 'ألف ريال سعودي'], [2000, 'ألفا ريال سعودي'], [2500, 'ألفان وخمسمائة ريال سعودي'],
    [3000, 'ثلاثة آلاف ريال سعودي'], [15000, 'خمسة عشر ألف ريال سعودي'], [15300, 'خمسة عشر ألفاً وثلاثمائة ريال سعودي'], [200000, 'مائتا ألف ريال سعودي'],
    [598805, 'خمسمائة وثمانية وتسعون ألفاً وثمانمائة وخمسة ريالات سعودية'], [2000000, 'مليونا ريال سعودي'], [3000001, 'ثلاثة ملايين وواحد ريال سعودي'],
    [4778.83, 'أربعة آلاف وسبعمائة وثمانية وسبعون ريالاً سعودياً وثلاث وثمانون هللة'],
    [1.01, 'ريال سعودي واحد وهللة واحدة'], [5.02, 'خمسة ريالات سعودية وهللتان'], [0.5, 'خمسون هللة'], [7.08, 'سبعة ريالات سعودية وثماني هللات'], [7.11, 'سبعة ريالات سعودية وإحدى عشرة هللة'], [7.28, 'سبعة ريالات سعودية وثمان وعشرون هللة'],
    [-3, 'سالب ثلاثة ريالات سعودية'],
  ])('%d in Arabic', (n, text) => expect(ar(n)).toBe(text))

  it('follows the currency', () => {
    expect(ar(5.25, 'KWD')).toBe('خمسة دنانير كويتية ومائتان وخمسون فلساً')
    expect(ar(3, 'SYP')).toBe('ثلاث ليرات سورية')
    expect(ar(2, 'SYP')).toBe('ليرتان سوريتان')
    expect(ar(20, 'USD')).toBe('عشرون دولاراً أمريكياً')
    expect(ar(12.5, 'CHF')).toBe('اثنا عشر و50/100 CHF')
  })
  it('writes English', () => {
    expect(en(4778.83)).toBe('Four thousand seven hundred seventy-eight Saudi riyals and eighty-three halalas only')
    expect(en(1)).toBe('One Saudi riyal only')
    expect(en(0)).toBe('Zero Saudi riyals only')
    expect(en(-2000000.01, 'GBP')).toBe('Minus two million pounds sterling and one penny only')
  })
  it('always says what the figures say', () => {
    expect(ar(1.005)).toBe(ar(Number(new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(1.005))))
    expect(ar(0.999)).toBe('ريال سعودي واحد')
    expect(ar(-0.001)).toBe('صفر ريال سعودي')
    expect(amountInWords(1e15, 'ar', 'SAR')).toBeUndefined()
  })
})

const fields: Field[] = [
  { path: 'invoice.number', type: 'text', labelAr: 'رقم الفاتورة', labelEn: 'Invoice number' },
  { path: 'invoice.total', type: 'currency', labelAr: 'الإجمالي', labelEn: 'Total' },
  { path: 'a.one', type: 'text', labelAr: 'مكرر', labelEn: 'Same' }, { path: 'a.two', type: 'text', labelAr: 'مكرر', labelEn: 'Same' },
]
const name = (f: Format) => ({ text: 'نص', number: 'رقم', currency: 'مبلغ', date: 'تاريخ', percent: 'نسبة', words: 'كتابةً' })[f]

describe('fields inside text', () => {
  it('cuts the text and leaves other braces alone', () => {
    expect(piecesOf('No {invoice.number}: {invoice.total:currency}!')).toEqual(['No ', { path: 'invoice.number', format: 'text' }, ': ', { path: 'invoice.total', format: 'currency' }, '!'])
    expect(tokensOf('{x} {} {a.b:nope} { a.b }')).toEqual([])
    expect(strayBraces('{invoice.number}')).toBe(false)
    expect(strayBraces('{اسم}')).toBe(true)
  })
  it('shows names and keeps paths', () => {
    const stored = 'رقم {invoice.number} بمبلغ {invoice.total:currency} ({invoice.total:words}) {a.one}'
    const shown = 'رقم {رقم الفاتورة} بمبلغ {الإجمالي} ({الإجمالي: كتابةً}) {a.one}'
    expect(withNames(stored, fields, 'ar', name)).toBe(shown)
    expect(withPaths(shown, fields, 'ar', name)).toBe(stored)
    expect(withPaths('{invoice.total} {غير معروف} {الإجمالي: خطأ}', fields, 'ar', name)).toBe('{invoice.total:currency} {غير معروف} {الإجمالي: خطأ}')
  })
  it('counts them as fields of the block', () => {
    const text = (ar: string): Block => ({ id: 't', type: 'text', text: { ar, en: '' } })
    expect(missingFields(text('{invoice.number} {gone.field}'), fields)).toEqual(['gone.field'])
    const issues = (b: Block) => checkDesign({ ...emptyDesign('X'), body: [b] }, fields).map((i) => i.text)
    expect(issues(text('{gone.field}'))).toEqual(['issue.field'])
    expect(issues(text('{invoice.number:words}'))).toEqual(['issue.words'])
    expect(issues(text('{typo}'))).toEqual(['issue.braces'])
    const report = { ...emptyDesign(REPORT), params: [{ id: 'from', label: { ar: '', en: '' }, type: 'DATE' as const, default: '', required: false }], body: [{ ...text('{params.from:date}'), locked: true }] }
    expect(uses(report, 'params.from')).toBe(true)
    expect(uses(report, 'params.fro')).toBe(false)
    expect(lockedData(report)).toEqual(new Set(['params.from']))
  })
})

describe('barcodes', () => {
  it('writes Code 128 and EAN-13', () => {
    // Start, one symbol for each letter, check symbol and stop.
    expect(encode('INV-A', 'code128')?.bits.length).toBe(11 * 7 + 13)
    expect(encode('400638133393', 'ean13')).toMatchObject({ text: '4006381333931' })
    expect(encode('4006381333931', 'ean13')?.bits.length).toBe(95)
  })
  it('refuses what cannot be written', () => {
    expect(encode('فاتورة', 'code128')).toBeUndefined()
    expect(encode('4006381333930', 'ean13')).toBeUndefined()
    expect(encode('12', 'ean13')).toBeUndefined()
  })
  it('draws each bar once', () => expect(barPath('1101')).toBe(`M${QUIET} 0h2v1h-2zM${QUIET + 3} 0h1v1h-1z`))
  it('starts with the document number', () => expect(createBlock('barcode', fields)).toMatchObject({ path: 'invoice.number', kind: 'code128' }))
})
