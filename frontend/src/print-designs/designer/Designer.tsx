import { DndContext, DragOverlay, PointerSensor, pointerWithin, useDraggable, useSensor, useSensors, type CollisionDetection, type DragEndEvent } from '@dnd-kit/core'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  AreaChart, ArrowLeft, ArrowRight, Columns3, Eye, Gauge, Grid3x3, Image, List, Minus, MoveVertical, QrCode, Redo2, Rocket, Scan, Settings2, SquareSplitVertical, Table2, TextCursorInput, Type, Undo2,
  type LucideIcon,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ApiError, errorText, tenantApi, type DesignsApi, type DesignSummary, type DocumentType } from '../api'
import type { Data } from '../data'
import { allFields, REPORT, SECTIONS, type Block, type BlockType, type Design, type Field, type ReportSource } from '../model'
import { nameOf, t, uiLang, type Key } from '../strings'
import { Badge, Button, IconButton, Input, PdfModal, Select, toast } from '../ui'
import { Canvas, duplicateBlock, removeBlock } from './Canvas'
import { createBlock, fieldBlock } from './create'
import { DataPanel, dataOnly } from './DataPanel'
import { Properties } from './Properties'
import { useDesigner } from './store'
import { canPlace, closed, find, frozen, listOf, take } from './tree'

const PALETTE: [BlockType, LucideIcon][] = [
  ['text', Type], ['field', TextCursorInput], ['table', Table2], ['pivot', Grid3x3], ['chart', AreaChart], ['kpi', Gauge], ['totals', List], ['image', Image],
  ['columns', Columns3], ['free', Scan], ['qr', QrCode], ['line', Minus], ['spacer', MoveVertical], ['pageBreak', SquareSplitVertical],
]
const PX_PER_MM = 96 / 25.4

/** The smallest target under the pointer wins, so a column inside a block beats the block. */
const innermost: CollisionDetection = (args) => pointerWithin(args).sort((a, b) => {
  const size = (id: string | number) => { const r = args.droppableRects.get(id); return r ? r.width * r.height : Infinity }
  return size(a.id) - size(b.id)
})

type Props = { api: DesignsApi; initial: { design: DesignSummary; content: Design }; type: DocumentType; sources: ReportSource[]; onBack: () => void }

export function Designer({ api, initial, type, sources, onBack }: Props) {
  const ready = useDesigner((s) => s.design)
  const load = useDesigner((s) => s.load)
  const [loaded, setLoaded] = useState(false)
  useEffect(() => {
    load({ design: initial.content, nameAr: initial.design.nameAr, nameEn: initial.design.nameEn },
      api.surface === 'platform' ? 'lock' : initial.design.copiedFromGlobalId ? 'copy' : 'free')
    setLoaded(true)
    // Loads once: later copies from the server must not replace what is being edited.
  }, [])
  return loaded && ready ? <Workspace {...{ api, initial, type, sources, onBack }} /> : null
}

function useAutosave(api: DesignsApi, start: DesignSummary) {
  const edits = useDesigner((s) => s.edits)
  const [summary, setSummary] = useState(start)
  const [state, setState] = useState<'saved' | 'saving' | 'unsaved' | 'failed'>('saved')
  const [error, setError] = useState<string>()
  const latest = useRef({ summary: start, sent: 0, running: undefined as Promise<boolean> | undefined })

  /** Saves until nothing is left. Resolves to false when the server refused the design. */
  const flush = useCallback((): Promise<boolean> => {
    const l = latest.current
    return l.running ??= (async () => {
      try {
        while (useDesigner.getState().edits !== l.sent) {
          const s = useDesigner.getState()
          setState('saving')
          l.summary = await api.save(l.summary.id, { nameAr: s.nameAr, nameEn: s.nameEn, content: s.design, revision: l.summary.revision })
          l.sent = s.edits
          setSummary(l.summary)
        }
        setState('saved'); setError(undefined)
        return true
      } catch (e) {
        setState('failed'); setError(errorText(e))
        return false
      } finally { l.running = undefined }
    })()
  }, [api])

  useEffect(() => {
    if (edits === latest.current.sent) return
    setState('unsaved')
    const timer = setTimeout(() => void flush(), 1200)
    return () => clearTimeout(timer)
  }, [edits, flush])

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (useDesigner.getState().edits !== latest.current.sent) e.preventDefault() }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [])

  const publish = async () => {
    if (!(await flush())) return
    try {
      const l = latest.current
      l.summary = await api.act(l.summary.id, 'publish', l.summary.revision)
      setSummary(l.summary)
      toast(t('published', { n: l.summary.publishedVersion }))
    } catch (e) { toast(errorText(e), true) }
  }
  return { summary, state, error, flush, publish }
}

function Workspace({ api, initial, type, sources, onBack }: Props) {
  const s = useDesigner()
  const queries = useQueryClient()
  const save = useAutosave(api, initial.design)
  const [tab, setTab] = useState<'blocks' | 'data'>('blocks')
  const [zoom, setZoom] = useState(0.9)
  const [preview, setPreview] = useState(false)
  const [documentId, setDocumentId] = useState<number>()
  const [dragging, setDragging] = useState<string | null>(null)
  const pointer = useRef({ x: 0, y: 0 })
  const report = type.documentType === REPORT
  const fields = useMemo(() => allFields(s.design, type.fields, sources), [s.design, type.fields, sources])

  const shape = useMemo(() => dataOnly(s.design), [s.design.datasets, s.design.params])
  const live = useQuery({ queryKey: ['report-data', api.surface, shape], queryFn: () => api.reportData(shape, undefined, initial.design.id), enabled: report, placeholderData: (old) => old, retry: false, gcTime: 0 })
  const documents = useQuery({ queryKey: ['documents', type.documentType], queryFn: () => tenantApi.documents(type.documentType), enabled: !report && api.surface === 'tenant' })
  const real = useQuery({ queryKey: ['document-data', type.documentType, documentId, initial.design.id], queryFn: () => tenantApi.documentData(type.documentType, documentId!, initial.design.id), enabled: documentId !== undefined })
  const data: Data = (report ? live.data : documentId !== undefined ? real.data : undefined) ?? type.sample

  const leave = async () => {
    if (!(await save.flush()) && !window.confirm(`${t('notSaved')}: ${save.error ?? ''}`)) return
    void queries.invalidateQueries()
    onBack()
  }

  /** Puts a block in a list. Falls back to the end of the body when the place does not suit it. */
  const insert = (block: Block, listId: string, index: number) => {
    if (!canPlace(block.type, listId)) return toast(t('notHere'), true)
    if (s.mode === 'copy' && closed(s.design, listId)) return toast(t('lockedHint'), true)
    s.change((d) => { listOf(d, listId)!.splice(index, 0, block) })
    s.select(block.id)
  }
  const addAfterSelection = (made: Block | string) => {
    if (typeof made === 'string') return toast(made, true)
    const at = s.selected ? find(s.design, s.selected) : undefined
    if (at && !at.free && canPlace(made.type, at.listId) && !(s.mode === 'copy' && closed(s.design, at.listId))) insert(made, at.listId, at.index + 1)
    else insert(made, 'body', s.design.body.length)
  }
  const make = (f: Field) => (f.type === 'list' ? createBlock('table', fields, f.path) : fieldBlock(f))

  const drop = (e: DragEndEvent) => {
    setDragging(null)
    if (!e.over) return
    const from = e.active.data.current as { type?: BlockType; field?: Field; blockId?: string }
    const to = e.over.data.current as { listId?: string; blockId?: string }
    const made = from.type ? createBlock(from.type, fields) : from.field ? make(from.field) : undefined
    if (typeof made === 'string') return toast(made, true)
    const moving = made ?? find(s.design, from.blockId!)!.block

    const target = to.blockId ? find(s.design, to.blockId)! : undefined
    if (target?.block.id === moving.id) return
    // A block cannot be dropped into itself.
    if (!made && to.listId?.startsWith(`${moving.id}:`)) return
    if (!made && target && (moving.type === 'columns' || moving.type === 'free') && find({ ...s.design, header: [], footer: [], body: [moving] }, target.block.id)) return

    if (s.mode === 'copy' && ((!made && frozen(s.design, moving.id)) || (target?.block.type === 'free' && target.block.locked))) return toast(t('lockedHint'), true)
    if (target?.block.type === 'free') {
      if (moving.type === 'columns' || moving.type === 'free' || moving.type === 'pageBreak') return toast(t('notHere'), true)
      const area = document.querySelector(`[data-block="${target.block.id}"] .pd-free-area`)!
      const box = area.getBoundingClientRect()
      const scale = PX_PER_MM * zoom
      const width = box.width / scale
      const big = ['table', 'chart', 'pivot'].includes(moving.type)
      const w = Math.min(big ? 90 : 50, Math.floor(width)), h = Math.min(big ? 40 : 10, target.block.heightMm)
      const rtl = getComputedStyle(area).direction === 'rtl'
      const x = Math.round((rtl ? box.right - pointer.current.x : pointer.current.x - box.left) / scale)
      const y = Math.round((pointer.current.y - box.top) / scale)
      s.change((d) => {
        if (!made) take(d, moving.id)
        const area = find(d, target.block.id)!.block
        if (area.type === 'free') area.items.push({ x: Math.max(0, Math.min(x, Math.floor(width) - w)), y: Math.max(0, Math.min(y, area.heightMm - h)), w, h, block: moving })
      })
      return s.select(moving.id)
    }

    const listId = to.listId ?? target!.listId
    if (!canPlace(moving.type, listId)) return toast(t('notHere'), true)
    if (s.mode === 'copy' && closed(s.design, listId)) return toast(t('lockedHint'), true)
    const after = target ? pointer.current.y > e.over.rect.top + e.over.rect.height / 2 : true
    s.change((d) => {
      if (!made) take(d, moving.id)
      const list = listOf(d, listId)!
      const at = target ? list.findIndex((b) => b.id === target.block.id) : -1
      list.splice(at < 0 ? list.length : at + (after ? 1 : 0), 0, moving)
    })
    s.select(moving.id)
  }

  useEffect(() => {
    const track = (e: PointerEvent) => { pointer.current = { x: e.clientX, y: e.clientY } }
    const keys = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (el.closest('input, textarea, select, dialog')) return
      const d = useDesigner.getState()
      const mod = e.ctrlKey || e.metaKey
      if (mod && e.code === 'KeyZ') { e.preventDefault(); if (e.shiftKey) d.redo(); else d.undo() }
      else if (mod && e.code === 'KeyY') { e.preventDefault(); d.redo() }
      else if (mod && e.code === 'KeyD' && d.selected) { e.preventDefault(); duplicateBlock(d.selected) }
      else if (e.key === 'Delete' && d.selected) removeBlock(d.selected)
      else if (e.key === 'Escape') d.select(null)
      else if (e.key.startsWith('Arrow') && d.selected && find(d.design, d.selected)?.free && !(d.mode === 'copy' && frozen(d.design, d.selected))) {
        e.preventDefault()
        const rtl = d.design.page.direction === 'rtl' ? -1 : 1
        const dx = e.key === 'ArrowRight' ? rtl : e.key === 'ArrowLeft' ? -rtl : 0
        const dy = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
        d.change((x) => { const f = find(x, d.selected!)!.free!; f.item.x = Math.max(0, f.item.x + dx); f.item.y = Math.max(0, Math.min(f.item.y + dy, f.parent.heightMm - f.item.h)) }, `${d.selected}.nudge`)
      }
    }
    window.addEventListener('pointermove', track)
    window.addEventListener('keydown', keys)
    return () => { window.removeEventListener('pointermove', track); window.removeEventListener('keydown', keys) }
  }, [])

  // A small distance keeps clicks as clicks.
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }))
  const Back = uiLang() === 'ar' ? ArrowRight : ArrowLeft
  const truncated = (data.truncated as string[] | undefined)?.length
  const empty = SECTIONS.every((x) => s.design[x].length === 0)

  return (
    <DndContext sensors={sensors} collisionDetection={innermost} onDragEnd={drop} onDragCancel={() => setDragging(null)}
      onDragStart={(e) => { const d = e.active.data.current as { type?: BlockType; field?: Field; blockId?: string }; setDragging(d.field ? (uiLang() === 'en' ? d.field.labelEn : d.field.labelAr) : t(`block.${d.type ?? find(s.design, d.blockId!)!.block.type}` as Key)) }}>
      <div className="flex h-dvh flex-col bg-page text-ink">
        <header className="flex flex-wrap items-center gap-2 border-b border-line bg-panel px-3 py-2">
          <IconButton label={t('back')} onClick={() => void leave()}><Back size={18} /></IconButton>
          <Input className="max-w-44" dir="rtl" aria-label={t('nameAr')} value={s.nameAr} onChange={(e) => s.rename({ nameAr: e.target.value, nameEn: s.nameEn })} />
          <Input className="max-w-44" dir="ltr" aria-label={t('nameEn')} value={s.nameEn} onChange={(e) => s.rename({ nameAr: s.nameAr, nameEn: e.target.value })} />
          <Badge tone="brand">{nameOf(type)}</Badge>
          {save.summary.publishedVersion > 0 && <Badge>{t('version', { n: save.summary.publishedVersion })}</Badge>}
          <span role="status" title={save.error} className={`max-w-72 truncate text-xs ${save.state === 'failed' ? 'text-bad' : 'text-muted'}`}>
            {save.state === 'failed' ? `${t('notSaved')} · ${save.error}` : t(save.state === 'saved' ? 'saved' : save.state === 'saving' ? 'saving' : 'unsaved')}
          </span>
          <div className="ms-auto flex items-center gap-1.5">
            <IconButton label={t('undo')} disabled={!s.past.length} onClick={s.undo}><Undo2 size={17} /></IconButton>
            <IconButton label={t('redo')} disabled={!s.future.length} onClick={s.redo}><Redo2 size={17} /></IconButton>
            <Select className="w-20!" aria-label={t('zoom')} value={zoom} onChange={(e) => setZoom(Number(e.target.value))}>{[0.5, 0.75, 0.9, 1, 1.25, 1.5].map((z) => <option key={z} value={z}>{Math.round(z * 100)}%</option>)}</Select>
            {!!documents.data?.length && (
              <Select className="w-40!" aria-label={t('data')} value={documentId ?? ''} onChange={(e) => setDocumentId(e.target.value ? Number(e.target.value) : undefined)}>
                <option value="">{t('sampleData')}</option>{documents.data.map((d) => <option key={d.document.id} value={d.document.id}>{d.document.number}</option>)}
              </Select>
            )}
            <Button disabled={empty} onClick={() => setPreview(true)}><Eye size={15} />{t('preview')}</Button>
            <Button look="main" disabled={empty || (!save.summary.hasDraft && save.state === 'saved')} onClick={() => void save.publish()}><Rocket size={15} />{t('publish')}</Button>
          </div>
        </header>
        {!!truncated && <p className="bg-warn/15 px-4 py-1.5 text-xs text-warn">{t('truncated')}</p>}
        {live.isError && <p className="bg-bad/15 px-4 py-1.5 text-xs text-bad">{errorText(live.error)}</p>}
        <div className="flex min-h-0 flex-1">
          <aside className="flex w-64 shrink-0 flex-col border-e border-line bg-panel">
            <div className="flex border-b border-line" role="tablist">
              {(['blocks', 'data'] as const).map((x) => <button key={x} type="button" role="tab" aria-selected={tab === x} onClick={() => setTab(x)} className={`flex-1 border-b-2 py-2.5 text-sm font-medium ${tab === x ? 'border-brand text-brand' : 'border-transparent text-muted'}`}>{t(x === 'blocks' ? 'blocks' : 'dataTab')}</button>)}
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto">
              {tab === 'blocks' ? (
                <div className="p-4">
                  <p className="mb-3 text-xs text-muted">{t('addHint')}</p>
                  <div className="grid grid-cols-2 gap-2">{PALETTE.map(([type, Icon]) => <PaletteItem key={type} type={type} icon={Icon} onAdd={() => addAfterSelection(createBlock(type, fields))} />)}</div>
                </div>
              ) : <DataPanel api={api} designId={initial.design.id} fields={fields} sources={sources} onAdd={(f) => addAfterSelection(make(f))} />}
            </div>
          </aside>
          <main className="min-w-0 flex-1"><Canvas data={data} zoom={zoom} /></main>
          <aside className="w-72 shrink-0 overflow-y-auto border-s border-line bg-panel">
            <div className="flex items-center gap-2 border-b border-line px-4 py-2.5 text-sm font-medium"><Settings2 size={15} />{t('properties')}</div>
            <Properties fields={fields} />
          </aside>
        </div>
      </div>
      <DragOverlay dropAnimation={null}>{dragging && <div className="w-fit rounded-lg bg-brand px-3 py-1.5 text-sm font-medium text-white shadow-lg">{dragging}</div>}</DragOverlay>
      {preview && (
        <PdfModal name={uiLang() === 'en' ? s.nameEn : s.nameAr} onClose={() => setPreview(false)} onError={(e) => { setPreview(false); toast(errorText(e instanceof ApiError ? e : null), true) }}
          load={() => api.preview({ documentType: type.documentType, content: s.design, documentId, designId: initial.design.id })} />
      )}
    </DndContext>
  )
}

function PaletteItem({ type, icon: Icon, onAdd }: { type: BlockType; icon: LucideIcon; onAdd: () => void }) {
  const { setNodeRef, listeners, attributes } = useDraggable({ id: `new:${type}`, data: { type } })
  return (
    <button type="button" ref={setNodeRef} {...attributes} {...listeners} onClick={onAdd} className="flex touch-none flex-col items-center gap-1.5 rounded-xl border border-line px-2 py-3 text-xs hover:border-brand hover:text-brand">
      <Icon size={20} />{t(`block.${type}` as Key)}
    </button>
  )
}
