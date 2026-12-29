import { DndContext, DragOverlay, PointerSensor, pointerWithin, useDraggable, useSensor, useSensors, type CollisionDetection, type DragEndEvent } from '@dnd-kit/core'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  AreaChart, ArrowLeft, ArrowRight, Barcode, CircleCheck, CircleQuestionMark, Columns3, Eye, Gauge, Grid3x3, History, Image, LayoutGrid, List, Magnet, Minus, MoveVertical, PanelLeftClose, PanelRightClose, PenLine, QrCode, Redo2, Rocket, Ruler, Scan, Settings2, Shapes, Signature, SquareSplitVertical, Table2, TextCursorInput, TriangleAlert, Type, Undo2, X,
  type LucideIcon,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ApiError, errorText, tenantApi, type Choice, type DesignsApi, type DesignSummary, type DocumentType } from '../api'
import type { Data } from '../data'
import { allFields, REPORT, SECTIONS, type Block, type BlockType, type Design, type Field, type ReportSource, pageSize } from '../model'
import { nameOf, t, uiLang, type Key } from '../strings'
import { Badge, Button, IconButton, Input, PdfModal, Select, toast } from '../ui'
import { copyBlocks, copyStyle, cutBlocks, duplicateBlocks, nudge, pasteBlocks, pasteStyle, removeBlocks, selectSiblings } from './actions'
import { ActionBar } from './Toolbar'
import { areaOf, firstBox, inside } from './arrange'
import { Canvas } from './Canvas'
import { IssuesDialog, useIssues } from './Checker'
import { createBlock, fieldBlock } from './create'
import { DataPanel, dataOnly } from './DataPanel'
import { Outline } from './Outline'
import { Properties } from './Properties'
import { useDesigner } from './store'
import { Tour } from './Tour'
import { UseDialog, VersionsDialog } from './Versions'
import { canPlace, closed, find, frozen, listOf, take, topmost } from './tree'
import { useMedia, useView } from './view'

const PALETTE: [Key, [BlockType, LucideIcon][]][] = [
  ['group.basic', [['text', Type], ['field', TextCursorInput], ['image', Image], ['line', Minus]]],
  ['group.data', [['table', Table2], ['totals', List], ['chart', AreaChart], ['pivot', Grid3x3], ['kpi', Gauge]]],
  ['group.codes', [['signature', Signature], ['pen', PenLine], ['qr', QrCode], ['barcode', Barcode]]],
  ['group.layout', [['columns', Columns3], ['free', Scan], ['shape', Shapes], ['spacer', MoveVertical], ['pageBreak', SquareSplitVertical]]],
]
const ICONS = new Map(PALETTE.flatMap(([, blocks]) => blocks))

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

  /**
   * Saves until nothing is left. Resolves to false when the server refused the design.
   * `running` is cleared in `.finally`, which is never at once: with nothing to save, the function ends before `running` is set.
   */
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
      }
    })().finally(() => { l.running = undefined })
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

  /** Resolves to what is published now, or to nothing when it failed. */
  const publish = async () => {
    if (!(await flush())) return
    try {
      const l = latest.current
      l.summary = await api.act(l.summary.id, 'publish', l.summary.revision)
      setSummary(l.summary)
      toast(t('published', { n: l.summary.publishedVersion }))
      return l.summary
    } catch (e) { toast(errorText(e), true) }
  }
  return { summary, state, error, flush, publish }
}

function Workspace({ api, initial, type, sources, onBack }: Props) {
  const s = useDesigner()
  const queries = useQueryClient()
  const save = useAutosave(api, initial.design)
  const [tab, setTab] = useState<'blocks' | 'data' | 'outline'>('blocks')
  const [checking, setChecking] = useState<'look' | 'publish' | null>(null)
  const view = useView()
  const phone = useMedia('(max-width: 767px)'), wide = useMedia('(min-width: 1024px)')
  /** On a phone one panel at a time lies over the page. */
  const [drawer, setDrawer] = useState<'blocks' | 'props' | null>(null)
  const open = phone ? { blocks: drawer === 'blocks', props: drawer === 'props' } : { blocks: view.blocks ?? wide, props: view.props }
  const show = (panel: 'blocks' | 'props', on: boolean) => { if (phone) setDrawer(on ? panel : null); else view.prefer({ [panel]: on }) }
  const [preview, setPreview] = useState(false)
  const [touring, setTouring] = useState(!view.toured)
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

  const { issues, check } = useIssues(fields, data)
  const latestFields = useRef(fields)
  latestFields.current = fields

  /** Publishing stops first at a list of what looks wrong, if there is anything. */
  const publish = () => { if (check().length) setChecking('publish'); else void publishNow() }
  const [using, setUsing] = useState<{ design: DesignSummary; now?: Choice } | null>(null)
  const [versions, setVersions] = useState(false)
  /** Publishing alone changes no invoice, unless the design is in use already. So the next step is offered at once. */
  const publishNow = async () => {
    const done = await save.publish()
    void queries.invalidateQueries({ queryKey: ['versions'] })
    if (!done?.paper || report || api.surface !== 'tenant') return
    const choices = await tenantApi.choices().catch(() => null)
    const now = choices?.find((c) => c.documentType === done.documentType && c.paper === done.paper)
    if (choices && !(now?.source === 'TENANT' && now.designId === done.id)) setUsing({ design: done, now })
  }
  const goBack = async (n: number, content: Design) => {
    const dropped = n === save.summary.publishedVersion
    s.replace(content)
    setVersions(false)
    if (!(await save.flush())) return
    // The version may have a field that is hidden by now. It is allowed again as long as the design has it.
    for (const key of ['types', 'sources']) void queries.invalidateQueries({ queryKey: [key, api.surface, initial.design.id] })
    toast(t(dropped ? 'versionDropped' : 'versionDone', { n }))
  }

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
    // Dragging one of several chosen blocks takes the others along.
    const together = made ? [] : topmost(s.design, s.selection)
    const blocks = together.includes(moving.id) ? together.map((id) => find(s.design, id)!.block) : [moving]

    const target = to.blockId ? find(s.design, to.blockId)! : undefined
    if (target && blocks.some((b) => b.id === target.block.id)) return
    // A block cannot be dropped into itself.
    if (!made && blocks.some((b) => to.listId?.startsWith(`${b.id}:`))) return
    if (!made && target && find({ ...s.design, header: [], footer: [], body: blocks }, target.block.id)) return

    if (s.mode === 'copy' && ((!made && blocks.some((b) => frozen(s.design, b.id))) || (target?.block.type === 'free' && target.block.locked))) return toast(t('lockedHint'), true)
    if (target?.block.type === 'free') {
      const free = target.block
      if (!blocks.every((b) => canPlace(b.type, `${free.id}:free`))) return toast(t('notHere'), true)
      const area = document.querySelector(`[data-block="${target.block.id}"] .pd-free-area`)!
      const box = area.getBoundingClientRect()
      const scale = document.querySelector('[data-canvas] .pd-sheet')!.getBoundingClientRect().width / pageSize(s.design.page)[0]
      const rtl = getComputedStyle(area).direction === 'rtl'
      const x = Math.round((rtl ? box.right - pointer.current.x : pointer.current.x - box.left) / scale)
      const y = Math.round((pointer.current.y - box.top) / scale)
      s.change((d) => {
        if (!made) blocks.forEach((b) => take(d, b.id))
        const into = find(d, free.id)!.block
        if (into.type !== 'free') return
        const room = areaOf(d, into)
        let top = y
        for (const block of blocks) {
          const first = firstBox(block.type, room)
          const item = { ...inside({ ...first, x, y: top }, room), block }
          // A new shape goes under what is there, so that it frames it and does not cover it.
          if (made && block.type === 'shape') into.items.unshift(item)
          else into.items.push(item)
          top += first.h + 1
        }
      })
      return s.selectAll(blocks.map((b) => b.id))
    }

    const listId = to.listId ?? target!.listId
    if (!blocks.every((b) => canPlace(b.type, listId))) return toast(t('notHere'), true)
    if (s.mode === 'copy' && closed(s.design, listId)) return toast(t('lockedHint'), true)
    const after = target ? pointer.current.y > e.over.rect.top + e.over.rect.height / 2 : true
    s.change((d) => {
      if (!made) blocks.forEach((b) => take(d, b.id))
      const list = listOf(d, listId)!
      const at = target ? list.findIndex((b) => b.id === target.block.id) : -1
      list.splice(at < 0 ? list.length : at + (after ? 1 : 0), 0, ...blocks)
    })
    s.selectAll(blocks.map((b) => b.id))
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
      // With Alt, only the look is copied: Ctrl+Shift+C belongs to the browser.
      else if (mod && e.altKey && e.code === 'KeyC') { e.preventDefault(); copyStyle() }
      else if (mod && e.altKey && e.code === 'KeyV') { e.preventDefault(); pasteStyle() }
      else if (mod && e.code === 'KeyC' && !e.shiftKey && window.getSelection()?.isCollapsed !== false) { if (copyBlocks()) e.preventDefault() }
      else if (mod && e.code === 'KeyX') { e.preventDefault(); cutBlocks() }
      else if (mod && e.code === 'KeyV') { e.preventDefault(); pasteBlocks(latestFields.current) }
      else if (mod && e.code === 'KeyA') { e.preventDefault(); selectSiblings() }
      else if (mod && e.code === 'KeyD' && d.selected) { e.preventDefault(); duplicateBlocks() }
      else if (e.key === 'Delete' && d.selected) removeBlocks()
      else if (e.key === 'Escape') d.select(null)
      else if (e.key.startsWith('Arrow') && d.selected) {
        const by = e.shiftKey ? 5 : 1
        const rtl = d.design.page.direction === 'rtl' ? -by : by
        const dx = e.key === 'ArrowRight' ? rtl : e.key === 'ArrowLeft' ? -rtl : 0
        const dy = e.key === 'ArrowDown' ? by : e.key === 'ArrowUp' ? -by : 0
        if (nudge(dx, dy)) e.preventDefault()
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
        <header className="flex flex-wrap items-center gap-2 border-b border-line bg-panel px-2 py-2 sm:px-3">
          <IconButton label={t('back')} data-tour="use" onClick={() => void leave()}><Back size={18} /></IconButton>
          <Input className="max-w-44 max-md:w-0 max-md:min-w-24 max-md:flex-1" dir="rtl" aria-label={t('nameAr')} value={s.nameAr} onChange={(e) => s.rename({ nameAr: e.target.value, nameEn: s.nameEn })} />
          <Input className="max-w-44 max-md:w-0 max-md:min-w-24 max-md:flex-1" dir="ltr" aria-label={t('nameEn')} value={s.nameEn} onChange={(e) => s.rename({ nameAr: s.nameAr, nameEn: e.target.value })} />
          <span className="flex gap-2 max-md:hidden"><Badge tone="brand">{nameOf(type)}</Badge>{save.summary.publishedVersion > 0 && <Badge>{t('version', { n: save.summary.publishedVersion })}</Badge>}</span>
          <span role="status" title={save.error} className={`max-w-72 truncate text-xs max-md:max-w-24 ${save.state === 'failed' ? 'text-bad' : 'text-muted'}`}>
            {save.state === 'failed' ? `${t('notSaved')} · ${save.error}` : t(save.state === 'saved' ? 'saved' : save.state === 'saving' ? 'saving' : 'unsaved')}
          </span>
          <div className="ms-auto flex items-center gap-1.5">
            <IconButton label={t('undo')} disabled={!s.past.length} onClick={s.undo}><Undo2 size={17} /></IconButton>
            <IconButton label={t('redo')} disabled={!s.future.length} onClick={s.redo}><Redo2 size={17} /></IconButton>
            {save.summary.publishedVersion > 0 && <IconButton label={t('versions')} onClick={() => setVersions(true)}><History size={17} /></IconButton>}
            {!!documents.data?.length && (
              <Select className="w-40! max-md:w-24!" aria-label={t('data')} value={documentId ?? ''} onChange={(e) => setDocumentId(e.target.value ? Number(e.target.value) : undefined)}>
                <option value="">{t('sampleData')}</option>{documents.data.map((d) => <option key={d.document.id} value={d.document.id}>{d.document.number}</option>)}
              </Select>
            )}
            <Button disabled={empty} onClick={() => setPreview(true)}><Eye size={15} /><span className="max-md:sr-only">{t('preview')}</span></Button>
            <Button look="main" data-tour="publish" disabled={empty || (!save.summary.hasDraft && save.state === 'saved')} onClick={publish}><Rocket size={15} />{t('publish')}</Button>
          </div>
        </header>
        {!!truncated && <p className="bg-warn/15 px-4 py-1.5 text-xs text-warn">{t('truncated')}</p>}
        {live.isError && <p className="bg-bad/15 px-4 py-1.5 text-xs text-bad">{errorText(live.error)}</p>}
        <div className="relative flex min-h-0 flex-1 overflow-hidden">
          {phone && drawer && <div className="absolute inset-0 z-40 bg-black/50" onClick={() => setDrawer(null)} />}
          <Panel side="start" tour="add" name={t('blocks')} icon={LayoutGrid} phone={phone} open={open.blocks} onOpen={() => show('blocks', true)}>
            <div className="flex items-center border-b border-line" role="tablist">
              {(['blocks', 'data', 'outline'] as const).map((x) => <button key={x} type="button" role="tab" aria-selected={tab === x} onClick={() => setTab(x)} className={`flex-1 border-b-2 py-2.5 text-sm font-medium ${tab === x ? 'border-brand text-brand' : 'border-transparent text-muted'}`}>{t(x === 'data' ? 'dataTab' : x)}</button>)}
              <CloseButton side="start" name={t('blocks')} phone={phone} onClose={() => show('blocks', false)} />
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto">
              {tab === 'blocks' ? (
                <div className="p-4">
                  <p className="mb-3 text-xs text-muted">{t(phone ? 'addHintTouch' : 'addHint')}</p>
                  {PALETTE.map(([group, blocks]) => (
                    <section key={group} aria-label={t(group)} className="mb-4">
                      <h3 className="mb-2 text-xs font-semibold text-muted">{t(group)}</h3>
                      <div className="grid grid-cols-2 gap-2">{blocks.map(([type, Icon]) => <PaletteItem key={type} type={type} icon={Icon} still={phone} onAdd={() => { addAfterSelection(createBlock(type, fields)); setDrawer(null) }} />)}</div>
                    </section>
                  ))}
                </div>
              ) : tab === 'outline' ? <Outline fields={fields} icons={ICONS} issues={issues} /> : <DataPanel api={api} designId={initial.design.id} fields={fields} sources={sources} onAdd={(f) => { addAfterSelection(make(f)); setDrawer(null) }} />}
            </div>
          </Panel>
          <main className="isolate flex min-w-0 flex-1 flex-col">
            <div className="min-h-0 flex-1"><Canvas data={data} zoom={view.zoom} /></div>
            <StatusBar panels={phone ? setDrawer : undefined} issues={issues.length} onIssues={() => { check(); setChecking('look') }} onTour={() => { setTab('blocks'); setTouring(true) }} />
          </main>
          <Panel side="end" tour="edit" name={t('properties')} icon={Settings2} phone={phone} open={open.props} onOpen={() => show('props', true)}>
            <div className="flex items-center gap-2 border-b border-line py-1.5 ps-4 text-sm font-medium"><Settings2 size={15} /><span className="flex-1">{t('properties')}</span><CloseButton side="end" name={t('properties')} phone={phone} onClose={() => show('props', false)} /></div>
            <div className="min-h-0 flex-1 overflow-y-auto">
              <ActionBar fields={fields} />
              <Properties fields={fields} />
            </div>
          </Panel>
        </div>
      </div>
      <DragOverlay dropAnimation={null}>{dragging && <div className="w-fit rounded-lg bg-brand px-3 py-1.5 text-sm font-medium text-white shadow-lg">{dragging}</div>}</DragOverlay>
      {checking && <IssuesDialog issues={issues} fields={fields} onClose={() => setChecking(null)} onPublish={checking === 'publish' ? () => { setChecking(null); void publishNow() } : undefined} />}
      {touring && <Tour kind={api.surface === 'platform' ? 'general' : report ? 'report' : 'invoice'} phone={phone} onClose={() => { setTouring(false); view.prefer({ toured: true }) }} />}
      {using && <UseDialog {...using} onClose={() => setUsing(null)} />}
      {versions && <VersionsDialog api={api} design={save.summary} data={data} open={s.design} onClose={() => setVersions(false)} onBack={(n, content) => void goBack(n, content)} />}
      {preview && (
        <PdfModal name={uiLang() === 'en' ? s.nameEn : s.nameAr} onClose={() => setPreview(false)} onError={(e) => { setPreview(false); toast(errorText(e instanceof ApiError ? e : null), true) }}
          load={() => api.preview({ documentType: type.documentType, content: s.design, documentId, designId: initial.design.id })} />
      )}
    </DndContext>
  )
}

/** A panel beside the page. Closed, it leaves a narrow strip to open it again. On a phone it lies over the page. */
function Panel({ side, tour, name, icon: Icon, phone, open, onOpen, children }: { side: 'start' | 'end'; tour: string; name: string; icon: LucideIcon; phone: boolean; open: boolean; onOpen: () => void; children: ReactNode }) {
  const line = side === 'start' ? 'border-e' : 'border-s'
  if (open) return <aside data-tour={tour} aria-label={name} className={`flex flex-col border-line bg-panel ${line} ${phone ? `absolute inset-y-0 z-50 w-[min(20rem,88vw)] shadow-2xl ${side === 'start' ? 'start-0' : 'end-0'}` : `shrink-0 ${side === 'start' ? 'w-64' : 'w-72'}`}`}>{children}</aside>
  if (phone) return null
  return (
    <button type="button" data-tour={tour} title={t('openPanel', { name })} aria-label={t('openPanel', { name })} aria-expanded={false} onClick={onOpen} className={`flex w-9 shrink-0 flex-col items-center gap-3 border-line bg-panel py-3 text-xs text-muted hover:text-brand ${line}`}>
      <Icon size={17} /><span className="[writing-mode:vertical-rl]">{name}</span>
    </button>
  )
}

function CloseButton({ side, name, phone, onClose }: { side: 'start' | 'end'; name: string; phone: boolean; onClose: () => void }) {
  const left = (side === 'start') === (uiLang() === 'en')
  const Icon = phone ? X : left ? PanelLeftClose : PanelRightClose
  return <IconButton label={t('closePanel', { name })} aria-expanded className="mx-1.5" onClick={onClose}><Icon size={16} /></IconButton>
}

/** Under the page: help for placing things, what the checker found, and the zoom. On a phone also the way to the panels. */
function StatusBar({ panels, issues, onIssues, onTour }: { panels?: (p: 'blocks' | 'props') => void; issues: number; onIssues: () => void; onTour: () => void }) {
  const view = useView()
  const toggle = (k: 'rulers' | 'grid' | 'guides', Icon: LucideIcon) => (
    <IconButton label={t(`view.${k}`)} aria-pressed={view[k]} className={view[k] ? 'bg-brand/15 text-brand!' : undefined} onClick={() => view.prefer({ [k]: !view[k] })}><Icon size={16} /></IconButton>
  )
  return (
    <div className="flex items-center gap-1 border-t border-line bg-panel px-2 py-1 sm:px-3">
      {panels && <><IconButton data-tour="add" label={t('openPanel', { name: t('blocks') })} className="size-9!" onClick={() => panels('blocks')}><LayoutGrid size={19} /></IconButton><IconButton data-tour="edit" label={t('openPanel', { name: t('properties') })} className="size-9! me-1" onClick={() => panels('props')}><Settings2 size={19} /></IconButton></>}
      {toggle('rulers', Ruler)}{toggle('guides', Magnet)}{toggle('grid', Grid3x3)}
      <button type="button" onClick={onIssues} aria-label={issues ? t('issuesFound', { n: issues }) : t('noIssuesShort')} className={`inline-flex sm:ms-3 items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium hover:bg-soft ${issues ? 'text-warn' : 'text-good'}`}>
        {issues ? <TriangleAlert size={14} /> : <CircleCheck size={14} />}<span className="max-sm:hidden">{issues ? t('issuesFound', { n: issues }) : t('noIssuesShort')}</span>{!!issues && <span className="sm:hidden">{issues}</span>}
      </button>
      <IconButton label={t('tour')} className="ms-auto" onClick={onTour}><CircleQuestionMark size={17} /></IconButton>
      <Select className="w-24!" aria-label={t('zoom')} value={view.zoom} onChange={(e) => view.prefer({ zoom: e.target.value === 'fit' ? 'fit' : Number(e.target.value) })}><option value="fit">{t('zoomFit')}</option>{[0.5, 0.75, 0.9, 1, 1.25, 1.5].map((z) => <option key={z} value={z}>{Math.round(z * 100)}%</option>)}</Select>
    </div>
  )
}

function PaletteItem({ type, icon: Icon, still, onAdd }: { type: BlockType; icon: LucideIcon; still: boolean; onAdd: () => void }) {
  const { setNodeRef, listeners, attributes } = useDraggable({ id: `new:${type}`, data: { type }, disabled: still })
  return (
    <button type="button" ref={setNodeRef} {...attributes} {...listeners} onClick={onAdd} className={`${still ? '' : 'touch-none'} flex flex-col items-center gap-1.5 rounded-xl border border-line px-2 py-3 text-xs hover:border-brand hover:text-brand`}>
      <Icon size={20} />{t(`block.${type}` as Key)}
    </button>
  )
}
