import { formatOf, isNumeric, newId, type Block, type BlockType, type Field } from '../model'
import { t } from '../strings'

const label = (f: Field) => ({ ar: f.labelAr, en: f.labelEn })
const TITLE = { ar: 'عنوان', en: 'Title' }

export const fieldBlock = (f: Field): Block => ({ id: newId(), type: 'field', path: f.path, label: label(f), format: formatOf(f.type) })

/** A new block, already filled with sensible fields. Returns a message when the design lacks the data it needs. */
export function createBlock(type: BlockType, fields: Field[], listPath?: string): Block | string {
  const id = newId()
  const single = fields.filter((f) => f.type !== 'list')
  const lists = fields.filter((f) => f.type === 'list')
  const list = lists.find((l) => l.path === listPath) ?? lists[0]
  const children = list?.children ?? []
  const numbers = children.filter((c) => isNumeric(c.type))
  const words = children.filter((c) => !isNumeric(c.type))
  const best = numbers.findLast((n) => n.type === 'currency') ?? numbers[0]

  if (!single.length && (type === 'field' || type === 'qr' || type === 'barcode' || type === 'totals')) return t('needsData')

  switch (type) {
    case 'text': return { id, type, text: { ar: 'نص جديد', en: 'New text' } }
    case 'field': return fieldBlock(single[0])
    case 'image': return { id, type, source: 'brand.logo', heightMm: 20 }
    case 'columns': return { id, type, columns: [{ weight: 1, blocks: [] }, { weight: 1, blocks: [] }] }
    case 'free': return { id, type, heightMm: 40, items: [] }
    case 'line': return { id, type }
    case 'spacer': return { id, type, heightMm: 5 }
    case 'pageBreak': return { id, type }
    case 'qr': return { id, type, path: (single.find((f) => f.path.endsWith('.summary')) ?? single[0]).path, sizeMm: 25 }
    case 'barcode': return { id, type, path: (single.find((f) => f.type === 'text' && /\.number$/i.test(f.path)) ?? single[0]).path, kind: 'code128', heightMm: 12, barMm: 0.25, showValue: true }
    case 'shape': return { id, type, shape: 'rect', heightMm: 20 }
    case 'signature': return { id, type, shape: 'line', label: { ar: 'التوقيع', en: 'Signature' }, heightMm: 15 }
    case 'pen': return { id, type, items: [{ label: { ar: 'الاسم', en: 'Name' } }, { label: { ar: 'التوقيع', en: 'Signature' } }, { label: { ar: 'التاريخ', en: 'Date' } }], perRow: 3, rowMm: 12, lineStyle: 'dotted' }
    case 'totals': {
      const rows = single.filter((f) => f.type === 'currency')
      return { id, type, rows: (rows.length ? rows : single.slice(0, 2)).map((f, i, all) => ({ path: f.path, label: label(f), format: formatOf(f.type), strong: i === all.length - 1 })) }
    }
    case 'table':
      if (!children.length) return t('needsData')
      return {
        id, type, path: list.path, striped: true,
        // A name kept in both languages fills one column to begin with, or the table gets too narrow to read.
        columns: children.filter((c) => !children.some((x) => x !== c && x.path === c.path.replace(/_en$/, '_ar').replace(/En$/, 'Ar'))).slice(0, 12).map((c) => ({
          path: c.path, label: label(c), weight: isNumeric(c.type) ? 2 : 3, format: formatOf(c.type),
          ...(isNumeric(c.type) ? { align: 'end' as const, ...(c.type === 'currency' && list.path.startsWith('datasets.') ? { total: 'SUM' as const } : {}) } : {}),
        })),
      }
    case 'chart':
      if (!best) return t('needsData')
      return { id, type, path: list.path, chart: 'bar', category: (words[0] ?? children[0]).path, series: [{ path: best.path, label: label(best) }], heightMm: 65, title: { ar: list.labelAr, en: list.labelEn }, format: formatOf(best.type), showValues: true }
    case 'kpi':
      if (!best) return t('needsData')
      return { id, type, path: list.path, value: best.path, agg: 'SUM', label: label(best), format: formatOf(best.type), style: { background: '#f9fafb', borderColor: '#e4e7ec', paddingMm: 3 } }
    case 'pivot':
      if (!best || words.length < 2) return t('needsData')
      return { id, type, path: list.path, row: words[0].path, column: words[1].path, value: best.path, agg: 'SUM', label: TITLE, format: formatOf(best.type) }
  }
}
