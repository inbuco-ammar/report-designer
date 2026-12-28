import { strToU8, zipSync } from 'fflate'
import { aggregate, get, groupBy, holds, isEmpty, rowsOf, withCalculated, type Data, type Row } from './data'
import { format, pick, type Lang } from './format'
import { SECTIONS, type Agg, type Block, type BlockOf, type Design, type Format } from './model'

/**
 * A report as an Excel file: values that can be added up and filtered, not a picture of the page.
 * The first sheet says what the report is. Every table, pivot and chart then has a sheet of its own.
 */

type Kind = Exclude<Format, 'words'>
export type Cell = { value: string | number | null; kind: Kind }
/** Works on the rows that a filter leaves. Without it the total is a plain number. */
type Total = Cell & { formula?: string }
export type Column = { label: string; cells: Cell[]; total?: Total }
export type Sheet = { name: string; columns: Column[]; totalLabel?: string }
export type Book = { title: string; rtl: boolean; currency?: string; about: { label: string; cell: Cell; strong?: boolean }[]; sheets: Sheet[] }

const SAY = {
  summary: { ar: 'ملخص', en: 'Summary' }, company: { ar: 'المؤسسة', en: 'Company' }, all: { ar: 'الكل', en: 'All' }, note: { ar: 'تنبيه', en: 'Note' },
  total: { ar: 'الإجمالي', en: 'Total' }, analysis: { ar: 'تحليل', en: 'Analysis' }, chart: { ar: 'رسم', en: 'Chart' },
  cut: { ar: 'القائمة طويلة وفي هذا الملف أول {n} صف منها فقط: {list}. ضيّق المدة لترى نتيجة كاملة.', en: 'This list is long and only its first {n} rows are in this file: {list}. Narrow the period for a complete result.' },
}

const DAY = /^(\d{4})-(\d{2})-(\d{2})(?=$|T)/

/** Excel counts days, and its first correct day is 1 March 1900. */
export function dayNumber(value: string): number | null {
  const m = DAY.exec(value)
  if (!m) return null
  const time = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  if (new Date(time).toISOString().slice(0, 10) !== m[0].slice(0, 10)) return null
  const n = time / 86_400_000 + 25_569
  return n >= 61 ? n : null
}

function cell(value: unknown, as: Format): Cell {
  if (isEmpty(value)) return { value: null, kind: 'text' }
  if (typeof value === 'boolean') return { value: String(value), kind: 'text' }
  if (as === 'date') {
    const n = dayNumber(String(value))
    return n === null ? { value: String(value), kind: 'text' } : { value: n, kind: 'date' }
  }
  if (as === 'text') return typeof value === 'number' ? { value, kind: 'number' } : { value: String(value), kind: 'text' }
  const n = Number(value)
  return Number.isFinite(n) ? { value: n, kind: as === 'words' ? 'currency' : as } : { value: String(value), kind: 'text' }
}

const FUNCTION: Partial<Record<Agg, number>> = { SUM: 9, AVG: 1, MIN: 5, MAX: 4 }

function total(rows: Row[], path: string, agg: Agg, as: Format, cells: Cell[]): Total | undefined {
  if (agg === 'NONE') return
  const value = aggregate(rows, path, agg)
  if (value === null) return
  const filled = cells.filter((c) => c.value !== null)
  // The formula and the design must agree, so it is used only where Excel sees the same numbers.
  const same = agg === 'COUNT' ? filled.length === cells.length : filled.length > 0 && filled.every((c) => typeof c.value === 'number' && c.kind !== 'date')
  return { ...cell(value, agg === 'COUNT' ? 'number' : as), formula: same ? `SUBTOTAL(${agg === 'COUNT' ? 3 : FUNCTION[agg]},@)` : undefined }
}

/** Everything that is drawn, in the order of the page. */
function shownBlocks(design: Design, data: Data): Block[] {
  const visit = (b: Block): Block[] => {
    if (b.visibleWhen && !holds(get(data, b.visibleWhen.path), b.visibleWhen)) return []
    if (b.type === 'columns') return b.columns.flatMap((c) => c.blocks.flatMap(visit))
    if (b.type === 'free') return b.items.flatMap((i) => visit(i.block))
    return [b]
  }
  return SECTIONS.flatMap((s) => design[s].flatMap(visit))
}

export function bookOf(design: Design, given: Data, title: string, rowLimit = 5000): Book {
  const data = withCalculated(design, given)
  const lang = design.page.language, one: Lang = lang === 'en' ? 'en' : 'ar'
  const currency = data.currency
  const sets = new Map((design.datasets ?? []).map((d) => [`datasets.${d.id}`, d]))
  const nameOfList = (path: string) => { const d = sets.get(path); return d ? pick(d.name, one) : path }
  const labelOf = (list: string, code: string) => {
    const l = sets.get(list)?.columns.find((c) => c.code === code)?.label ?? design.calculated?.find((c) => c.list === list && c.code === code)?.label
    return l ? pick(l, lang) : code
  }
  const blocks = shownBlocks(design, data)

  const table = (b: BlockOf<'table'>): Sheet => {
    const groups = b.groupBy ?? []
    // The same order as on the page, where the rows of a group stand together.
    const inOrder = (list: Row[], depth: number): Row[] => (depth === groups.length ? list : groupBy(list, groups[depth]).flatMap(([, inner]) => inOrder(inner, depth + 1)))
    const rows = inOrder(rowsOf(data, b.path), 0)
    // On the page a group has a heading above its rows. Here it is a column, so that Excel can filter by it.
    const before = groups.filter((g) => !b.columns.some((c) => c.path === g)).map((g): Column => {
      const days = rows.every((r) => isEmpty(r[g]) || DAY.test(String(r[g])))
      return { label: labelOf(b.path, g), cells: rows.map((r) => cell(r[g], days ? 'date' : 'text')) }
    })
    const columns = b.columns.map((c): Column => {
      if (c.path === '#') return { label: pick(c.label, lang) || '#', cells: rows.map((_, i) => ({ value: i + 1, kind: 'number' })) }
      const cells = rows.map((r) => cell(r[c.path], c.format))
      return { label: pick(c.label, lang), cells, total: rows.length ? total(rows, c.path, c.total ?? 'NONE', c.format, cells) : undefined }
    })
    return { name: nameOfList(b.path), columns: [...before, ...columns], totalLabel: SAY.total[one] }
  }

  const pivot = (b: BlockOf<'pivot'>): Sheet => {
    const rows = rowsOf(data, b.path)
    const key = (r: Row, path: string) => (isEmpty(r[path]) ? '' : String(r[path]))
    const heads = groupBy(rows, b.column).map(([k]) => k).sort((x, y) => x.localeCompare(y, one, { numeric: true }))
    const value = (list: Row[]) => cell(list.length ? aggregate(list, b.value, b.agg) : null, b.agg === 'COUNT' ? 'number' : b.format)
    const lines = groupBy(rows, b.row)
    const column = (label: string, pickRows: (list: Row[]) => Row[]): Column => ({ label, cells: lines.map(([, list]) => value(pickRows(list))), total: value(pickRows(rows)) })
    return {
      name: `${SAY.analysis[one]} - ${nameOfList(b.path)}`, totalLabel: SAY.total[one],
      columns: [
        { label: pick(b.label, lang), cells: lines.map(([k]) => ({ value: k || '—', kind: 'text' })) },
        ...heads.map((h) => column(h || '—', (list) => list.filter((r) => key(r, b.column) === h))),
        column(SAY.total[one], (list) => list),
      ],
    }
  }

  const chart = (b: BlockOf<'chart'>): Sheet => {
    const points = groupBy(rowsOf(data, b.path), b.category)
    const series = b.chart === 'pie' || b.chart === 'donut' ? b.series.slice(0, 1) : b.series
    return {
      name: pick(b.title, one) || `${SAY.chart[one]} - ${nameOfList(b.path)}`,
      columns: [
        { label: labelOf(b.path, b.category), cells: points.map(([k]) => ({ value: k || '—', kind: 'text' })) },
        ...series.map((s): Column => ({ label: pick(s.label, lang), cells: points.map(([, list]) => cell(aggregate(list, s.path, 'SUM') ?? 0, b.format)) })),
      ],
    }
  }

  const company = data.brand?.[one === 'ar' ? 'nameAr' : 'nameEn'] || data.brand?.nameAr || data.brand?.nameEn
  const about: Book['about'] = []
  if (company) about.push({ label: SAY.company[one], cell: { value: company, kind: 'text' } })
  for (const p of design.params ?? []) {
    const v = get(data, `params.${p.id}`)
    about.push({ label: pick(p.label, lang), cell: isEmpty(v) ? { value: SAY.all[one], kind: 'text' } : cell(v, p.type === 'DATE' ? 'date' : p.type === 'NUMBER' ? 'number' : 'text') })
  }
  for (const b of blocks)
    if (b.type === 'kpi') about.push({ label: pick(b.label, lang), cell: cell(aggregate(rowsOf(data, b.path), b.value, b.agg), b.agg === 'COUNT' ? 'number' : b.format), strong: true })
  const cut = (Array.isArray(data.truncated) ? data.truncated as string[] : []).map((id) => nameOfList(`datasets.${id}`))
  if (cut.length) about.push({ label: SAY.note[one], cell: { value: SAY.cut[one].replace('{n}', format(rowLimit, 'number', one)).replace('{list}', cut.join('، ')), kind: 'text' } })

  return {
    title, rtl: design.page.direction === 'rtl', currency, about,
    sheets: blocks.flatMap((b) => (b.type === 'table' ? [table(b)] : b.type === 'pivot' ? [pivot(b)] : b.type === 'chart' ? [chart(b)] : [])),
  }
}

// ---- The file --------------------------------------------------------------------------------

/** Text that Excel reads back unchanged. It takes _x0041_ for a letter, and refuses control characters. */
const xml = (s: string) => s.slice(0, 32_767)
  // eslint-disable-next-line no-control-regex
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '')
  .replace(/_(?=x[0-9A-Fa-f]{4}_)/g, '_x005F_')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export function columnName(i: number): string {
  let s = ''
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s
  return s
}

/** Excel allows 31 letters, not these signs, and no name twice. */
export function sheetNames(wanted: string[]): string[] {
  const taken = new Set<string>(['history'])
  return wanted.map((w) => {
    const base = w.replace(/[[\]:*?/\\\u0000-\u001F]/g, ' ').replace(/\s+/g, ' ').replace(/^[' ]+|[' ]+$/g, '') || 'Sheet'
    for (let i = 1; ; i++) {
      const end = i === 1 ? '' : ` ${i}`
      const name = base.slice(0, 31 - end.length).replace(/[' \uD800-\uDBFF]+$/, '') + end
      if (!taken.has(name.toLowerCase())) { taken.add(name.toLowerCase()); return name }
    }
  })
}

const FORMATS = ['General', '#,##0', '#,##0.00##', 'yyyy\\-mm\\-dd', '0%', '0.00%', 'money'] as const
type NumberFormat = (typeof FORMATS)[number]
const LOOKS = ['plain', 'head', 'total', 'title', 'label', 'typed'] as const
type Look = (typeof LOOKS)[number]
const styleId = (f: NumberFormat, look: Look) => LOOKS.indexOf(look) * FORMATS.length + FORMATS.indexOf(f)

function styles(currency = 'SAR'): string {
  const digits = new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? 2
  const money = digits ? `#,##0.${'0'.repeat(digits)}` : '#,##0'
  const font = (more = '', size = 11) => `<font>${more}<sz val="${size}"/><name val="Arial"/><family val="2"/></font>`
  // font, fill, border and what else each look needs
  const look: Record<Look, [number, number, number, string]> = {
    plain: [0, 0, 0, '<alignment vertical="top"/>'], head: [1, 2, 1, '<alignment vertical="center" wrapText="1"/>'], total: [1, 0, 2, ''],
    title: [2, 0, 0, ''], label: [1, 0, 0, '<alignment vertical="top"/>'], typed: [0, 0, 0, '<alignment vertical="top"/>'],
  }
  const xfs = LOOKS.flatMap((l) => FORMATS.map((_, f) => {
    const [fontId, fill, border, inner] = look[l]
    return `<xf numFmtId="${f === 0 ? 0 : 163 + f}" fontId="${fontId}" fillId="${fill}" borderId="${border}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"${l === 'typed' ? ' quotePrefix="1"' : ''}>${inner}</xf>`
  }))
  const line = (side: string) => `<${side} style="thin"><color rgb="FF98A2B3"/></${side}>`
  return `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">`
    + `<numFmts count="${FORMATS.length - 1}">${FORMATS.slice(1).map((f, i) => `<numFmt numFmtId="${164 + i}" formatCode="${f === 'money' ? money : f}"/>`).join('')}</numFmts>`
    + `<fonts count="3">${font()}${font('<b/>')}${font('<b/>', 14)}</fonts>`
    + `<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEAECF0"/></patternFill></fill></fills>`
    + `<borders count="3"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top/>${line('bottom')}<diagonal/></border><border><left/><right/>${line('top')}<bottom/><diagonal/></border></borders>`
    + `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>`
    + `<cellXfs count="${xfs.length}">${xfs.join('')}</cellXfs></styleSheet>`
}

/** One format for a whole column, so that its decimals stand under each other. */
function numberFormat(cells: Cell[]): (c: Cell) => NumberFormat {
  const whole = (kind: Kind, times: number) => cells.every((c) => c.kind !== kind || Number.isInteger(Number(((c.value as number) * times).toFixed(6))))
  const number = whole('number', 1) ? '#,##0' : '#,##0.00##', percent = whole('percent', 100) ? '0%' : '0.00%'
  return (c) => ({ text: 'General', number, percent, currency: 'money', date: 'yyyy\\-mm\\-dd' } as const)[c.kind]
}

function cellXml(at: string, c: Total, f: NumberFormat, look: Look = 'plain'): string {
  if (c.value === null) return look === 'plain' ? '' : `<c r="${at}" s="${styleId('General', look)}"/>`
  if (typeof c.value === 'number') return `<c r="${at}" s="${styleId(f, look)}">${c.formula ? `<f>${c.formula}</f>` : ''}<v>${c.value}</v></c>`
  // Text is never a formula here. The mark keeps it text even after somebody edits the cell.
  const own = look === 'plain' && /^[=+\-@\t]/.test(c.value) ? 'typed' : look
  return `<c r="${at}" s="${styleId('General', own)}" t="inlineStr"><is><t xml:space="preserve">${xml(c.value)}</t></is></c>`
}

const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
const MAIN = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"'
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'

const view = (rtl: boolean, active: boolean, freeze: boolean) =>
  `<sheetViews><sheetView${rtl ? ' rightToLeft="1"' : ''}${active ? ' tabSelected="1"' : ''} workbookViewId="0">${freeze ? '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>' : ''}</sheetView></sheetViews>`

const shown = (c: Cell) => (c.value === null ? 0 : typeof c.value === 'string' ? c.value.length : c.kind === 'date' ? 10 : c.value.toFixed(c.kind === 'number' ? 0 : 2).length * 1.3)

function sheetXml(s: Sheet, rtl: boolean, active: boolean): string {
  const count = s.columns[0]?.cells.length ?? 0, last = columnName(s.columns.length - 1)
  const hasTotal = count > 0 && s.columns.some((c) => c.total)
  const formats = s.columns.map((c) => numberFormat(c.total && c.total.kind !== 'text' ? [...c.cells, c.total] : c.cells))
  const widths = s.columns.map((c) => Math.min(60, Math.max(9, ...[...c.cells.slice(0, 500), ...(c.total ? [c.total] : [])].map(shown), Math.min(c.label.length * 1.2, 24)) + 2))
  const rows = [`<row r="1">${s.columns.map((c, i) => cellXml(`${columnName(i)}1`, { value: c.label, kind: 'text' }, 'General', 'head')).join('')}</row>`]
  const names = s.columns.map((_, i) => columnName(i))
  for (let r = 0; r < count; r++) rows.push(`<row r="${r + 2}">${s.columns.map((c, i) => cellXml(`${names[i]}${r + 2}`, c.cells[r], formats[i](c.cells[r]))).join('')}</row>`)
  if (hasTotal) {
    // The word goes into the first column, unless that one has a total of its own.
    rows.push(`<row r="${count + 2}">${s.columns.map((c, i) => {
      const t: Total = c.total ? { ...c.total, formula: c.total.formula?.replace('@', `${names[i]}2:${names[i]}${count + 1}`) } : { value: i === 0 ? s.totalLabel ?? null : null, kind: 'text' }
      return cellXml(`${names[i]}${count + 2}`, t, formats[i](t), 'total')
    }).join('')}</row>`)
  }
  return `${HEAD}<worksheet ${MAIN}><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>${view(rtl, active, true)}<sheetFormatPr defaultRowHeight="15"/>`
    + `<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w.toFixed(1)}" customWidth="1"/>`).join('')}</cols><sheetData>${rows.join('')}</sheetData>`
    + (count > 0 ? `<autoFilter ref="A1:${last}${count + 1}"/>` : '')
    + `<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="${s.columns.length > 6 ? 'landscape' : 'portrait'}" fitToHeight="0"/>`
    // Tax and phone numbers are text on purpose, so Excel need not warn about them.
    + `<ignoredErrors><ignoredError sqref="A1:${last}${count + 2}" numberStoredAsText="1"/></ignoredErrors></worksheet>`
}

function aboutXml(book: Book, active: boolean): string {
  const rows = [`<row r="1">${cellXml('A1', { value: book.title, kind: 'text' }, 'General', 'title')}</row>`]
  book.about.forEach((a, i) => {
    const r = i + 3
    rows.push(`<row r="${r}">${cellXml(`A${r}`, { value: a.label, kind: 'text' }, 'General', 'label')}${cellXml(`B${r}`, a.cell, numberFormat([a.cell])(a.cell), a.strong ? 'label' : 'plain')}</row>`)
  })
  return `${HEAD}<worksheet ${MAIN}>${view(book.rtl, active, false)}<sheetFormatPr defaultRowHeight="15"/><cols><col min="1" max="1" width="28" customWidth="1"/><col min="2" max="2" width="28" customWidth="1"/></cols><sheetData>${rows.join('')}</sheetData>`
    + `<ignoredErrors><ignoredError sqref="A1:B${book.about.length + 2}" numberStoredAsText="1"/></ignoredErrors></worksheet>`
}

export function toExcel(book: Book): Uint8Array<ArrayBuffer> {
  const names = sheetNames([SAY.summary[book.rtl ? 'ar' : 'en'], ...book.sheets.map((s) => s.name)])
  // Whoever has no figures on the first sheet wants to see the rows at once.
  const active = book.sheets.length > 0 && !book.about.some((a) => a.strong) ? 1 : 0
  const file = (i: number) => `worksheets/sheet${i + 1}.xml`
  const files: Record<string, string> = {
    '[Content_Types].xml': `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${names.map((_, i) => `<Override PartName="/xl/${file(i)}" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`,
    '_rels/.rels': `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `${HEAD}<workbook ${MAIN}><bookViews><workbookView activeTab="${active}"/></bookViews><sheets>${names.map((n, i) => `<sheet name="${xml(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${names.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${REL}/worksheet" Target="${file(i)}"/>`).join('')}<Relationship Id="rId${names.length + 1}" Type="${REL}/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': HEAD + styles(book.currency),
    [`xl/${file(0)}`]: aboutXml(book, active === 0),
  }
  book.sheets.forEach((s, i) => { files[`xl/${file(i + 1)}`] = sheetXml(s, book.rtl, active === i + 1) })
  return zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])), { level: 6 }) as Uint8Array<ArrayBuffer>
}

export function reportToExcel(design: Design, data: Data, title: string, rowLimit?: number): Blob {
  return new Blob([toExcel(bookOf(design, data, title, rowLimit))], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
}
