import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { marginsOf, pageSize } from '../model'
import { useDesigner } from './store'
import { find } from './tree'
import { useLive } from './view'

const PX_PER_MM = 96 / 25.4
const THICK = 6

/**
 * Rulers in millimetres. The horizontal one starts at the margin where reading starts, so it shows the X of free items.
 * The vertical one starts at the free area being worked in, or else at the top margin.
 */
export function Rulers({ zoom }: { zoom: number }) {
  const design = useDesigner((s) => s.design)
  const selected = useDesigner((s) => s.selected)
  const live = useLive((s) => (selected ? s.boxes[selected] : undefined))
  const side = useRef<HTMLDivElement>(null)
  const [tall, setTall] = useState({ height: 0, top: 0 })
  const [width] = pageSize(design.page), m = marginsOf(design.page)
  const rtl = design.page.direction === 'rtl'

  const f = selected ? find(design, selected) : undefined
  const area = f?.free?.parent ?? (f?.block.type === 'free' ? f.block : undefined)
  const box = live ?? f?.free?.item
  const pad = area?.style?.paddingMm ?? 0

  const measure = () => {
    const sheet = side.current?.parentElement?.querySelector('.pd-sheet')
    if (!sheet) return
    const page = sheet.getBoundingClientRect(), scale = PX_PER_MM * zoom
    const el = area && sheet.querySelector(`[data-block="${area.id}"] .pd-free-area`)
    const next = { height: Math.round(page.height / scale), top: el ? Math.round(((el.getBoundingClientRect().top - page.top) / scale) * 10) / 10 : m.top }
    setTall((old) => (old.height === next.height && old.top === next.top ? old : next))
  }
  useLayoutEffect(measure)
  useEffect(() => {
    const sheet = side.current?.parentElement?.querySelector('.pd-sheet')
    if (!sheet) return
    // Late data, pictures and fonts change the height without a change of the design.
    const watch = new ResizeObserver(measure)
    watch.observe(sheet)
    return () => watch.disconnect()
  })

  const start = rtl ? width - m.right : m.left, way = rtl ? -1 : 1
  return (
    <>
      <div className="ruler ruler-x" aria-hidden>
        <svg viewBox={`0 0 ${width} ${THICK}`} style={{ width: `${width}mm`, height: `${THICK}mm` }}>
          {box && <rect x={start + way * (box.x + pad) - (rtl ? box.w : 0)} width={box.w} height={THICK} className="ruler-mark" />}
          <Ticks from={start} way={way} length={width} />
        </svg>
      </div>
      <div className="ruler ruler-y" aria-hidden ref={side}>
        <svg viewBox={`0 0 ${THICK} ${tall.height}`} style={{ width: `${THICK}mm`, height: `${tall.height}mm` }}>
          {box && <rect y={tall.top + box.y} width={THICK} height={box.h} className="ruler-mark" />}
          <Ticks from={tall.top} way={1} length={tall.height} upright />
        </svg>
      </div>
    </>
  )
}

function Ticks({ from, way, length, upright }: { from: number; way: number; length: number; upright?: boolean }) {
  const first = way > 0 ? -Math.floor(from) : -Math.floor(length - from), last = way > 0 ? Math.floor(length - from) : Math.floor(from)
  let line = ''
  const numbers = []
  for (let n = first; n <= last; n++) {
    const at = from + way * n
    const size = n % 10 === 0 ? 2.2 : n % 5 === 0 ? 1.5 : 0.8
    line += upright ? `M${THICK} ${at}h${-size}` : `M${at} ${THICK}v${-size}`
    if (n % 10 === 0) numbers.push(<text key={n} x={upright ? 1.9 : at} y={upright ? at : 2.9} dy={upright ? 0.9 : 0} textAnchor="middle">{n}</text>)
  }
  return <><path d={line} />{numbers}</>
}
