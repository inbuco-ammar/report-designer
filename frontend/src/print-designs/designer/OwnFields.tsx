import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Database, FileText, PencilLine, Type } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { errorText, tenantApi, type CustomField } from '../api'
import type { Field, FieldType } from '../model'
import { alreadyThere, ownCode } from '../ownFields'
import { fieldLabel, t, type Key } from '../strings'
import { Button, Check, Input, Modal, Row, Select, toast } from '../ui'

const KINDS = ['TEXT', 'NUMBER', 'DATE'] as const
const OWN = 'bg-warn/15 text-warn', SYSTEM = 'bg-brand/15 text-brand', FIXED = 'bg-soft text-ink'

export const useOwnFields = (enabled: boolean) => useQuery({ queryKey: ['custom-fields'], queryFn: tenantApi.customFields, enabled })

/** Reads the lists again, so that the designer knows the change before it draws it. */
function useRefresh() {
  const queries = useQueryClient()
  return () => Promise.all([queries.invalidateQueries({ queryKey: ['custom-fields'] }), queries.invalidateQueries({ queryKey: ['types'] })])
}

export function useRemoveOwnField() {
  const refresh = useRefresh()
  return useMutation({ mutationFn: tenantApi.deleteCustomField, onError: (e) => toast(errorText(e), true), onSettled: refresh })
}

export function NewOwnField({ documentType, fields, taken, onClose, onAdd }: { documentType: string; fields: Field[]; taken: string[]; onClose: () => void; onAdd: (f: Field) => void }) {
  const refresh = useRefresh()
  const [ar, setAr] = useState('')
  const [en, setEn] = useState('')
  const [kind, setKind] = useState<CustomField['dataType']>('TEXT')
  const [place, setPlace] = useState(true)
  const name = { labelAr: ar.trim() || en.trim(), labelEn: en.trim() || ar.trim() }
  const same = alreadyThere([ar, en], fields)
  const add = useMutation({
    mutationFn: async () => { const made = await tenantApi.addCustomField({ documentType, code: ownCode(en, taken), ...name, dataType: kind }); await refresh(); return made },
    onError: (e) => toast(errorText(e), true),
    onSuccess: (f) => {
      onClose()
      if (place) onAdd({ path: `custom.${f.code}`, type: f.dataType.toLowerCase() as FieldType, labelAr: f.labelAr, labelEn: f.labelEn })
      toast(t('ownAdded', { name: fieldLabel(f) }))
    },
  })
  const ready = !!name.labelAr && !add.isPending
  return (
    <Modal title={t('ownNew')} onClose={onClose} footer={<><Button onClick={onClose}>{t('cancel')}</Button><Button look="main" disabled={!ready} onClick={() => add.mutate()}>{t('add')}</Button></>}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (ready) add.mutate() }}>
        <ol className="flex items-stretch gap-1.5 text-center text-xs">
          <Stage icon={<PencilLine size={16} />} text={t('ownStage1')} /><Arrow />
          <Stage icon={<FileText size={16} />} text={t('ownStage2')} /><Arrow />
          <li className="flex-1 rounded-lg border border-line p-2"><span className="mb-1 block text-muted">{t('ownStage3')}</span><bdi className={`inline-block max-w-full truncate rounded px-1.5 py-0.5 ${OWN}`}>{fieldLabel(name) || t('guidePo')}: {kind === 'DATE' ? '15/01/2026' : kind === 'NUMBER' ? '250' : 'PO-778'}</bdi></li>
        </ol>
        <Row label={t('ownName')}><Input dir="rtl" maxLength={100} placeholder={t('ownNameSample')} value={ar} onChange={(e) => setAr(e.target.value)} /></Row>
        {same.length > 0 && (
          <div className="rounded-lg border border-brand bg-brand/10 p-3 text-sm" role="status">
            <p className="mb-2">{t('ownSame')}</p>
            <div className="flex flex-wrap gap-2">{same.map((f) => <Button key={f.path} onClick={() => { onClose(); onAdd(f) }}><Database size={14} />{fieldLabel(f)}</Button>)}</div>
          </div>
        )}
        <Row label={t('ownNameEn')}><Input dir="ltr" maxLength={100} value={en} onChange={(e) => setEn(e.target.value)} /></Row>
        <Row label={t('ownKind')}><Select value={kind} onChange={(e) => setKind(e.target.value as CustomField['dataType'])}>{KINDS.map((x) => <option key={x} value={x}>{t(`type.${x}`)}</option>)}</Select></Row>
        <Check label={t('ownPlace')} checked={place} onChange={setPlace} />
        <button type="submit" hidden />
      </form>
    </Modal>
  )
}

const Stage = ({ icon, text }: { icon: ReactNode; text: string }) => <li className="flex-1 rounded-lg border border-line p-2"><span className="mb-1 flex justify-center text-warn">{icon}</span>{text}</li>
const Arrow = () => <li aria-hidden className="flex items-center text-muted"><ArrowLeft size={14} className="ltr:rotate-180" /></li>

/** Shows on a small invoice where each kind of value comes from. */
export function FieldGuide({ onClose, onNew }: { onClose: () => void; onNew: () => void }) {
  const line = (label: Key, value: string, own = false) => (
    <div className="flex items-center gap-2 text-xs">
      <span className="w-24 shrink-0 text-gray-500">{t(label)}</span>
      <span className={`flex items-center gap-1.5 rounded px-1.5 py-0.5 font-medium ${own ? 'bg-amber-100 text-amber-800' : 'bg-indigo-50 text-indigo-700'}`}>{own ? <PencilLine size={11} /> : <Database size={11} />}<bdi>{value}</bdi></span>
    </div>
  )
  return (
    <Modal wide title={t('guideTitle')} onClose={onClose} footer={<><Button onClick={onNew}><PencilLine size={14} />{t('ownNew')}</Button><Button look="main" onClick={onClose}>{t('guideDone')}</Button></>}>
      <div className="grid items-start gap-5 lg:grid-cols-[1fr_17rem]">
        <div className="grid gap-3 sm:grid-cols-3">
          <Kind tone={SYSTEM} icon={<Database size={18} />} title="systemFields" rows={['guideSystemWho', 'guideSystemWhen', 'guideSystemEx']} />
          <Kind tone={OWN} icon={<PencilLine size={18} />} title="ownFields" rows={['guideOwnWho', 'guideOwnWhen', 'guideOwnEx']} />
          <Kind tone={FIXED} icon={<Type size={18} />} title="guideText" rows={['guideTextWho', 'guideTextWhen', 'guideTextEx']} />
        </div>
        <div className="space-y-2 rounded-lg bg-white p-4 shadow" aria-hidden>
          <div className="mb-3 border-b-2 border-indigo-500 pb-1.5 text-sm font-bold text-gray-800">{t('guideInvoice')}</div>
          {line('number', 'INV-0001')}{line('party', t('guideCustomer'))}{line('guidePo', 'PO-778', true)}{line('guideRep', t('guideRepName'), true)}{line('total', '4,600.00')}
          <p className="mt-3 flex w-fit items-center gap-1.5 rounded bg-gray-100 px-1.5 py-0.5 text-xs text-gray-700"><Type size={11} />{t('guideThanks')}</p>
        </div>
      </div>
      <div className="mt-5 rounded-xl border border-line p-4">
        <p className="mb-3 font-medium">{t('guideAsk')}</p>
        <div className="grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <Answer tone={SYSTEM} head="guideYes" text="guideYesText" /><Answer tone={SYSTEM} head="guideMissing" text="guideMissingText" /><Answer tone={OWN} head="guideNo" text="guideNoText" /><Answer tone={FIXED} head="guideSame" text="guideSameText" />
        </div>
      </div>
    </Modal>
  )
}

const Kind = ({ tone, icon, title, rows }: { tone: string; icon: ReactNode; title: Key; rows: Key[] }) => (
  <section className="rounded-xl border border-line p-4">
    <h3 className="mb-3 flex items-center gap-2 font-semibold"><span className={`grid size-8 shrink-0 place-items-center rounded-lg ${tone}`}>{icon}</span>{t(title)}</h3>
    <dl className="space-y-2.5 text-sm">{rows.map((r, i) => <div key={r}><dt className="text-xs text-muted">{t((['guideWho', 'guideWhen', 'guideExamples'] as const)[i])}</dt><dd>{t(r)}</dd></div>)}</dl>
  </section>
)
const Answer = ({ tone, head, text }: { tone: string; head: Key; text: Key }) => <div className="rounded-lg border border-line p-3"><span className={`mb-1.5 inline-block rounded px-2 py-0.5 text-xs font-semibold ${tone}`}>{t(head)}</span><p>{t(text)}</p></div>
