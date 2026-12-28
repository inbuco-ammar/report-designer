import { useDraggable } from '@dnd-kit/core'
import { useQuery } from '@tanstack/react-query'
import { CircleHelp, Database, FunctionSquare, Lock, Pencil, PencilLine, Plus, SlidersHorizontal, Trash2, X } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { errorText, type DesignsApi } from '../api'
import type { Row as DataRow } from '../data'
import { problem } from '../expression'
import { format } from '../format'
import {
  columnType, emptyDesign, formatOf, isNumeric, type Calculated, type Dataset, type DatasetAgg, type DateStep, type Design, type Field, type FilterOp, type Param, type ReportSource,
} from '../model'
import { isOwn } from '../ownFields'
import { fieldLabel, nameOf, t, uiLang, type Key } from '../strings'
import { Button, Check, IconButton, Input, LabelInput, Modal, NumberInput, Row, Select, toast } from '../ui'
import { FieldGuide, NewOwnField, useOwnFields, useRemoveOwnField } from './OwnFields'
import { isReport } from './Properties'
import { useMedia } from './view'
import { useDesigner } from './store'
import { lockedData, uses } from './tree'

const freeCode = (base: string, taken: string[]) => {
  if (!taken.includes(base)) return base
  for (let i = 2; ; i++) if (!taken.includes(`${base.slice(0, 26)}_${i}`)) return `${base.slice(0, 26)}_${i}`
}
const pickLabel = (l: { ar: string; en: string }) => (uiLang() === 'en' ? l.en || l.ar : l.ar || l.en)

/** The design with its layout removed, so data can be checked while the page is still unfinished. */
export const dataOnly = (d: Design): Design => ({ ...emptyDesign(d.documentType), datasets: d.datasets, params: d.params, calculated: [] })

export function DataPanel({ api, designId, fields, sources, onAdd }: { api: DesignsApi; designId: number; fields: Field[]; sources: ReportSource[]; onAdd: (f: Field) => void }) {
  const design = useDesigner((s) => s.design)
  const change = useDesigner((s) => s.change)
  const [dataset, setDataset] = useState<Dataset | null>(null)
  const [param, setParam] = useState<Param | 'new' | null>(null)
  const [calc, setCalc] = useState<Calculated | 'new' | null>(null)
  const report = isReport(design)
  const copy = useDesigner((s) => s.mode === 'copy')
  const fixed = copy ? lockedData(design) : new Set<string>()
  const lists = fields.filter((f) => f.type === 'list')
  const single = fields.filter((f) => f.type !== 'list' && !isOwn(f))
  // Only a tenant's documents have values that somebody types in.
  const withOwn = api.surface === 'tenant' && !report
  const own = useOwnFields(withOwn)
  const removeOwn = useRemoveOwnField()
  const [dialog, setDialog] = useState<'new' | 'guide' | null>(null)

  const addDataset = () => {
    const source = sources[0]
    if (!source) return toast(t('needsData'), true)
    const id = freeCode('ds1', (design.datasets ?? []).map((d) => d.id))
    setDataset({
      id, name: { ar: source.nameAr, en: source.nameEn }, source: source.code, match: 'ALL', filters: [], sort: [], limit: 0,
      columns: source.fields.map((f) => ({ code: f.code, field: f.code, step: 'NONE', agg: 'NONE', label: { ar: f.labelAr, en: f.labelEn } })),
    })
  }

  return (
    <div className="space-y-5 p-4">
      {report && (
        <Part title={t('datasets')} icon={<Database size={14} />} action={<IconButton label={t('addDataset')} onClick={addDataset}><Plus size={16} /></IconButton>}>
          {(design.datasets ?? []).map((d) => (
            <Item key={d.id} locked={fixed.has(`datasets.${d.id}`)} name={pickLabel(d.name)} onEdit={() => setDataset(d)} onRemove={() => {
              if (uses(design, `datasets.${d.id}`)) return toast(t('removeUsed'), true)
              change((x) => { x.datasets = x.datasets!.filter((y) => y.id !== d.id) })
            }} />
          ))}
          {!design.datasets?.length && <Button look="dashed" onClick={addDataset}><Plus size={14} />{t('addDataset')}</Button>}
        </Part>
      )}
      {report && (
        <Part title={t('parameters')} icon={<SlidersHorizontal size={14} />} action={<IconButton label={t('addParam')} onClick={() => setParam('new')}><Plus size={16} /></IconButton>}>
          {(design.params ?? []).map((p) => (
            <Item key={p.id} locked={fixed.has(`params.${p.id}`)} name={pickLabel(p.label)} onEdit={() => setParam(p)} onRemove={() => {
              const inFilter = design.datasets?.some((d) => d.filters.some((f) => f.param === p.id || f.param2 === p.id))
              if (inFilter || uses(design, `params.${p.id}`)) return toast(t('removeUsed'), true)
              change((x) => { x.params = x.params!.filter((y) => y.id !== p.id) })
            }} />
          ))}
          {!design.params?.length && <p className="text-xs text-muted">{t('paramsHint')}</p>}
        </Part>
      )}
      <Part title={t('calculated')} icon={<FunctionSquare size={14} />} action={<IconButton label={t('addCalculated')} disabled={!lists.length} onClick={() => setCalc('new')}><Plus size={16} /></IconButton>}>
        {(design.calculated ?? []).map((c) => (
          <Item key={c.code} locked={fixed.has(`calculated.${c.code}`)} name={pickLabel(c.label)} onEdit={() => setCalc(c)} onRemove={() => {
            if (JSON.stringify([design.header, design.body, design.footer]).includes(`"${c.code}"`)) return toast(t('removeUsed'), true)
            change((x) => { x.calculated = x.calculated!.filter((y) => y.code !== c.code) })
          }} />
        ))}
      </Part>
      {withOwn && (
        <Part title={t('ownFields')} icon={<PencilLine size={14} className="text-warn" />} action={<><IconButton label={t('guideTitle')} onClick={() => setDialog('guide')}><CircleHelp size={16} /></IconButton><IconButton label={t('ownNew')} onClick={() => setDialog('new')}><Plus size={16} /></IconButton></>}>
          <p className="text-xs text-muted">{t('ownHint')}</p>
          {fields.filter(isOwn).map((f) => {
            const saved = own.data?.find((x) => x.documentType === design.documentType && `custom.${x.code}` === f.path)
            return (
              <div key={f.path} className="flex items-center gap-1">
                <div className="min-w-0 flex-1"><FieldChip field={f} onAdd={onAdd} own /></div>
                {saved && <IconButton label={`${t('remove')}: ${fieldLabel(f)}`} disabled={removeOwn.isPending} onClick={() => {
                  if (uses(design, f.path)) return toast(t('removeUsed'), true)
                  if (window.confirm(t('ownRemove', { name: fieldLabel(f) }))) removeOwn.mutate(saved.id)
                }}><Trash2 size={14} /></IconButton>}
              </div>
            )
          })}
          <Button look="dashed" onClick={() => setDialog('new')}><Plus size={14} />{t('ownNew')}</Button>
        </Part>
      )}
      <Part title={t(withOwn ? 'systemFields' : 'fields')} icon={withOwn && <Database size={14} className="text-brand" />}>
        {withOwn && <p className="text-xs text-muted">{t('systemHint')}</p>}
        {lists.map((f) => <FieldChip key={f.path} field={f} onAdd={onAdd} strong />)}
        {single.map((f) => <FieldChip key={f.path} field={f} onAdd={onAdd} />)}
      </Part>

      {dialog === 'guide' && <FieldGuide onClose={() => setDialog(null)} onNew={() => setDialog('new')} />}
      {dialog === 'new' && <NewOwnField documentType={design.documentType} fields={fields} taken={(own.data ?? []).map((x) => x.code)} onClose={() => setDialog(null)} onAdd={onAdd} />}
      {dataset && <DatasetEditor api={api} designId={designId} initial={dataset} sources={sources} onClose={() => setDataset(null)} />}
      {param && <ParamEditor initial={param === 'new' ? null : param} onClose={() => setParam(null)} />}
      {calc && <CalculatedEditor initial={calc === 'new' ? null : calc} lists={lists} onClose={() => setCalc(null)} />}
    </div>
  )
}

const Part = ({ title, icon, action, children }: { title: string; icon?: ReactNode; action?: ReactNode; children: ReactNode }) => (
  <section><div className="mb-2 flex min-h-7 items-center gap-1.5 text-xs font-semibold text-muted">{icon}<span className="flex-1">{title}</span>{action}</div><div className="space-y-1.5">{children}</div></section>
)
const Item = ({ name, locked, onEdit, onRemove }: { name: string; locked: boolean; onEdit: () => void; onRemove: () => void }) => (
  <div className="flex items-center rounded-lg border border-line ps-2.5 text-sm"><span className="min-w-0 flex-1 truncate">{name}</span>{locked ? <span className="p-1.5 text-muted" title={t('lockedHint')}><Lock size={14} aria-label={t('locked')} /></span> : <><IconButton label={`${t('edit')}: ${name}`} onClick={onEdit}><Pencil size={14} /></IconButton><IconButton label={`${t('remove')}: ${name}`} onClick={onRemove}><Trash2 size={14} /></IconButton></>}</div>
)

function FieldChip({ field, strong, own, onAdd }: { field: Field; strong?: boolean; own?: boolean; onAdd: (f: Field) => void }) {
  // On a phone the panel hides the page, and a finger here scrolls the list.
  const phone = useMedia('(max-width: 767px)')
  const { setNodeRef, listeners, attributes } = useDraggable({ id: `field:${field.path}`, data: { field }, disabled: phone })
  return <button type="button" ref={setNodeRef} {...attributes} {...listeners} onClick={() => onAdd(field)} className={`block w-full ${phone ? '' : 'touch-none'} truncate rounded-lg border px-2.5 py-1.5 text-start text-sm hover:border-brand ${own ? 'border-warn/40 bg-warn/10' : 'border-line'} ${strong ? 'bg-brand/10 font-medium' : ''}`}>{fieldLabel(field)}</button>
}

const AGGS: DatasetAgg[] = ['NONE', 'SUM', 'AVG', 'MIN', 'MAX', 'COUNT', 'COUNT_DISTINCT']
const STEPS: DateStep[] = ['NONE', 'MONTH', 'YEAR']
const TEXT_OPS: FilterOp[] = ['EQ', 'NE', 'CONTAINS', 'STARTS_WITH', 'IN', 'IS_EMPTY', 'NOT_EMPTY']
const VALUE_OPS: FilterOp[] = ['BETWEEN', 'EQ', 'NE', 'GT', 'GTE', 'LT', 'LTE', 'IS_EMPTY', 'NOT_EMPTY']
const options = (prefix: string, list: readonly string[]) => list.map((v) => <option key={v} value={v}>{t(`${prefix}.${v}` as Key)}</option>)

function DatasetEditor({ api, designId, initial, sources, onClose }: { api: DesignsApi; designId: number; initial: Dataset; sources: ReportSource[]; onClose: () => void }) {
  const design = useDesigner((s) => s.design)
  const change = useDesigner((s) => s.change)
  const [set, setSet] = useState(() => structuredClone(initial))
  const source = sources.find((s) => s.code === set.source)!
  const edit = (fn: (d: Dataset) => void) => setSet((s) => { const c = structuredClone(s); fn(c); return c })
  const used = uses(design, `datasets.${set.id}`)

  const trial: Design = { ...dataOnly(design), datasets: [set] }
  const preview = useQuery({
    queryKey: ['dataset-preview', api.surface, trial], queryFn: () => api.reportData(trial, undefined, designId), enabled: set.columns.length > 0, retry: false, placeholderData: (old) => old, gcTime: 0,
  })
  const rows = ((preview.data?.datasets as Record<string, DataRow[]>)?.[set.id] ?? [])

  const add = (code: string) => edit((d) => {
    const f = source.fields.find((x) => x.code === code)
    const c = freeCode(f?.code ?? 'row_count', d.columns.map((x) => x.code))
    d.columns.push(f ? { code: c, field: f.code, step: 'NONE', agg: 'NONE', label: { ar: f.labelAr, en: f.labelEn } } : { code: c, step: 'NONE', agg: 'COUNT', label: { ar: 'العدد', en: 'Count' } })
  })
  const save = () => {
    change((d) => {
      const i = (d.datasets ??= []).findIndex((x) => x.id === set.id)
      if (i >= 0) d.datasets[i] = set
      else d.datasets.push(set)
    })
    onClose()
  }

  return (
    <Modal wide title={`${t('datasets')}: ${pickLabel(set.name)}`} onClose={onClose} footer={<><Button onClick={onClose}>{t('cancel')}</Button><Button look="main" disabled={!set.columns.length || preview.isError} onClick={save}>{t('save')}</Button></>}>
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3">
            <Row label={t('source')}><Select value={set.source} disabled={used} onChange={(e) => {
              const s = sources.find((x) => x.code === e.target.value)!
              setSet({ ...set, source: s.code, name: { ar: s.nameAr, en: s.nameEn }, filters: [], sort: [], columns: s.fields.map((f) => ({ code: f.code, field: f.code, step: 'NONE', agg: 'NONE', label: { ar: f.labelAr, en: f.labelEn } })) })
            }}>{sources.map((s) => <option key={s.code} value={s.code}>{nameOf(s)}</option>)}</Select></Row>
            <Row label={t('limit')} hint={t('limitHint')}><NumberInput value={set.limit} min={0} max={5000} onChange={(n) => edit((d) => { d.limit = n })} /></Row>
          </div>
          <Row label={t('label')}><LabelInput compact value={set.name} onChange={(name) => edit((d) => { d.name = name })} /></Row>

          <Part title={t('columns')}>
            {set.columns.map((c, i) => {
              const f = source.fields.find((x) => x.code === c.field)
              const aggs = !c.field ? (['COUNT'] as const) : f && isNumeric(f.type) ? AGGS : AGGS.filter((a) => a !== 'SUM' && a !== 'AVG')
              return (
                <div key={c.code} className="space-y-1.5 rounded-lg border border-line p-2">
                  <div className="flex items-center gap-1">
                    <div className="flex-1"><LabelInput compact value={c.label} onChange={(l) => edit((d) => { d.columns[i].label = l })} /></div>
                    <IconButton label={t('up')} disabled={i === 0} onClick={() => edit((d) => { d.columns.splice(i - 1, 0, ...d.columns.splice(i, 1)) })}>↑</IconButton>
                    <IconButton label={t('remove')} onClick={() => {
                      if (used && uses(design, c.code)) return toast(t('removeUsed'), true)
                      edit((d) => { d.columns.splice(i, 1); d.sort = d.sort.filter((s) => s.column !== c.code) })
                    }}><X size={14} /></IconButton>
                  </div>
                  <div className="flex gap-1.5">
                    <Select aria-label={t('calculation')} value={c.agg} onChange={(e) => edit((d) => { d.columns[i].agg = e.target.value as DatasetAgg })}>{options('agg', aggs)}</Select>
                    {f?.type === 'date' && c.agg === 'NONE' && <Select aria-label={t('dateStep')} value={c.step} onChange={(e) => edit((d) => { d.columns[i].step = e.target.value as DateStep })}>{options('step', STEPS)}</Select>}
                  </div>
                </div>
              )
            })}
            <Select value="" onChange={(e) => e.target.value && add(e.target.value)}><option value="">+ {t('addColumn')}</option>{source.fields.map((f) => <option key={f.code} value={f.code}>{fieldLabel(f)}</option>)}<option value="*">{t('agg.COUNT')}</option></Select>
          </Part>
        </div>

        <div className="space-y-5">
          <Part title={t('filters')}>
            {set.filters.length > 1 && <Select aria-label={t('match')} value={set.match} onChange={(e) => edit((d) => { d.match = e.target.value as 'ALL' })}>{(['ALL', 'ANY'] as const).map((m) => <option key={m} value={m}>{t('match')} {t(`match.${m}`)}</option>)}</Select>}
            {set.filters.map((f, i) => {
              const type = source.fields.find((x) => x.code === f.field)!.type
              const inputs = f.op === 'IS_EMPTY' || f.op === 'NOT_EMPTY' ? [] : f.op === 'BETWEEN' ? ([['value', 'param'], ['value2', 'param2']] as const) : ([['value', 'param']] as const)
              const wanted = type === 'date' ? 'DATE' : isNumeric(type) ? 'NUMBER' : 'TEXT'
              const usable = (design.params ?? []).filter((p) => p.type === wanted)
              return (
                <div key={i} className="space-y-1.5 rounded-lg border border-line p-2">
                  <div className="flex gap-1">
                    <Select aria-label={t('field')} value={f.field} onChange={(e) => edit((d) => { const n = source.fields.find((x) => x.code === e.target.value)!; d.filters[i] = { field: n.code, op: n.type === 'date' ? 'BETWEEN' : 'EQ' } })}>{source.fields.map((x) => <option key={x.code} value={x.code}>{fieldLabel(x)}</option>)}</Select>
                    <Select aria-label={t('filters')} value={f.op} onChange={(e) => edit((d) => { d.filters[i].op = e.target.value as FilterOp })}>{options('op', type === 'text' ? TEXT_OPS : VALUE_OPS)}</Select>
                    <IconButton label={t('remove')} onClick={() => edit((d) => { d.filters.splice(i, 1) })}><X size={14} /></IconButton>
                  </div>
                  {inputs.map(([value, param]) => (
                    <div key={value} className="flex gap-1.5">
                      {usable.length > 0 && <Select aria-label={t('fromParam')} value={f[param] ?? ''} onChange={(e) => edit((d) => { if (e.target.value) { d.filters[i][param] = e.target.value; delete d.filters[i][value] } else delete d.filters[i][param] })}><option value="">{t('fixedValue')}</option>{usable.map((p) => <option key={p.id} value={p.id}>{t('fromParam')}: {pickLabel(p.label)}</option>)}</Select>}
                      {!f[param] && <Input aria-label={t('value')} type={type === 'date' ? 'date' : isNumeric(type) ? 'number' : 'text'} value={f[value] ?? ''} onChange={(e) => edit((d) => { d.filters[i][value] = e.target.value })} />}
                    </div>
                  ))}
                </div>
              )
            })}
            <Button look="dashed" onClick={() => edit((d) => { const f = source.fields[0]; d.filters.push({ field: f.code, op: f.type === 'date' ? 'BETWEEN' : 'EQ' }) })}><Plus size={14} />{t('addFilter')}</Button>
          </Part>
          <Part title={t('sort')}>
            {set.sort.map((s, i) => (
              <div key={i} className="flex gap-1">
                <Select aria-label={t('columns')} value={s.column} onChange={(e) => edit((d) => { d.sort[i].column = e.target.value })}>{set.columns.map((c) => <option key={c.code} value={c.code}>{pickLabel(c.label)}</option>)}</Select>
                <Select aria-label={t('sort')} value={s.dir} onChange={(e) => edit((d) => { d.sort[i].dir = e.target.value as 'ASC' })}><option value="ASC">{t('ASC')}</option><option value="DESC">{t('DESC')}</option></Select>
                <IconButton label={t('remove')} onClick={() => edit((d) => { d.sort.splice(i, 1) })}><X size={14} /></IconButton>
              </div>
            ))}
            {set.sort.length < 5 && set.columns.length > 0 && <Button look="dashed" onClick={() => edit((d) => { d.sort.push({ column: d.columns[0].code, dir: 'ASC' }) })}><Plus size={14} />{t('addSort')}</Button>}
          </Part>
          <Part title={`${t('resultPreview')} · ${t('rowsCount', { n: rows.length })}`}>
            {preview.isError ? <p className="text-sm text-bad">{errorText(preview.error)}</p> : (
              <div className="max-h-72 overflow-auto rounded-lg border border-line">
                <table className="w-full whitespace-nowrap text-xs">
                  <thead className="sticky top-0 bg-soft"><tr>{set.columns.map((c) => <th key={c.code} className="px-2 py-1.5 text-start font-medium">{pickLabel(c.label)}</th>)}</tr></thead>
                  <tbody>{rows.slice(0, 50).map((r, i) => <tr key={i} className="border-t border-line">{set.columns.map((c) => <td key={c.code} className="px-2 py-1">{format(r[c.code], formatOf(columnType(c, source)), uiLang())}</td>)}</tr>)}</tbody>
                </table>
              </div>
            )}
          </Part>
        </div>
      </div>
    </Modal>
  )
}

function ParamEditor({ initial, onClose }: { initial: Param | null; onClose: () => void }) {
  const design = useDesigner((s) => s.design)
  const change = useDesigner((s) => s.change)
  const [p, setP] = useState<Param>(() => initial ?? { id: freeCode('p1', (design.params ?? []).map((x) => x.id)), label: { ar: '', en: '' }, type: 'DATE', default: '', required: false })
  const token = p.default.startsWith('@') ? p.default : 'fixed'
  const save = () => {
    const label = { ar: p.label.ar || p.label.en, en: p.label.en || p.label.ar }
    change((d) => { const i = (d.params ??= []).findIndex((x) => x.id === p.id); if (i >= 0) d.params[i] = { ...p, label }; else d.params.push({ ...p, label }) })
    onClose()
  }
  return (
    <Modal title={t('parameters')} onClose={onClose} footer={<><Button onClick={onClose}>{t('cancel')}</Button><Button look="main" disabled={!p.label.ar && !p.label.en} onClick={save}>{t('save')}</Button></>}>
      <div className="space-y-4">
        <Row label={t('label')}><LabelInput value={p.label} onChange={(label) => setP({ ...p, label })} /></Row>
        <Row label={t('kind')}><Select value={p.type} disabled={!!initial} onChange={(e) => setP({ ...p, type: e.target.value as Param['type'], default: '' })}>{options('type', ['DATE', 'TEXT', 'NUMBER'])}</Select></Row>
        <Row label={t('defaultValue')}>
          <div className="flex gap-1.5">
            {p.type === 'DATE' && <Select value={token} onChange={(e) => setP({ ...p, default: e.target.value === 'fixed' ? '' : e.target.value })}>{options('default', ['fixed', '@today', '@monthStart', '@yearStart'])}</Select>}
            {token === 'fixed' && <Input type={p.type === 'DATE' ? 'date' : p.type === 'NUMBER' ? 'number' : 'text'} value={p.default} onChange={(e) => setP({ ...p, default: e.target.value })} />}
          </div>
        </Row>
        <Check label={t('requiredParam')} checked={p.required} onChange={(required) => setP({ ...p, required })} />
      </div>
    </Modal>
  )
}

function CalculatedEditor({ initial, lists, onClose }: { initial: Calculated | null; lists: Field[]; onClose: () => void }) {
  const design = useDesigner((s) => s.design)
  const change = useDesigner((s) => s.change)
  const [c, setC] = useState<Calculated>(() => initial ?? { list: lists[0].path, code: freeCode('calc1', (design.calculated ?? []).map((x) => x.code)), label: { ar: '', en: '' }, type: 'currency', expression: '' })
  const children = (lists.find((l) => l.path === c.list)?.children ?? []).filter((f) => f.path !== c.code)
  const bad = c.expression.trim() === '' ? null : problem(c.expression, children.map((f) => f.path))
  const save = () => {
    const label = { ar: c.label.ar || c.label.en, en: c.label.en || c.label.ar }
    change((d) => { const i = (d.calculated ??= []).findIndex((x) => x.code === c.code); if (i >= 0) d.calculated[i] = { ...c, label }; else d.calculated.push({ ...c, label }) })
    onClose()
  }
  return (
    <Modal title={t('calculated')} onClose={onClose} footer={<><Button onClick={onClose}>{t('cancel')}</Button><Button look="main" disabled={!c.expression.trim() || !!bad || (!c.label.ar && !c.label.en)} onClick={save}>{t('save')}</Button></>}>
      <div className="space-y-4">
        <Row label={t('list')}><Select value={c.list} disabled={!!initial} onChange={(e) => setC({ ...c, list: e.target.value })}>{lists.map((l) => <option key={l.path} value={l.path}>{fieldLabel(l)}</option>)}</Select></Row>
        <Row label={t('label')}><LabelInput value={c.label} onChange={(label) => setC({ ...c, label })} /></Row>
        <Row label={t('formatAs')}><Select value={c.type} onChange={(e) => setC({ ...c, type: e.target.value as Calculated['type'] })}>{options('format', ['currency', 'number', 'percent', 'text'])}</Select></Row>
        <Row label={t('expression')} hint={t('expressionHint')} error={bad ? `${t('expressionBad')}: ${bad}` : undefined}><Input dir="ltr" className="font-mono" maxLength={500} value={c.expression} onChange={(e) => setC({ ...c, expression: e.target.value })} /></Row>
        <div className="flex flex-wrap gap-1.5">{children.map((f) => <button type="button" key={f.path} className="rounded-md bg-soft px-2 py-1 text-xs hover:text-brand" onClick={() => setC({ ...c, expression: `${c.expression}[${f.path}]` })}>{fieldLabel(f)}</button>)}</div>
      </div>
    </Modal>
  )
}
