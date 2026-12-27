import { evaluate, parse } from './expression'
import type { Agg, Condition, Design } from './model'

export type Row = Record<string, unknown>
export type Data = Record<string, unknown> & { brand?: Record<string, string | null>; currency?: string }

export function get(source: unknown, path: string): unknown {
  let v: unknown = source
  for (const key of path.split('.')) {
    if (v === null || typeof v !== 'object' || !Object.hasOwn(v, key)) return undefined
    v = (v as Row)[key]
  }
  return v
}

export const rowsOf = (data: Data, path: string): Row[] => {
  const v = get(data, path)
  return Array.isArray(v) ? (v as Row[]) : []
}

export const isEmpty = (v: unknown) => v === undefined || v === null || v === ''

/** Adds the calculated fields to their rows. Returns new data and leaves the original alone. */
export function withCalculated(design: Design, data: Data): Data {
  if (!design.calculated?.length) return data
  const copy = structuredClone(data)
  for (const c of design.calculated) {
    let node
    try { node = parse(c.expression) } catch { continue }
    for (const row of rowsOf(copy, c.list)) row[c.code] = evaluate(node, row)
  }
  return copy
}

const SCALE = 10_000
export function aggregate(rows: Row[], path: string, agg: Agg): number | null {
  if (agg === 'COUNT') return rows.length
  const n = rows.map((r) => r[path]).filter((v) => !isEmpty(v)).map(Number).filter(Number.isFinite)
  if (n.length === 0) return agg === 'SUM' ? 0 : null
  // Money is added as whole numbers, so 0.1 + 0.2 stays 0.3.
  const sum = () => n.reduce((s, v) => s + Math.round(v * SCALE), 0) / SCALE
  switch (agg) {
    case 'SUM': return sum()
    case 'AVG': return sum() / n.length
    case 'MIN': return n.reduce((a, b) => Math.min(a, b))
    case 'MAX': return n.reduce((a, b) => Math.max(a, b))
    default: return null
  }
}

/** Groups rows by a field, keeping the order in which values first appear. */
export function groupBy(rows: Row[], path: string): [string, Row[]][] {
  const groups = new Map<string, Row[]>()
  for (const row of rows) {
    const key = isEmpty(row[path]) ? '' : String(row[path])
    const list = groups.get(key)
    if (list) list.push(row)
    else groups.set(key, [row])
  }
  return [...groups]
}

export function holds(value: unknown, c: Pick<Condition, 'op' | 'value'>): boolean {
  if (c.op === 'exists') return !isEmpty(value)
  const a = Number(value), b = Number(c.value)
  const numeric = !isEmpty(value) && !isEmpty(c.value) && Number.isFinite(a) && Number.isFinite(b)
  switch (c.op) {
    case 'eq': return numeric ? a === b : String(value ?? '') === (c.value ?? '')
    case 'ne': return numeric ? a !== b : String(value ?? '') !== (c.value ?? '')
    case 'gt': return numeric ? a > b : !isEmpty(value) && String(value) > (c.value ?? '')
    case 'lt': return numeric ? a < b : !isEmpty(value) && String(value) < (c.value ?? '')
  }
}
