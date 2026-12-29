import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { errorText, tenantApi, type Choice, type DesignsApi, type DesignSummary } from '../api'
import type { Data } from '../data'
import { REPORT, type Design } from '../model'
import { FitPage } from '../pages/FitPage'
import { nameOf, t, when } from '../strings'
import { Badge, Button, Modal, toast } from '../ui'

/** Asked right after publishing, because a published design is not used for anything by itself. */
export function UseDialog({ design, now, onClose }: { design: DesignSummary; now?: Choice; onClose: () => void }) {
  const queries = useQueryClient()
  const paper = t(`paper.${design.paper!}`)
  const use = useMutation({
    mutationFn: () => tenantApi.choose(design.documentType, 'TENANT', design.id),
    onSuccess: () => { toast(t('chosenFor', { paper })); onClose() }, onError: (e) => toast(errorText(e), true),
    onSettled: () => queries.invalidateQueries({ queryKey: ['choices'] }),
  })
  return (
    <Modal title={t('published', { n: design.publishedVersion })} onClose={onClose} footer={<><Button onClick={onClose}>{t('notNow')}</Button><Button look="main" disabled={use.isPending} onClick={() => use.mutate()}>{t('useYes')}</Button></>}>
      <p className="mb-2 font-medium">{t('useAsk')}</p>
      <p className="text-sm">{now ? t('useInstead', { name: nameOf(now), paper }) : t('useFirst', { paper })}</p>
      <p className="mt-2 text-sm text-muted">{t('useNote')}</p>
    </Modal>
  )
}

const same = (a: unknown, b: unknown): boolean => {
  if (a === b) return true
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b || Array.isArray(a) !== Array.isArray(b)) return false
  const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])]
  return keys.every((k) => same((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]))
}

export function VersionsDialog({ api, design, data, open, onClose, onBack }: { api: DesignsApi; design: DesignSummary; data: Data; open: Design; onClose: () => void; onBack: (n: number, content: Design) => void }) {
  const list = useQuery({ queryKey: ['versions', api.surface, design.id], queryFn: () => api.versions(design.id), staleTime: 0 })
  const [chosen, setChosen] = useState(design.publishedVersion)
  const content = useQuery({ queryKey: ['version', api.surface, design.id, chosen], queryFn: () => api.version(design.id, chosen), staleTime: Infinity })
  const report = design.documentType === REPORT
  // Each version of a report may ask for other data.
  const own = useQuery({ queryKey: ['version-data', api.surface, design.id, chosen], queryFn: () => api.reportData(content.data!, undefined, design.id), enabled: report && !!content.data, retry: false })
  const shown = report ? own.data : data
  const opened = !!content.data && same(content.data, open)
  const error = list.error ?? content.error ?? (report ? own.error : null)
  return (
    <Modal wide title={t('versions')} onClose={onClose} footer={<><Button onClick={onClose}>{t('close')}</Button><Button look="main" disabled={!content.data || opened} onClick={() => onBack(chosen, content.data!)}>{t(chosen === design.publishedVersion ? 'versionDrop' : 'versionBack')}</Button></>}>
      <p className="mb-4 text-sm text-muted">{t('versionsHint')}</p>
      <div className="grid gap-4 md:grid-cols-[15rem_1fr]">
        <ul className="max-h-40 space-y-1.5 overflow-y-auto md:max-h-[60dvh]">
          {list.data?.map((v) => (
            <li key={v.version}><button type="button" aria-pressed={chosen === v.version} onClick={() => setChosen(v.version)} className={`w-full rounded-lg border px-3 py-2 text-start text-sm ${chosen === v.version ? 'border-brand bg-brand/10' : 'border-line hover:border-brand'}`}>
              <span className="flex items-center justify-between gap-2 font-medium">{t('version', { n: v.version })}{v.version === design.publishedVersion && <Badge tone="good">{t('versionNow')}</Badge>}</span>
              <span className="text-xs text-muted">{when(v.publishedAt)}</span>
            </button></li>
          ))}
        </ul>
        <div className="min-w-0">
          {opened && <p className="mb-2 text-sm text-muted">{t('versionSame')}</p>}
          {error ? <p className="text-sm text-bad">{errorText(error)}</p>
            : <div tabIndex={0} role="region" aria-label={t('version', { n: chosen })} className="max-h-[60dvh] overflow-y-auto rounded-xl bg-canvas p-3 sm:p-5">{content.data && shown ? <div inert><FitPage design={content.data} data={shown} /></div> : <p className="p-10 text-center text-sm text-muted">{t('loading')}</p>}</div>}
        </div>
      </div>
    </Modal>
  )
}
