import { beforeEach, describe, expect, it } from 'vitest'
import { emptyDesign, type Block, type BlockOf, type Design, type Field } from '../model'
import { copyBlocks, copyStyle, cutBlocks, duplicateBlocks, nudge, orderBlocks, pasteBlocks, pasteStyle, removeBlocks, selectSiblings, useClipboard } from './actions'
import { arrange, reorder, snapMove, snapSize, type Box } from './arrange'
import { checkDesign, missingFields } from './check'
import { useDesigner, type Mode } from './store'
import { applyStyle, find, topmost } from './tree'

const box = (x: number, y: number, w: number, h: number): Box => ({ x, y, w, h })
const area = { w: 190, h: 100 }
const on = { guides: true, grid: false }

describe('snapping', () => {
  it('jumps to edges and centres that are near, and nowhere else', () => {
    const other = box(50, 20, 40, 10)
    expect(snapMove(box(51.2, 60, 30, 10), [other], area, on)).toEqual({ box: box(50, 60, 30, 10), guides: { x: 50, y: undefined } })
    expect(snapMove(box(55.8, 60, 30, 10), [other], area, on).box.x).toBe(55)
    expect(snapMove(box(53.4, 60, 30, 10), [other], area, on).box.x).toBe(53)
    expect(snapMove(box(79.6, 60, 30, 10), [], area, on).box.x).toBe(80)
  })
  it('uses whole millimetres, or the grid', () => {
    expect(snapMove(box(33.4, 41.6, 21, 9), [], area, { guides: false, grid: false }).box).toEqual(box(33, 42, 21, 9))
    expect(snapMove(box(33.4, 41.6, 21, 9), [], area, { guides: false, grid: true }).box).toEqual(box(35, 40, 21, 9))
  })
  it('stays inside the area and shows no guide that it did not reach', () => {
    const far = snapMove(box(400, -30, 30, 10), [], area, on)
    expect(far.box).toEqual(box(160, 0, 30, 10))
    expect(far.guides).toEqual({ x: undefined, y: undefined })
  })
  it('snaps the far edges when resizing', () => {
    expect(snapSize(box(10, 10, 39.3, 10.2), [box(50, 0, 20, 5)], area, on).box).toEqual(box(10, 10, 40, 10))
    expect(snapSize(box(10, 10, -5, -5), [], area, { guides: false, grid: false }).box).toEqual(box(10, 10, 5, 3))
  })
})

describe('arranging', () => {
  const three = [box(10, 0, 20, 10), box(60, 5, 10, 20), box(100, 30, 30, 10)]
  it('aligns one box to the area and several to each other', () => {
    expect(arrange([three[0]], 'centre', area)[0].x).toBe(85)
    expect(arrange(three, 'end', area).map((b) => b.x)).toEqual([110, 120, 100])
    expect(arrange(three, 'top', area).map((b) => b.y)).toEqual([0, 0, 0])
  })
  it('spaces evenly and copies the size of the last one', () => {
    expect(arrange(three, 'spaceX', area).map((b) => b.x)).toEqual([10, 60, 100])
    expect(arrange([three[2], three[0], box(35, 0, 10, 10)], 'spaceX', area).map((b) => b.x)).toEqual([100, 10, 60])
    expect(arrange(three, 'sameWidth', area).map((b) => b.w)).toEqual([30, 30, 30])
  })
  it('changes what lies on top', () => {
    const go = (chosen: string, how: Parameters<typeof reorder>[2]) => reorder([...'abcd'], (x) => chosen.includes(x), how).join('')
    expect([go('b', 'front'), go('c', 'back'), go('b', 'forward'), go('c', 'backward')]).toEqual(['acdb', 'cabd', 'acbd', 'acbd'])
    expect([go('ab', 'forward'), go('cd', 'forward'), go('ab', 'backward'), go('ac', 'front')]).toEqual(['cabd', 'abcd', 'abcd', 'bdac'])
  })
})

const text = (id: string, extra: Partial<BlockOf<'text'>> = {}): Block => ({ id, type: 'text', text: { ar: id, en: id }, ...extra })
const fields: Field[] = [{ path: 'invoice.number', type: 'text', labelAr: '', labelEn: '' }, { path: 'invoice.lines', type: 'list', labelAr: '', labelEn: '', children: [{ path: 'total', type: 'currency', labelAr: '', labelEn: '' }] }]

describe('working with several blocks', () => {
  const free = (): BlockOf<'free'> => ({ id: 'f', type: 'free', heightMm: 50, items: [{ ...box(0, 0, 20, 10), block: text('f1') }, { ...box(30, 0, 20, 10), block: text('f2') }] })
  const start = (mode: Mode = 'free', body: Block[] = [text('a'), text('b'), free(), text('c')]) =>
    useDesigner.getState().load({ design: { ...emptyDesign('SALES_INVOICE'), body } as Design, nameAr: '', nameEn: '' }, mode)
  const state = () => useDesigner.getState()
  const ids = () => state().design.body.map((b) => b.id)
  const area = () => find(state().design, 'f')!.block as BlockOf<'free'>
  beforeEach(() => { start(); useClipboard.setState({ blocks: [], style: null }) })

  it('adds to the selection and takes out of it', () => {
    state().select('a'); state().select('b', true); state().select('c', true); state().select('b', true)
    expect([state().selection, state().selected]).toEqual([['a', 'c'], 'c'])
    state().select('b')
    expect(state().selection).toEqual(['b'])
  })
  it('counts a block inside a chosen one only once, in the order of the page', () => {
    expect(topmost(state().design, ['c', 'f1', 'f', 'a', 'gone'])).toEqual(['a', 'f', 'c'])
  })
  it('removes and duplicates together, and undoes in one step', () => {
    state().selectAll(['c', 'a']); removeBlocks()
    expect(ids()).toEqual(['b', 'f'])
    state().undo()
    state().selectAll(['b', 'a']); duplicateBlocks()
    expect(ids().slice(0, 2)).toEqual(['a', 'b'])
    expect(ids().slice(4)).toEqual(['f', 'c'])
    expect(state().selection).toEqual(ids().slice(2, 4))
  })
  it('cuts and pastes into another design with new ids', () => {
    state().select('a'); cutBlocks()
    start('free', [text('x'), text('y')])
    state().select('x'); pasteBlocks(fields)
    expect(ids()).toHaveLength(3)
    expect(ids()[1]).not.toBe('a')
    expect(state().design.body[1]).toMatchObject({ text: { ar: 'a' } })
  })
  it('pastes free items beside their originals and keeps their sizes', () => {
    state().selectAll(['f1', 'f2']); copyBlocks(); pasteBlocks(fields); pasteBlocks(fields)
    expect(area().items.slice(2).map(({ x, y, w }) => [x, y, w])).toEqual([[4, 4, 20], [34, 4, 20], [8, 8, 20], [38, 8, 20]])
  })
  it('refuses blocks whose fields the design does not have', () => {
    useClipboard.setState({ blocks: [{ block: { id: 'q', type: 'field', path: 'other.thing', format: 'text' } }] })
    const before = state().edits
    pasteBlocks(fields)
    expect(state().edits).toBe(before)
  })
  it('moves chosen items together and stops them together at the edge', () => {
    state().selectAll(['f1', 'f2'])
    expect(nudge(5, -5)).toBe(true)
    nudge(-50, 0)
    expect(area().items.map((i) => [i.x, i.y])).toEqual([[0, 0], [30, 0]])
    state().select('a')
    expect(nudge(1, 0)).toBe(false)
  })
  it('changes the stacking and selects neighbours', () => {
    state().select('f1'); orderBlocks('front')
    expect(area().items.map((i) => i.block.id)).toEqual(['f2', 'f1'])
    selectSiblings()
    expect(state().selection).toEqual(['f2', 'f1'])
  })
  it('copies the look onto several blocks', () => {
    start('free', [text('a', { style: { bold: true, color: '#111111' } }), text('b', { style: { italic: true } }), { id: 'l', type: 'line' }])
    state().select('a'); copyStyle(); state().selectAll(['b', 'l']); pasteStyle()
    expect(state().design.body.map((b) => b.style)).toEqual([{ bold: true, color: '#111111' }, { bold: true, color: '#111111' }, { color: '#111111' }])
  })
  it('leaves locked parts of a copy alone', () => {
    start('copy', [text('a', { locked: true }), text('b'), { ...free(), items: [{ ...box(0, 0, 20, 10), block: text('f1', { locked: true }) }, { ...box(30, 0, 20, 10), block: text('f2') }] }])
    state().selectAll(['a', 'b']); copyStyle(); pasteStyle(); removeBlocks()
    expect(ids()).toEqual(['a', 'f'])
    state().selectAll(['f1', 'f2']); nudge(5, 5)
    expect(area().items.map((i) => i.x)).toEqual([0, 35])
    state().select('a'); duplicateBlocks()
    expect(state().design.body[1]).not.toHaveProperty('locked')
  })
})

describe('looks that differ', () => {
  it('copies only what both kinds of block have', () => {
    const totals: Block = { id: 't', type: 'totals', rows: [] }
    applyStyle(totals, { type: 'table', style: { headSize: 9, bold: true }, look: { headBackground: 'none', stripeColor: '#eeeeee', lines: 'grid' } })
    expect(totals).toEqual({ id: 't', type: 'totals', rows: [], style: { bold: true }, look: { lines: 'grid' } })
    const words = text('w', { style: { bold: true } })
    applyStyle(words, { type: 'line' })
    expect(words).not.toHaveProperty('style')
  })
})

describe('checking a design', () => {
  const check = (body: Block[], page = {}) => { const d = emptyDesign('SALES_INVOICE'); return checkDesign({ ...d, page: { ...d.page, ...page }, body }, fields) }
  it('finds nothing wrong with a sound design', () => {
    expect(check([text('a'), { id: 't', type: 'table', path: 'invoice.lines', columns: [{ path: '#', label: { ar: '', en: '' }, weight: 1, format: 'number' }, { path: 'total', label: { ar: '', en: '' }, weight: 1, format: 'currency' }] }])).toEqual([])
  })
  it('finds fields that are gone, also deep inside', () => {
    const lost: Block = { id: 'q', type: 'columns', columns: [{ weight: 1, blocks: [{ id: 'k', type: 'kpi', path: 'invoice.lines', value: 'gone', agg: 'SUM', label: { ar: '', en: '' }, format: 'number' }] }] }
    expect(check([lost])).toMatchObject([{ id: 'k', level: 'error', text: 'issue.field' }])
    expect(missingFields(lost, fields)).toEqual(['gone'])
    expect(check([text('a', { visibleWhen: { path: 'nope', op: 'exists' } })])).toHaveLength(1)
  })
  it('finds empty text, pale text and items outside their area, and can bring them back', () => {
    expect(check([text('a', { text: { ar: ' ', en: '' } })])[0].text).toBe('issue.emptyText')
    expect(check([text('a', { style: { color: '#ffffff' } })])[0].text).toBe('issue.faint')
    expect(check([text('a', { style: { color: '#ffffff', background: '#101828' } })])).toEqual([])
    const body: Block[] = [{ id: 'f', type: 'free', heightMm: 20, items: [{ ...box(185, 15, 30, 10), block: text('i') }] }]
    const design = { ...emptyDesign('SALES_INVOICE'), body }
    const [issue] = checkDesign(design, fields)
    expect(issue).toMatchObject({ id: 'i', text: 'issue.outside' })
    issue.fix!(design)
    expect(checkDesign(design, fields)).toEqual([])
  })
})
