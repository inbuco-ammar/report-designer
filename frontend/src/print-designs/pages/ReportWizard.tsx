import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo, useRef, useState, type ReactNode } from 'react'
import { errorText, type DesignsApi } from '../api'
import { rowsOf, type Data } from '../data'
import { isNumeric, REPORT, type ChartKind, type DateStep, type Design, type Field, type ReportSource } from '../model'
import { fieldLabel, nameOf, t, uiLang, type Key } from '../strings'
import { Button, Check, ChoiceCard, LabelInput, Modal, NumberInput, Row, Select, toast } from '../ui'
import { buildReport, chartPossible, firstAnswers, MAX_COLUMNS, missing, pivotPossible, topPossible, type Answers, type Measure, type Period } from '../wizard'
import { FitPage } from './FitPage'

const STEPS = ['data', 'content', 'filter', 'look'] as const
const CHARTS: ChartKind[] = ['bar', 'hbar', 'line', 'area', 'pie', 'donut']
const PERIODS: Period[] = ['year', 'month', 'all']
const DATE_STEPS: DateStep[] = ['MONTH', 'YEAR', 'NONE']
const AGGS: Measure['agg'][] = ['SUM', 'AVG', 'MIN', 'MAX']
const MAX_QUESTIONS = 4

type Props = { api: DesignsApi; onClose: () => void; onCreated: (id: number) => void; onPublished?: (id: number) => void }

/** Asks a few questions and makes an ordinary report from the answers. */
export function ReportWizard(props: Props) {
  const { api, onClose } = props
  const types = useQuery({ queryKey: ['types', api.surface], queryFn: () => api.documentTypes() })
  const sources = useQuery({ queryKey: ['sources', api.surface], queryFn: () => api.sources() })
  const error = types.error ?? sources.error
  if (sources.data?.length && types.data) return <Steps {...props} sources={sources.data} fields={types.data.find((x) => x.documentType === REPORT)?.fields ?? []} />
  return <Modal title={t('newReport')} onClose={onClose}><p className={error ? 'text-bad' : 'text-muted'}>{error ? errorText(error) : sources.data && types.data ? t('wizNoSources') : t('loading')}</p></Modal>
}

function Steps({ api, sources, fields, onClose, onCreated, onPublished }: Props & { sources: ReportSource[]; fields: Field[] }) {
  const lang = uiLang()
  const queries = useQueryClient()
  const [step, setStep] = useState(0)
  const [a, setA] = useState<Answers>(() => firstAnswers(sources[0], lang))
  const source = sources.find((s) => s.code === a.source)!
  const set = (part: Partial<Answers>) => setA({ ...a, ...part })
  const here = STEPS[step]
  const lacks = missing(a, here)
  const top = useRef<HTMLOListElement>(null)
  const go = (to: number) => { setStep(to); top.current?.scrollIntoView({ block: 'end' }) }

  const ready = !missing(a, 'content')
  const design = useMemo(() => (ready ? buildReport(a, source, fields, lang) : null), [a, ready, source, fields, lang])
  const save = useMutation({
    mutationFn: async (publish: boolean) => {
      const content = design!
      const { ar, en } = content.datasets![0].name
      const made = await api.create({ documentType: REPORT, nameAr: ar, nameEn: en, content })
      if (!publish) return { id: made.id, live: false }
      // The report exists from here on. If publishing fails, it opens in the designer rather than being made twice.
      try { await api.act(made.id, 'publish', made.revision); return { id: made.id, live: true } } catch (e) { toast(errorText(e), true); return { id: made.id, live: false } }
    },
    onError: (e) => toast(errorText(e), true),
    onSuccess: ({ id, live }) => {
      void queries.invalidateQueries({ queryKey: ['designs'] })
      void queries.invalidateQueries({ queryKey: ['reports'] })
      if (live) onPublished!(id)
      else onCreated(id)
    },
  })

  const last = step === STEPS.length - 1
  return (
    <Modal wide title={t('newReport')} onClose={onClose} footer={(
      <div className="flex w-full flex-wrap items-center justify-end gap-2">
        {lacks && <p className="me-auto text-sm text-warn" role="status">{t(`wizMissing.${lacks}`)}</p>}
        <Button onClick={() => (step ? go(step - 1) : onClose())}>{t(step ? 'back' : 'cancel')}</Button>
        {!last && <Button look="main" disabled={!!lacks} onClick={() => go(step + 1)}>{t('next')}</Button>}
        {last && <Button look={onPublished ? 'plain' : 'main'} disabled={!!lacks || !design || save.isPending} onClick={() => save.mutate(false)}>{t('wizOpen')}</Button>}
        {last && onPublished && <Button look="main" disabled={!!lacks || !design || save.isPending} onClick={() => save.mutate(true)}>{t('wizPublish')}</Button>}
      </div>
    )}>
      <ol ref={top} className="mb-5 grid grid-cols-4 gap-2 text-xs">
        {STEPS.map((s, i) => (
          <li key={s} aria-current={i === step ? 'step' : undefined} className={`border-t-2 pt-1.5 ${i <= step ? 'border-brand' : 'border-line text-muted'} ${i === step ? 'font-semibold' : ''}`}>{i + 1}. {t(`wiz.${s}`)}</li>
        ))}
      </ol>
      <div className={step ? 'grid gap-6 lg:grid-cols-2' : ''}>
        <div className="min-w-0 space-y-5">
          {here === 'data' && (
            <Group title={t('wizSource')}>
              <div className="grid gap-2 sm:grid-cols-2">
                {sources.map((s) => <ChoiceCard key={s.code} name="source" title={nameOf(s)} hint={s.fields.map(fieldLabel).join('، ')} checked={s.code === a.source} onChoose={() => setA(firstAnswers(s, lang, a.name))} />)}
              </div>
            </Group>
          )}
          {here === 'content' && <Content a={a} source={source} set={set} />}
          {here === 'filter' && <Questions a={a} source={source} set={set} />}
          {here === 'look' && <Look a={a} set={set} />}
        </div>
        {step > 0 && <Preview api={api} design={design} />}
      </div>
    </Modal>
  )
}

const Group = ({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) => (
  <fieldset className="min-w-0"><legend className="mb-1.5 text-sm font-medium">{title}</legend>{children}{hint && <p className="mt-1.5 text-xs text-muted">{hint}</p>}</fieldset>
)

type StepProps = { a: Answers; source: ReportSource; set: (part: Partial<Answers>) => void }

function Content({ a, source, set }: StepProps) {
  const numbers = source.fields.filter((f) => isNumeric(f.type)), others = source.fields.filter((f) => !isNumeric(f.type))
  const name = (code: string) => fieldLabel(source.fields.find((f) => f.code === code)!)
  const toggle = (list: string[], code: string, on: boolean) => (on ? [...list, code] : list.filter((x) => x !== code))

  const setBy = (i: number, code: string) => {
    const date = source.fields.find((f) => f.code === code)?.type === 'date'
    const by = code ? [...a.by.slice(0, i), { field: code, step: date ? 'MONTH' as const : 'NONE' as const }, ...a.by.slice(i + 1)] : a.by.slice(0, i)
    // Time runs from side to side, and names are easier to read under each other.
    set({ by, ...(i === 0 && (a.chart === 'bar' || a.chart === 'hbar') ? { chart: date ? 'bar' : 'hbar' } : {}) })
  }
  const byRow = (i: number, label: string) => {
    const now = a.by[i], date = source.fields.find((f) => f.code === now?.field)?.type === 'date'
    return (
      <Row label={label}><span className="flex gap-1.5">
        <Select aria-label={label} value={now?.field ?? ''} onChange={(e) => setBy(i, e.target.value)}>
          {i > 0 && <option value="">{t('none')}</option>}
          {others.filter((f) => !a.by.some((b, k) => k !== i && b.field === f.code)).map((f) => <option key={f.code} value={f.code}>{fieldLabel(f)}</option>)}
        </Select>
        {date && <Select className="w-auto!" aria-label={t('dateStep')} value={now.step} onChange={(e) => set({ by: a.by.map((b, k) => (k === i ? { ...b, step: e.target.value as DateStep } : b)) })}>{DATE_STEPS.map((s) => <option key={s} value={s}>{t(`step.${s}` as Key)}</option>)}</Select>}
      </span></Row>
    )
  }

  return (
    <>
      <Group title={t('wizKind')}>
        <div className="grid gap-2 sm:grid-cols-2">
          <ChoiceCard name="kind" title={t('wizSummary')} hint={t('wizSummaryHint')} checked={a.kind === 'summary'} onChoose={() => set({ kind: 'summary' })} />
          <ChoiceCard name="kind" title={t('wizList')} hint={t('wizListHint')} checked={a.kind === 'list'} onChoose={() => set({ kind: 'list' })} />
        </div>
      </Group>
      {a.kind === 'summary' ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2">{byRow(0, t('wizBy'))}{byRow(1, t('wizThenBy'))}</div>
          <Group title={t('wizMeasures')}>
            <div className="divide-y divide-line rounded-lg border border-line">
              {numbers.map((f) => {
                const m = a.measures.find((x) => x.field === f.code)
                return (
                  <div key={f.code} className="flex min-h-10 items-center gap-2 px-3 py-1">
                    <div className="flex-1"><Check label={fieldLabel(f)} checked={!!m} onChange={(on) => set({ measures: on ? [...a.measures, { field: f.code, agg: 'SUM' }] : a.measures.filter((x) => x !== m) })} /></div>
                    {m && <Select className="w-auto!" aria-label={`${t('calculation')}: ${fieldLabel(f)}`} value={m.agg} onChange={(e) => set({ measures: a.measures.map((x) => (x === m ? { ...m, agg: e.target.value as Measure['agg'] } : x)) })}>{AGGS.map((g) => <option key={g} value={g}>{t(`agg.${g}` as Key)}</option>)}</Select>}
                  </div>
                )
              })}
              <div className="flex min-h-10 items-center px-3"><Check label={t('agg.COUNT')} checked={a.count} onChange={(count) => set({ count })} /></div>
            </div>
          </Group>
          <div className="grid gap-3 sm:grid-cols-2">
            <Row label={t('wizOrder')}><Select value={a.order} onChange={(e) => set({ order: e.target.value as Answers['order'] })}><option value="name">{t('wizByName')}</option><option value="value">{t('wizByValue')}</option></Select></Row>
            {topPossible(a) && <Row label={t('wizTop')} hint={t('wizTopHint')}><NumberInput value={a.top} min={0} max={1000} onChange={(top) => set({ top })} /></Row>}
          </div>
        </>
      ) : (
        <>
          <Group title={t('wizColumns')} hint={t('wizColumnsHint', { n: MAX_COLUMNS })}>
            <div className="divide-y divide-line rounded-lg border border-line">
              {source.fields.map((f) => {
                const on = a.columns.includes(f.code)
                return (
                  <div key={f.code} className="flex min-h-9 items-center gap-2 px-3">
                    <div className="flex-1"><Check label={fieldLabel(f)} checked={on} disabled={!on && a.columns.length >= MAX_COLUMNS} onChange={(v) => set({ columns: toggle(a.columns, f.code, v) })} /></div>
                    {on && isNumeric(f.type) && <Check label={t('agg.SUM')} checked={a.sums.includes(f.code)} onChange={(v) => set({ sums: toggle(a.sums, f.code, v) })} />}
                  </div>
                )
              })}
            </div>
          </Group>
          <Row label={t('wizGroup')}><Select value={a.groupBy} onChange={(e) => set({ groupBy: e.target.value, ...(e.target.value && a.chart === 'bar' ? { chart: 'hbar' } : {}) })}><option value="">{t('none')}</option>{others.map((f) => <option key={f.code} value={f.code}>{name(f.code)}</option>)}</Select></Row>
        </>
      )}
    </>
  )
}

function Questions({ a, source, set }: StepProps) {
  const dates = source.fields.filter((f) => f.type === 'date'), words = source.fields.filter((f) => f.type === 'text')
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        <Row label={t('wizDate')}><Select value={a.date} onChange={(e) => set({ date: e.target.value })}><option value="">{t('wizNoDate')}</option>{dates.map((f) => <option key={f.code} value={f.code}>{fieldLabel(f)}</option>)}</Select></Row>
        {a.date && <Row label={t('wizPeriod')} hint={t('wizPeriodHint')}><Select value={a.period} onChange={(e) => set({ period: e.target.value as Period })}>{PERIODS.map((p) => <option key={p} value={p}>{t(`period.${p}`)}</option>)}</Select></Row>}
      </div>
      {words.length > 0 && (
        <Group title={t('wizAsk')} hint={t('wizAskHint')}>
          <div className="grid gap-2 rounded-lg border border-line p-3 sm:grid-cols-2">
            {words.map((f) => { const on = a.ask.includes(f.code); return <Check key={f.code} label={fieldLabel(f)} checked={on} disabled={!on && a.ask.length >= MAX_QUESTIONS} onChange={(v) => set({ ask: v ? [...a.ask, f.code] : a.ask.filter((x) => x !== f.code) })} /> })}
          </div>
        </Group>
      )}
    </>
  )
}

function Look({ a, set }: Omit<StepProps, 'source'>) {
  return (
    <>
      <Group title={t('wizName')} hint={t('wizNameHint')}><LabelInput value={a.name} maxLength={150} onChange={(name) => set({ name })} /></Group>
      <Check label={t('wizCards')} checked={a.cards} onChange={(cards) => set({ cards })} />
      <div className="grid gap-3 sm:grid-cols-2">
        {chartPossible(a) && <Row label={t('block.chart')}><Select value={a.chart} onChange={(e) => set({ chart: e.target.value as Answers['chart'] })}><option value="none">{t('none')}</option>{CHARTS.map((c) => <option key={c} value={c}>{t(`chart.${c}` as Key)}</option>)}</Select></Row>}
        {pivotPossible(a) && <Row label={t('wizTable')}><Select value={a.table} onChange={(e) => set({ table: e.target.value as Answers['table'] })}><option value="table">{t('wizPlainTable')}</option><option value="pivot">{t('block.pivot')}</option></Select></Row>}
      </div>
    </>
  )
}

/** The report itself, on the user's data, as small as the room for it. */
function Preview({ api, design }: { api: DesignsApi; design: Design | null }) {
  // The look and the name do not change the data, so they ask for nothing new.
  const wanted = design && { datasets: design.datasets!.map((d) => ({ ...d, name: { ar: '-', en: '-' } })), params: design.params }
  const run = useQuery({
    queryKey: ['wizard-data', api.surface, wanted], enabled: !!design, retry: false, placeholderData: (old) => old, gcTime: 0,
    queryFn: () => api.reportData({ ...design!, ...wanted!, header: [], body: [], footer: [] }),
  })
  return (
    <div className="min-w-0">
      <div className="mb-1.5 text-sm font-medium">{t('resultPreview')}</div>
      <div className={`max-h-[60dvh] min-h-40 overflow-auto rounded-xl bg-canvas transition-opacity ${run.isFetching ? 'opacity-60' : ''}`}>
        {run.isError ? <p className="p-4 text-sm text-bad">{errorText(run.error)}</p>
          : design && run.data && <div inert><FitPage design={design} data={run.data} /></div>}
      </div>
      {!run.isError && !run.isFetching && run.data && rowsOf(run.data as Data, 'datasets.main').length === 0 && <p className="mt-1.5 text-xs text-warn">{t('wizEmpty')}</p>}
    </div>
  )
}
