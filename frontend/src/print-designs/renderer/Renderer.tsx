import { QRCodeSVG } from 'qrcode.react'
import { createContext, Fragment, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { barPath, encode, QUIET } from '../barcode'
import { aggregate, get, groupBy, holds, isEmpty, rowsOf, withCalculated, type Data, type Row } from '../data'
import { format, pick, type Lang } from '../format'
import { marginsOf, pageSize, SECTIONS, type Align, type Block, type BlockOf, type Design, type FreeItem, type Label, type Section, type TableColumn } from '../model'
import { piecesOf, tokensOf } from '../tokens'
import { Chart } from './Chart'
import { blockText, chartText, documentText, fontFamily } from './fonts'
import { backgroundBox, backgroundSource, fitTurned, imageRatio } from './pageLook'
import { tableLook } from './tableLook'
import './renderer.css'

/** The designer passes these to make the same output selectable and draggable. Printing passes none. */
export type EditHooks = {
  block: (block: Block, content: ReactNode) => ReactNode
  list: (listId: string, blocks: Block[], content: ReactNode) => ReactNode
  freeItem: (parent: BlockOf<'free'>, item: FreeItem, content: ReactNode) => ReactNode
  maxRows: number
}

type Context = { design: Design; data: Data; lang: Design['page']['language']; one: Lang; rtl: boolean; primary: string; currency?: string; edit?: EditHooks }
const RenderContext = createContext<Context>(null!)

export function DesignProvider({ design, data, edit, children }: { design: Design; data: Data; edit?: EditHooks; children: ReactNode }) {
  const full = useMemo(() => withCalculated(design, data), [design, data])
  const primary = design.theme.primary === 'brand' ? full.brand?.primary ?? '#465fff' : design.theme.primary
  const lang = design.page.language
  const [width, height] = pageSize(design.page)
  const value: Context = {
    design, data: full, lang, one: lang === 'en' ? 'en' : 'ar', rtl: design.page.direction === 'rtl', primary, currency: full.currency, edit,
  }
  return (
    <RenderContext value={value}>
      <div className={`pd-root ${width <= 120 ? 'pd-narrow' : ''} ${height ? '' : 'pd-roll'}`} dir={design.page.direction} lang={value.one} style={{ ...documentText(design.theme), '--pd-primary': primary } as CSSProperties}>
        {children}
      </div>
    </RenderContext>
  )
}

/** One tall sheet for the screen. Only the PDF has real page breaks. */
export function ScreenPage({ design, data, edit }: { design: Design; data: Data; edit?: EditHooks }) {
  const [w, h] = pageSize(design.page), m = marginsOf(design.page)
  return (
    <DesignProvider design={design} data={data} edit={edit}>
      <div className="pd-sheet" style={{ width: `${w}mm`, minHeight: h && `${h}mm`, padding: `${m.top}mm ${m.right}mm ${m.bottom}mm ${m.left}mm` }}>
        <Background />
        {SECTIONS.map((s) => <div key={s} className={`pd-${s}`}><SectionBlocks section={s} /></div>)}
        <Watermark place={{ position: 'absolute', top: `${m.top}mm`, left: `${m.left}mm` }} />
      </div>
    </DesignProvider>
  )
}

/** The picture behind the first page on the screen. In the PDF, print.tsx puts it behind every page. */
function Background() {
  const { design, data } = useContext(RenderContext)
  const src = backgroundSource(design, data)
  const [loaded, setLoaded] = useState<{ src: string; ratio?: number }>()
  useEffect(() => {
    let live = true
    if (src) void imageRatio(src).then((ratio) => { if (live) setLoaded({ src, ratio }) })
    return () => { live = false }
  }, [src])
  if (!src || loaded?.src !== src || !loaded.ratio) return null
  const [w, h] = pageSize(design.page), b = backgroundBox(design.page, loaded.ratio)
  return (
    <div className="pd-background" style={{ width: `${w}mm`, height: `${h}mm`, opacity: design.page.background!.opacity / 100 }}>
      <img src={src} alt="" style={{ left: `${b.x}mm`, top: `${b.y}mm`, width: `${b.w}mm`, height: `${b.h}mm` }} />
    </div>
  )
}

/** Fills the printed area of a page. A roll has no fixed height, so there it fills the box around the content. */
export function Watermark({ place }: { place: CSSProperties }) {
  const { design, data, lang, primary, edit } = useContext(RenderContext)
  const area = useRef<HTMLDivElement>(null), text = useRef<HTMLSpanElement>(null)
  const { page, theme } = design, mark = page.watermark
  const words = mark ? pick(mark.text, lang) : ''
  const met = !mark?.visibleWhen || holds(get(data, mark.visibleWhen.path), mark.visibleWhen)
  const drawn = !!mark && words !== '' && (met || !!edit)
  const [w, h] = pageSize(page), m = marginsOf(page)
  const angle = mark?.angle ?? 0, size = mark?.size

  useLayoutEffect(() => {
    if (!drawn) return
    let live = true
    const fit = () => {
      const box = area.current, el = text.current
      if (!live || !box || !el) return
      if (size) { el.style.fontSize = `${size}pt`; return }
      el.style.fontSize = '100px'
      el.style.fontSize = `${100 * fitTurned({ w: el.offsetWidth, h: el.offsetHeight }, { w: box.offsetWidth, h: box.offsetHeight }, angle)}px`
    }
    fit()
    void document.fonts.load(`700 100px ${fontFamily(theme.font)}`, words).then(fit, fit)
    const watch = new ResizeObserver(fit)
    watch.observe(area.current!)
    return () => { live = false; watch.disconnect() }
  }, [drawn, words, angle, size, theme.font])

  if (!drawn) return null
  const box: CSSProperties = h ? { ...place, width: `${w - m.left - m.right}mm`, height: `${h - m.top - m.bottom}mm` }
    : { position: 'absolute', inset: 0 }
  return (
    <div className="pd-watermark" ref={area} style={box}>
      <span ref={text} style={{ color: mark.color === 'brand' ? primary : mark.color ?? '#667085', opacity: (mark.opacity / 100) * (met ? 1 : 0.35), transform: `rotate(${angle}deg)` }}>{words}</span>
    </div>
  )
}

export function SectionBlocks({ section }: { section: Section }) {
  return <BlockList id={section} blocks={useContext(RenderContext).design[section]} />
}

function BlockList({ id, blocks }: { id: string; blocks: Block[] }) {
  const { edit } = useContext(RenderContext)
  const content = blocks.map((b) => <BlockView key={b.id} block={b} />)
  return edit ? edit.list(id, blocks, content) : content
}

function BlockView({ block }: { block: Block }) {
  const ctx = useContext(RenderContext)
  const shown = !block.visibleWhen || holds(get(ctx.data, block.visibleWhen.path), block.visibleWhen)
  if (!ctx.edit) return shown ? <Styled block={block} /> : null
  return ctx.edit.block(block, <div style={shown ? undefined : { opacity: 0.35 }}><Styled block={block} /></div>)
}

function Styled({ block }: { block: Block }) {
  const { primary } = useContext(RenderContext)
  const s = block.style ?? {}
  const color = (c?: string) => (c === 'brand' ? primary : c)
  const style: CSSProperties = {
    ...blockText(s),
    textAlign: s.align,
    color: block.type === 'line' ? undefined : color(s.color),
    background: color(s.background),
    border: s.borderColor && `1px solid ${color(s.borderColor)}`,
    borderRadius: s.borderColor || s.background ? '1.5mm' : undefined,
    padding: s.paddingMm ? `${s.paddingMm}mm` : undefined,
  }
  return <div className={`pd-block pd-${block.type}`} style={style}><Content block={block} /></div>
}

function Text({ label, stacked }: { label: Label; stacked?: boolean }) {
  const { lang } = useContext(RenderContext)
  if (stacked && lang === 'both' && label.ar && label.en && label.ar !== label.en)
    return <><bdi>{label.ar}</bdi><small><bdi>{label.en}</bdi></small></>
  return <>{pick(label, lang)}</>
}

/** Text with its fields filled in. In two languages, each half gets its own dates and words. */
function Filled({ label, align = 'start' }: { label: Label; align?: Align }) {
  const { data, lang, rtl, currency, edit } = useContext(RenderContext)
  const fill = (text: string, one: Lang) => piecesOf(text).map((p, i) => (typeof p === 'string' ? p
    : <bdi key={i}>{format(get(data, p.path), p.format, one, currency) || (edit ? `{${p.path}}` : '')}</bdi>))
  if (lang !== 'both') return <>{fill(pick(label, lang), label[lang] ? lang : lang === 'ar' ? 'en' : 'ar')}</>
  if (!label.ar || !label.en || label.ar === label.en) return <>{fill(label.ar || label.en, label.ar ? 'ar' : 'en')}</>
  if (!tokensOf(label.ar + label.en).length) return <>{pick(label, lang)}</>
  // Sentences with values in them get mixed up on one line, so each language has lines of its own, on the same side of the page.
  const side = align === 'center' ? 'center' : (align === 'start') === rtl ? 'right' : 'left'
  return <><div dir="rtl" style={{ textAlign: side }}>{fill(label.ar, 'ar')}</div><div dir="ltr" style={{ textAlign: side }}>{fill(label.en, 'en')}</div></>
}

function Barcode({ block }: { block: BlockOf<'barcode'> }) {
  const { data, one, edit } = useContext(RenderContext)
  const value = get(data, block.path)
  if (isEmpty(value)) return edit ? <div className="pd-placeholder" style={{ height: `${block.heightMm}mm` }}>{one === 'ar' ? 'باركود' : 'Barcode'}</div> : null
  const code = encode(String(value), block.kind)
  // A value that cannot be bars is still worth reading.
  if (!code) return edit ? <div className="pd-placeholder pd-no-barcode" style={{ height: `${block.heightMm}mm` }}><bdi>{String(value)}</bdi></div> : <bdi>{String(value)}</bdi>
  const width = code.bits.length + 2 * QUIET
  return (
    <div className="pd-bars">
      <svg viewBox={`0 0 ${width} 1`} preserveAspectRatio="none" shapeRendering="crispEdges" role="img" aria-label={code.text} style={{ width: `${width * block.barMm}mm`, height: `${block.heightMm}mm` }}><path d={barPath(code.bits)} /></svg>
      {block.showValue && <div dir="ltr">{code.text}</div>}
    </div>
  )
}

function Shape({ block }: { block: BlockOf<'shape'> }) {
  const { primary } = useContext(RenderContext)
  const color = (c?: string) => (c === 'brand' ? primary : c)
  const line = block.line === 'none' ? undefined : `${block.lineMm ?? 0.3}mm ${block.lineStyle ?? 'solid'} ${color(block.line) ?? 'var(--pd-shape)'}`
  const style: CSSProperties = block.shape === 'vline' ? { width: 0, borderInlineStart: line }
    : { border: line, background: color(block.fill), borderRadius: block.shape === 'ellipse' ? '50%' : block.radiusMm && `${block.radiusMm}mm` }
  return <div className="pd-shape-box" style={{ height: `${block.heightMm}mm`, ...style }} />
}

function Signature({ block }: { block: BlockOf<'signature'> }) {
  const size = { height: `${block.heightMm}mm` }
  const label = <Text label={block.label} />
  const picture = block.dataUrl && <img src={block.dataUrl} alt="" />
  if (block.shape === 'line') return <><div className="pd-sign-line" style={size}>{picture}</div><div>{label}</div></>
  if (picture) return <div className="pd-sign-picture" style={size}>{picture}</div>
  return <div className={`pd-sign-place pd-sign-${block.shape}`} style={block.shape === 'circle' ? { ...size, width: size.height } : size}><span>{label}</span></div>
}

function Pen({ block }: { block: BlockOf<'pen'> }) {
  const { design, lang } = useContext(RenderContext)
  // A receipt has no room for two beside each other.
  const perRow = pageSize(design.page)[1] ? block.perRow : 1
  return (
    <div className="pd-pen-rows" style={{ gridTemplateColumns: `repeat(${perRow}, minmax(0, 1fr))` }}>
      {block.items.map((item, i) => {
        const name = pick(item.label, lang).trim()
        return <div key={i} className="pd-pen-item" style={{ minHeight: `${block.rowMm}mm` }}>{name && <span>{name}:</span>}<i style={{ borderBottomStyle: block.lineStyle ?? 'solid' }} /></div>
      })}
    </div>
  )
}

function Content({ block }: { block: Block }): ReactNode {
  const ctx = useContext(RenderContext)
  const { data, one, currency, edit, primary } = ctx
  const show = (v: unknown, f: Parameters<typeof format>[1]) => format(v, f, one, currency)

  switch (block.type) {
    case 'text':
      return <Filled label={block.text} align={block.style?.align} />
    case 'field': {
      const value = show(get(data, block.path), block.format)
      const name = block.label && pick(block.label, ctx.lang)
      if (block.format === 'words' && ctx.lang === 'both' && value)
        return <>{name && <span className="pd-label">{name}: </span>}<bdi>{value}</bdi><br /><bdi>{format(get(data, block.path), 'words', 'en', currency)}</bdi></>
      return <>{name && <span className="pd-label">{name}: </span>}<bdi>{value || (edit ? `{${block.path}}` : '')}</bdi></>
    }
    case 'image': {
      const src = block.source === 'brand.logo' ? data.brand?.logo : block.dataUrl
      if (!src) return edit ? <div className="pd-placeholder" style={{ height: `${block.heightMm}mm` }}>{one === 'ar' ? 'الشعار' : 'Logo'}</div> : null
      return <img src={src} alt="" style={{ height: `${block.heightMm}mm` }} />
    }
    case 'table': return <Table block={block} />
    case 'totals': return <Totals block={block} />
    case 'columns':
      return block.columns.map((c, i) => (
        <div key={i} style={{ flex: `${c.weight} 1 0`, minWidth: 0 }}><BlockList id={`${block.id}:${i}`} blocks={c.blocks} /></div>
      ))
    case 'free':
      return (
        <div className="pd-free-area" style={{ height: `${block.heightMm}mm` }}>
          {block.items.map((item) => {
            const content = <BlockView block={item.block} />
            return edit ? <Fragment key={item.block.id}>{edit.freeItem(block, item, content)}</Fragment>
              : <div key={item.block.id} className="pd-free-item" style={freeStyle(item)}>{content}</div>
          })}
        </div>
      )
    case 'chart':
      return <Chart block={block} rows={rowsOf(data, block.path)} lang={ctx.lang} rtl={ctx.rtl} primary={primary} currency={currency} text={chartText(ctx.design.theme, block.style)} />
    case 'kpi':
      return (
        <>
          <div className="pd-kpi-label"><Text label={block.label} /></div>
          <div className="pd-kpi-value"><bdi>{show(aggregate(rowsOf(data, block.path), block.value, block.agg), block.format)}</bdi></div>
        </>
      )
    case 'pivot': return <Pivot block={block} />
    case 'spacer': return <div style={{ height: `${block.heightMm}mm` }} />
    case 'line': {
      const c = block.style?.color
      return <hr style={{ borderColor: c === 'brand' ? primary : c ?? '#d0d5dd' }} />
    }
    case 'qr': {
      const value = get(data, block.path)
      return isEmpty(value) ? null : <QRCodeSVG value={String(value)} style={{ width: `${block.sizeMm}mm`, height: `${block.sizeMm}mm` }} level="M" />
    }
    case 'barcode': return <Barcode block={block} />
    case 'shape': return <Shape block={block} />
    case 'signature': return <Signature block={block} />
    case 'pen': return <Pen block={block} />
    case 'pageBreak': return edit ? <div className="pd-break-mark">{one === 'ar' ? 'صفحة جديدة' : 'New page'}</div> : null
  }
}

export const freeStyle = (i: FreeItem): CSSProperties => ({ insetInlineStart: `${i.x}mm`, top: `${i.y}mm`, width: `${i.w}mm`, height: `${i.h}mm` })

const unbroken = (c: { path: string; format: string }) => (c.path === '#' || c.format !== 'text' ? 'pd-whole' : undefined)

function useTable(block: BlockOf<'table' | 'totals' | 'pivot'>, className: string) {
  const { primary, design } = useContext(RenderContext)
  const look = tableLook(block.look, primary, !pageSize(design.page)[1])
  return { className: `${className} ${look.className}`, style: look.style }
}

function Totals({ block }: { block: BlockOf<'totals'> }) {
  const { data, one, currency } = useContext(RenderContext)
  return (
    <table {...useTable(block, 'pd-totals-table')}><tbody>
      {block.rows.map((r, i) => (
        <tr key={i} className={r.strong ? 'pd-strong' : undefined}><th><Text label={r.label} /></th><td><bdi>{format(get(data, r.path), r.format, one, currency)}</bdi></td></tr>
      ))}
    </tbody></table>
  )
}

function Table({ block }: { block: BlockOf<'table'> }) {
  const { data, one, currency, edit } = useContext(RenderContext)
  const table = useTable(block, 'pd-data')
  const all = rowsOf(data, block.path)
  const rows = edit ? all.slice(0, edit.maxRows) : all
  const cols = block.columns
  const weight = cols.reduce((s, c) => s + c.weight, 0)
  const groups = block.groupBy ?? []
  const hasTotals = cols.some((c) => c.total && c.total !== 'NONE')
  const firstTotal = cols.findIndex((c) => c.total && c.total !== 'NONE')
  let number = 0

  const cell = (c: TableColumn, v: unknown) => format(v, c.format, one, currency)
  const totalCells = (list: Row[], title: string) => (
    <>
      {firstTotal > 0 && <td colSpan={firstTotal}>{title}</td>}
      {cols.slice(Math.max(firstTotal, 0)).map((c, i) => (
        <td key={i} className={unbroken(c)} style={{ textAlign: c.align }}>
          {c.total && c.total !== 'NONE' ? <bdi>{format(aggregate(list, c.path, c.total), c.total === 'COUNT' ? 'number' : c.format, one, currency)}</bdi> : null}
        </td>
      ))}
    </>
  )

  const line = (row: Row, key: string) => {
    number++
    const rules = (block.rules ?? []).filter((r) => holds(row[r.path], r))
    const whole = rules.findLast((r) => r.target === 'row')
    return (
      <tr key={key} className={block.striped && number % 2 === 0 ? 'pd-stripe' : undefined} style={whole && { color: whole.color, background: whole.background }}>
        {cols.map((c, i) => {
          const own = rules.findLast((r) => r.target === 'cell' && r.path === c.path)
          return <td key={i} className={unbroken(c)} style={{ textAlign: c.align, color: own?.color, background: own?.background }}><bdi>{c.path === '#' ? number : cell(c, row[c.path])}</bdi></td>
        })}
      </tr>
    )
  }

  const level = (list: Row[], depth: number, key: string): ReactNode[] =>
    depth === groups.length ? list.map((r, i) => line(r, `${key}-${i}`))
      : groupBy(list, groups[depth]).flatMap(([name, inner], i) => {
          const k = `${key}-${depth}.${i}`
          const title = name || '—'
          return [
            <tr key={`${k}h`} className={`pd-group pd-group-${depth}`}><td colSpan={cols.length}>{title}</td></tr>,
            ...level(inner, depth + 1, k),
            hasTotals && <tr key={`${k}f`} className="pd-subtotal">{totalCells(inner, `${one === 'ar' ? 'إجمالي' : 'Total'} ${title}`)}</tr>,
          ]
        })

  return (
    <table {...table}>
      <colgroup>{cols.map((c, i) => <col key={i} style={{ width: `${(c.weight / weight) * 100}%` }} />)}</colgroup>
      <thead><tr>{cols.map((c, i) => <th key={i} style={{ textAlign: c.align }}><Text label={c.label} stacked /></th>)}</tr></thead>
      <tbody>
        {level(rows, 0, 'r')}
        {rows.length === 0 && <tr><td colSpan={cols.length} className="pd-empty">{one === 'ar' ? 'لا توجد بيانات' : 'No data'}</td></tr>}
        {rows.length < all.length && <tr><td colSpan={cols.length} className="pd-empty">{one === 'ar' ? `و ${all.length - rows.length} صفاً آخر` : `and ${all.length - rows.length} more rows`}</td></tr>}
        {hasTotals && rows.length > 0 && <tr className="pd-grand">{totalCells(all, one === 'ar' ? 'الإجمالي العام' : 'Grand total')}</tr>}
      </tbody>
    </table>
  )
}

function Pivot({ block }: { block: BlockOf<'pivot'> }) {
  const { data, one, currency } = useContext(RenderContext)
  const table = useTable(block, 'pd-data pd-pivot-table')
  const rows = rowsOf(data, block.path)
  const columns = groupBy(rows, block.column).map(([k]) => k).sort((a, b) => a.localeCompare(b, one, { numeric: true }))
  const show = (list: Row[]) => (list.length === 0 ? '' : format(aggregate(list, block.value, block.agg), block.agg === 'COUNT' ? 'number' : block.format, one, currency))
  const inColumn = (list: Row[], c: string) => list.filter((r) => (isEmpty(r[block.column]) ? '' : String(r[block.column])) === c)
  const total = one === 'ar' ? 'الإجمالي' : 'Total'
  return (
    <table {...table}>
      <thead><tr><th><Text label={block.label} /></th>{columns.map((c) => <th key={c}>{c || '—'}</th>)}<th>{total}</th></tr></thead>
      <tbody>
        {groupBy(rows, block.row).map(([name, list]) => (
          <tr key={name}><th>{name || '—'}</th>{columns.map((c) => <td key={c}><bdi>{show(inColumn(list, c))}</bdi></td>)}<td className="pd-strong"><bdi>{show(list)}</bdi></td></tr>
        ))}
        <tr className="pd-grand"><th>{total}</th>{columns.map((c) => <td key={c}><bdi>{show(inColumn(rows, c))}</bdi></td>)}<td><bdi>{show(rows)}</bdi></td></tr>
      </tbody>
    </table>
  )
}
