import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { aggregate, groupBy, type Row } from '../data'
import { compact, format, pick, type Lang, type PageLang } from '../format'
import type { BlockOf } from '../model'

// Fixed order, checked for colour-blind readers. A series keeps its place and so its colour.
export const SERIES_COLORS = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647']
const INK = '#191919', SOFT = '#666666', GRID = '#e7e7e7', AXIS = '#c2c2c2'
const MAX_SLICES = 7

type Point = { label: string; values: number[] }

export function Chart({ block, rows, lang, rtl, primary, currency, text }: {
  block: BlockOf<'chart'>; rows: Row[]; lang: PageLang; rtl: boolean; primary: string; currency?: string; text: number
}) {
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(640)
  useLayoutEffect(() => {
    const el = box.current!
    const measure = () => el.clientWidth > 0 && setWidth(el.clientWidth)
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(el)
    return () => watch.disconnect()
  }, [])

  const one: Lang = lang === 'en' ? 'en' : 'ar'
  const round = block.chart === 'pie' || block.chart === 'donut'
  const series = round ? block.series.slice(0, 1) : block.series
  const points: Point[] = groupBy(rows, block.category).map(([label, group]) => ({
    label: label || '—', values: series.map((s) => aggregate(group, s.path, 'SUM') ?? 0),
  }))
  const colors = series.map((s, i) => (s.color === 'brand' ? primary : s.color) ?? (series.length === 1 ? primary : SERIES_COLORS[i]))
  const title = pick(block.title, lang)
  const names = series.map((s) => pick(s.label, lang))
  const say = (n: number) => format(n, block.format, one, currency)
  const height = (block.heightMm * 96) / 25.4 - (title ? (text * 24) / 11 : 0) - (!round && series.length > 1 ? text * 2 : 0)
  const props = { text, points, colors, names, say, width, height: Math.max(height, 60), rtl, lang: one, showValues: !!block.showValues }

  return (
    <div className="pd-chart" ref={box} style={{ height: `${block.heightMm}mm`, '--pd-chart-text': `${text}px` } as CSSProperties}>
      {title && <div className="pd-chart-title">{title}</div>}
      {!round && series.length > 1 && (
        <div className="pd-legend">{names.map((n, i) => <span key={i}><i style={{ background: colors[i] }} />{n}</span>)}</div>
      )}
      {points.length === 0 ? <div className="pd-empty">{one === 'ar' ? 'لا توجد بيانات' : 'No data'}</div>
        : round ? <Round {...props} donut={block.chart === 'donut'} />
        : block.chart === 'hbar' ? <Bars {...props} />
        : <Columns {...props} kind={block.chart as 'bar' | 'stacked' | 'line' | 'area'} />}
    </div>
  )
}

type Props = {
  text: number; points: Point[]; colors: string[]; names: string[]; say: (n: number) => string
  width: number; height: number; rtl: boolean; lang: Lang; showValues: boolean
}

function ticks(min: number, max: number, count: number): number[] {
  const lo = Math.min(0, min), hi = Math.max(0, max)
  if (lo === hi) return [0, 1]
  const raw = (hi - lo) / count
  const mag = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw)!
  const out: number[] = []
  for (let k = Math.floor(lo / step); k <= Math.ceil(hi / step); k++) out.push(Number((k * step).toPrecision(12)))
  return out
}

const guess = (s: string, text: number) => s.length * text * 0.56
const cut = (s: string, px: number, text: number) => (guess(s, text) <= px ? s : s.slice(0, Math.max(1, Math.floor(px / (text * 0.56)) - 1)) + '…')

/** A bar with a rounded end and a square foot on the baseline. */
function bar(x: number, y: number, w: number, h: number, end: 'top' | 'bottom' | 'left' | 'right') {
  const r = Math.min(4, w / 2, h / 2)
  switch (end) {
    case 'top': return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`
    case 'bottom': return `M${x},${y}V${y + h - r}Q${x},${y + h} ${x + r},${y + h}H${x + w - r}Q${x + w},${y + h} ${x + w},${y + h - r}V${y}Z`
    case 'right': return `M${x},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h - r}Q${x + w},${y + h} ${x + w - r},${y + h}H${x}Z`
    case 'left': return `M${x + w},${y}H${x + r}Q${x},${y} ${x},${y + r}V${y + h - r}Q${x},${y + h} ${x + r},${y + h}H${x + w}Z`
  }
}

const Svg = ({ width, height, text, children }: { width: number; height: number; text: number; children: React.ReactNode }) => (
  // Positions are mirrored by hand for right-to-left pages, so the drawing itself always runs left to right.
  <svg viewBox={`0 0 ${width} ${height}`} width="100%" height={height} style={{ direction: 'ltr', display: 'block' }} fontSize={text} role="img">{children}</svg>
)

function Columns({ text, points, colors, names, say, width, height, rtl, lang, showValues, kind }: Props & { kind: 'bar' | 'stacked' | 'line' | 'area' }) {
  const stacked = kind === 'stacked'
  const tops = points.map((p) => (stacked ? p.values.reduce((a, b) => a + Math.max(b, 0), 0) : Math.max(...p.values)))
  const lows = points.map((p) => (stacked ? p.values.reduce((a, b) => a + Math.min(b, 0), 0) : Math.min(...p.values)))
  const scale = ticks(Math.min(...lows), Math.max(...tops), 4)
  const gutter = Math.max(...scale.map((t) => guess(compact(t, lang), text))) + 10
  const top = text + 5, bottom = height - text - 9
  const lo = scale[0], hi = scale[scale.length - 1]
  const y = (v: number) => bottom - ((v - lo) / (hi - lo)) * (bottom - top)
  const band = (width - gutter - 6) / points.length
  const mid = (i: number) => { const x = gutter + band * (i + 0.5); return rtl ? width - x : x }
  const every = Math.ceil(Math.max(...points.map((p) => Math.min(guess(p.label, text), text * 8))) / Math.max(band - 6, 1))
  // Values above the columns shrink to the width of a column, and are left out when they would be unreadable.
  const valueText = Math.min(text, (text * (band - 4)) / Math.max(...tops.map((v) => guess(compact(v, lang), text))))
  const labelled = showValues && points.length <= 14 && valueText >= 7
  const s = colors.length
  const thick = Math.min(24, (band * 0.7) / (stacked ? 1 : s))
  const path = (k: number) => points.map((p, i) => `${i ? 'L' : 'M'}${mid(i)},${y(p.values[k])}`).join('')

  return (
    <Svg width={width} height={height} text={text}>
      {scale.map((t) => (
        <g key={t}>
          <line x1={rtl ? 6 : gutter} x2={rtl ? width - gutter : width - 6} y1={y(t)} y2={y(t)} stroke={t === 0 ? AXIS : GRID} />
          <text x={rtl ? width - gutter + 6 : gutter - 6} y={y(t) + text * 0.36} textAnchor={rtl ? 'start' : 'end'} fill={SOFT}>{compact(t, lang)}</text>
        </g>
      ))}
      {points.map((p, i) => i % every === 0 && (
        <text key={i} x={mid(i)} y={height - 5} textAnchor="middle" fill={SOFT}>{cut(p.label, Math.max(band * every - 6, 24), text)}</text>
      ))}

      {kind === 'bar' && points.map((p, i) => p.values.map((v, k) => {
        const slot = rtl ? s - 1 - k : k
        const x = mid(i) - (thick * s) / 2 + slot * thick + 1
        const h = Math.abs(y(v) - y(0))
        return v !== 0 && (
          <path key={`${i}-${k}`} d={bar(x, Math.min(y(v), y(0)), Math.max(thick - 2, 1), h, v > 0 ? 'top' : 'bottom')} fill={colors[k]}>
            <title>{`${p.label} · ${names[k]}: ${say(v)}`}</title>
          </path>
        )
      }))}
      {stacked && points.map((p, i) => {
        let up = 0, down = 0
        const last = p.values.findLastIndex((v) => v > 0)
        return p.values.map((v, k) => {
          if (v === 0) return null
          const from = v > 0 ? up : down
          if (v > 0) up += v
          else down += v
          const a = y(from), b = y(from + v)
          const h = Math.max(Math.abs(a - b) - 2, 0.5), x = mid(i) - thick / 2
          return (
            <path key={`${i}-${k}`} fill={colors[k]} d={k === last ? bar(x, Math.min(a, b), thick, h, 'top') : `M${x},${Math.min(a, b)}h${thick}v${h}h${-thick}Z`}>
              <title>{`${p.label} · ${names[k]}: ${say(v)}`}</title>
            </path>
          )
        })
      })}
      {(kind === 'line' || kind === 'area') && colors.map((c, k) => (
        <g key={k}>
          {kind === 'area' && points.length > 1 && <path d={`${path(k)}L${mid(points.length - 1)},${y(0)}L${mid(0)},${y(0)}Z`} fill={c} opacity={0.1} />}
          <path d={path(k)} fill="none" stroke={c} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          {points.map((p, i) => (
            <circle key={i} cx={mid(i)} cy={y(p.values[k])} r={points.length <= 31 ? 4 : 2} fill={c} stroke="#fff" strokeWidth={2}>
              <title>{`${p.label} · ${names[k]}: ${say(p.values[k])}`}</title>
            </circle>
          ))}
        </g>
      ))}
      {labelled && (s === 1 || stacked) && points.map((_, i) => (
        <text key={i} x={mid(i)} y={y(Math.max(tops[i], 0)) - 6} textAnchor="middle" fontSize={valueText} fill={INK}>{compact(tops[i], lang)}</text>
      ))}
    </Svg>
  )
}

function Bars({ text, points, colors, names, say, width, height, rtl, lang, showValues }: Props) {
  const all = points.flatMap((p) => p.values)
  const scale = ticks(Math.min(...all), Math.max(...all), 4)
  const lo = scale[0], hi = scale[scale.length - 1]
  const side = Math.min(Math.max(...points.map((p) => guess(p.label, text))) + 12, width * 0.35)
  const end = text * 4.4, bottom = height - (showValues ? 4 : text + 7)
  const x = (v: number) => { const at = side + ((v - lo) / (hi - lo)) * (width - side - end); return rtl ? width - at : at }
  const band = bottom / points.length
  const s = colors.length
  const thick = Math.min(24, (band * 0.7) / s)

  return (
    <Svg width={width} height={height} text={text}>
      {!showValues && scale.map((t) => (
        <g key={t}>
          <line x1={x(t)} x2={x(t)} y1={0} y2={bottom} stroke={GRID} />
          <text x={x(t)} y={height - 4} textAnchor="middle" fill={SOFT}>{compact(t, lang)}</text>
        </g>
      ))}
      <line x1={x(0)} x2={x(0)} y1={0} y2={bottom} stroke={AXIS} />
      {points.map((p, i) => (
        <g key={i}>
          <text x={rtl ? width - side + 8 : side - 8} y={band * (i + 0.5) + text * 0.36} textAnchor={rtl ? 'start' : 'end'} fill={INK}>{cut(p.label, side - 12, text)}</text>
          {p.values.map((v, k) => {
            const top = band * (i + 0.5) - (thick * s) / 2 + k * thick + 1
            const grows = (v > 0) !== rtl
            return (
              <g key={k}>
                {v !== 0 && <path d={bar(Math.min(x(v), x(0)), top, Math.abs(x(v) - x(0)), Math.max(thick - 2, 1), grows ? 'right' : 'left')} fill={colors[k]}>
                  <title>{`${p.label} · ${names[k]}: ${say(v)}`}</title>
                </path>}
                {showValues && thick >= 9 && <text x={x(v) + (grows ? 5 : -5)} y={top + thick / 2 + text * 0.28} textAnchor={grows ? 'start' : 'end'} fill={INK}>{compact(v, lang)}</text>}
              </g>
            )
          })}
        </g>
      ))}
    </Svg>
  )
}

function Round({ text, points, say, width, height, rtl, lang, donut }: Props & { donut: boolean }) {
  const sorted = points.map((p) => ({ label: p.label, value: Math.max(p.values[0], 0) })).filter((p) => p.value > 0).sort((a, b) => b.value - a.value)
  // The legend has a line for each slice, so small slices are joined when the lines would not fit.
  const most = Math.max(2, Math.min(MAX_SLICES, Math.floor(height / (text * 1.5 + 4)) - 1))
  const rest = sorted.slice(most)
  const slices = rest.length > 1
    ? [...sorted.slice(0, most), { label: lang === 'ar' ? 'أخرى' : 'Other', value: aggregate(rest, 'value', 'SUM')! }]
    : sorted
  const paint = (i: number) => (rest.length > 1 && i === most ? '#9c9c9c' : SERIES_COLORS[i])
  const total = aggregate(slices, 'value', 'SUM')!
  const size = Math.max(height - 4, 40), r = size / 2 - 1, hole = donut ? r * 0.6 : 0
  const share = (v: number) => format(v / total, 'percent', lang).replace(/([.,٫]\d)\d/, '$1')

  // The legend keeps its three columns in view: its text shrinks when the drawing would get less than 60 pixels.
  const letters = Math.max(...slices.map((p) => Math.min(p.label.length, 18) + say(p.value).length)) + 5
  const legendText = Math.min(text, Math.max(7, (width - 60 - 55) / (letters * 0.56)))

  let turn = 0
  const arc = (value: number) => {
    const at = (a: number, d: number) => `${size / 2 + d * Math.sin(a) * (rtl ? -1 : 1)},${size / 2 - d * Math.cos(a)}`
    const from = turn * 2 * Math.PI
    turn += value / total
    // A full circle cannot be one arc, so it stops just short.
    const to = Math.min(turn * 2 * Math.PI, from + 2 * Math.PI - 0.0001)
    const big = to - from > Math.PI ? 1 : 0, out = rtl ? 0 : 1, back = 1 - out
    return hole
      ? `M${at(from, r)}A${r},${r} 0 ${big} ${out} ${at(to, r)}L${at(to, hole)}A${hole},${hole} 0 ${big} ${back} ${at(from, hole)}Z`
      : `M${size / 2},${size / 2}L${at(from, r)}A${r},${r} 0 ${big} ${out} ${at(to, r)}Z`
  }

  if (slices.length === 0) return <div className="pd-empty">{lang === 'ar' ? 'لا توجد بيانات' : 'No data'}</div>
  return (
    <div className="pd-round">
      <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size} role="img">
        {slices.map((p, i) => (
          <path key={i} d={arc(p.value)} fill={paint(i)} stroke="#fff" strokeWidth={slices.length > 1 ? 2 : 0}>
            <title>{`${p.label}: ${say(p.value)}`}</title>
          </path>
        ))}
      </svg>
      <table className="pd-round-legend" style={{ fontSize: legendText }}><tbody>
        {slices.map((p, i) => (
          <tr key={i}>
            <td className={p.label.length <= 18 ? 'pd-whole' : undefined}><i style={{ background: paint(i) }} />{p.label}</td>
            <td>{say(p.value)}</td><td>{share(p.value)}</td>
          </tr>
        ))}
      </tbody></table>
    </div>
  )
}
