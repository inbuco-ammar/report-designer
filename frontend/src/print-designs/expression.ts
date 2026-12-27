/**
 * A small, closed language for calculated fields, such as [total] * 0.15 or IF([qty] > 10, "كبير", "صغير").
 * It is parsed and walked here. Nothing is ever handed to eval, so a design cannot run code.
 */
export type Value = number | string | boolean | null
type Node =
  | { k: 'value'; v: Value }
  | { k: 'field'; name: string }
  | { k: 'call'; name: string; args: Node[] }
  | { k: 'op'; op: string; a: Node; b: Node }
  | { k: 'neg'; a: Node }

const TOKEN = /\s*(?:(\d+(?:\.\d+)?)|"([^"]*)"|\[([^\]]+)\]|([A-Za-z_]+)|(<>|<=|>=|[-+*/&=<>(),]))/y

const num = (v: Value): number | null => {
  if (v === null || v === '') return null
  const n = typeof v === 'boolean' ? Number(v) : Number(v)
  return Number.isFinite(n) ? n : null
}
const truthy = (v: Value) => v !== null && v !== false && v !== 0 && v !== ''
const text = (v: Value) => (v === null ? '' : String(v))
const math = (f: (...n: number[]) => number) => (...args: Value[]): Value => {
  const n = args.map(num)
  if (n.some((x) => x === null)) return null
  const r = f(...(n as number[]))
  // Removes binary noise such as 0.30000000000000004.
  return Number.isFinite(r) ? Number(r.toFixed(8)) : null
}

type Fn = { min: number; max: number; run: (...a: Value[]) => Value }
export const FUNCTIONS: Record<string, Fn> = {
  ROUND: { min: 1, max: 2, run: (v, d = 0) => math((x, y) => Math.sign(x) * Number(Math.round(Number(Math.abs(x) + 'e' + y)) + 'e' + -y))(v, d) },
  ABS: { min: 1, max: 1, run: math(Math.abs) },
  MIN: { min: 1, max: 10, run: math(Math.min) },
  MAX: { min: 1, max: 10, run: math(Math.max) },
  COALESCE: { min: 1, max: 10, run: (...a) => a.find((v) => v !== null && v !== '') ?? null },
  CONCAT: { min: 1, max: 20, run: (...a) => a.map(text).join('') },
  UPPER: { min: 1, max: 1, run: (v) => text(v).toUpperCase() },
  LOWER: { min: 1, max: 1, run: (v) => text(v).toLowerCase() },
  LEN: { min: 1, max: 1, run: (v) => text(v).length },
  LEFT: { min: 2, max: 2, run: (v, n) => text(v).slice(0, num(n) ?? 0) },
  RIGHT: { min: 2, max: 2, run: (v, n) => { const c = num(n) ?? 0; return c <= 0 ? '' : text(v).slice(-c) } },
  AND: { min: 2, max: 10, run: (...a) => a.every(truthy) },
  OR: { min: 2, max: 10, run: (...a) => a.some(truthy) },
  NOT: { min: 1, max: 1, run: (v) => !truthy(v) },
  // IF is evaluated in walk() so that only the chosen side runs.
  IF: { min: 3, max: 3, run: (c, a, b) => (truthy(c) ? a : b) },
}

export function parse(source: string): Node {
  const tokens: { t: 'num' | 'str' | 'field' | 'name' | 'sym'; v: string }[] = []
  TOKEN.lastIndex = 0
  while (source.slice(TOKEN.lastIndex).trim() !== '') {
    const at = TOKEN.lastIndex
    const m = TOKEN.exec(source)
    if (!m) throw new Error(`unexpected "${source.slice(at).trim()[0]}"`)
    if (m[1] !== undefined) tokens.push({ t: 'num', v: m[1] })
    else if (m[2] !== undefined) tokens.push({ t: 'str', v: m[2] })
    else if (m[3] !== undefined) tokens.push({ t: 'field', v: m[3] })
    else if (m[4] !== undefined) tokens.push({ t: 'name', v: m[4].toUpperCase() })
    else tokens.push({ t: 'sym', v: m[5] })
  }

  let i = 0
  const is = (...v: string[]) => tokens[i]?.t === 'sym' && v.includes(tokens[i].v)
  const expect = (v: string) => { if (!is(v)) throw new Error(`"${v}" is missing`); i++ }

  const LEVELS = [['=', '<>', '<', '>', '<=', '>='], ['&'], ['+', '-'], ['*', '/']]
  const binary = (level: number): Node => {
    if (level === LEVELS.length) return unary()
    let a = binary(level + 1)
    while (is(...LEVELS[level])) { const op = tokens[i++].v; a = { k: 'op', op, a, b: binary(level + 1) } }
    return a
  }
  const unary = (): Node => { if (is('-')) { i++; return { k: 'neg', a: unary() } } return primary() }
  const primary = (): Node => {
    const t = tokens[i++]
    if (!t) throw new Error('the expression is not complete')
    if (t.t === 'num') return { k: 'value', v: Number(t.v) }
    if (t.t === 'str') return { k: 'value', v: t.v }
    if (t.t === 'field') return { k: 'field', name: t.v }
    if (t.t === 'name') {
      const fn = Object.hasOwn(FUNCTIONS, t.v) ? FUNCTIONS[t.v] : undefined
      if (!fn) throw new Error(`unknown function "${t.v}"`)
      expect('(')
      const args: Node[] = []
      if (!is(')')) { args.push(binary(0)); while (is(',')) { i++; args.push(binary(0)) } }
      expect(')')
      if (args.length < fn.min || args.length > fn.max) throw new Error(`${t.v} has the wrong number of values`)
      return { k: 'call', name: t.v, args }
    }
    if (t.v === '(') { const e = binary(0); expect(')'); return e }
    throw new Error(`unexpected "${t.v}"`)
  }

  const result = binary(0)
  if (i < tokens.length) throw new Error(`unexpected "${tokens[i].v}"`)
  return result
}

export function evaluate(node: Node, row: Record<string, unknown>): Value {
  switch (node.k) {
    case 'value': return node.v
    case 'field': return (Object.hasOwn(row, node.name) ? row[node.name] : null) as Value
    case 'neg': return math((x) => -x)(evaluate(node.a, row))
    case 'call':
      if (node.name === 'IF') return evaluate(truthy(evaluate(node.args[0], row)) ? node.args[1] : node.args[2], row)
      return FUNCTIONS[node.name].run(...node.args.map((a) => evaluate(a, row)))
    case 'op': {
      const a = evaluate(node.a, row)
      const b = evaluate(node.b, row)
      switch (node.op) {
        case '+': return math((x, y) => x + y)(a, b)
        case '-': return math((x, y) => x - y)(a, b)
        case '*': return math((x, y) => x * y)(a, b)
        case '/': return math((x, y) => x / y)(a, b)
        case '&': return text(a) + text(b)
        default: {
          const x = num(a), y = num(b)
          const c = x !== null && y !== null ? x - y : text(a) < text(b) ? -1 : text(a) > text(b) ? 1 : 0
          return { '=': c === 0, '<>': c !== 0, '<': c < 0, '>': c > 0, '<=': c <= 0, '>=': c >= 0 }[node.op]!
        }
      }
    }
  }
}

/** Null when the expression is fine, otherwise what is wrong with it. */
export function problem(source: string, fields: string[]): string | null {
  try {
    const unknown = [...source.replace(/"[^"]*"/g, '').matchAll(/\[([^\]]+)\]/g)].find((m) => !fields.includes(m[1]))
    parse(source)
    return unknown ? `[${unknown[1]}]` : null
  } catch (e) { return (e as Error).message }
}
