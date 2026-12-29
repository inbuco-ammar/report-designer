import { X } from 'lucide-react'
import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type ComponentProps, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from 'react'
import { create } from 'zustand'
import type { Label } from './model'
import { t } from './strings'

const cx = (...c: (string | false | undefined)[]) => c.filter(Boolean).join(' ')

export function Button({ look = 'plain', className, ...p }: ComponentProps<'button'> & { look?: 'main' | 'danger' | 'plain' | 'ghost' | 'dashed' }) {
  const looks = {
    main: 'bg-brand text-white hover:bg-brand-dark',
    danger: 'bg-red-700 text-white hover:bg-red-800',
    plain: 'border border-line bg-panel text-ink hover:bg-soft',
    ghost: 'text-muted hover:bg-soft hover:text-ink',
    dashed: 'border border-dashed border-line text-muted hover:border-brand hover:text-brand w-full',
  }
  return <button type="button" {...p} className={cx('inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-45', looks[look], className)} />
}

export function IconButton({ label, className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return <button type="button" title={label} aria-label={label} {...p} className={cx('inline-flex size-7 shrink-0 items-center justify-center rounded-md text-muted hover:bg-soft hover:text-ink focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-35', className)} />
}

const box = 'w-full rounded-lg border border-line bg-field px-2.5 py-1.5 text-sm text-ink focus:border-brand focus:outline-none disabled:opacity-50'
export const Input = ({ className, ...p }: InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={cx(box, className)} />
export const Select = ({ className, ...p }: SelectHTMLAttributes<HTMLSelectElement>) => <select {...p} className={cx(box, className)} />

export function Row({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs text-muted">{label}</span>
      {children}
      {error ? <span className="mt-1 block text-xs text-bad">{error}</span> : hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    </label>
  )
}

/** A number that can be cleared while typing. It is applied only when it is inside the limits. */
export function NumberInput({ value, min, max, step = 1, onChange, ...p }: { value: number; min: number; max: number; step?: number; onChange: (n: number) => void } & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'min' | 'max'>) {
  const [draft, setDraft] = useState<string | null>(null)
  return (
    <Input type="number" {...p} min={min} max={max} step={step} value={draft ?? value} onBlur={() => setDraft(null)}
      onChange={(e) => {
        setDraft(e.target.value)
        const n = Number(e.target.value)
        if (e.target.value !== '' && n >= min && n <= max) onChange(n)
      }} />
  )
}

/** A size that may be left empty, which means automatic. */
export function SizeInput({ value, min = 6, max = 60, step = 0.5, onChange, ...p }: { value?: number; min?: number; max?: number; step?: number; onChange: (n: number | undefined) => void; 'aria-label'?: string }) {
  const [draft, setDraft] = useState<string | null>(null)
  return (
    <Input type="number" {...p} min={min} max={max} step={step} placeholder={t('auto')} value={draft ?? value ?? ''} onBlur={() => setDraft(null)}
      onChange={(e) => {
        setDraft(e.target.value)
        const n = Number(e.target.value)
        // Half-typed text also reads as empty, so only a truly empty box clears the size.
        if (e.target.value === '' && !e.target.validity.badInput) onChange(undefined)
        else if (e.target.value !== '' && n >= min && n <= max) onChange(n)
      }} />
  )
}

export function Check({ label, checked, disabled, onChange }: { label: string; checked: boolean; disabled?: boolean; onChange: (v: boolean) => void }) {
  return <label className={cx('flex items-center gap-2 text-sm', disabled ? 'opacity-45' : 'cursor-pointer')}><input type="checkbox" className="size-4 shrink-0 accent-brand" disabled={disabled} checked={checked} onChange={(e) => onChange(e.target.checked)} />{label}</label>
}

/** One of a few large choices, each with a line that explains it. */
export function ChoiceCard({ name, title, hint, checked, onChoose }: { name: string; title: string; hint?: string; checked: boolean; onChoose: () => void }) {
  return (
    <label className={cx('flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 has-focus-visible:outline-2 has-focus-visible:outline-brand', checked ? 'border-brand bg-brand/10' : 'border-line hover:border-brand')}>
      <input type="radio" name={name} className="mt-0.5 size-4 shrink-0 accent-brand" checked={checked} onChange={onChoose} />
      <span className="min-w-0"><span className="block text-sm font-medium">{title}</span>{hint && <span className="mt-0.5 block text-xs text-muted">{hint}</span>}</span>
    </label>
  )
}

export function LabelInput({ value, onChange, compact, maxLength }: { value: Label; onChange: (v: Label) => void; compact?: boolean; maxLength?: number }) {
  return (
    <div className={compact ? 'grid grid-cols-2 gap-1.5' : 'space-y-1.5'}>
      <Input dir="rtl" maxLength={maxLength} placeholder={t('arabic')} aria-label={t('arabic')} value={value.ar} onChange={(e) => onChange({ ...value, ar: e.target.value })} />
      <Input dir="ltr" maxLength={maxLength} placeholder={t('english')} aria-label={t('english')} value={value.en} onChange={(e) => onChange({ ...value, en: e.target.value })} />
    </div>
  )
}

/** `empty` names the choice without a colour, where that is something else than automatic. */
export function ColorInput({ value, onChange, brand = true, empty = t('auto') }: { value?: string; onChange: (v: string | undefined) => void; brand?: boolean; empty?: string }) {
  const kind = value === undefined ? 'auto' : value === 'brand' ? 'brand' : 'custom'
  return (
    <div className="flex gap-1.5">
      <Select value={kind} onChange={(e) => onChange(e.target.value === 'auto' ? undefined : e.target.value === 'brand' ? 'brand' : '#344054')}>
        <option value="auto">{empty}</option>
        {brand && <option value="brand">{t('brandColor')}</option>}
        <option value="custom">{t('custom')}</option>
      </Select>
      {kind === 'custom' && <input type="color" aria-label={t('color')} value={value} onChange={(e) => onChange(e.target.value)} className="h-8.5 w-11 shrink-0 cursor-pointer rounded-lg border border-line bg-field p-1" />}
    </div>
  )
}

export const Badge = ({ tone = 'gray', children }: { tone?: 'gray' | 'good' | 'warn' | 'brand'; children: ReactNode }) => (
  <span className={cx('inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium', {
    gray: 'bg-soft text-muted', good: 'bg-good/15 text-good', warn: 'bg-warn/15 text-warn', brand: 'bg-brand/15 text-brand',
  }[tone])}>{children}</span>
)

export function PageHead({ title, hint, children }: { title: string; hint?: string; children?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
      <div><h1 className="text-xl font-semibold">{title}</h1>{hint && <p className="mt-1 text-sm text-muted">{hint}</p>}</div>
      {children && <div className="flex gap-2">{children}</div>}
    </div>
  )
}

export const Card = ({ className, children }: { className?: string; children: ReactNode }) => <div className={cx('rounded-2xl border border-line bg-panel', className)}>{children}</div>

export function Modal({ title, onClose, wide, footer, children }: { title: string; onClose: () => void; wide?: boolean; footer?: ReactNode; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => {
    ref.current!.showModal()
    // The browser would focus the close button, and Enter would then close the form.
    ref.current!.querySelector<HTMLElement>('.dialog-body :is(input, select, textarea):not(:disabled)')?.focus()
  }, [])
  return (
    <dialog ref={ref} aria-labelledby={id} onCancel={(e) => { e.preventDefault(); onClose() }}
      className={cx('m-auto max-h-[92dvh] w-[calc(100vw-2rem)] flex-col rounded-2xl border border-line bg-panel text-ink backdrop:bg-black/60 open:flex', wide ? 'max-w-5xl' : 'max-w-lg')}>
      <div className="flex items-center justify-between border-b border-line px-5 py-3"><h2 id={id} className="font-semibold">{title}</h2><IconButton label={t('close')} onClick={onClose}><X size={18} /></IconButton></div>
      <div className="dialog-body min-h-0 flex-1 overflow-y-auto p-5">{children}</div>
      {footer && <div className="flex justify-end gap-2 border-t border-line px-5 py-3">{footer}</div>}
    </dialog>
  )
}

const useToasts = create<{ list: { id: number; text: string; bad: boolean }[] }>(() => ({ list: [] }))
let next = 1
export function toast(text: string, bad = false) {
  const id = next++
  useToasts.setState((s) => ({ list: [...s.list.slice(-2), { id, text, bad }] }))
  setTimeout(() => useToasts.setState((s) => ({ list: s.list.filter((x) => x.id !== id) })), bad ? 8000 : 3500)
}
export function Toasts() {
  const list = useToasts((s) => s.list)
  const ref = useRef<HTMLDivElement>(null)
  // Shown again each time, so that a message is also above a dialog opened before it.
  useEffect(() => {
    const el = ref.current!
    if (el.matches(':popover-open')) el.hidePopover()
    if (list.length) el.showPopover()
  }, [list])
  return (
    <div ref={ref} popover="manual" className="pointer-events-none fixed inset-x-0 top-auto bottom-5 m-0 w-full flex-col items-center gap-2 border-0 bg-transparent px-4 open:flex" role="status">
      {list.map((x) => <div key={x.id} className={cx('max-w-xl rounded-lg px-4 py-2 text-sm text-white shadow-lg', x.bad ? 'bg-red-700' : 'bg-gray-800')}>{x.text}</div>)}
    </div>
  )
}

/** Hands a finished file to the browser. Windows refuses some signs in a file name. */
export function saveFile(file: Blob, name: string) {
  const url = URL.createObjectURL(file), a = document.createElement('a')
  a.href = url
  a.download = name.replace(/[\\/:*?"<>|]+/g, ' ').trim()
  a.click()
  // The download still reads the address after click() returns.
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

/** Shows a PDF that is still being made, then the file itself. */
export function PdfModal({ load, name, onClose, onError }: { load: () => Promise<Blob>; name: string; onClose: () => void; onError: (e: unknown) => void }) {
  const [url, setUrl] = useState<string>()
  const start = useRef({ load, onError })
  useEffect(() => {
    let live = true, made: string | undefined
    start.current.load().then((b) => { if (live) { made = URL.createObjectURL(b); setUrl(made) } }, (e) => { if (live) start.current.onError(e) })
    return () => { live = false; if (made) URL.revokeObjectURL(made) }
  }, [])
  return (
    <Modal wide title={name} onClose={onClose} footer={url && <a href={url} download={`${name}.pdf`} className="rounded-lg bg-brand px-3 py-1.5 text-sm font-medium text-white">{t('download')}</a>}>
      {url ? <iframe title={name} src={url} className="h-[70dvh] w-full rounded-lg bg-white" /> : <p className="py-24 text-center text-muted">{t('loading')}</p>}
    </Modal>
  )
}
