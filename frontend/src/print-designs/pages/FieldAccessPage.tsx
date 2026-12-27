import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { designsApi, errorText, platformApi, type HiddenField } from '../api'
import { REPORT } from '../model'
import { fieldLabel, nameOf, t } from '../strings'
import { Badge, Card, Check, Input, PageHead, toast } from '../ui'

const api = designsApi('platform')
const KEY = ['hidden-fields']
type Line = { path: string; labelAr: string; labelEn: string; parent?: string }

/** The platform admin chooses which fields tenants can put in their designs. Each click is saved at once. */
export function FieldAccessPage() {
  const queries = useQueryClient()
  const types = useQuery({ queryKey: ['types', 'platform'], queryFn: () => api.documentTypes() })
  const sources = useQuery({ queryKey: ['sources', 'platform'], queryFn: () => api.sources() })
  const hidden = useQuery({ queryKey: KEY, queryFn: platformApi.hiddenFields })
  const [search, setSearch] = useState('')
  const set = useMutation({
    mutationFn: ({ field, hide }: { field: HiddenField; hide: boolean }) => platformApi.setHidden(field, hide),
    onMutate: async ({ field, hide }) => {
      await queries.cancelQueries({ queryKey: KEY })
      queries.setQueryData<HiddenField[]>(KEY, (old = []) => [...old.filter((h) => h.scope !== field.scope || h.path !== field.path), ...(hide ? [field] : [])])
    },
    onError: (e) => toast(errorText(e), true),
    onSettled: () => queries.invalidateQueries({ queryKey: KEY }),
  })

  const error = types.error ?? sources.error ?? hidden.error
  if (error) return <p className="text-bad">{errorText(error)}</p>
  if (!types.data || !sources.data || !hidden.data) return <p className="text-muted">{t('loading')}</p>

  const groups: { scope: string; title: string; lines: Line[] }[] = [
    ...types.data.map((x) => ({
      scope: x.documentType, title: x.documentType === REPORT ? t('reportCompany') : nameOf(x),
      lines: x.fields.flatMap((f): Line[] => [f, ...(f.children ?? []).map((c) => ({ ...c, path: `${f.path}/${c.path}`, parent: f.path }))]),
    })),
    ...sources.data.map((s) => ({ scope: `SOURCE:${s.code}`, title: `${t('reportSource')}: ${nameOf(s)}`, lines: s.fields.map((f): Line => ({ path: f.code, labelAr: f.labelAr, labelEn: f.labelEn })) })),
  ]
  const wanted = search.trim().toLowerCase()

  return (
    <>
      <PageHead title={t('fieldAccess')} hint={t('fieldAccessHint')}><Input type="search" className="w-56" aria-label={t('searchFields')} placeholder={t('searchFields')} value={search} onChange={(e) => setSearch(e.target.value)} /></PageHead>
      {groups.map((g) => {
        const off = new Set(hidden.data.filter((h) => h.scope === g.scope).map((h) => h.path))
        const lines = g.lines.filter((l) => !wanted || `${l.labelAr} ${l.labelEn}`.toLowerCase().includes(wanted))
        if (!lines.length) return null
        return (
          <Card key={g.scope} className="mb-5 p-5">
            <div className="mb-4 flex items-center gap-2"><h2 className="font-semibold">{g.title}</h2>{off.size > 0 && <Badge tone="warn">{t('hiddenCount', { n: off.size })}</Badge>}</div>
            <div className="grid gap-x-6 gap-y-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {lines.map((l) => {
                const under = l.parent !== undefined && off.has(l.parent)
                const parent = l.parent && g.lines.find((x) => x.path === l.parent)
                return <Check key={l.path} label={parent ? `${fieldLabel(parent)} ← ${fieldLabel(l)}` : fieldLabel(l)} disabled={under} checked={!under && !off.has(l.path)} onChange={(shown) => set.mutate({ field: { scope: g.scope, path: l.path }, hide: !shown })} />
              })}
            </div>
          </Card>
        )
      })}
    </>
  )
}
