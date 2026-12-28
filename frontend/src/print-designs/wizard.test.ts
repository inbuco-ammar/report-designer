import { describe, expect, it } from 'vitest'
import type { Block, Field, ReportSource } from './model'
import { buildReport, chartPossible, firstAnswers, missing, pivotPossible, type Answers } from './wizard'

const f = (code: string, type: 'text' | 'date' | 'number' | 'currency') => ({ code, type, labelAr: `ع-${code}`, labelEn: code })
const source: ReportSource = { code: 'S', nameAr: 'مبيعات', nameEn: 'Sales', fields: [f('date', 'date'), f('branch', 'text'), f('item_ar', 'text'), f('item_en', 'text'), f('quantity', 'number'), f('unit_price', 'currency'), f('total', 'currency')] }
const brand: Field[] = [{ path: 'brand.nameAr', type: 'text', labelAr: 'a', labelEn: 'a' }]
const make = (more: Partial<Answers>, fields = brand) => buildReport({ ...firstAnswers(source, 'ar', { ar: 'تقرير', en: '' }), ...more }, source, fields, 'ar')
const all = (blocks: Block[]): Block[] => blocks.flatMap((b) => (b.type === 'columns' ? b.columns.flatMap((c) => all(c.blocks)) : [b]))
const one = <T extends Block['type']>(d: ReturnType<typeof make>, type: T) => all(d.body).filter((b) => b.type === type) as Extract<Block, { type: T }>[]

describe('step by step report', () => {
  it('suggests a useful report without any change', () => {
    const a = firstAnswers(source, 'ar')
    expect(a).toMatchObject({ by: [{ field: 'date', step: 'MONTH' }], measures: [{ field: 'total', agg: 'SUM' }], sums: ['quantity', 'total'], date: 'date' })
    expect(a.columns).toEqual(['date', 'branch', 'item_ar', 'quantity', 'unit_price', 'total'])
    expect(firstAnswers(source, 'en').columns).toContain('item_en')
    expect(missing(a, 'look')).toBe('name')
  })

  it('makes a summary with cards, a chart and a table', () => {
    const d = make({})
    expect(d.datasets![0]).toMatchObject({ name: { ar: 'تقرير', en: 'تقرير' }, limit: 0, sort: [{ column: 'date', dir: 'ASC' }], filters: [{ field: 'date', op: 'BETWEEN', param: 'from_date', param2: 'to_date' }] })
    expect(d.params!.map((p) => p.default)).toEqual(['@yearStart', '@today'])
    expect(d.body.map((b) => b.type)).toEqual(['kpi', 'spacer', 'chart', 'spacer', 'table'])
    expect(one(d, 'chart')[0]).toMatchObject({ category: 'date', series: [{ path: 'total' }] })
    expect(one(d, 'table')[0].columns.map((c) => [c.path, c.total])).toEqual([['date', undefined], ['total', 'SUM']])
  })

  it('never adds up averages', () => {
    const two = { by: [{ field: 'branch', step: 'NONE' as const }, { field: 'item_ar', step: 'NONE' as const }], measures: [{ field: 'total', agg: 'AVG' as const }] }
    const d = make(two)
    expect(one(d, 'kpi')).toHaveLength(0)
    expect(one(d, 'chart')).toHaveLength(0)
    expect(one(d, 'table')[0].columns.some((c) => c.total)).toBe(false)
    const a = { ...firstAnswers(source, 'ar'), ...two }
    expect([chartPossible(a), pivotPossible(a)]).toEqual([false, false])
    expect(one(make({ ...two, table: 'pivot', count: true }), 'pivot')[0]).toMatchObject({ value: 'row_count', agg: 'SUM' })
  })

  it('says so when the cards know only the first rows', () => {
    const d = make({ by: [{ field: 'branch', step: 'NONE' }], order: 'value', top: 5 })
    expect(d.datasets![0]).toMatchObject({ limit: 5, sort: [{ column: 'total', dir: 'DESC' }] })
    expect(one(d, 'kpi')[0].label.ar).toContain('(أول 5)')
    // The number stays in the answers but no longer applies.
    expect(make({ order: 'name', top: 5 }).datasets![0].limit).toBe(0)
  })

  it('makes a list with sections, in the order of the source', () => {
    const d = make({ kind: 'list', columns: ['total', 'date', 'unit_price'], groupBy: 'branch', ask: ['branch'] })
    expect(d.datasets![0].columns.map((c) => c.code)).toEqual(['branch', 'date', 'unit_price', 'total'])
    expect(d.datasets![0].filters[1]).toEqual({ field: 'branch', op: 'CONTAINS', param: 'ask_1' })
    const table = one(d, 'table')[0]
    expect(table.groupBy).toEqual(['branch'])
    expect(table.columns.map((c) => [c.path, c.total])).toEqual([['date', undefined], ['unit_price', undefined], ['total', 'SUM']])
    expect(one(d, 'kpi').map((k) => k.agg)).toEqual(['SUM', 'COUNT'])
    // The server takes two or three columns.
    expect(make({ kind: 'list', sums: ['quantity', 'unit_price', 'total'] }).body[0]).toMatchObject({ columns: { length: 3 } })
    expect(missing({ ...firstAnswers(source, 'ar'), kind: 'list', columns: ['branch'], groupBy: 'branch' }, 'content')).toBe('columns')
  })

  it('leaves out company details that the admin has hidden', () => {
    expect(JSON.stringify(make({}, []))).not.toContain('brand.nameAr')
    expect(JSON.stringify(make({}))).toContain('brand.nameAr')
  })
})
