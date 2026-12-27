import { useDraggable, useDroppable, useDndContext } from '@dnd-kit/core'
import { ArrowDown, ArrowUp, Copy, GripVertical, Lock, Trash2 } from 'lucide-react'
import { useMemo, useRef, useState, type ReactNode } from 'react'
import type { Data } from '../data'
import { pageSize, type Block, type BlockOf, type FreeItem } from '../model'
import { freeStyle, ScreenPage, type EditHooks } from '../renderer/Renderer'
import { t } from '../strings'
import { toast } from '../ui'
import { useDesigner } from './store'
import { closed, find, frozen, listOf, take, withNewIds } from './tree'

/** In a tenant's copy, true for the parts that the platform admin locked. */
export const useFrozen = (id: string) => useDesigner((s) => s.mode === 'copy' && frozen(s.design, id))
const isFrozen = (id: string) => { const s = useDesigner.getState(); return s.mode === 'copy' && frozen(s.design, id) }

const PX_PER_MM = 96 / 25.4
const clamp = (n: number, lo: number, hi: number) => Math.min(Math.max(n, lo), Math.max(lo, hi))

export function Canvas({ data, zoom }: { data: Data; zoom: number }) {
  const design = useDesigner((s) => s.design)
  const select = useDesigner((s) => s.select)
  const hooks = useMemo<EditHooks>(() => ({
    maxRows: 25,
    block: (block, content) => <EditBlock block={block}>{content}</EditBlock>,
    list: (id, blocks, content) => <DropList id={id} empty={blocks.length === 0}>{content}</DropList>,
    freeItem: (parent, item, content) => <Movable parent={parent} item={item} zoom={zoom}>{content}</Movable>,
  }), [zoom])

  return (
    <div className="h-full overflow-auto bg-canvas p-8" onClick={() => select(null)}>
      <div className="mx-auto w-fit shadow-xl" style={{ zoom }}><ScreenPage design={design} data={data} edit={hooks} /></div>
    </div>
  )
}

function DropList({ id, empty, children }: { id: string; empty: boolean; children: ReactNode }) {
  const roll = useDesigner((s) => !pageSize(s.design.page)[1])
  const { setNodeRef, isOver } = useDroppable({ id: `list:${id}`, data: { listId: id } })
  const section = !id.includes(':')
  return (
    <div ref={setNodeRef} className={`dz ${section ? 'dz-section' : ''} ${empty ? 'dz-empty' : ''} ${isOver ? 'dz-over' : ''}`} data-name={section ? t(`${roll ? 'roll' : 'section'}.${id}` as 'section.body') : undefined}>
      <div className="dz-inner">{children}</div>
      {empty && <div className="dz-hint">{t('dropHere')}</div>}
    </div>
  )
}

function EditBlock({ block, children }: { block: Block; children: ReactNode }) {
  const selected = useDesigner((s) => s.selected === block.id)
  const select = useDesigner((s) => s.select)
  const inFree = useDesigner((s) => !!find(s.design, block.id)?.free)
  const still = useFrozen(block.id)
  const drag = useDraggable({ id: `block:${block.id}`, data: { blockId: block.id }, disabled: inFree || still })
  const drop = useDroppable({ id: `over:${block.id}`, data: { blockId: block.id }, disabled: inFree })
  const { over } = useDndContext()
  const isOver = over?.id === `over:${block.id}` && !drag.isDragging

  return (
    <div
      ref={(n) => { drag.setNodeRef(n); drop.setNodeRef(n) }}
      {...(inFree ? {} : drag.listeners)}
      data-block={block.id}
      className={`eb ${selected ? 'eb-on' : ''} ${isOver ? 'eb-over' : ''} ${drag.isDragging ? 'eb-moving' : ''}`}
      style={inFree ? { height: '100%' } : undefined}
      onClick={(e) => { e.stopPropagation(); select(block.id) }}
    >
      {children}
      {block.locked && <span className="eb-lock" title={t('locked')}><Lock size={10} /></span>}
      {selected && <BlockTools block={block} movable={!inFree && !still} removable={!still} />}
    </div>
  )
}

export function removeBlock(id: string) {
  if (isFrozen(id)) return toast(t('lockedHint'), true)
  const { change, select } = useDesigner.getState()
  change((d) => { take(d, id) })
  select(null)
}

export function duplicateBlock(id: string) {
  const { design, change, select, mode } = useDesigner.getState()
  const f = find(design, id)
  if (!f) return
  if (mode === 'copy' && closed(design, f.listId)) return toast(t('lockedHint'), true)
  const copy = withNewIds(f.block, mode === 'copy')
  change((d) => {
    const here = find(d, id)!
    if (here.free) here.free.parent.items.push({ ...here.free.item, x: here.free.item.x + 4, y: here.free.item.y + 4, block: copy })
    else listOf(d, here.listId)!.splice(here.index + 1, 0, copy)
  })
  select(copy.id)
}

function shift(id: string, by: number) {
  useDesigner.getState().change((d) => {
    const f = find(d, id)!
    const list = listOf(d, f.listId)
    const to = f.index + by
    if (!list || to < 0 || to >= list.length) return
    list.splice(to, 0, ...list.splice(f.index, 1))
  })
}

function BlockTools({ block, movable, removable }: { block: Block; movable: boolean; removable: boolean }) {
  const tool = (label: string, icon: ReactNode, run: () => void) => (
    <button type="button" title={label} aria-label={label} onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); run() }}>{icon}</button>
  )
  return (
    <div className="eb-tools">
      {movable && <><GripVertical size={13} />{tool(t('up'), <ArrowUp size={13} />, () => shift(block.id, -1))}{tool(t('down'), <ArrowDown size={13} />, () => shift(block.id, 1))}</>}
      {tool(t('copy'), <Copy size={13} />, () => duplicateBlock(block.id))}
      {removable && tool(t('remove'), <Trash2 size={13} />, () => removeBlock(block.id))}
    </div>
  )
}

/** Free placement: drag to move, drag the corner to resize, in whole millimetres. */
function Movable({ parent, item, zoom, children }: { parent: BlockOf<'free'>; item: FreeItem; zoom: number; children: ReactNode }) {
  const { select, change } = useDesigner.getState()
  const selected = useDesigner((s) => s.selected === item.block.id)
  const still = useFrozen(item.block.id)
  const [live, setLive] = useState<FreeItem | null>(null)
  const area = useRef<HTMLDivElement>(null)
  const shown = live ?? item

  const start = (e: React.PointerEvent, resize: boolean) => {
    if (e.button !== 0) return
    e.stopPropagation()
    select(item.block.id)
    if (isFrozen(item.block.id)) return
    const el = area.current!
    const box = el.parentElement!
    const width = box.offsetWidth / PX_PER_MM
    const sign = getComputedStyle(box).direction === 'rtl' ? -1 : 1
    const from = { x: e.clientX, y: e.clientY }
    let now: FreeItem = item
    const move = (m: PointerEvent) => {
      const dx = Math.round(((m.clientX - from.x) * sign) / zoom / PX_PER_MM)
      const dy = Math.round((m.clientY - from.y) / zoom / PX_PER_MM)
      now = resize
        ? { ...item, w: clamp(item.w + dx, 5, width - item.x), h: clamp(item.h + dy, 3, parent.heightMm - item.y) }
        : { ...item, x: clamp(item.x + dx, 0, width - item.w), y: clamp(item.y + dy, 0, parent.heightMm - item.h) }
      setLive(now)
    }
    const end = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', end)
      window.removeEventListener('pointercancel', end)
      setLive(null)
      if (now !== item) change((d) => { const f = find(d, item.block.id)?.free; if (f) Object.assign(f.item, { x: now.x, y: now.y, w: now.w, h: now.h }) })
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', end)
  }

  return (
    <div ref={area} className={`pd-free-item fm ${selected ? 'fm-on' : ''}`} style={freeStyle(shown)} onPointerDown={(e) => start(e, false)}>
      {children}
      {selected && !still && <span className="fm-corner" onPointerDown={(e) => start(e, true)} />}
      {live && <span className="fm-size" dir="ltr">{live.x}, {live.y} · {live.w}×{live.h}</span>}
    </div>
  )
}
