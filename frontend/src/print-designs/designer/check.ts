import type { Block, BlockType, Design, Field } from '../model'
import { SECTIONS } from '../model'
import { luminance } from '../renderer/tableLook'
import type { Key } from '../strings'
import { strayBraces, tokensOf } from '../tokens'
import { areaOf, inside } from './arrange'
import { find } from './tree'

export type Issue = {
  /** Nothing for the page itself. */
  id?: string
  type?: BlockType
  /** The server refuses a design with an error. A warning is only advice. */
  level: 'error' | 'warn'
  text: Key
  fix?: (d: Design) => void
}

/** The fields a block needs: single ones, or fields of a list. */
function needs(b: Block): { list?: string; path: string }[] {
  const own = b.visibleWhen ? [{ path: b.visibleWhen.path }] : []
  const inList = (list: string, paths: string[]) => [{ path: list }, ...paths.map((path) => ({ list, path }))]
  switch (b.type) {
    case 'text': return [...own, ...[...tokensOf(b.text.ar), ...tokensOf(b.text.en)].map(({ path }) => ({ path }))]
    case 'field': case 'qr': case 'barcode': return [...own, { path: b.path }]
    case 'totals': return [...own, ...b.rows.map((r) => ({ path: r.path }))]
    case 'table': return [...own, ...inList(b.path, [...b.columns.map((c) => c.path).filter((p) => p !== '#'), ...(b.groupBy ?? []), ...(b.rules ?? []).map((r) => r.path)])]
    case 'chart': return [...own, ...inList(b.path, [b.category, ...b.series.map((s) => s.path)])]
    case 'kpi': return [...own, ...inList(b.path, [b.value])]
    case 'pivot': return [...own, ...inList(b.path, [b.row, b.column, b.value])]
    default: return own
  }
}

const inner = (b: Block): Block[] => (b.type === 'columns' ? b.columns.flatMap((c) => c.blocks) : b.type === 'free' ? b.items.map((i) => i.block) : [])

function lacks(b: Block, fields: Field[]): string[] {
  return needs(b).filter(({ list, path }) => !(list ? fields.find((f) => f.path === list)?.children : fields)?.some((f) => f.path === path)).map((n) => n.path)
}

/** Fields that this block, or a block inside it, asks for and that are not there. */
export const missingFields = (b: Block, fields: Field[]): string[] => [...lacks(b, fields), ...inner(b).flatMap((x) => missingFields(x, fields))]

const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

/** What can be seen from the design alone. Text that does not fit is found by measuring the page, in Checker.tsx. */
export function checkDesign(design: Design, fields: Field[]): Issue[] {
  const issues: Issue[] = []
  const hex = (c?: string) => (c?.startsWith('#') ? c : undefined)

  /** `behind` is the colour under the block, when that is certain. */
  const visit = (b: Block, behind?: string) => {
    const add = (level: Issue['level'], text: Key, fix?: Issue['fix']) => issues.push({ id: b.id, type: b.type, level, text, fix })
    if (lacks(b, fields).length) add('error', 'issue.field')
    if (b.type === 'text' && !b.text.ar.trim() && !b.text.en.trim()) add('warn', 'issue.emptyText')
    const inWords = b.type === 'text' ? [...tokensOf(b.text.ar), ...tokensOf(b.text.en)].filter((x) => x.format === 'words').map((x) => x.path) : b.type === 'field' && b.format === 'words' ? [b.path] : []
    if (inWords.some((path) => fields.some((f) => f.path === path && f.type !== 'currency'))) add('error', 'issue.words')
    if (b.type === 'text' && (strayBraces(b.text.ar) || strayBraces(b.text.en))) add('warn', 'issue.braces')
    if (b.type === 'shape' && b.line === 'none' && (!b.fill || b.shape === 'vline')) add('warn', 'issue.unseen')
    if (b.type === 'image' && b.source === 'upload' && !b.dataUrl) add('warn', 'issue.noPicture')
    if (b.type === 'free' && !b.items.length) add('warn', 'issue.emptyArea')

    const under = b.style?.background ? hex(b.style.background) : behind
    const ink = hex(b.style?.color)
    if ((b.type === 'text' || b.type === 'field') && ink && under && contrast(ink, under) < 1.6) add('warn', 'issue.faint')

    if (b.type === 'columns') b.columns.forEach((c) => c.blocks.forEach((x) => visit(x, under)))
    if (b.type === 'free') {
      const area = areaOf(design, b)
      for (const i of b.items) {
        if (i.x + i.w > area.w + 0.5 || i.y + i.h > area.h + 0.5)
          issues.push({
            id: i.block.id, type: i.block.type, level: 'warn', text: 'issue.outside',
            fix: (d) => { const item = find(d, i.block.id)?.free?.item; if (item) Object.assign(item, inside({ x: i.x, y: i.y, w: Math.min(i.w, area.w), h: Math.min(i.h, area.h) }, area)) },
          })
        // Something else in the area may lie under it, so only its own background is certain.
        visit(i.block)
      }
    }
  }
  SECTIONS.forEach((s) => design[s].forEach((b) => visit(b, design.page.background ? undefined : '#ffffff')))
  const when = design.page.watermark?.visibleWhen
  if (when && !fields.some((f) => f.path === when.path)) issues.push({ level: 'error', text: 'issue.watermark' })
  return issues
}
