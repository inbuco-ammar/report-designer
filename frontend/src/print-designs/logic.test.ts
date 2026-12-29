import { describe, expect, it } from 'vitest'
import { aggregate, groupBy, holds, withCalculated } from './data'
import { evaluate, parse, problem } from './expression'
import { format } from './format'
import { changePaper, paperOf, emptyDesign, marginsOf, maxMargin, maxSide, pageSize, REPORT, type Block } from './model'
import { blockText, chartText, documentText, fontFamily } from './renderer/fonts'
import { backgroundBox, fitTurned } from './renderer/pageLook'
import { inkOn, tableLook } from './renderer/tableLook'
import { canPlace, closed, find, frozen, lockedData, take, withNewIds } from './designer/tree'
import { createBlock } from './designer/create'
import { useDesigner } from './designer/store'
import { placeCard } from './designer/place'

const run = (e: string, row = {}) => evaluate(parse(e), row)

describe('expressions', () => {
  it('follows the usual order of operations', () => {
    expect(run('2 + 3 * 4')).toBe(14)
    expect(run('(2 + 3) * 4')).toBe(20)
    expect(run('10 - 4 - 3')).toBe(3)
    expect(run('-[a] * 2', { a: 5 })).toBe(-10)
  })
  it('keeps money exact', () => {
    expect(run('0.1 + 0.2')).toBe(0.3)
    expect(run('ROUND(1.005, 2)')).toBe(1.01)
    expect(run('ROUND(-2.5)')).toBe(-3)
  })
  it('treats missing values and division by zero as empty', () => {
    expect(run('[missing] * 2')).toBeNull()
    expect(run('5 / 0')).toBeNull()
  })
  it('chooses with IF', () => {
    expect(run('IF([q] >= 10, "كبير", "صغير")', { q: 10 })).toBe('كبير')
    expect(run('IF(AND([q] > 1, [s] = "x"), 1, 0)', { q: 2, s: 'x' })).toBe(1)
  })
  it('reports mistakes and cannot reach JavaScript', () => {
    expect(problem('[a] + 1', ['a'])).toBeNull()
    expect(problem('[b] + 1', ['a'])).toBe('[b]')
    for (const bad of ['1 +', 'IF(1)', 'alert(1)', 'constructor("x")', '__proto__(1)', '1 2', 'a.b', '`x`']) expect(problem(bad, []), bad).not.toBeNull()
    expect(run('[constructor]', {})).toBeNull()
  })
})

describe('data', () => {
  const rows = [{ g: 'b', v: 0.1 }, { g: 'a', v: 0.2 }, { g: 'b', v: null }]
  it('adds up without rounding noise and skips empty values', () => {
    expect(aggregate(rows, 'v', 'SUM')).toBe(0.3)
    expect(aggregate(rows, 'v', 'AVG')).toBeCloseTo(0.15)
    expect(aggregate(rows, 'v', 'COUNT')).toBe(3)
    expect(aggregate([], 'v', 'MAX')).toBeNull()
  })
  it('groups in order of appearance', () => expect(groupBy(rows, 'g').map(([k, r]) => [k, r.length])).toEqual([['b', 2], ['a', 1]]))
  it('compares numbers as numbers', () => {
    expect(holds(10, { op: 'gt', value: '9' })).toBe(true)
    expect(holds(null, { op: 'lt', value: '5' })).toBe(false)
    expect(holds('', { op: 'exists' })).toBe(false)
  })
  it('adds calculated fields without touching the original', () => {
    const design = { ...emptyDesign(REPORT), calculated: [{ list: 'datasets.d', code: 'x', label: { ar: '', en: '' }, type: 'number' as const, expression: '[v] * 2' }] }
    const data = { datasets: { d: [{ v: 4 }] } }
    expect(withCalculated(design, data)).toEqual({ datasets: { d: [{ v: 4, x: 8 }] } })
    expect(data.datasets.d[0]).toEqual({ v: 4 })
  })
})

describe('format', () => {
  it('uses Latin digits and the currency’s own decimals', () => {
    expect(format(1234.5, 'currency', 'ar', 'SAR')).toBe('1,234.50')
    expect(format(1.5, 'currency', 'en', 'KWD')).toBe('1.500')
    expect(format('2026-03-31', 'date', 'en')).toBe('31 Mar 2026')
    expect(format(null, 'number', 'en')).toBe('')
  })
})

describe('design tree', () => {
  const text = (id: string): Block => ({ id, type: 'text', text: { ar: id, en: id } })
  const design = { ...emptyDesign(REPORT), body: [
    { id: 'c', type: 'columns', columns: [{ weight: 1, blocks: [text('t1')] }, { weight: 1, blocks: [] }] },
    { id: 'f', type: 'free', heightMm: 30, items: [{ x: 1, y: 2, w: 3, h: 4, block: text('t2') }] },
  ] as Block[] }
  it('finds and removes blocks at any depth', () => {
    const d = structuredClone(design)
    expect(find(d, 't1')?.listId).toBe('c:0')
    expect(find(d, 't2')?.free?.item.x).toBe(1)
    take(d, 't1'); take(d, 't2')
    expect(find(d, 't1') ?? find(d, 't2')).toBeUndefined()
  })
  it('gives every copied block a new id', () => expect(JSON.stringify(withNewIds(design.body[0]))).not.toContain('"t1","type"'))
  it('keeps blocks where they are allowed', () => {
    expect(canPlace('columns', 'c:0')).toBe(false)
    expect(canPlace('pageBreak', 'header')).toBe(false)
    expect(canPlace('chart', 'c:1')).toBe(true)
  })
})

describe('paper', () => {
  const page = () => emptyDesign(REPORT).page
  it('knows the length of sheets and leaves a roll open', () => {
    const p = page()
    expect(pageSize({ ...p, orientation: 'landscape' })).toEqual([297, 210])
    expect(pageSize({ ...p, size: 'ROLL58', orientation: 'landscape' })).toEqual([58, undefined])
    expect(pageSize({ ...p, size: 'CUSTOM', widthMm: 100, heightMm: 150 })).toEqual([100, 150])
  })
  it('starts a custom size from the paper before it', () => {
    const p = page()
    changePaper(p, { size: 'CUSTOM' })
    expect([p.widthMm, p.heightMm, p.marginMm]).toEqual([210, 297, 12])
    changePaper(p, { size: 'A5' })
    expect(p).not.toHaveProperty('widthMm')
  })
  it('gives a roll a small margin, and a sheet its usual one back', () => {
    const p = page()
    changePaper(p, { size: 'ROLL80' })
    expect(p.marginMm).toBe(4)
    expect(marginsOf(p).bottom).toBe(4)
    changePaper(p, { size: 'ROLL58' })
    expect(p.marginMm).toBe(5)
    changePaper(p, { size: 'A4' })
    expect(p.marginMm).toBe(12)
  })
  it('never lets the margins use up the paper', () => {
    const label = { ...page(), size: 'CUSTOM' as const, widthMm: 50, heightMm: 30 }
    expect(maxMargin({ ...label, pageNumbers: false })).toBe(10)
    expect(maxMargin({ ...label, heightMm: 20 })).toBe(0)
    changePaper(label, { size: 'CUSTOM', widthMm: 30, heightMm: 100 })
    expect(label.marginMm).toBe(5)
  })
})

describe('table look', () => {
  const vars = (...a: Parameters<typeof tableLook>) => tableLook(...a).style as Record<string, string>
  it('keeps the header text readable on any colour', () => {
    expect([inkOn('#0f766e'), inkOn('#000000'), inkOn('#ffe066'), inkOn('#ffffff')]).toEqual(['#ffffff', '#ffffff', '#1d2939', '#1d2939'])
    expect(vars({ headBackground: '#ffe066' }, '#0f766e', false)['--pd-head-ink']).toBe('#1d2939')
    expect(vars({ headBackground: '#ffe066', headColor: 'brand' }, '#0f766e', false)['--pd-head-ink']).toBe('#0f766e')
  })
  it('fills the header with the main colour, but not on a receipt', () => {
    expect(vars(undefined, '#0f766e', false)['--pd-head-bg']).toBe('#0f766e')
    expect(tableLook(undefined, '#0f766e', true).className).toBe('pd-head-plain')
    expect(vars({ headBackground: 'brand' }, '#0f766e', true)['--pd-head-bg']).toBe('#0f766e')
  })
  it('draws automatic frames and dots darker than plain row lines', () => {
    expect(vars({ lines: 'rows' }, '#0f766e', false)['--pd-line']).toBe('1px solid #e4e7ec')
    expect(vars({ lines: 'grid' }, '#0f766e', false)['--pd-line']).toBe('1px solid #98a2b3')
    expect(vars({ lineStyle: 'dotted' }, '#0f766e', false)['--pd-line']).toBe('1px dotted #98a2b3')
  })
  it('describes the lines and the rows', () => {
    const l = tableLook({ lines: 'grid', lineStyle: 'dashed', lineMm: 0.5, lineColor: '#112233', rowMm: 9 }, '#0f766e', false)
    expect(l.className).toBe('pd-lines-grid pd-rows-fixed')
    expect(l.style).toMatchObject({ '--pd-line': '0.5mm dashed #112233', '--pd-row': '9mm' })
  })
})

describe('fonts', () => {
  const theme = { primary: 'brand', fontSize: 10 }
  it('falls back to the standard font', () => {
    expect(fontFamily('amiri')).toBe("'Amiri', 'Noto Sans Arabic Variable', 'Segoe UI', sans-serif")
    expect(fontFamily()).toBe("'Noto Sans Arabic Variable', 'Segoe UI', sans-serif")
  })
  it('leaves automatic sizes to the style sheet', () => {
    expect(Object.keys(documentText(theme))).toEqual(['fontFamily', 'fontSize'])
    expect(blockText({})).toEqual({})
    expect(documentText({ ...theme, sizes: { tableHead: 12 } })).toMatchObject({ '--pd-head-size': '12pt' })
  })
  it('lets the closest size win', () => {
    expect(blockText({ size: 14 })).toMatchObject({ fontSize: '14pt', '--pd-head-size': '1em', '--pd-kpi-value-size': '1.9em' })
    expect(blockText({ size: 14, headSize: 9 })).toMatchObject({ '--pd-head-size': '9pt' })
    expect(chartText({ ...theme, sizes: { chart: 12 } }, { size: 9 })).toBe(12)
    expect(chartText({ ...theme, sizes: { chart: 12 } })).toBe(16)
    expect(chartText(theme)).toBe(11)
  })
})

describe('page', () => {
  const page = () => ({ ...emptyDesign(REPORT).page, pageNumbers: false })
  it('keeps room for page numbers in the bottom margin', () => {
    const p = { ...page(), margins: { top: 50, right: 5, bottom: 3, left: 20 } }
    expect(marginsOf(p)).toEqual({ top: 50, right: 5, bottom: 3, left: 20 })
    expect(marginsOf({ ...p, pageNumbers: true }).bottom).toBe(10)
  })
  it('limits a side by the ones across from it', () => {
    const p = { ...page(), size: 'CUSTOM' as const, widthMm: 100, heightMm: 60, margins: { top: 5, right: 50, bottom: 5, left: 5 } }
    expect([maxSide(p, 'left'), maxSide(p, 'top')]).toEqual([30, 45])
  })
  it('drops side margins that the new paper has no room for', () => {
    const p = { ...page(), margins: { top: 90, right: 10, bottom: 90, left: 10 } }
    changePaper(p, { size: 'LETTER' })
    expect(p.margins).toBeDefined()
    changePaper(p, { size: 'CUSTOM', widthMm: 100, heightMm: 100 })
    expect(p.margins).toBeUndefined()
  })
  it('places the background', () => {
    const at = (fit: 'cover' | 'contain' | 'stretch', ratio: number, scale?: number) => backgroundBox({ ...page(), background: { source: 'upload', fit, scale, opacity: 100 } }, ratio)
    expect(at('stretch', 1)).toEqual({ x: 0, y: 0, w: 210, h: 297 })
    expect(at('cover', 1)).toEqual({ x: -43.5, y: 0, w: 297, h: 297 })
    expect(at('contain', 1)).toEqual({ x: 0, y: 43.5, w: 210, h: 210 })
    expect(at('contain', 1, 50)).toEqual({ x: 52.5, y: 96, w: 105, h: 105 })
    expect(at('cover', 0.5).w).toBe(210)
  })
  it('fits turned text into the area', () => {
    expect(fitTurned({ w: 2, h: 1 }, { w: 200, h: 300 }, 0)).toBeCloseTo(90)
    expect(fitTurned({ w: 2, h: 1 }, { w: 200, h: 300 }, 90)).toBeCloseTo(135)
  })
})

describe('locks', () => {
  const line = (id: string, locked?: boolean): Block => ({ id, type: 'line', ...(locked ? { locked } : {}) })
  const columns = (id: string, blocks: Block[], locked?: boolean): Block => ({ id, type: 'columns', columns: [{ weight: 1, blocks }, { weight: 1, blocks: [] }], ...(locked ? { locked } : {}) })
  const design = { ...emptyDesign(REPORT), body: [line('a', true), line('b'), columns('c', [line('c1', true), line('c2')]), columns('d', [line('d1')], true)] }
  it('freezes locked blocks, what holds them and what is inside them', () => {
    expect(['a', 'b', 'c', 'c1', 'c2', 'd', 'd1'].filter((id) => frozen(design, id))).toEqual(['a', 'c', 'c1', 'd', 'd1'])
    expect([closed(design, 'body'), closed(design, 'c:0'), closed(design, 'd:0')]).toEqual([false, false, true])
  })
  it('gives a tenant an unlocked copy of a locked block', () => {
    expect(withNewIds(design.body[3], true)).not.toHaveProperty('locked')
    expect(withNewIds(design.body[3])).toHaveProperty('locked', true)
  })
  it('locks the data that locked blocks read', () => {
    const label = { ar: '', en: '' }
    const set = (id: string, param?: string) => ({ id, name: label, source: 'S', match: 'ALL' as const, columns: [], sort: [], limit: 0, filters: param ? [{ field: 'x', op: 'EQ' as const, param }] : [] })
    const report = {
      ...design, datasets: [set('one', 'p1'), set('two', 'p2')],
      params: ['p1', 'p2'].map((id) => ({ id, label, type: 'TEXT' as const, default: '', required: false })),
      calculated: ['one', 'two'].map((x) => ({ list: `datasets.${x}`, code: `calc_${x}`, label, type: 'number' as const, expression: '1' })),
      footer: [{ id: 't', type: 'table' as const, path: 'datasets.one', columns: [], locked: true }],
    }
    expect([...lockedData(report)].sort()).toEqual(['calculated.calc_one', 'datasets.one', 'params.p1'])
  })
  it('does not break when every field is hidden', () => {
    for (const type of ['field', 'qr', 'totals', 'table'] as const) expect(typeof createBlock(type, [])).toBe('string')
  })
})

describe('kinds of paper', () => {
  it('follow from the page, as on the server', () => {
    const page = emptyDesign('SALES_INVOICE').page
    const on = (p: object) => paperOf({ ...page, ...p })
    expect([on({}), on({ size: 'A5' }), on({ size: 'CUSTOM', widthMm: 80, heightMm: 120 })]).toEqual(['SHEET', 'SHEET', 'SHEET'])
    expect([on({ size: 'ROLL80' }), on({ size: 'CUSTOM', widthMm: 76 })]).toEqual(['ROLL80', 'ROLL80'])
    expect([on({ size: 'ROLL58' }), on({ size: 'CUSTOM', widthMm: 57 })]).toEqual(['ROLL58', 'ROLL58'])
  })
})

describe('another content in the designer', () => {
  it('is one step that undo takes back', () => {
    const s = useDesigner.getState
    s().load({ design: emptyDesign('SALES_INVOICE'), nameAr: 'a', nameEn: 'a' })
    s().change((d) => { d.theme.fontSize = 12 })
    s().select('x')
    s().replace(emptyDesign('SALES_INVOICE'))
    expect(s().design.theme.fontSize).not.toBe(12)
    expect(s().selection).toEqual([])
    s().undo()
    expect(s().design.theme.fontSize).toBe(12)
  })
})

describe('the card of the tour', () => {
  const card = { width: 320, height: 200 }, wide = { width: 1280, height: 720 }, phone = { width: 375, height: 812 }
  it('goes below a button at the top, and stays inside the window', () => {
    expect(placeCard({ left: 10, top: 10, width: 60, height: 30 }, card, wide)).toEqual({ left: 12, top: 52 })
  })
  it('goes above a button at the bottom', () => {
    expect(placeCard({ left: 330, top: 770, width: 36, height: 36 }, card, phone)).toEqual({ left: 43, top: 558 })
  })
  it('goes beside a panel, on the side that has room', () => {
    expect(placeCard({ left: 0, top: 60, width: 256, height: 660 }, card, wide)).toEqual({ left: 268, top: 72 })
    expect(placeCard({ left: 1000, top: 60, width: 280, height: 660 }, card, wide)).toEqual({ left: 668, top: 72 })
  })
  it('is still inside a window with no room around the thing', () => {
    expect(placeCard({ left: 0, top: 0, width: 375, height: 812 }, card, phone)).toEqual({ left: 27.5, top: 600 })
  })
})
