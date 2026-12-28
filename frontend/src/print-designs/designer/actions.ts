import { create } from 'zustand'
import type { Block, BlockOf, Field, FreeItem } from '../model'
import { t } from '../strings'
import { toast } from '../ui'
import { areaOf, arrange, bounds, firstBox, inside, reorder, type Arrange, type Box, type Order } from './arrange'
import { missingFields } from './check'
import { useDesigner } from './store'
import { applyStyle, canPlace, closed, find, frozen, listOf, take, topmost, withNewIds, type CopiedStyle } from './tree'

type Copied = { block: Block; box?: Box }
/** Kept while the page is open, so blocks can go from one design to another. Another sign-in reloads the page and empties it. */
export const useClipboard = create<{ blocks: Copied[]; style: CopiedStyle | null }>(() => ({ blocks: [], style: null }))

export const isFrozen = (id: string) => { const s = useDesigner.getState(); return s.mode === 'copy' && frozen(s.design, id) }
const refused = () => toast(t('lockedHint'), true)
const chosen = () => { const s = useDesigner.getState(); return topmost(s.design, s.selection) }

export function removeBlocks(ids = chosen()) {
  const free = ids.filter((id) => !isFrozen(id))
  if (free.length < ids.length) refused()
  if (!free.length) return
  const { change, select } = useDesigner.getState()
  change((d) => { for (const id of free) take(d, id) })
  select(null)
}

export function duplicateBlocks(ids = chosen()) {
  const { design, change, selectAll, mode } = useDesigner.getState()
  const from = ids.map((id) => find(design, id)!).filter((f) => !(mode === 'copy' && closed(design, f.listId)))
  if (from.length < ids.length) refused()
  if (!from.length) return
  const copies = from.map((f) => withNewIds(f.block, mode !== 'lock'))
  change((d) => {
    const after: Record<string, { index: number; blocks: Block[] }> = {}
    from.forEach((f, i) => {
      if (f.free) {
        const { parent } = find(d, f.block.id)!.free!
        parent.items.push({ ...inside({ ...f.free.item, x: f.free.item.x + 4, y: f.free.item.y + 4 }, areaOf(d, parent)), block: copies[i] } as FreeItem)
      } else {
        const place = (after[f.listId] ??= { index: 0, blocks: [] })
        place.index = f.index + 1
        place.blocks.push(copies[i])
      }
    })
    for (const [listId, p] of Object.entries(after)) listOf(d, listId)!.splice(p.index, 0, ...p.blocks)
  })
  selectAll(copies.map((c) => c.id))
}

export function copyBlocks(): boolean {
  const { design } = useDesigner.getState()
  const blocks = chosen().map((id): Copied => {
    const f = find(design, id)!
    if (!f.free) return { block: structuredClone(f.block) }
    const { x, y, w, h } = f.free.item
    return { block: structuredClone(f.block), box: { x, y, w, h } }
  })
  if (blocks.length) useClipboard.setState({ blocks })
  return blocks.length > 0
}

export const cutBlocks = () => { if (copyBlocks()) removeBlocks() }

/** Goes into the selected free area, or after the selected block, or to the end of the body. */
export function pasteBlocks(fields: Field[]) {
  const { design, selected, change, selectAll, mode } = useDesigner.getState()
  const { blocks } = useClipboard.getState()
  if (!blocks.length) return
  if (blocks.some((b) => missingFields(b.block, fields).length)) return toast(t('pasteMissing'), true)
  const made = blocks.map((b) => ({ ...b, block: withNewIds(b.block, mode !== 'lock') }))
  const at = selected ? find(design, selected) : undefined
  const free = at?.free?.parent ?? (at?.block.type === 'free' ? at.block : undefined)

  if (free && made.every((b) => canPlace(b.block.type, `${free.id}:free`))) {
    if (mode === 'copy' && closed(design, `${free.id}:free`)) return refused()
    const area = areaOf(design, free)
    // Pasting again and again makes a staircase, so that no copy hides another one.
    const taken = (by: number) => made.some(({ box: b }) => b && free.items.some((i) => i.x === b.x + by && i.y === b.y + by))
    let step = 0
    while (step < 40 && taken(step)) step += 4
    let y = 0
    const items = made.map(({ block, box }) => {
      const first = firstBox(block.type, area)
      const place = box ? { ...box, x: box.x + step, y: box.y + step, w: Math.min(box.w, area.w), h: Math.min(box.h, area.h) } : { ...first, y }
      if (!box) y += first.h + 1
      return { ...inside(place, area), block } as FreeItem
    })
    change((d) => { (find(d, free.id)!.block as BlockOf<'free'>).items.push(...items) })
  } else {
    // An area inside the selection's list, but not inside another block, when the blocks cannot go deeper.
    const near = at && !at.free && made.every((b) => canPlace(b.block.type, at.listId)) && !(mode === 'copy' && closed(design, at.listId))
    change((d) => {
      const list = near ? listOf(d, at.listId)! : d.body
      list.splice(near ? at.index + 1 : list.length, 0, ...made.map((b) => b.block))
    })
  }
  selectAll(made.map((b) => b.block.id))
}

export function copyStyle() {
  const { design, selected } = useDesigner.getState()
  const block = selected && find(design, selected)?.block
  if (!block) return
  useClipboard.setState({ style: { type: block.type, style: structuredClone(block.style), look: 'look' in block ? structuredClone(block.look) : undefined } })
  toast(t('styleCopied'))
}

export function pasteStyle() {
  const { style } = useClipboard.getState()
  const { design, selection, change } = useDesigner.getState()
  const ids = selection.filter((id) => find(design, id) && !isFrozen(id))
  if (!style || !selection.length) return
  if (!ids.length) return refused()
  change((d) => { for (const id of ids) applyStyle(find(d, id)!.block, style) })
}

/** The selected items of one free area that may move, or nothing when the selection is of another kind. */
export function freeSelection() {
  const { design, selection } = useDesigner.getState()
  const found = selection.map((id) => find(design, id)).filter((f) => !!f)
  const parent = found[0]?.free?.parent
  if (!parent || found.some((f) => f.free?.parent.id !== parent.id)) return
  return { parent, area: areaOf(design, parent), items: found.map((f) => f.free!.item).filter((i) => !isFrozen(i.block.id)) }
}

export function place(parentId: string, boxes: Record<string, Box>, key?: string) {
  useDesigner.getState().change((d) => {
    const parent = find(d, parentId)?.block
    if (parent?.type === 'free') for (const i of parent.items) { const b = boxes[i.block.id]; if (b) Object.assign(i, { x: b.x, y: b.y, w: b.w, h: b.h }) }
  }, key)
}

export function arrangeBlocks(how: Arrange) {
  const s = freeSelection()
  if (!s?.items.length) return s && refused()
  const boxes = arrange(s.items, how, s.area)
  place(s.parent.id, Object.fromEntries(s.items.map((i, n) => [i.block.id, boxes[n]])))
}

export function orderBlocks(how: Order) {
  const s = freeSelection()
  if (!s?.items.length) return s && refused()
  const ids = new Set(s.items.map((i) => i.block.id))
  useDesigner.getState().change((d) => {
    const parent = find(d, s.parent.id)!.block as BlockOf<'free'>
    parent.items = reorder(parent.items, (i) => ids.has(i.block.id), how)
  })
}

export function nudge(dx: number, dy: number): boolean {
  const s = freeSelection()
  if (!s?.items.length) return false
  const all = bounds(s.items), to = inside({ ...all, x: all.x + dx, y: all.y + dy }, s.area)
  place(s.parent.id, Object.fromEntries(s.items.map((i) => [i.block.id, { ...i, x: i.x + to.x - all.x, y: i.y + to.y - all.y }])), `${s.items.map((i) => i.block.id)}.nudge`)
  return true
}

export function shift(id: string, by: number) {
  useDesigner.getState().change((d) => {
    const f = find(d, id)!
    const list = listOf(d, f.listId)
    const to = f.index + by
    if (!list || to < 0 || to >= list.length) return
    list.splice(to, 0, ...list.splice(f.index, 1))
  })
}

/** Everything next to the selected block, in the same list or free area. */
export function selectSiblings() {
  const { design, selected, selectAll } = useDesigner.getState()
  const f = selected ? find(design, selected) : undefined
  const list = f?.free ? f.free.parent.items.map((i) => i.block) : f ? listOf(design, f.listId) : design.body
  if (list?.length) selectAll(list.map((b) => b.id))
}
