import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Archive, ArchiveRestore, Check as CheckIcon, Pencil, Plus } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { useNavigate, useParams } from 'react-router'
import { z } from 'zod'
import { errorText, tenantApi, type DesignsApi, type DesignSummary, type DocumentType } from '../api'
import { Designer } from '../designer/Designer'
import { emptyDesign, REPORT } from '../model'
import { nameOf, t, uiLang, type Key } from '../strings'
import { Badge, Button, Card, IconButton, Input, Modal, PageHead, Row, Select, toast } from '../ui'

const when = (iso: string) => new Intl.DateTimeFormat(uiLang() === 'ar' ? 'ar-u-nu-latn-ca-gregory' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso))

export function DesignsPage({ api, base }: { api: DesignsApi; base: string }) {
  const navigate = useNavigate()
  const queries = useQueryClient()
  const tenant = api.surface === 'tenant'
  const designs = useQuery({ queryKey: ['designs', api.surface], queryFn: api.list })
  const types = useQuery({ queryKey: ['types', api.surface], queryFn: () => api.documentTypes() })
  const choices = useQuery({ queryKey: ['choices'], queryFn: tenantApi.choices, enabled: tenant })
  const [creating, setCreating] = useState(false)
  const act = useMutation({
    mutationFn: ({ d, action }: { d: DesignSummary; action: 'archive' | 'restore' }) => api.act(d.id, action, d.revision),
    onError: (e) => toast(errorText(e), true), onSettled: () => queries.invalidateQueries({ queryKey: ['designs'] }),
  })
  const choose = useMutation({
    mutationFn: (d: DesignSummary) => tenantApi.choose(d.documentType, 'TENANT', d.id),
    onSuccess: () => toast(t('chosen')), onError: (e) => toast(errorText(e), true), onSettled: () => queries.invalidateQueries({ queryKey: ['choices'] }),
  })
  const typeName = (code: string) => { const x = types.data?.find((y) => y.documentType === code); return x ? nameOf(x) : code }

  return (
    <>
      <PageHead title={t(tenant ? 'myDesigns' : 'generalDesigns')} hint={t(tenant ? 'myDesignsHint' : 'generalDesignsHint')}>
        <Button look="main" disabled={!types.data} onClick={() => setCreating(true)}><Plus size={16} />{t('newDesign')}</Button>
      </PageHead>
      {designs.isError && <p className="text-bad">{errorText(designs.error)}</p>}
      {designs.data?.length === 0 && <Card className="p-12 text-center text-muted">{t('noDesigns')}</Card>}
      {!!designs.data?.length && (
        <Card className="divide-y divide-line">
          {designs.data.map((d) => {
            const used = choices.data?.some((c) => c.source === 'TENANT' && c.designId === d.id)
            return (
              <div key={d.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
                <button type="button" className="min-w-40 flex-1 text-start font-medium hover:text-brand" onClick={() => navigate(`${base}/${d.id}`)}>{nameOf(d)}<span className="mt-0.5 block text-xs font-normal text-muted">{typeName(d.documentType)} · {t('updated')} {when(d.updatedAt)}</span></button>
                {used && <Badge tone="brand"><CheckIcon size={12} className="me-1" />{t('inUse')}</Badge>}
                {d.hasDraft && d.status === 'PUBLISHED' && <Badge tone="warn">{t('unpublished')}</Badge>}
                <Badge tone={d.status === 'PUBLISHED' ? 'good' : 'gray'}>{t(`status.${d.status}` as Key)}{d.publishedVersion > 0 && ` · ${d.publishedVersion}`}</Badge>
                <div className="flex gap-1">
                  {tenant && d.documentType !== REPORT && d.status === 'PUBLISHED' && !used && <Button onClick={() => choose.mutate(d)}>{t('use')}</Button>}
                  {d.status !== 'ARCHIVED' && <IconButton label={`${t('edit')}: ${nameOf(d)}`} onClick={() => navigate(`${base}/${d.id}`)}><Pencil size={16} /></IconButton>}
                  {d.status === 'ARCHIVED'
                    ? <IconButton label={`${t('restore')}: ${nameOf(d)}`} onClick={() => act.mutate({ d, action: 'restore' })}><ArchiveRestore size={16} /></IconButton>
                    : <IconButton label={`${t('archive')}: ${nameOf(d)}`} onClick={() => act.mutate({ d, action: 'archive' })}><Archive size={16} /></IconButton>}
                </div>
              </div>
            )
          })}
        </Card>
      )}
      {creating && <NewDesign api={api} types={types.data!} onClose={() => setCreating(false)} onCreated={(id) => navigate(`${base}/${id}`)} />}
    </>
  )
}

function NewDesign({ api, types, onClose, onCreated }: { api: DesignsApi; types: DocumentType[]; onClose: () => void; onCreated: (id: number) => void }) {
  const name = z.string().trim().min(1, t('required')).max(150)
  const form = useForm({ resolver: zodResolver(z.object({ documentType: z.string(), nameAr: name, nameEn: name })), defaultValues: { documentType: REPORT, nameAr: '', nameEn: '' } })
  const submit = form.handleSubmit(async (v) => {
    try { onCreated((await api.create({ ...v, content: emptyDesign(v.documentType) })).id) } catch (e) { toast(errorText(e), true) }
  })
  return (
    <Modal title={t('newDesign')} onClose={onClose} footer={<><Button onClick={onClose}>{t('cancel')}</Button><Button look="main" disabled={form.formState.isSubmitting} onClick={() => void submit()}>{t('create')}</Button></>}>
      <form className="space-y-4" onSubmit={(e) => void submit(e)}>
        <Row label={t('kind')}><Select {...form.register('documentType')}>{types.map((x) => <option key={x.documentType} value={x.documentType}>{nameOf(x)}</option>)}</Select></Row>
        <Row label={t('nameAr')} error={form.formState.errors.nameAr?.message}><Input dir="rtl" {...form.register('nameAr')} /></Row>
        <Row label={t('nameEn')} error={form.formState.errors.nameEn?.message}><Input dir="ltr" {...form.register('nameEn')} /></Row>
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
