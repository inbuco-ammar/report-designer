import { strFromU8, unzipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { bookOf, columnName, dayNumber, sheetNames, toExcel } from './excel'
import type { Data } from './data'
import { emptyDesign, REPORT, type Block, type Design } from './model'

const label = (ar: string, en = ar) => ({ ar, en })
const rows = [
  { branch: 'الرياض', day: '2026-01-31', item: '=1+1', code: '0012', qty: 2, total: 0.1 },
  { branch: 'جدة', day: '2026-02-01', item: 'A & B <c>', code: '0013', qty: 1, total: 100 },
  { branch: 'الرياض', day: null, item: null, code: '0014', qty: 3, total: 0.2 },
]
const design = (body: Block[], more: Partial<Design> = {}): Design => ({
  ...emptyDesign(REPORT), body,
  datasets: [{ id: 'd', name: label('المبيعات', 'Sales'), source: 'S', match: 'ALL', filters: [], sort: [], limit: 0,
    columns: ['branch', 'day', 'item', 'code', 'qty', 'total'].map((c) => ({ code: c, field: c, step: 'NONE', agg: 'NONE', label: label(`ع-${c}`, c) })) }],
  ...more,
})
const data = { currency: 'SAR', brand: { nameAr: 'شركة', nameEn: 'Co' }, params: { from: '2026-01-01', branch: null }, datasets: { d: rows }, truncated: [] } as unknown as Data
const table: Block = {
  id: 't', type: 'table', path: 'datasets.d', groupBy: ['branch'],
  columns: [
    { path: '#', label: label('م', 'No'), weight: 1, format: 'text' }, { path: 'day', label: label('اليوم', 'Day'), weight: 1, format: 'date' }, { path: 'item', label: label('الصنف', 'Item'), weight: 1, format: 'text' },
    { path: 'code', label: label('الرمز', 'Code'), weight: 1, format: 'text' }, { path: 'qty', label: label('الكمية', 'Qty'), weight: 1, format: 'number', total: 'SUM' }, { path: 'total', label: label('الإجمالي', 'Total'), weight: 1, format: 'currency', total: 'SUM' },
  ],
}
const files = (d: Design, given = data) => Object.fromEntries(Object.entries(unzipSync(toExcel(bookOf(d, given, 'تقرير')))).map(([k, v]) => [k, strFromU8(v)]))
const values = (cells: { value: unknown }[]) => cells.map((c) => c.value)

describe('Excel file', () => {
  it('counts days the way Excel does', () => {
    expect(dayNumber('2026-01-31')).toBe(46053)
    expect(dayNumber('1900-03-01')).toBe(61)
    expect(dayNumber('2024-02-29T10:00:00')).toBe(45351)
    expect(['2026-02-30', '2026-03', '1899-01-01', 'x'].map(dayNumber)).toEqual([null, null, null, null])
  })

  it('names columns and sheets the way Excel allows', () => {
    expect([0, 25, 26, 701, 702].map(columnName)).toEqual(['A', 'Z', 'AA', 'ZZ', 'AAA'])
    expect(sheetNames(['a/b:c', 'A B C', "'x'", '', 'History', 'ط'.repeat(40), 'ط'.repeat(40)])).toEqual(['a b c', 'A B C 2', 'x', 'Sheet', 'History 2', 'ط'.repeat(31), `${'ط'.repeat(29)} 2`])
  })

  it('keeps the order of the page and turns the group into a column', () => {
    const [s] = bookOf(design([table]), data, 'x').sheets
    expect(s.columns.map((c) => c.label)).toEqual(['ع-branch', 'م', 'اليوم', 'الصنف', 'الرمز', 'الكمية', 'الإجمالي'])
    expect(values(s.columns[0].cells)).toEqual(['الرياض', 'الرياض', 'جدة'])
    expect(values(s.columns[1].cells)).toEqual([1, 2, 3])
    expect(values(s.columns[2].cells)).toEqual([46053, null, 46054])
    expect(s.columns[6].total?.value).toBe(100.3)
  })

  it('writes numbers as numbers, and text never as a formula', () => {
    const sheet = files(design([table]))['xl/worksheets/sheet2.xml']
    expect(sheet).toContain('rightToLeft="1"')
    expect(sheet).toMatch(/<c r="D2" s="\d+" t="inlineStr"><is><t xml:space="preserve">=1\+1<\/t>/)
    expect(sheet).toContain('>0012<')
    expect(sheet).toContain('A &amp; B &lt;c&gt;')
    expect(sheet).toMatch(/<c r="G2" s="\d+"><v>0.1<\/v>/)
    expect(sheet).toMatch(/<c r="G5" s="\d+"><f>SUBTOTAL\(9,G2:G4\)<\/f><v>100.3<\/v>/)
    expect(sheet).toContain('<autoFilter ref="A1:G4"/>')
    expect(sheet.match(/<f>/g)).toHaveLength(2)
  })

  it('survives signs that a file may not hold', () => {
    const odd = { ...data, datasets: { d: [{ ...rows[0], item: 'a\u0001b\uD800c _x0041_ 😀' }] } } as unknown as Data
    expect(files(design([table]), odd)['xl/worksheets/sheet2.xml']).toContain('>abc _x005F_x0041_ 😀<')
  })

  it('does not promise a live total where Excel would count something else', () => {
    const mixed = { ...table, columns: [{ path: 'item', label: label('x'), weight: 1, format: 'text', total: 'COUNT' }, { path: 'day', label: label('x'), weight: 1, format: 'date', total: 'MAX' }] } as Block
    const [, item, day] = bookOf(design([mixed]), data, 'x').sheets[0].columns
    expect(item.total).toEqual({ value: 3, kind: 'number', formula: undefined })
    expect(day.total).toBeUndefined()
  })

  it('has the figures, the questions and a warning on the first sheet', () => {
    const d = design([{ id: 'k', type: 'kpi', path: 'datasets.d', value: 'total', agg: 'SUM', label: label('مجموع'), format: 'currency' }], {
      params: [{ id: 'from', label: label('من'), type: 'DATE', default: '', required: false }, { id: 'branch', label: label('الفرع'), type: 'TEXT', default: '', required: false }],
    })
    const book = bookOf(d, { ...data, truncated: ['d'] }, 'x', 50_000)
    expect(book.about.map((a) => [a.label, a.cell.value])).toEqual([['المؤسسة', 'شركة'], ['من', 46023], ['الفرع', 'الكل'], ['مجموع', 100.3], ['تنبيه', expect.stringContaining('50,000')]])
    expect(book.sheets).toEqual([])
    expect(Object.keys(unzipSync(toExcel(book)))).toHaveLength(6)
  })

  it('adds up pivots and charts, and leaves out what the page hides', () => {
    const pivot: Block = { id: 'p', type: 'pivot', path: 'datasets.d', row: 'item', column: 'branch', value: 'total', agg: 'SUM', label: label('الصنف'), format: 'currency' }
    const chart: Block = { id: 'c', type: 'chart', path: 'datasets.d', chart: 'bar', category: 'branch', series: [{ path: 'total', label: label('مبيعات') }], heightMm: 50, title: label('حسب الفرع'), format: 'currency' }
    const book = bookOf(design([{ id: 'x', type: 'columns', columns: [{ weight: 1, blocks: [pivot] }, { weight: 1, blocks: [chart] }] }, { ...table, visibleWhen: { path: 'params.branch', op: 'exists' } }]), data, 'x')
    expect(book.sheets.map((s) => s.name)).toEqual(['تحليل - المبيعات', 'حسب الفرع'])
    expect(book.sheets[0].columns.map((c) => c.label)).toEqual(['الصنف', 'الرياض', 'جدة', 'الإجمالي'].sort((a, b) => (a === 'الصنف' ? -1 : b === 'الصنف' ? 1 : a === 'الإجمالي' ? 1 : b === 'الإجمالي' ? -1 : a.localeCompare(b, 'ar'))))
    expect(book.sheets[0].columns.at(-1)!.total?.value).toBe(100.3)
    expect(book.sheets[1].columns.map((c) => values(c.cells))).toEqual([['الرياض', 'جدة'], [0.3, 100]])
  })

  it('works with an empty report', () => {
    const none = { ...data, datasets: { d: [] } } as unknown as Data
    const sheet = files(design([table]), none)['xl/worksheets/sheet2.xml']
    expect(sheet).not.toContain('autoFilter')
    expect(sheet).not.toContain('SUBTOTAL')
  })
})
