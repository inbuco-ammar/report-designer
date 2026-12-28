import type { Block, BlockOf, BlockType, Design, FreeItem, Section, Style, TableLook } from '../model'
import { newId, SECTIONS } from '../model'
import { tokensOf } from '../tokens'

/** Every list that holds blocks: a section, a column ("id:0") or a free area ("id:free"). */
export function listOf(design: Design, listId: string): Block[] | undefined {
  if (SECTIONS.includes(listId as Section)) return design[listId as Section]
  const [id, part] = listId.split(':')
  const parent = find(design, id)?.block
  return parent?.type === 'columns' ? parent.columns[Number(part)]?.blocks : undefined
}

export type Found = { block: Block; listId: string; index: number; free?: { parent: BlockOf<'free'>; item: FreeItem } }

export function find(design: Design, id: string): Found | undefined {
  const search = (blocks: Block[], listId: string): Found | undefined => {
    for (const [index, block] of blocks.entries()) {
      if (block.id === id) return { block, listId, index }
      if (block.type === 'columns')
        for (const [i, c] of block.columns.entries()) { const r = search(c.blocks, `${block.id}:${i}`); if (r) return r }
      if (block.type === 'free')
        for (const [i, item] of block.items.entries()) if (item.block.id === id) return { block: item.block, listId: `${block.id}:free`, index: i, free: { parent: block, item } }
    }
  }
  for (const s of SECTIONS) { const r = search(design[s], s); if (r) return r }
}

export function canPlace(type: BlockType, listId: string): boolean {
  if (type === 'pageBreak') return listId === 'body'
  if (type === 'columns' || type === 'free') return !listId.includes(':')
  return true
}

export function take(design: Design, id: string): Block | undefined {
  const f = find(design, id)
  if (!f) return
  if (f.free) f.free.parent.items.splice(f.index, 1)
  else listOf(design, f.listId)!.splice(f.index, 1)
  return f.block
}

/** The chosen blocks in the order of the page, without those that lie inside another chosen one. */
export function topmost(design: Design, ids: string[]): string[] {
  const visit = (b: Block): string[] => (ids.includes(b.id) ? [b.id]
    : b.type === 'columns' ? b.columns.flatMap((c) => c.blocks.flatMap(visit))
      : b.type === 'free' ? b.items.flatMap((i) => visit(i.block)) : [])
  return SECTIONS.flatMap((s) => design[s].flatMap(visit))
}

export type CopiedStyle = { type: BlockType; style?: Style; look?: TableLook }
const TABLES: BlockType[] = ['table', 'pivot', 'totals']

/** Gives a block the look of another one, as far as the two have it in common. */
export function applyStyle(b: Block, from: CopiedStyle) {
  if (b.type === 'spacer' || b.type === 'pageBreak' || b.type === 'shape') return
  const style: Style = b.type === 'line' ? { color: from.style?.color } : structuredClone(from.style ?? {})
  if (b.type !== 'table' && b.type !== 'pivot') delete style.headSize
  if (b.type !== 'field' && b.type !== 'kpi') delete style.labelSize
  if (b.type !== 'kpi') delete style.valueSize
  if (b.type === 'chart' && style.size) style.size = Math.min(style.size, 24)
  for (const k of Object.keys(style) as (keyof Style)[]) if (style[k] === undefined) delete style[k]
  if (Object.keys(style).length) b.style = style
  else delete b.style
  if ((b.type === 'table' || b.type === 'pivot' || b.type === 'totals') && TABLES.includes(from.type)) {
    const look: TableLook = structuredClone(from.look ?? {})
    if (b.type === 'totals') { delete look.headBackground; delete look.headColor }
    if (b.type !== 'table') delete look.stripeColor
    if (Object.keys(look).length) b.look = look
    else delete b.look
  }
}

/** `unlock` is for tenants: a copy of a locked block is their own. */
export function withNewIds<T extends Block>(block: T, unlock = false): T {
  const copy = structuredClone(block)
  const visit = (b: Block) => {
    b.id = newId()
    if (unlock) delete b.locked
    if (b.type === 'columns') b.columns.forEach((c) => c.blocks.forEach(visit))
    if (b.type === 'free') b.items.forEach((i) => visit(i.block))
  }
  visit(copy)
  return copy
}

export const holdsLock = (b: Block): boolean => !!b.locked
  || (b.type === 'columns' && b.columns.some((c) => c.blocks.some(holdsLock)))
  || (b.type === 'free' && b.items.some((i) => holdsLock(i.block)))

/** True for a list inside a locked block: nothing goes in or out. */
export const closed = (design: Design, listId: string) => listId.includes(':') && !!find(design, listId.split(':')[0])?.block.locked

/** True when a copy may not change, move or remove this block. DesignLocks applies the same rules on the server. */
export function frozen(design: Design, id: string): boolean {
  const f = find(design, id)
  return !!f && (holdsLock(f.block) || closed(design, f.listId))
}

/** What locked blocks read: "datasets.x", "params.y" and "calculated.z". It is locked with them. */
export function lockedData(design: Design): Set<string> {
  const texts = new Set<string>()
  const collect = (v: unknown) => {
    if (typeof v === 'string') { texts.add(v); tokensOf(v).forEach((x) => texts.add(x.path)) }
    else if (v && typeof v === 'object') Object.values(v).forEach(collect)
  }
  const visit = (b: Block) => {
    if (b.locked) collect(b)
    else if (b.type === 'columns') b.columns.forEach((c) => c.blocks.forEach(visit))
    else if (b.type === 'free') b.items.forEach((i) => visit(i.block))
  }
  SECTIONS.forEach((s) => design[s].forEach(visit))
  if (design.pageLocked) collect(design.page)
  const sets = (design.datasets ?? []).filter((d) => texts.has(`datasets.${d.id}`))
  sets.forEach((d) => d.filters.forEach((f) => [f.param, f.param2].forEach((p) => p && texts.add(`params.${p}`))))
  return new Set([
    ...sets.map((d) => `datasets.${d.id}`),
    ...(design.params ?? []).map((p) => `params.${p.id}`).filter((p) => texts.has(p)),
    ...(design.calculated ?? []).filter((c) => texts.has(c.list)).map((c) => `calculated.${c.code}`),
  ])
}

/** True when any block, filter or calculated field still points at this path. */
export function uses(design: Design, path: string): boolean {
  const json = JSON.stringify([design.header, design.body, design.footer, design.calculated])
  return [`"${path}"`, `{${path}}`, `{${path}:`].some((x) => json.includes(x))
}
