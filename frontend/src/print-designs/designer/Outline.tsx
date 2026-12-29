import { Lock, TriangleAlert, type LucideIcon } from 'lucide-react'
import { pick } from '../format'
import { SECTIONS, type Block, type BlockType, type Design, type Field } from '../model'
import { fieldLabel, t, type Key } from '../strings'
import type { Issue } from './check'
import { withNames } from '../tokens'
import { useDesigner } from './store'

/** Brings a block into view on the page. */
export const reveal = (id: string) => document.querySelector(`[data-canvas] [data-block="${id}"]`)?.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' })

export function describe(b: Block, design: Design, fields: Field[]): string {
  const name = (path: string) => { const f = fields.find((x) => x.path === path); return f ? fieldLabel(f) : '' }
  const lang = design.page.language
  switch (b.type) {
    case 'text': {
      const named = (side: 'ar' | 'en') => withNames(b.text[side], fields.filter((f) => f.type !== 'list'), side, (f) => t(`format.${f}`))
      return pick({ ar: named('ar'), en: named('en') }, lang).trim()
    }
    case 'field': return (b.label && pick(b.label, lang).trim()) || name(b.path)
    case 'chart': return pick(b.title, lang).trim() || name(b.path)
    case 'kpi': return pick(b.label, lang).trim() || name(b.path)
    case 'table': case 'pivot': case 'qr': case 'barcode': return name(b.path)
    case 'signature': return pick(b.label, lang).trim()
    case 'pen': return b.items.map((i) => pick(i.label, lang).trim()).filter(Boolean).join('، ')
    case 'shape': return t(`shape.${b.shape}`)
    default: return ''
  }
}

/** Every element of the page as a list. The only easy way to reach one that is tiny or lies under another. */
export function Outline({ fields, icons, issues }: { fields: Field[]; icons: Map<BlockType, LucideIcon>; issues: Issue[] }) {
  const design = useDesigner((s) => s.design)
  const selection = useDesigner((s) => s.selection)
  const select = useDesigner((s) => s.select)
  const bad = new Set(issues.map((i) => i.id))

  const line = (b: Block, depth: number) => {
    const Icon = icons.get(b.type)!, kind = t(`block.${b.type}` as Key), about = describe(b, design, fields)
    const on = selection.includes(b.id)
    return (
      <li key={b.id}>
        <button type="button" aria-pressed={on} onClick={(e) => { select(b.id, e.ctrlKey || e.metaKey || e.shiftKey); reveal(b.id) }} style={{ paddingInlineStart: `${depth * 14 + 8}px` }}
          className={`flex w-full items-center gap-2 rounded-md py-1.5 pe-2 text-start text-sm ${on ? 'bg-brand/15 text-brand' : 'hover:bg-soft'}`}>
          <Icon size={14} className="shrink-0" />
          <span className="min-w-0 flex-1 truncate">{about || kind}</span>
          {b.locked && <Lock size={12} className="shrink-0 text-muted" aria-label={t('locked')} />}
          {bad.has(b.id) && <TriangleAlert size={13} className="shrink-0 text-warn" aria-label={t('hasIssue')} />}
        </button>
        {b.type === 'columns' && <ul>{b.columns.flatMap((c) => c.blocks.map((x) => line(x, depth + 1)))}</ul>}
        {b.type === 'free' && <ul>{b.items.map((i) => line(i.block, depth + 1))}</ul>}
      </li>
    )
  }

  return (
    <div className="space-y-4 p-3">
      <p className="px-1 text-xs text-muted">{t('outlineHint')}</p>
      {SECTIONS.map((s) => (
        <section key={s}>
          <h3 className="mb-1 px-1 text-xs font-medium text-muted">{t(`section.${s}` as 'section.body')}</h3>
          {design[s].length ? <ul>{design[s].map((b) => line(b, 0))}</ul> : <p className="px-2 text-xs text-muted">—</p>}
        </section>
      ))}
    </div>
  )
}
