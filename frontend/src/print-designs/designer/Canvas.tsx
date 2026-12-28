import { useDraggable, useDroppable, useDndContext } from '@dnd-kit/core'
import { ArrowDown, ArrowUp, Copy, GripVertical, Lock, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Data } from '../data'
import { pageSize, type Block, type BlockOf, type FreeItem } from '../model'
import { freeStyle, ScreenPage, type EditHooks } from '../renderer/Renderer'
import { t } from '../strings'
import { duplicateBlocks, freeSelection, isFrozen, place, removeBlocks, shift } from './actions'
import { bounds, snapMove, snapSize, type Box } from './arrange'
import { Rulers } from './Rulers'
import { useDesigner } from './store'
import { find, frozen } from './tree'
import { stopLive, useLive, useView } from './view'

/** In a tenant's copy, true for the parts that the platform admin locked. */
export const useFrozen = (id: string) => useDesigner((s) => s.mode === 'copy' && frozen(s.design, id))

const PX_PER_MM = 96 / 25.4
type Keys = { ctrlKey: boolean; metaKey: boolean; shiftKey: boolean }
const adding = (e: Keys) => e.ctrlKey || e.metaKey || e.shiftKey
/** The browser sends a click after a drag. It must not change the selection. */
let dragged = false

/** Follows the room for the page. 'fit' never enlarges: a receipt would fill the window. */
function useZoom(wanted: number | 'fit', widthMm: number) {
  const box = useRef<HTMLDivElement>(null)
  const [room, setRoom] = useState(0)
  useEffect(() => {
    const watch = new ResizeObserver(() => setRoom(box.current?.offsetWidth ?? 0))
    watch.observe(box.current!)
    return () => watch.disconnect()
  }, [])
  // The padding and a scroll bar, which may come and go with the zoom itself.
  const tight = room < 640
  const spare = room - (tight ? 24 : 64) - 18
  const fit = room ? Math.floor(Math.min(1, Math.max(0.25, spare / (widthMm * PX_PER_MM))) * 100) / 100 : 0.9
  return { box, tight, zoom: wanted === 'fit' ? fit : wanted }
}

export function Canvas({ data, zoom: wanted }: { data: Data; zoom: number | 'fit' }) {
  const design = useDesigner((s) => s.design)
  const select = useDesigner((s) => s.select)
  const rulers = useView((s) => s.rulers)
  const { box, tight, zoom } = useZoom(wanted, pageSize(design.page)[0] + (rulers ? 6 : 0))
  const hooks = useMemo<EditHooks>(() => ({
    maxRows: 25,
    block: (block, content) => <EditBlock block={block}>{content}</EditBlock>,
    list: (id, blocks, content) => <DropList id={id} empty={blocks.length === 0}>{content}</DropList>,
    freeItem: (parent, item, content) => <Movable parent={parent} item={item} zoom={zoom}>{content}</Movable>,
  }), [zoom])

  return (
    <div ref={box} className="h-full overflow-auto bg-canvas" onClick={(e) => { if (!dragged && !adding(e)) select(null) }}>
      {/* The padding is in here because padding of the scrolling box would keep the rulers away from its edge. */}
      <div className={`w-fit min-w-full ${tight ? 'p-3' : 'p-8'}`}>
        <div className={rulers ? 'ruled mx-auto w-fit' : 'mx-auto w-fit'} dir={design.page.direction} style={{ zoom }} data-canvas>
          {rulers && <Rulers zoom={zoom} />}
          <div className="shadow-xl"><ScreenPage design={design} data={data} edit={hooks} /></div>
        </div>
      </div>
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
  const chosen = useDesigner((s) => s.selection.includes(block.id))
  const alone = useDesigner((s) => s.selected === block.id && s.selection.length === 1)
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
      className={`eb ${chosen ? 'eb-on' : ''} ${isOver ? 'eb-over' : ''} ${drag.isDragging ? 'eb-moving' : ''}`}
      style={inFree ? { height: '100%' } : undefined}
      onClick={(e) => { e.stopPropagation(); if (!dragged) select(block.id, adding(e)) }}
    >
      {children}
      {block.locked && <span className="eb-lock" title={t('locked')}><Lock size={10} /></span>}
      {alone && <BlockTools block={block} movable={!inFree && !still} removable={!still} />}
    </div>
  )
}

function BlockTools({ block, movable, removable }: { block: Block; movable: boolean; removable: boolean }) {
  const tool = (label: string, icon: ReactNode, run: () => void) => (
    <button type="button" title={label} aria-label={label} onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); run() }}>{icon}</button>
  )
  return (
    <div className="eb-tools">
      {movable && <><GripVertical size={13} />{tool(t('up'), <ArrowUp size={13} />, () => shift(block.id, -1))}{tool(t('down'), <ArrowDown size={13} />, () => shift(block.id, 1))}</>}
      {tool(t('copy'), <Copy size={13} />, () => duplicateBlocks([block.id]))}
      {removable && tool(t('remove'), <Trash2 size={13} />, () => removeBlocks([block.id]))}
    </div>
  )
}

/** Free placement: drag to move, drag the corner to resize. Several chosen items move together. Alt switches the snapping off. */
function Movable({ parent, item, zoom, children }: { parent: BlockOf<'free'>; item: FreeItem; zoom: number; children: ReactNode }) {
  const id = item.block.id
  const chosen = useDesigner((s) => s.selection.includes(id))
  const alone = useDesigner((s) => s.selected === id && s.selection.length === 1)
  const still = useFrozen(id)
  const live = useLive((s) => s.boxes[id])
  const guides = useLive((s) => (s.lead === id ? s.guides : undefined))
  const element = useRef<HTMLDivElement>(null)
  const shown = live ?? item

  const start = (e: React.PointerEvent, resize: boolean) => {
    if (e.button !== 0) return
    e.stopPropagation()
    // With a key held, the click adds the item to the selection or takes it out.
    if (adding(e)) return
    const s = useDesigner.getState()
    // A finger on an item that is not selected is scrolling the page. A tap selects it.
    if (e.pointerType === 'touch' && !s.selection.includes(id)) return
    if (resize || !s.selection.includes(id)) s.select(id)
    if (isFrozen(id)) return
    const group = freeSelection() ?? { parent, items: [item], area: undefined }
    const items = group.items.map((i): [string, Box] => [i.block.id, { x: i.x, y: i.y, w: i.w, h: i.h }])
    if (!group.area) return
    const area = group.area
    const others = parent.items.filter((i) => !items.some(([k]) => k === i.block.id))
    const all = resize ? items.find(([k]) => k === id)![1] : bounds(items.map(([, b]) => b))
    const sign = getComputedStyle(element.current!.parentElement!).direction === 'rtl' ? -1 : 1
    const from = { x: e.clientX, y: e.clientY }
    let now: Record<string, Box> | undefined

    const move = (m: PointerEvent) => {
      const dx = ((m.clientX - from.x) * sign) / zoom / PX_PER_MM, dy = (m.clientY - from.y) / zoom / PX_PER_MM
      if (!now && Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return
      const { grid, guides } = useView.getState()
      const snap = { grid: grid && !m.altKey, guides: guides && !m.altKey }
      const r = resize ? snapSize({ ...all, w: all.w + dx, h: all.h + dy }, others, area, snap) : snapMove({ ...all, x: all.x + dx, y: all.y + dy }, others, area, snap)
      now = resize ? { [id]: r.box }
        : Object.fromEntries(items.map(([k, b]) => [k, { ...b, x: Math.round((b.x + r.box.x - all.x) * 10) / 10, y: Math.round((b.y + r.box.y - all.y) * 10) / 10 }]))
      useLive.setState({ boxes: now, lead: id, guides: r.guides })
    }
    const end = (u: PointerEvent) => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', end)
      window.removeEventListener('pointercancel', end)
      stopLive()
      if (!now) return
      dragged = true
      setTimeout(() => { dragged = false })
      const done = now
      if (u.type === 'pointerup' && items.some(([k, b]) => done[k] && (['x', 'y', 'w', 'h'] as const).some((p) => done[k][p] !== b[p]))) place(parent.id, done)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', end)
  }

  return (
    <>
      <div ref={element} className={`pd-free-item fm ${chosen ? 'fm-on' : ''}`} style={freeStyle({ ...item, ...shown })} onPointerDown={(e) => start(e, false)} onClick={(e) => e.stopPropagation()}>
        {children}
        {alone && !still && <span className="fm-corner" onPointerDown={(e) => start(e, true)} />}
        {live && guides && <span className="fm-size" dir="ltr">{live.x}, {live.y} · {live.w}×{live.h}</span>}
      </div>
      {guides?.x !== undefined && <span className="fm-guide" style={{ insetInlineStart: `${guides.x}mm`, top: 0, bottom: 0, width: 0 }} />}
      {guides?.y !== undefined && <span className="fm-guide" style={{ top: `${guides.y}mm`, insetInline: 0, height: 0 }} />}
    </>
  )
}
