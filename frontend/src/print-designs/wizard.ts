import type { Lang } from './format'
import {
  allFields, emptyDesign, formatOf, isNumeric, newId, REPORT,
  type Block, type ChartKind, type Dataset, type DatasetColumn, type DateStep, type Design, type Field, type Label, type Param, type ReportSource, type SourceField,
} from './model'

/** Turns the answers of the step by step start into an ordinary report design. Nothing here is special to the wizard afterwards. */

export type Measure = { field: string; agg: 'SUM' | 'AVG' | 'MIN' | 'MAX' }
export type Period = 'year' | 'month' | 'all'
export type Answers = {
  source: string
  /** Every record on a line of its own, or records added up by something. */
  kind: 'list' | 'summary'
  // For a list
  columns: string[]
  sums: string[]
  groupBy: string
  // For a summary: one or two fields to add up by
  by: { field: string; step: DateStep }[]
  measures: Measure[]
  count: boolean
  order: 'name' | 'value'
  /** Zero means all. */
  top: number
  // Questions for whoever runs the report
  date: string
  period: Period
  ask: string[]
  // Look
  cards: boolean
  chart: ChartKind | 'none'
  table: 'table' | 'pivot'
  name: Label
}

export const MAX_COLUMNS = 12
const LIST = 'main', COUNT = 'row_count'
const label = (f: SourceField): Label => ({ ar: f.labelAr, en: f.labelEn })

/** A name kept in two languages: item_ar and item_en. A report in one language needs one of them. */
const isTwin = (f: SourceField, all: SourceField[], lang: Lang) => {
  const other = lang === 'ar' ? f.code.replace(/_en$/, '_ar') : f.code.replace(/_ar$/, '_en')
  return other !== f.code && all.some((x) => x.code === other)
}
/** Adding up prices or rates gives a number without a meaning, so it is not suggested. */
const addsUp = (f: SourceField) => isNumeric(f.type) && f.type !== 'percent' && !/(^|_)(price|rate|cost)(_|$)/.test(f.code)

/** Sensible answers for a source, so that "next, next, create" already gives a useful report. */
export function firstAnswers(source: ReportSource, lang: Lang, name: Label = { ar: '', en: '' }): Answers {
  const fields = source.fields.filter((f) => !isTwin(f, source.fields, lang))
  const date = source.fields.find((f) => f.type === 'date')
  const words = fields.filter((f) => f.type === 'text')
  // Money first: the total is usually the last amount.
  const best = source.fields.filter(addsUp).findLast((f) => f.type === 'currency') ?? source.fields.find(addsUp)
  // The amount is often the last field, and a list without it says little.
  const columns = fields.filter((f, i) => i < 9 || f === best).map((f) => f.code)
  const by = date ? { field: date.code, step: 'MONTH' as const } : { field: (words[0] ?? fields[0]).code, step: 'NONE' as const }
  return {
    source: source.code, kind: 'summary', columns, sums: source.fields.filter(addsUp).map((f) => f.code), groupBy: '',
    by: [by], measures: best ? [{ field: best.code, agg: 'SUM' }] : [], count: !best, order: 'name', top: 0,
    date: date?.code ?? '', period: 'year', ask: [], cards: true, chart: 'bar', table: 'table', name,
  }
}

/** What still has to be chosen before the next step, if anything. */
export function missing(a: Answers, step: 'data' | 'content' | 'filter' | 'look'): 'columns' | 'by' | 'measure' | 'name' | null {
  if (step === 'content') {
    if (a.kind === 'list') return a.columns.some((c) => c !== a.groupBy) ? null : 'columns'
    if (!a.by.length) return 'by'
    return a.measures.length || a.count ? null : 'measure'
  }
  return step === 'look' && !a.name.ar.trim() && !a.name.en.trim() ? 'name' : null
}

/** Charts add up the rows of a category. With two fields that is right for sums and counts only. */
const inChart = (a: Answers, agg: string) => a.by.length < 2 || agg === 'SUM' || agg === 'COUNT'
export const chartPossible = (a: Answers) => (a.kind === 'list' ? !!a.groupBy && a.sums.some((s) => a.columns.includes(s)) : a.count || a.measures.some((m) => inChart(a, m.agg)))
/** The totals of a pivot are made from its cells, and an average of averages would be wrong. */
export const pivotPossible = (a: Answers) => a.kind === 'summary' && a.by.length === 2 && (a.count || a.measures.some((m) => m.agg !== 'AVG'))
export const topPossible = (a: Answers) => a.kind === 'summary' && a.by.length === 1 && a.order === 'value'

/** `fields` are the ready-made fields of reports that this user may use. */
export function buildReport(a: Answers, source: ReportSource, fields: Field[], lang: Lang): Design {
  const design = emptyDesign(REPORT)
  design.page.language = lang
  design.page.direction = lang === 'ar' ? 'rtl' : 'ltr'
  const name: Label = { ar: a.name.ar.trim() || a.name.en.trim() || source.nameAr, en: a.name.en.trim() || a.name.ar.trim() || source.nameEn }
  const field = (code: string) => source.fields.find((f) => f.code === code)
  const list = a.kind === 'list'

  // Questions
  const params: Param[] = []
  const filters: Dataset['filters'] = []
  if (field(a.date)) {
    const start = { year: '@yearStart', month: '@monthStart', all: '' }[a.period]
    params.push({ id: 'from_date', label: { ar: 'من تاريخ', en: 'From' }, type: 'DATE', default: start, required: false },
      { id: 'to_date', label: { ar: 'إلى تاريخ', en: 'To' }, type: 'DATE', default: start && '@today', required: false })
    filters.push({ field: a.date, op: 'BETWEEN', param: 'from_date', param2: 'to_date' })
  }
  a.ask.map(field).forEach((f, i) => {
    if (!f) return
    params.push({ id: `ask_${i + 1}`, label: label(f), type: 'TEXT', default: '', required: false })
    // Part of the name is enough, since the reader types it.
    filters.push({ field: f.code, op: 'CONTAINS', param: `ask_${i + 1}` })
  })

  // Data
  const plain = (f: SourceField): DatasetColumn => ({ code: f.code, field: f.code, step: 'NONE', agg: 'NONE', label: label(f) })
  const columns: DatasetColumn[] = []
  const group = list ? field(a.groupBy) : undefined
  if (list) {
    if (group && !a.columns.includes(group.code)) columns.push(plain(group))
    // The order of the source, whatever the order of ticking.
    columns.push(...source.fields.filter((f) => a.columns.includes(f.code)).map(plain))
  } else {
    for (const b of a.by) {
      const f = field(b.field)
      if (!f) continue
      const step = f.type === 'date' ? b.step : 'NONE'
      columns.push({ ...plain(f), step, label: step === 'MONTH' ? { ar: 'الشهر', en: 'Month' } : step === 'YEAR' ? { ar: 'السنة', en: 'Year' } : label(f) })
    }
    for (const m of a.measures) {
      const f = field(m.field)
      if (f) columns.push({ ...plain(f), agg: m.agg, label: m.agg === 'SUM' ? label(f) : { ar: `${{ AVG: 'متوسط', MIN: 'أقل', MAX: 'أعلى' }[m.agg]} ${f.labelAr}`, en: `${{ AVG: 'Average', MIN: 'Lowest', MAX: 'Highest' }[m.agg]} ${f.labelEn.toLowerCase()}` } })
    }
    if (a.count) columns.push({ code: COUNT, step: 'NONE', agg: 'COUNT', label: { ar: 'العدد', en: 'Count' } })
  }
  const numbers = columns.filter((c) => c.agg !== 'NONE')
  const keys = columns.filter((c) => c.agg === 'NONE')

  const sort: Dataset['sort'] = []
  if (list) {
    if (group) sort.push({ column: group.code, dir: 'ASC' })
    if (a.columns.includes(a.date) && a.date !== group?.code) sort.push({ column: a.date, dir: 'DESC' })
  } else if (a.order === 'value' && numbers[0]) {
    if (keys.length === 2) sort.push({ column: keys[0].code, dir: 'ASC' })
    sort.push({ column: numbers[0].code, dir: 'DESC' })
  } else sort.push(...keys.map((k) => ({ column: k.code, dir: 'ASC' as const })))

  design.params = params
  design.datasets = [{ id: LIST, name, source: source.code, match: 'ALL', columns, filters, sort, limit: topPossible(a) ? a.top : 0 }]

  // Page
  const path = `datasets.${LIST}`
  const all = allFields(design, fields, [source])
  const children = all.find((f) => f.path === path)!.children!
  const typeOf = (code: string) => children.find((c) => c.path === code)!.type
  /** What can be added up over the rows of the report. An average of averages would be wrong. */
  const totals = (list ? columns.filter((c) => a.sums.includes(c.code) && isNumeric(typeOf(c.code))) : numbers.filter((c) => c.agg !== 'AVG'))
    .map((c) => ({ code: c.code, label: c.label, agg: c.agg === 'MIN' || c.agg === 'MAX' ? c.agg : ('SUM' as const) }))

  const own = (p: string) => fields.some((f) => f.path === p)
  const company = lang === 'ar' ? 'brand.nameAr' : 'brand.nameEn'
  const heading: Block[] = []
  if (own(company)) heading.push({ id: newId(), type: 'field', path: company, format: 'text', style: { size: 14, bold: true, color: 'brand' } })
  heading.push({ id: newId(), type: 'text', text: name, style: { size: 12, bold: true } })
  if (params.some((p) => p.id === 'from_date')) {
    heading.push({
      id: newId(), type: 'text', style: { color: '#667085' }, visibleWhen: { path: 'params.from_date', op: 'exists' },
      text: { ar: 'من {params.from_date:date} إلى {params.to_date:date}', en: 'From {params.from_date:date} to {params.to_date:date}' },
    })
  }
  design.header = [
    { id: newId(), type: 'columns', columns: [{ weight: 4, blocks: heading }, { weight: 1, blocks: [{ id: newId(), type: 'image', source: 'brand.logo', heightMm: 14, style: { align: 'end' } }] }] },
    { id: newId(), type: 'line', style: { color: 'brand' } },
  ]

  const top = design.datasets[0].limit
  // The total is usually the last amount.
  const main = totals.findLast((x) => typeOf(x.code) === 'currency') ?? totals[0]
  const gap = (): Block => ({ id: newId(), type: 'spacer', heightMm: 4 })
  if (a.cards) {
    const chosen = list && main ? [main, ...totals.filter((x) => x !== main)].slice(0, 2) : totals.slice(0, 3)
    const cards: Block[] = chosen.map((x) => ({
      id: newId(), type: 'kpi', path, value: x.code, agg: x.agg, format: formatOf(typeOf(x.code)), style: { background: '#f9fafb', borderColor: '#e4e7ec', paddingMm: 3 },
      label: x.agg === 'SUM' && x.code !== COUNT ? { ar: /جمالي|مجموع/.test(x.label.ar) ? x.label.ar : `مجموع ${x.label.ar}`, en: /total/i.test(x.label.en) ? x.label.en : `Total ${x.label.en.toLowerCase()}` } : { ...x.label },
    }))
    // The cards know only the rows that are left.
    if (top) for (const c of cards) if (c.type === 'kpi') c.label = { ar: `${c.label.ar} (أول ${top})`, en: `${c.label.en} (first ${top})` }
    if (list) cards.push({ id: newId(), type: 'kpi', path, value: columns[0].code, agg: 'COUNT', label: { ar: 'عدد السجلات', en: 'Records' }, format: 'number', style: { background: '#f9fafb', borderColor: '#e4e7ec', paddingMm: 3 } })
    // Columns come in twos and threes.
    if (cards.length > 1) design.body.push({ id: newId(), type: 'columns', columns: cards.map((c) => ({ weight: 1, blocks: [c] })) }, gap())
    else if (cards.length) design.body.push(cards[0], gap())
  }

  const shown = list ? main : numbers.find((c) => inChart(a, c.agg))
  if (a.chart !== 'none' && chartPossible(a) && shown) {
    design.body.push({
      id: newId(), type: 'chart', path, chart: a.chart, category: list ? group!.code : keys[0].code, series: [{ path: shown.code, label: shown.label }], heightMm: 65,
      title: { ar: `${shown.label.ar} حسب ${(list ? label(group!) : keys[0].label).ar}`, en: `${shown.label.en} by ${(list ? label(group!) : keys[0].label).en.toLowerCase()}` },
      format: formatOf(typeOf(shown.code)), showValues: true,
    }, gap())
  }

  if (a.table === 'pivot' && pivotPossible(a)) {
    const n = numbers.find((c) => c.agg !== 'AVG')!
    design.body.push({
      id: newId(), type: 'pivot', path, row: keys[0].code, column: keys[1].code, value: n.code, agg: n.agg === 'COUNT' || n.agg === 'COUNT_DISTINCT' ? 'SUM' : n.agg as Measure['agg'],
      label: keys[0].label, format: formatOf(typeOf(n.code)),
    })
  } else {
    const first = list ? group?.code : keys.length === 2 ? keys[0].code : undefined
    const shownColumns = columns.filter((c) => c.code !== first).map((c) => {
      const type = typeOf(c.code), number = isNumeric(type), sum = totals.find((x) => x.code === c.code)
      return { path: c.code, label: c.label, weight: number || type === 'date' ? 2 : 3, format: formatOf(type), ...(number ? { align: 'end' as const } : {}), ...(sum ? { total: sum.agg } : {}) }
    })
    if (shownColumns.length > 7) design.page.orientation = 'landscape'
    design.body.push({ id: newId(), type: 'table', path, striped: true, columns: shownColumns, ...(first ? { groupBy: [first] } : {}) })
  }
  return design
}
