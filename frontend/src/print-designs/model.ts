import type { BarcodeKind } from './barcode'

export type Label = { ar: string; en: string }
export type Align = 'start' | 'center' | 'end'
/** 'words' writes an amount out, with its currency. Only for a single amount: in a field or inside text. */
export type Format = 'text' | 'number' | 'currency' | 'date' | 'percent' | 'words'
export type FieldType = Exclude<Format, 'words'> | 'list'
export type Agg = 'NONE' | 'SUM' | 'AVG' | 'MIN' | 'MAX' | 'COUNT'
export type Op = 'exists' | 'eq' | 'ne' | 'gt' | 'lt'

export type Field = { path: string; type: FieldType; labelAr: string; labelEn: string; children?: Field[] | null }

export const FONTS = ['noto-sans', 'cairo', 'tajawal', 'plex', 'kufi', 'naskh', 'amiri'] as const
export type FontName = (typeof FONTS)[number]

export type Style = {
  font?: FontName; size?: number; bold?: boolean; italic?: boolean; underline?: boolean; lineHeight?: number; align?: Align
  /** Sizes of parts of the block: a table's head, the label of a field or KPI, and the value of a KPI. */
  headSize?: number; labelSize?: number; valueSize?: number
  color?: string; background?: string; borderColor?: string; paddingMm?: number
}
export type Condition = { path: string; op: Op; value?: string }

/** A locked block of a general design cannot be changed in the copies that tenants make of it. */
type Base = { id: string; style?: Style; visibleWhen?: Condition; locked?: boolean }
export type TableColumn = { path: string; label: Label; weight: number; format: Format; align?: Align; total?: Agg }
export type ColorRule = Condition & { target: 'row' | 'cell'; color?: string; background?: string }
export type TotalRow = { path: string; label: Label; format: Format; strong?: boolean }
export type ChartKind = 'bar' | 'hbar' | 'stacked' | 'line' | 'area' | 'pie' | 'donut'
export type Series = { path: string; label: Label; color?: string }
export type TableLines = 'rows' | 'grid' | 'outline' | 'none'
/** How a table is drawn. Whatever is missing is automatic. */
export type TableLook = {
  headBackground?: string; headColor?: string; stripeColor?: string
  lines?: TableLines; lineStyle?: 'solid' | 'dashed' | 'dotted'; lineMm?: number; lineColor?: string
  /** The least height: a row with more text still grows. */
  rowMm?: number
}
/** Without a line colour it is automatic, 'none' leaves the line out. In a free area a shape fills its box. */
export type ShapeBlock = Base & { type: 'shape'; shape: 'rect' | 'ellipse' | 'vline'; heightMm: number; fill?: string; line?: string; lineMm?: number; lineStyle?: 'solid' | 'dashed' | 'dotted'; radiusMm?: number }
/** A place to sign or stamp by hand, or a picture of the signature or stamp. */
export type SignatureBlock = Base & { type: 'signature'; shape: 'line' | 'circle' | 'box'; label: Label; heightMm: number; dataUrl?: string }
/** Labels with an empty line after each one, to be filled in with a pen on the printed page. */
export type PenBlock = Base & { type: 'pen'; items: { label: Label }[]; perRow: number; rowMm: number; lineStyle?: 'solid' | 'dashed' | 'dotted' }
export type FreeItem = { x: number; y: number; w: number; h: number; block: Block }

export type Block =
  | (Base & { type: 'text'; text: Label })
  | (Base & { type: 'field'; path: string; label?: Label; format: Format })
  | (Base & { type: 'image'; source: 'brand.logo' | 'upload'; dataUrl?: string; heightMm: number })
  | (Base & { type: 'table'; path: string; columns: TableColumn[]; striped?: boolean; look?: TableLook; groupBy?: string[]; rules?: ColorRule[] })
  | (Base & { type: 'totals'; rows: TotalRow[]; look?: TableLook })
  | (Base & { type: 'columns'; columns: { weight: number; blocks: Block[] }[] })
  | (Base & { type: 'free'; heightMm: number; items: FreeItem[] })
  | (Base & { type: 'chart'; path: string; chart: ChartKind; category: string; series: Series[]; heightMm: number; title: Label; format: Format; showValues?: boolean })
  | (Base & { type: 'kpi'; path: string; value: string; agg: Exclude<Agg, 'NONE'>; label: Label; format: Format })
  | (Base & { type: 'pivot'; path: string; row: string; column: string; value: string; agg: Exclude<Agg, 'NONE'>; label: Label; format: Format; look?: TableLook })
  | (Base & { type: 'line' })
  | (Base & { type: 'spacer'; heightMm: number })
  | (Base & { type: 'qr'; path: string; sizeMm: number })
  | (Base & { type: 'barcode'; path: string; kind: BarcodeKind; heightMm: number; barMm: number; showValue?: boolean })
  | ShapeBlock
  | SignatureBlock
  | PenBlock
  | (Base & { type: 'pageBreak' })

export type BlockType = Block['type']
export type BlockOf<T extends BlockType> = Extract<Block, { type: T }>

export type DatasetAgg = Agg | 'COUNT_DISTINCT'
export type DateStep = 'NONE' | 'MONTH' | 'YEAR'
export type FilterOp = 'EQ' | 'NE' | 'GT' | 'GTE' | 'LT' | 'LTE' | 'BETWEEN' | 'CONTAINS' | 'STARTS_WITH' | 'IN' | 'IS_EMPTY' | 'NOT_EMPTY'
export type DatasetColumn = { code: string; field?: string; step: DateStep; agg: DatasetAgg; label: Label }
export type DatasetFilter = { field: string; op: FilterOp; value?: string; value2?: string; param?: string; param2?: string }
export type DatasetSort = { column: string; dir: 'ASC' | 'DESC' }
export type Dataset = {
  id: string; name: Label; source: string; match: 'ALL' | 'ANY'
  columns: DatasetColumn[]; filters: DatasetFilter[]; sort: DatasetSort[]; limit: number
}
export type Param = { id: string; label: Label; type: 'TEXT' | 'NUMBER' | 'DATE'; default: string; required: boolean }
export type Calculated = { list: string; code: string; label: Label; type: 'text' | 'number' | 'currency' | 'percent'; expression: string }

export type PaperSize = 'A4' | 'A5' | 'LETTER' | 'ROLL80' | 'ROLL58' | 'CUSTOM'
/** Parts whose text size can be set for the whole document. */
export const PARTS = ['tableHead', 'tableBody', 'totals', 'label', 'chart', 'kpiLabel', 'kpiValue', 'pageNumber'] as const
export type Part = (typeof PARTS)[number]
export type Margins = { top: number; right: number; bottom: number; left: number }
/** Opacity and scale are percentages. The scale is for 'contain' only. */
export type Background = { source: 'upload' | 'brand.logo'; dataUrl?: string; fit: 'cover' | 'contain' | 'stretch'; scale?: number; opacity: number; firstOnly?: boolean }
/** Without a size the text is as large as the printed area allows. */
export type Watermark = { text: Label; color?: string; opacity: number; angle: number; size?: number; visibleWhen?: Condition }
export type Section = 'header' | 'body' | 'footer'
export type Design = {
  schemaVersion: 1
  documentType: string
  /** The same as a locked block, for the page and the fonts. */
  pageLocked?: boolean
  page: {
    size: PaperSize; orientation: 'portrait' | 'landscape'; direction: 'rtl' | 'ltr'
    /** For CUSTOM only. Without a height the page is as long as its content. */
    widthMm?: number; heightMm?: number
    language: 'ar' | 'en' | 'both'; marginMm: number; pageNumbers?: boolean
    /** One margin for each side of the paper, in place of marginMm. */
    margins?: Margins
    background?: Background
    watermark?: Watermark
  }
  theme: { primary: string; fontSize: number; font?: FontName; lineHeight?: number; sizes?: Partial<Record<Part, number>> }
  datasets?: Dataset[]
  params?: Param[]
  calculated?: Calculated[]
} & Record<Section, Block[]>

export type SourceField = { code: string; type: FieldType; labelAr: string; labelEn: string }
export type ReportSource = { code: string; nameAr: string; nameEn: string; fields: SourceField[] }

export const REPORT = 'REPORT'
export const SECTIONS: Section[] = ['header', 'body', 'footer']

export const newId = () => 'b' + Math.random().toString(36).slice(2, 9)

type Page = Design['page']
const SIZES = { A4: [210, 297], A5: [148, 210], LETTER: [216, 279] } as const
export const isSheet = (size: PaperSize): size is keyof typeof SIZES => size in SIZES

/** Width and height in millimetres. No height means a roll: one page, as long as its content. */
export function pageSize(page: Page): [number, number | undefined] {
  if (page.size === 'ROLL80') return [80, undefined]
  if (page.size === 'ROLL58') return [58, undefined]
  if (page.size === 'CUSTOM') return [page.widthMm ?? 100, page.heightMm]
  const [w, h] = SIZES[page.size]
  return page.orientation === 'landscape' ? [h, w] : [w, h]
}

/** The kinds of paper a tenant has a usual design for. The same rule as PrintPaper.cs. */
export const PAPERS = ['SHEET', 'ROLL80', 'ROLL58'] as const
export type Paper = (typeof PAPERS)[number]
export function paperOf(page: Page): Paper {
  const [w, h] = pageSize(page)
  return h ? 'SHEET' : w <= 65 ? 'ROLL58' : 'ROLL80'
}

/** Page numbers are printed inside the bottom margin, so they need some room there. */
export function marginsOf(page: Page): Margins {
  const m = page.margins ?? { top: page.marginMm, right: page.marginMm, bottom: page.marginMm, left: page.marginMm }
  return page.pageNumbers && pageSize(page)[1] ? { ...m, bottom: Math.max(m.bottom, 10) } : m
}

function fits(page: Page): boolean {
  const [w, h] = pageSize(page), m = marginsOf(page)
  return w - m.left - m.right >= 20 && (h === undefined || h - m.top - m.bottom >= 10)
}

/** The largest margin that leaves room to print. DesignValidator checks the same limits. */
export function maxMargin(page: Page): number {
  let m = 40
  while (m > 0 && !fits({ ...page, margins: undefined, marginMm: m })) m--
  return m
}

/** The same for one side, with the other three as they are. A letterhead can need a very large one. */
export function maxSide(page: Page, side: keyof Margins): number {
  let m = 100
  while (m > 0 && !fits({ ...page, margins: { ...marginsOf(page), [side]: m } })) m--
  return m
}

/** After a change of paper or page numbers: margins that no longer fit go back to one that does. */
export function settleMargins(page: Page) {
  if (page.margins && !fits(page)) delete page.margins
  page.marginMm = Math.min(page.marginMm, maxMargin(page))
}

/** Changes the paper and keeps the rest of the page settings possible on it. */
export function changePaper(page: Page, to: Pick<Page, 'size' | 'widthMm' | 'heightMm'>) {
  const wasRoll = !pageSize(page)[1]
  const [w, h] = pageSize(page)
  delete page.widthMm
  delete page.heightMm
  Object.assign(page, to.size === 'CUSTOM' && to.widthMm === undefined ? { ...to, widthMm: w, ...(h ? { heightMm: h } : {}) } : to)
  const isRoll = !pageSize(page)[1]
  if (isRoll || wasRoll) delete page.margins
  // Receipt printers cannot reach the edges: they print 72 mm of 80 and 48 mm of 58.
  if (page.size === 'ROLL80') page.marginMm = 4
  else if (page.size === 'ROLL58') page.marginMm = 5
  else if (isRoll && !wasRoll) page.marginMm = Math.min(page.marginMm, 4)
  if (isSheet(page.size) && wasRoll) page.marginMm = 12
  settleMargins(page)
}

export function emptyDesign(documentType: string): Design {
  return {
    schemaVersion: 1, documentType,
    page: { size: 'A4', orientation: 'portrait', direction: 'rtl', language: 'ar', marginMm: 12, pageNumbers: true },
    theme: { primary: 'brand', fontSize: 10 },
    header: [], body: [], footer: [],
    ...(documentType === REPORT ? { datasets: [], params: [], calculated: [] } : {}),
  }
}

export const isNumeric = (t: FieldType) => t === 'number' || t === 'currency' || t === 'percent'
export const formatOf = (t: FieldType): Format => (t === 'list' ? 'text' : t)

/** Type of a dataset column. Mirrors ReportDefinition.ColumnType on the server. */
export function columnType(c: DatasetColumn, source?: ReportSource): FieldType {
  if (c.agg === 'COUNT' || c.agg === 'COUNT_DISTINCT') return 'number'
  if (c.step !== 'NONE') return 'text'
  return source?.fields.find((f) => f.code === c.field)?.type ?? 'text'
}

/** Ready-made fields plus everything the design adds: parameters, datasets and calculated fields. */
export function allFields(design: Design, base: Field[], sources: ReportSource[]): Field[] {
  const own: Field[] = [
    ...(design.params ?? []).map((p): Field => ({
      path: `params.${p.id}`, type: p.type.toLowerCase() as FieldType, labelAr: p.label.ar, labelEn: p.label.en,
    })),
    ...(design.datasets ?? []).map((d): Field => {
      const source = sources.find((s) => s.code === d.source)
      return {
        path: `datasets.${d.id}`, type: 'list', labelAr: d.name.ar, labelEn: d.name.en,
        children: d.columns.map((c) => ({ path: c.code, type: columnType(c, source), labelAr: c.label.ar, labelEn: c.label.en })),
      }
    }),
  ]
  return [...own, ...base].map((f) => {
    const extra = (design.calculated ?? []).filter((c) => c.list === f.path)
    if (f.type !== 'list' || extra.length === 0) return f
    return { ...f, children: [...(f.children ?? []), ...extra.map((c) => ({ path: c.code, type: c.type, labelAr: c.label.ar, labelEn: c.label.en }))] }
  })
}
