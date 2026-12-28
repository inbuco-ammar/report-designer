import type { Field, Format } from './model'

/**
 * Fields inside text. Stored as {invoice.number} or, when it is not plain text, {invoice.total:currency}.
 * The renderer knows no field types, so the format stands in the text. TextFields.cs reads the same form.
 */
const TOKEN = /\{([A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z0-9_]+)+)(?::([a-z]+))?\}/g
export const TOKEN_FORMATS: Format[] = ['text', 'number', 'currency', 'date', 'percent', 'words']

export type Token = { path: string; format: Format }

/** The text cut into plain parts and fields. */
export function piecesOf(text: string): (string | Token)[] {
  const out: (string | Token)[] = []
  let from = 0
  for (const m of text.matchAll(TOKEN)) {
    const format = (m[2] ?? 'text') as Format
    if (!TOKEN_FORMATS.includes(format)) continue
    if (m.index > from) out.push(text.slice(from, m.index))
    out.push({ path: m[1], format })
    from = m.index + m[0].length
  }
  if (from < text.length) out.push(text.slice(from))
  return out
}
export const tokensOf = (text: string): Token[] => piecesOf(text).filter((p) => typeof p !== 'string')
export const tokenText = ({ path, format }: Token) => `{${path}${format === 'text' ? '' : `:${format}`}}`

const usual = (f: Field): Format => (f.type === 'list' ? 'text' : f.type)
type Side = 'ar' | 'en'
const labelIn = (f: Field, side: Side) => (side === 'ar' ? f.labelAr : f.labelEn).trim()

/** The name of a field as it is shown while writing, when it is clear which field is meant. */
function shownName(f: Field, fields: Field[], side: Side): string {
  const name = labelIn(f, side)
  return name && !/[{}:]/.test(name) && fields.filter((x) => labelIn(x, side) === name).length === 1 ? name : f.path
}

/** For the person who writes: {رقم الفاتورة} in place of {invoice.number}. */
export function withNames(text: string, fields: Field[], side: Side, formatName: (f: Format) => string): string {
  return piecesOf(text).map((p) => {
    if (typeof p === 'string') return p
    const f = fields.find((x) => x.path === p.path)
    return f ? `{${shownName(f, fields, side)}${p.format === usual(f) ? '' : `: ${formatName(p.format)}`}}` : tokenText(p)
  }).join('')
}

/** The other way round. What names no field stays as it was typed. */
export function withPaths(text: string, fields: Field[], side: Side, formatName: (f: Format) => string): string {
  return text.replace(/\{([^{}:]+)(?::([^{}]*))?\}/g, (all, name: string, as?: string) => {
    const key = name.trim()
    const f = fields.find((x) => x.path === key) ?? fields.find((x) => labelIn(x, side) === key && shownName(x, fields, side) === key)
    const format = as === undefined ? f && usual(f) : TOKEN_FORMATS.find((x) => x === as.trim() || formatName(x) === as.trim())
    return f && format ? tokenText({ path: f.path, format }) : all
  })
}

/** Braces that will be printed as they are, most likely because of a typing mistake. */
export const strayBraces = (text: string) => piecesOf(text).some((p) => typeof p === 'string' && /\{[^{}\n]*\}/.test(p))
