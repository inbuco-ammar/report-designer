import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { FileText, ReceiptText } from 'lucide-react'
import { designsApi, errorText, tenantApi } from '../api'
import { PAPERS, paperOf, REPORT, type Paper } from '../model'
import { nameOf, t } from '../strings'
import { Badge, Button, Card, Select, toast } from '../ui'

const api = designsApi('tenant')

/** The tenant's usual design for sheets and for each receipt printer, for every document type. */
export function PrintModes() {
  const types = useQuery({ queryKey: ['types', 'tenant'], queryFn: () => api.documentTypes() })
  const documents = types.data?.filter((x) => x.documentType !== REPORT) ?? []
  return documents.map((d) => (
    <Card key={d.documentType} className="mb-5 p-4 sm:p-5">
      <h2 className="font-semibold">{t('printModes')} · {nameOf(d)}</h2>
      <p className="mb-2 mt-1 text-sm text-muted">{t('printModesHint')}</p>
      <div className="divide-y divide-line">{PAPERS.map((p) => <Mode key={p} type={d.documentType} paper={p} />)}</div>
    </Card>
  ))
}

function Mode({ type, paper }: { type: string; paper: Paper }) {
  const queries = useQueryClient()
  const choices = useQuery({ queryKey: ['choices'], queryFn: tenantApi.choices })
  const gallery = useQuery({ queryKey: ['gallery'], queryFn: tenantApi.gallery })
  const own = useQuery({ queryKey: ['designs', 'tenant'], queryFn: api.list })
  const after = { onError: (e: unknown) => toast(errorText(e), true), onSettled: () => queries.invalidateQueries({ queryKey: ['choices'] }) }
  const choose = useMutation({
    mutationFn: async (value: string) => {
      const [source, id] = value.split(':')
      if (value) await tenantApi.choose(type, source as 'GLOBAL' | 'TENANT', Number(id))
      else await tenantApi.forget(type, paper)
    }, ...after,
  })
  const main = useMutation({ mutationFn: () => tenantApi.setMain(type, paper), ...after })

  const name = t(`paper.${paper}`)
  const c = choices.data?.find((x) => x.documentType === type && x.paper === paper)
  const general = gallery.data?.filter((g) => g.documentType === type && paperOf(g.content.page) === paper) ?? []
  const mine = own.data?.filter((d) => d.documentType === type && d.status === 'PUBLISHED' && d.paper === paper) ?? []
  const current = c && !c.isDefault ? `${c.source}:${c.designId}` : ''
  // The current one may be archived, or have moved to other paper since.
  const listed = current === '' || (c!.source === 'TENANT' ? mine : general).some((d) => d.id === c!.designId)
  const Icon = paper === 'SHEET' ? FileText : ReceiptText
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
      <span className="flex w-36 items-center gap-2 text-sm font-medium"><Icon size={17} className="shrink-0 text-muted" />{name}</span>
      <Select className="min-w-40 flex-1 max-sm:basis-full sm:w-0! sm:max-w-80" aria-label={name} disabled={choose.isPending || !choices.data} value={choose.isPending ? choose.variables : current} onChange={(e) => choose.mutate(e.target.value)}>
        <option value="">{general.length ? t('platformDefault', { name: nameOf(general[0]) }) : t('noPaperDesign')}</option>
        {!listed && <option value={current}>{nameOf(c!)}</option>}
        {mine.length > 0 && <optgroup label={t('myDesigns')}>{mine.map((d) => <option key={d.id} value={`TENANT:${d.id}`}>{nameOf(d)}</option>)}</optgroup>}
        {general.length > 0 && <optgroup label={t('generalDesigns')}>{general.map((g) => <option key={g.id} value={`GLOBAL:${g.id}`}>{nameOf(g)}</option>)}</optgroup>}
      </Select>
      {c && (c.isMain ? <Badge tone="brand">{t('mainPaper')}</Badge> : <Button disabled={main.isPending} onClick={() => main.mutate()}>{t('makeMain')}</Button>)}
      {c?.newerVersion && <span className="flex items-center gap-2 text-sm text-warn">{t('newer', { n: c.newerVersion })}<Button onClick={() => choose.mutate(current)}>{t('accept')}</Button></span>}
    </div>
  )
}
