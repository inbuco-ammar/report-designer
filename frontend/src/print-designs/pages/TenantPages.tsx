import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Copy, Eye, FileCheck2, FileDown, FileSpreadsheet, Lock, Play, Plus, SquarePen, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { designsApi, errorText, EXCEL_ROWS, tenantApi, type Choice, type DocumentRow, type GalleryItem, type ParamValues } from '../api'
import type { Data } from '../data'
import { format } from '../format'
import { holdsLock } from '../designer/tree'
import { pageSize, paperOf, REPORT, SECTIONS, type Design, type Field, type Paper } from '../model'
import { ScreenPage } from '../renderer/Renderer'
import { FitPage } from './FitPage'
import { PrintModes } from './PrintModes'
import { ReportWizard } from './ReportWizard'
import { fieldLabel, nameOf, t, uiLang, type Key } from '../strings'
import { Badge, Button, Card, IconButton, Input, LabelInput, Modal, PageHead, PdfModal, Row, saveFile, Select, toast } from '../ui'

const api = designsApi('tenant')
const fail = (e: unknown) => toast(errorText(e), true)
const useTypes = () => useQuery({ queryKey: ['types', 'tenant'], queryFn: () => api.documentTypes() })

/** The real design at a small size, so the gallery never shows an outdated picture. */
function Thumb({ design, data }: { design: Design; data: Data }) {
  const [w] = pageSize(design.page)
  return <div inert className="h-64 overflow-hidden rounded-t-2xl bg-canvas p-4"><div className="mx-auto w-fit shadow" style={{ zoom: 225 / (w * (96 / 25.4)) }}><ScreenPage design={design} data={data} /></div></div>
}

function GalleryThumb({ item, sample }: { item: GalleryItem; sample?: Data }) {
  const live = useQuery({ queryKey: ['report-data', 'tenant', item.id, item.version], queryFn: () => tenantApi.run('GLOBAL', item.id), enabled: item.documentType === REPORT })
  const data = item.documentType === REPORT ? live.data : sample
  return data ? <Thumb design={item.content} data={data} /> : <div className="h-64 rounded-t-2xl bg-canvas" />
}

export function GalleryPage() {
  const navigate = useNavigate()
  const queries = useQueryClient()
  const gallery = useQuery({ queryKey: ['gallery'], queryFn: tenantApi.gallery })
  const choices = useQuery({ queryKey: ['choices'], queryFn: tenantApi.choices })
  const types = useTypes()
  const refresh = () => queries.invalidateQueries({ queryKey: ['choices'] })
  const choose = useMutation({ mutationFn: (i: { documentType: string; source: 'GLOBAL' | 'TENANT'; id: number }) => tenantApi.choose(i.documentType, i.source, i.id), onSuccess: (c) => toast(t('chosenFor', { paper: t(`paper.${c.paper}`) })), onError: fail, onSettled: refresh })
  const copy = useMutation({ mutationFn: tenantApi.copy, onError: fail, onSuccess: (d) => { void queries.invalidateQueries({ queryKey: ['designs'] }); navigate(`/designs/${d.id}`) } })

  return (
    <>
      <PageHead title={t('gallery')} hint={t('galleryHint')} />
      <PrintModes />
      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
        {gallery.data?.map((g) => {
          const type = types.data?.find((x) => x.documentType === g.documentType)
          const used = choices.data?.some((c) => c.source === 'GLOBAL' && c.designId === g.id && c.paper === paperOf(g.content.page))
          return (
            <Card key={g.id} className={used ? 'ring-2 ring-brand' : ''}>
              <GalleryThumb item={g} sample={type?.sample} />
              <div className="p-4">
                <div className="mb-3 flex items-center gap-2"><strong className="flex-1">{nameOf(g)}</strong>{g.documentType !== REPORT && paperOf(g.content.page) !== 'SHEET' && <Badge>{t(`paper.${paperOf(g.content.page)}`)}</Badge>}{(g.content.pageLocked || SECTIONS.some((s) => g.content[s].some(holdsLock))) && <span title={t('someLocked')}><Lock size={14} className="text-muted" aria-label={t('someLocked')} /></span>}{used ? <Badge tone="brand">{t('inUse')}</Badge> : type && <Badge>{nameOf(type)}</Badge>}</div>
                <div className="flex gap-2">
                  {g.documentType === REPORT
                    ? <Button look="main" onClick={() => navigate(`/reports/GLOBAL/${g.id}`)}><Play size={14} />{t('run')}</Button>
                    : <Button look="main" disabled={used || choose.isPending} onClick={() => choose.mutate({ documentType: g.documentType, source: 'GLOBAL', id: g.id })}>{t('use')}</Button>}
                  <Button disabled={copy.isPending} onClick={() => copy.mutate(g.id)}><Copy size={14} />{t('copyEdit')}</Button>
                </div>
              </div>
            </Card>
          )
        })}
      </div>
    </>
  )
}

export function ReportsPage() {
  const navigate = useNavigate()
  const reports = useQuery({ queryKey: ['reports'], queryFn: tenantApi.reports })
  const [creating, setCreating] = useState(false)
  return (
    <>
      <PageHead title={t('reports')} hint={t('reportsHint')}><Button look="main" onClick={() => setCreating(true)}><Plus size={16} />{t('newReport')}</Button></PageHead>
      {reports.data?.length === 0 && <Card className="p-12 text-center text-muted">{t('noReports')}</Card>}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {reports.data?.map((r) => (
          <button key={`${r.source}-${r.id}`} type="button" onClick={() => navigate(`/reports/${r.source}/${r.id}`)} className="flex items-center gap-3 rounded-2xl border border-line bg-panel p-4 text-start hover:border-brand">
            <span className="flex-1 font-medium">{nameOf(r)}</span><Badge tone={r.source === 'TENANT' ? 'brand' : 'gray'}>{t(r.source === 'TENANT' ? 'ownReport' : 'generalReport')}</Badge>
          </button>
        ))}
      </div>
      {creating && <ReportWizard api={api} onClose={() => setCreating(false)} onCreated={(id) => navigate(`/designs/${id}`)} onPublished={(id) => navigate(`/reports/TENANT/${id}`)} />}
    </>
  )
}

export function ReportPage() {
  const { source = '', id = '' } = useParams()
  const report = useQuery({ queryKey: ['report', source, id], queryFn: () => tenantApi.report(source, Number(id)), retry: false })
  if (report.isError) return <p className="text-bad">{errorText(report.error)}</p>
  return report.data ? <RunReport key={`${source}-${id}`} source={source} id={Number(id)} content={report.data.content} name={nameOf(report.data.report)} /> : <p className="text-muted">{t('loading')}</p>
}

function RunReport({ source, id, content, name }: { source: string; id: number; content: Design; name: string }) {
  // Undefined means "use the defaults", which only the server can resolve (today, start of the year).
  const [params, setParams] = useState<ParamValues>()
  const [draft, setDraft] = useState<ParamValues>({})
  const [pdf, setPdf] = useState(false)
  const run = useQuery({ queryKey: ['run', source, id, params], queryFn: () => tenantApi.run(source, id, params), retry: false, placeholderData: (old) => old })
  const used = (run.data?.params ?? {}) as ParamValues
  const cut = (d?: Data) => !!(d?.truncated as string[] | undefined)?.length
  // The same rows as on the screen, unless there are more than the screen can show.
  const excel = useMutation({
    mutationFn: async (shown: Data) => {
      const [{ reportToExcel }, data] = await Promise.all([import('../excel'), cut(shown) ? tenantApi.run(source, id, used, true) : shown])
      saveFile(reportToExcel(content, data, name, EXCEL_ROWS), `${name}.xlsx`)
      if (cut(data)) toast(t('excelCut'), true)
    },
    onError: fail,
  })
  const value = (k: string) => draft[k] ?? (k in draft ? '' : used[k] ?? '')

  return (
    <>
      <PageHead title={name}><Button disabled={!run.data || run.isFetching || excel.isPending} onClick={() => excel.mutate(run.data!)}><FileSpreadsheet size={16} />Excel</Button><Button look="main" disabled={!run.data} onClick={() => setPdf(true)}><FileDown size={16} />PDF</Button></PageHead>
      {!!content.params?.length && (
        <Card className="mb-5 p-4">
          <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); setParams({ ...used, ...draft }) }}>
            {content.params.map((p) => (
              <Row key={p.id} label={uiLang() === 'en' ? p.label.en : p.label.ar}><Input type={p.type === 'DATE' ? 'date' : p.type === 'NUMBER' ? 'number' : 'text'} step="any" required={p.required} value={value(p.id)} onChange={(e) => setDraft({ ...draft, [p.id]: e.target.value || null })} /></Row>
            ))}
            <Button type="submit" look="main" disabled={run.isFetching}><Play size={14} />{t('show')}</Button>
          </form>
        </Card>
      )}
      {run.isError && <p className="mb-4 text-bad">{errorText(run.error)}</p>}
      {cut(run.data) && <p className="mb-4 text-sm text-warn">{t('truncated')}</p>}
      {run.data && <div className={`overflow-x-auto rounded-2xl bg-canvas p-3 transition-opacity sm:p-6 ${run.isFetching ? 'opacity-50' : ''}`}><FitPage design={content} data={run.data} least={0.55} /></div>}
      {pdf && <PdfModal name={name} onClose={() => setPdf(false)} onError={(e) => { setPdf(false); fail(e) }} load={() => tenantApi.reportPdf(source, id, params)} />}
    </>
  )
}

const TYPE = 'SALES_INVOICE'

export function DocumentsPage() {
  const queries = useQueryClient()
  const rows = useQuery({ queryKey: ['documents', TYPE], queryFn: () => tenantApi.documents(TYPE) })
  const custom = useQuery({ queryKey: ['custom-fields'], queryFn: tenantApi.customFields })
  const { choices, mode, setMode } = usePrintMode()
  const options = useDesignOptions(choices.find((c) => (mode ? c.paper === mode : c.isMain)))
  const [show, setShow] = useState<DocumentRow | null>(null)
  const [extra, setExtra] = useState<DocumentRow | null>(null)
  const issue = useMutation({ mutationFn: (id: number) => tenantApi.issue(TYPE, id), onError: fail, onSettled: () => queries.invalidateQueries({ queryKey: ['documents'] }) })
  return (
    <>
      <PageHead title={t('documents')} hint={t('documentsHint')}>
        {choices.length > 1 && (
          <label className="flex items-center gap-2 text-sm"><span className="whitespace-nowrap text-muted">{t('printMode')}</span>
            <Select className="w-auto!" value={mode ?? ''} onChange={(e) => setMode((e.target.value || undefined) as Paper | undefined)}>
              <option value="">{t('printModeMain', { paper: t(`paper.${choices.find((c) => c.isMain)!.paper}`) })}</option>
              {choices.map((c) => <option key={c.paper} value={c.paper}>{t(`paper.${c.paper}`)}</option>)}
            </Select>
          </label>
        )}
      </PageHead>
      <p className="mb-3 text-sm text-muted">{t('designNote')} {t('issueNote')}</p>
      <Card className="overflow-x-auto">
        <table className="w-full whitespace-nowrap text-sm">
          <thead><tr className="border-b border-line text-muted">{(['number', 'date', 'party', 'total'] as Key[]).map((k) => <th key={k} className="px-3 py-3 text-start font-medium">{t(k)}</th>)}<th className="px-3 py-3 text-start font-medium">{t('documentDesign')}</th><th /></tr></thead>
          <tbody>
            {rows.data?.map((r) => {
              const d = r.document
              return (
                <tr key={d.id} className="border-b border-line last:border-0">
                  <td className="px-3 py-2.5 font-medium"><bdi>{d.number}</bdi></td><td className="px-3">{format(d.date, 'date', uiLang())}</td><td className="px-3">{uiLang() === 'en' ? d.partyEn : d.partyAr}</td>
                  <td className="px-3 tabular-nums">{format(d.total, 'currency', uiLang(), d.currency)}</td>
                  <td className="px-3 py-1.5">{r.issuedAt ? <><Badge tone="good">{t('issued')}</Badge>{r.design && <span className="ms-2 text-muted">{nameOf(r.design)} · {r.design.version}</span>}</> : <DesignSelect row={r} options={options} />}</td>
                  <td className="px-3"><div className="flex justify-end gap-1">
                    {!r.issuedAt && !!custom.data?.length && <IconButton label={`${t('extraData')}: ${d.number}`} onClick={() => setExtra(r)}><SquarePen size={16} /></IconButton>}
                    {!r.issuedAt && <IconButton label={`${t('issue')}: ${d.number}`} disabled={issue.isPending} onClick={() => issue.mutate(d.id)}><FileCheck2 size={16} /></IconButton>}
                    <IconButton label={`PDF: ${d.number}`} onClick={() => setShow(r)}><Eye size={16} /></IconButton>
                  </div></td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </Card>
      {show && <PdfModal name={show.document.number} onClose={() => setShow(null)} onError={(e) => { setShow(null); fail(e) }} load={() => tenantApi.documentPdf(TYPE, show.document.id, mode)} />}
      {extra && <ExtraData row={extra} onClose={() => setExtra(null)} />}
    </>
  )
}

/** A till and an office computer print on different paper, so this device remembers its own. */
function usePrintMode() {
  const KEY = 'print-designs.paper'
  const all = useQuery({ queryKey: ['choices'], queryFn: tenantApi.choices })
  const [wanted, setWanted] = useState(() => { try { return localStorage.getItem(KEY) } catch { return null } })
  const choices = (all.data ?? []).filter((c) => c.documentType === TYPE)
  const setMode = (paper: Paper | undefined) => {
    setWanted(paper ?? null)
    try { if (paper) localStorage.setItem(KEY, paper); else localStorage.removeItem(KEY) } catch { /* Private windows may refuse. The choice then lasts until the page closes. */ }
  }
  return { choices, mode: choices.find((c) => c.paper === wanted)?.paper, setMode }
}

type Option = { value: string; label: string }
const onPaper = (name: string, paper: Paper | null) => (paper && paper !== 'SHEET' ? `${name} · ${t(`paper.${paper}`)}` : name)

/** What an invoice can use: the tenant's own published designs, the general ones, and the usual one for all invoices. */
function useDesignOptions(usual?: Choice) {
  const own = useQuery({ queryKey: ['designs', 'tenant'], queryFn: api.list })
  const gallery = useQuery({ queryKey: ['gallery'], queryFn: tenantApi.gallery })
  return {
    usual: usual ? t('usualDesign', { name: nameOf(usual) }) : t('noUsualDesign'),
    own: (own.data ?? []).filter((d) => d.documentType === TYPE && d.status === 'PUBLISHED').map((d): Option => ({ value: `TENANT:${d.id}`, label: onPaper(nameOf(d), d.paper) })),
    general: (gallery.data ?? []).filter((g) => g.documentType === TYPE).map((g): Option => ({ value: `GLOBAL:${g.id}`, label: onPaper(nameOf(g), paperOf(g.content.page)) })),
  }
}

function DesignSelect({ row, options }: { row: DocumentRow; options: ReturnType<typeof useDesignOptions> }) {
  const queries = useQueryClient()
  const choose = useMutation({
    mutationFn: (value: string) => {
      const [source, id] = value.split(':')
      return tenantApi.chooseFor(TYPE, row.document.id, value ? { source: source as 'GLOBAL' | 'TENANT', designId: Number(id) } : null)
    },
    onError: fail, onSettled: () => queries.invalidateQueries({ queryKey: ['documents'] }),
  })
  const d = row.design
  const current = d ? `${d.source}:${d.designId}` : ''
  const group = (label: string, items: Option[]) => items.length > 0 && <optgroup label={label}>{items.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</optgroup>
  return (
    <Select className="h-9 min-w-40 py-0!" aria-label={t('designFor', { n: row.document.number })} disabled={choose.isPending} value={choose.isPending ? choose.variables : current} onChange={(e) => choose.mutate(e.target.value)}>
      <option value="">{options.usual}</option>
      {/* An archived design stays with the invoices that have it, but is no longer in the lists. */}
      {d && ![...options.own, ...options.general].some((o) => o.value === current) && <option value={current}>{nameOf(d)}</option>}
      {/* Choosing the same design again takes its newest version. */}
      {d?.newerVersion && <option value={`${current}:${d.newerVersion}`}>{nameOf(d)} · {t('newer', { n: d.newerVersion })}</option>}
      {group(t('myDesigns'), options.own)}
      {group(t('generalDesigns'), options.general)}
    </Select>
  )
}

function ExtraData({ row, onClose }: { row: DocumentRow; onClose: () => void }) {
  const fields = useQuery({ queryKey: ['custom-fields'], queryFn: tenantApi.customFields })
  const data = useQuery({ queryKey: ['document-data', TYPE, row.document.id], queryFn: () => tenantApi.documentData(TYPE, row.document.id), gcTime: 0, staleTime: 0 })
  const [draft, setDraft] = useState<Record<string, string>>({})
  const queries = useQueryClient()
  const save = useMutation({ mutationFn: () => tenantApi.saveValues(TYPE, row.document.id, draft), onError: fail, onSuccess: () => { void queries.invalidateQueries({ queryKey: ['document-data'] }); onClose() } })
  const saved = (data.data?.custom ?? {}) as Record<string, unknown>
  return (
    <Modal title={`${t('extraData')}: ${row.document.number}`} onClose={onClose} footer={<><Button onClick={onClose}>{t('cancel')}</Button><Button look="main" disabled={save.isPending || !data.data} onClick={() => save.mutate()}>{t('save')}</Button></>}>
      <div className="space-y-4">{fields.data?.map((f) => <Row key={f.id} label={fieldLabel(f)}><Input maxLength={500} step="any" type={f.dataType === 'DATE' ? 'date' : f.dataType === 'NUMBER' ? 'number' : 'text'} value={draft[f.code] ?? String(saved[f.code] ?? '')} onChange={(e) => setDraft({ ...draft, [f.code]: e.target.value })} /></Row>)}</div>
    </Modal>
  )
}

export function CustomFieldsPage() {
  const queries = useQueryClient()
  const fields = useQuery({ queryKey: ['custom-fields'], queryFn: tenantApi.customFields })
  const [adding, setAdding] = useState(false)
  const refresh = () => { void queries.invalidateQueries({ queryKey: ['custom-fields'] }); void queries.invalidateQueries({ queryKey: ['types'] }) }
  const remove = useMutation({ mutationFn: tenantApi.deleteCustomField, onError: fail, onSettled: refresh })
  return (
    <>
      <PageHead title={t('customFields')} hint={t('customFieldsHint')}><Button look="main" onClick={() => setAdding(true)}><Plus size={16} />{t('add')}</Button></PageHead>
      {fields.data?.length === 0 && <Card className="p-12 text-center text-muted">{t('noFields')}</Card>}
      {!!fields.data?.length && <Card className="divide-y divide-line">{fields.data.map((f) => (
        <div key={f.id} className="flex items-center gap-3 px-5 py-3"><span className="flex-1 font-medium">{fieldLabel(f)}</span><code className="text-xs text-muted" dir="ltr">{f.code}</code><Badge>{t(`type.${f.dataType}`)}</Badge>
          <IconButton label={`${t('remove')}: ${fieldLabel(f)}`} onClick={() => { if (window.confirm(`${t('remove')}: ${fieldLabel(f)}؟`)) remove.mutate(f.id) }}><Trash2 size={16} /></IconButton></div>
      ))}</Card>}
      {adding && <NewField onClose={() => setAdding(false)} onDone={() => { refresh(); setAdding(false) }} />}
    </>
  )
}

function NewField({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState<Pick<Field, 'labelAr' | 'labelEn'> & { code: string; dataType: 'TEXT' | 'NUMBER' | 'DATE' }>({ code: '', labelAr: '', labelEn: '', dataType: 'TEXT' })
  const add = useMutation({ mutationFn: () => tenantApi.addCustomField({ documentType: TYPE, ...f }), onError: fail, onSuccess: onDone })
  return (
    <Modal title={t('customFields')} onClose={onClose} footer={<><Button onClick={onClose}>{t('cancel')}</Button><Button look="main" disabled={add.isPending || !f.labelAr.trim() || !f.labelEn.trim() || !/^[a-z][a-z0-9_]{0,29}$/.test(f.code)} onClick={() => add.mutate()}>{t('add')}</Button></>}>
      <div className="space-y-4">
        <Row label={t('label')}><LabelInput value={{ ar: f.labelAr, en: f.labelEn }} onChange={(l) => setF({ ...f, labelAr: l.ar, labelEn: l.en })} /></Row>
        <Row label={t('code')} hint={t('codeHint')}><Input dir="ltr" value={f.code} maxLength={30} onChange={(e) => setF({ ...f, code: e.target.value })} /></Row>
        <Row label={t('kind')}><Select value={f.dataType} onChange={(e) => setF({ ...f, dataType: e.target.value as 'TEXT' })}>{(['TEXT', 'NUMBER', 'DATE'] as const).map((x) => <option key={x} value={x}>{t(`type.${x}`)}</option>)}</Select></Row>
      </div>
    </Modal>
  )
}
