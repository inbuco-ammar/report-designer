import { useEffect, useRef, useState } from 'react'
import type { Data } from '../data'
import { pageSize, type Design } from '../model'
import { ScreenPage } from '../renderer/Renderer'

/** A page made smaller where there is no room for all of its width. Below `least` it scrolls instead, or nobody could read it. */
export function FitPage({ design, data, least = 0 }: { design: Design; data: Data; least?: number }) {
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  useEffect(() => {
    const watch = new ResizeObserver(([e]) => setWidth(e.contentRect.width))
    watch.observe(box.current!)
    return () => watch.disconnect()
  }, [])
  return (
    <div ref={box} className="min-w-0">
      {width > 0 && <div className="mx-auto w-fit shadow-xl" style={{ zoom: Math.max(least, Math.min(1, width / (pageSize(design.page)[0] * (96 / 25.4)))) }}><ScreenPage design={design} data={data} /></div>}
    </div>
  )
}
