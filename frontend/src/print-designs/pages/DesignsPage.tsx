import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Archive, ArchiveRestore, Check as CheckIcon, Copy, Pencil, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { useNavigate, useParams } from 'react-router'
import { z } from 'zod'
import { errorText, tenantApi, type DesignsApi, type DesignSummary, type DocumentType } from '../api'
import { Designer } from '../designer/Designer'
import { changePaper, emptyDesign, REPORT } from '../model'
import { nameOf, t, when, type Key } from '../strings'
import { Badge, Button, Card, ChoiceCard, IconButton, Input, Modal, PageHead, Row, Select, toast } from '../ui'
import { DesignThumb } from './DesignThumb'
import { ReportWizard } from './ReportWizard'

export function DesignsPage({ api, base }: { api: DesignsApi; base: string }) {
  const navigate = useNavigate()
  const queries = useQueryClient()
  const tenant = api.surface === 'tenant'
  const designs = useQuery({ queryKey: ['designs', api.surface], queryFn: api.list })
  const types = useQuery({ queryKey: ['types', api.surface], queryFn: () => api.documentTypes() })
  const choices = useQuery({ queryKey: ['choices'], queryFn: tenantApi.choices, enabled: tenant })
  const [creating, setCreating] = useState<'design' | 'report' | null>(null)
  const act = useMutation({
    mutationFn: ({ d, action }: { d: DesignSummary; action: 'archive' | 'restore' }) => api.act(d.id, action, d.revision),
    onError: (e) => toast(errorText(e), true), onSettled: () => queries.invalidateQueries({ queryKey: ['designs'] }),
  })
  const choose = useMutation({
    mutationFn: (d: DesignSummary) => tenantApi.choose(d.documentType, 'TENANT', d.id),
    onSuccess: (c) => toast(t('chosenFor', { paper: t(`paper.${c.paper}`) })), onError: (e) => toast(errorText(e), true), onSettled: () => queries.invalidateQueries({ queryKey: ['choices'] }),
  })
  const refresh = () => queries.invalidateQueries({ queryKey: ['designs'] })
  const duplicate = useMutation({ mutationFn: (id: number) => api.duplicate(id), onError: (e) => toast(errorText(e), true), onSuccess: (d) => { void refresh(); navigate(`${base}/${d.id}`) } })
  const [deleting, setDeleting] = useState<DesignSummary | null>(null)
  const remove = useMutation({
    mutationFn: (d: DesignSummary) => api.remove(d.id, d.revision),
    onSuccess: () => toast(t('deleted')), onError: (e) => toast(errorText(e), true), onSettled: () => { setDeleting(null); void refresh() },
  })
  const typeName = (code: string) => { const x = types.data?.find((y) => y.documentType === code); return x ? nameOf(x) : code }

  return (
    <>
      <PageHead title={t(tenant ? 'myDesigns' : 'generalDesigns')} hint={t(tenant ? 'myDesignsHint' : 'generalDesignsHint')}>
        <Button look="main" disabled={!types.data} onClick={() => setCreating('design')}><Plus size={16} />{t('newDesign')}</Button>
      </PageHead>
      {designs.isError && <p className="text-bad">{errorText(designs.error)}</p>}
      {designs.data?.length === 0 && <Card className="p-12 text-center text-muted">{t('noDesigns')}</Card>}
      {!!designs.data?.length && (
        <Card className="divide-y divide-line">
          {designs.data.map((d) => {
            const used = choices.data?.some((c) => c.source === 'TENANT' && c.designId === d.id && c.paper === d.paper)
            return (
              <div key={d.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
                {/* The name beside it does the same for the keyboard. */}
                <div className="cursor-pointer" onClick={() => navigate(`${base}/${d.id}`)}><DesignThumb api={api} design={d} sample={types.data?.find((x) => x.documentType === d.documentType)?.sample} /></div>
                <button type="button" className="min-w-40 flex-1 text-start font-medium hover:text-brand" onClick={() => navigate(`${base}/${d.id}`)}>{nameOf(d)}<span className="mt-0.5 block text-xs font-normal text-muted">{typeName(d.documentType)} · {t('updated')} {when(d.updatedAt)}</span></button>
                {used && <Badge tone="brand"><CheckIcon size={12} className="me-1" />{t('inUse')}</Badge>}
                {d.paper && d.documentType !== REPORT && <Badge>{t(`paper.${d.paper}`)}</Badge>}
                {d.hasDraft && d.status === 'PUBLISHED' && <Badge tone="warn">{t('unpublished')}</Badge>}
                <Badge tone={d.status === 'PUBLISHED' ? 'good' : 'gray'}>{t(`status.${d.status}` as Key)}{d.publishedVersion > 0 && ` · ${d.publishedVersion}`}</Badge>
                <div className="flex gap-1">
                  {tenant && d.documentType !== REPORT && d.status === 'PUBLISHED' && !used && <Button onClick={() => choose.mutate(d)}>{t('use')}</Button>}
                  {d.status !== 'ARCHIVED' && <IconButton label={`${t('edit')}: ${nameOf(d)}`} onClick={() => navigate(`${base}/${d.id}`)}><Pencil size={16} /></IconButton>}
                  <IconButton label={`${t('duplicate')}: ${nameOf(d)}`} disabled={duplicate.isPending} onClick={() => duplicate.mutate(d.id)}><Copy size={16} /></IconButton>
                  {d.status === 'ARCHIVED'
                    ? <IconButton label={`${t('restore')}: ${nameOf(d)}`} onClick={() => act.mutate({ d, action: 'restore' })}><ArchiveRestore size={16} /></IconButton>
                    : <IconButton label={`${t('archive')}: ${nameOf(d)}`} onClick={() => act.mutate({ d, action: 'archive' })}><Archive size={16} /></IconButton>}
                  {d.publishedVersion === 0 && <IconButton label={`${t('deleteDraft')}: ${nameOf(d)}`} onClick={() => setDeleting(d)}><Trash2 size={16} /></IconButton>}
                </div>
              </div>
            )
          })}
        </Card>
      )}
      {deleting && (
        <Modal title={t('deleteDraft')} onClose={() => setDeleting(null)} footer={<><Button onClick={() => setDeleting(null)}>{t('cancel')}</Button><Button look="danger" disabled={remove.isPending} onClick={() => remove.mutate(deleting)}><Trash2 size={14} />{t('deleteDraft')}</Button></>}>
          <p className="mb-2 font-medium">{t('deleteAsk', { name: nameOf(deleting) })}</p><p className="text-sm text-muted">{t('deleteNote')}</p>
        </Modal>
      )}
      {creating === 'design' && <NewDesign api={api} types={types.data!} onClose={() => setCreating(null)} onWizard={() => setCreating('report')} onCreated={(id) => navigate(`${base}/${id}`)} />}
      {creating === 'report' && <ReportWizard api={api} onClose={() => setCreating(null)} onCreated={(id) => navigate(`${base}/${id}`)} onPublished={tenant ? (id) => navigate(`/reports/TENANT/${id}`) : undefined} />}
    </>
  )
}

function NewDesign({ api, types, onClose, onWizard, onCreated }: { api: DesignsApi; types: DocumentType[]; onClose: () => void; onWizard: () => void; onCreated: (id: number) => void }) {
  const name = z.string().trim().min(1, t('required')).max(150)
  const form = useForm({ resolver: zodResolver(z.object({ documentType: z.string(), size: z.enum(['A4', 'ROLL80', 'ROLL58']), nameAr: name, nameEn: name })), defaultValues: { documentType: REPORT, size: 'A4' as 'A4' | 'ROLL80' | 'ROLL58', nameAr: '', nameEn: '' } })
  const [blank, setBlank] = useState(false)
  const report = form.watch('documentType') === REPORT
  const wizard = report && !blank
  const create = form.handleSubmit(async ({ size, ...v }) => {
    const content = emptyDesign(v.documentType)
    if (v.documentType !== REPORT && size !== content.page.size) changePaper(content.page, { size })
    try { onCreated((await api.create({ ...v, content })).id) } catch (e) { toast(errorText(e), true) }
  })
  const submit = async () => (wizard ? onWizard() : create())
  return (
    <Modal title={t('newDesign')} onClose={onClose} footer={<><Button onClick={onClose}>{t('cancel')}</Button><Button look="main" disabled={form.formState.isSubmitting} onClick={() => void submit()}>{t(wizard ? 'begin' : 'create')}</Button></>}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void submit() }}>
        <Row label={t('kind')}><Select {...form.register('documentType')}>{types.map((x) => <option key={x.documentType} value={x.documentType}>{nameOf(x)}</option>)}</Select></Row>
        {report && (
          <fieldset><legend className="mb-1 text-xs text-muted">{t('start')}</legend><div className="grid gap-2 sm:grid-cols-2">
            <ChoiceCard name="start" title={t('startWizard')} hint={t('startWizardHint')} checked={!blank} onChoose={() => setBlank(false)} />
            <ChoiceCard name="start" title={t('startBlank')} hint={t('startBlankHint')} checked={blank} onChoose={() => setBlank(true)} />
          </div></fieldset>
        )}
        {!report && <Row label={t('paper')}><Select {...form.register('size')}><option value="A4">{t('paper.SHEET')} (A4)</option><option value="ROLL80">{t('paper.ROLL80')}</option><option value="ROLL58">{t('paper.ROLL58')}</option></Select></Row>}
        {!wizard && <><Row label={t('nameAr')} error={form.formState.errors.nameAr?.message}><Input dir="rtl" {...form.register('nameAr')} /></Row>
        <Row label={t('nameEn')} error={form.formState.errors.nameEn?.message}><Input dir="ltr" {...form.register('nameEn')} /></Row></>}
        <button type="submit" hidden />
      </form>
    </Modal>
  )
}

export function DesignerPage({ api, base }: { api: DesignsApi; base: string }) {
  const id = Number(useParams().id)
  const navigate = useNavigate()
  const design = useQuery({ queryKey: ['design', api.surface, id], queryFn: () => api.get(id), gcTime: 0, staleTime: Infinity, refetchOnWindowFocus: false, retry: false })
  const types = useQuery({ queryKey: ['types', api.surface, id], queryFn: () => api.documentTypes(id) })
  const sources = useQuery({ queryKey: ['sources', api.surface, id], queryFn: () => api.sources(id) })
  const error = design.error ?? types.error ?? sources.error
  if (error) return <div className="p-10 text-center"><p className="mb-4 text-bad">{errorText(error)}</p><Button onClick={() => navigate(base)}>{t('back')}</Button></div>
  const type = types.data?.find((x) => x.documentType === design.data?.design.documentType)
  if (!design.data || !type || !sources.data) return <p className="p-10 text-center text-muted">{t('loading')}</p>
  return <Designer key={id} api={api} initial={design.data} type={type} sources={sources.data} onBack={() => navigate(base)} />
}
