import { useLayoutEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { Data } from './print-designs/data'
import { marginsOf, pageSize, type Design } from './print-designs/model'
import { fontFamily } from './print-designs/renderer/fonts'
import { backgroundBox, backgroundSource, faded, imageRatio } from './print-designs/renderer/pageLook'
import { DesignProvider, SectionBlocks, Watermark } from './print-designs/renderer/Renderer'

declare global {
  interface Window { __PRINT__?: { design: Design; data: Data }; __PRINT_STATE__?: string }
}

const pageStyle = document.createElement('style')
/** The body has the width of the printed area, so what is measured here is what gets printed. */
function setPage({ page, theme }: Design, height: number, background = '') {
  const m = marginsOf(page), [w, h] = pageSize(page)
  pageStyle.textContent = `
    @page { size: ${w}mm ${height}mm; margin: ${m.top}mm ${m.right}mm ${m.bottom}mm ${m.left}mm;
      ${h && page.pageNumbers ? `@bottom-center { content: counter(page) " / " counter(pages); font: ${theme.sizes?.pageNumber ?? 8}pt ${fontFamily(theme.font)}; color: #667085; }` : ''} }
    @page ${page.background?.firstOnly ? ':first' : ''} { ${background} }
    body { margin: 0; width: ${w - m.left - m.right}mm; }`
}

/** Only the page box itself reaches into the margins, and its background starts at the printed area. */
async function pageBackground(design: Design, data: Data): Promise<string> {
  const src = backgroundSource(design, data), ratio = src && (await imageRatio(src))
  const picture = src && ratio && (await faded(src, design.page.background!.opacity))
  if (!picture) return ''
  const b = backgroundBox(design.page, ratio), m = marginsOf(design.page)
  return `background: url(${JSON.stringify(picture)}) ${b.x - m.left}mm ${b.y - m.top}mm / ${b.w}mm ${b.h}mm no-repeat;`
}

/** PDF readers stop at 200 inches. A longer roll continues on a second page. */
const LONGEST_MM = 5000

/** A roll has one page. Its length is known only after everything is drawn. */
function Roll({ design, data }: { design: Design; data: Data }) {
  const all = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    let live = true
    void loaded(design).then(() => requestAnimationFrame(() => requestAnimationFrame(() => {
      if (!live) return
      const margins = marginsOf(design.page)
      const content = (all.current!.getBoundingClientRect().height * 25.4) / 96
      // One spare millimetre, so that rounding never pushes the last line to a second page.
      setPage(design, Math.min(Math.ceil(content + margins.top + margins.bottom) + 1, LONGEST_MM))
      requestAnimationFrame(() => { window.__PRINT_STATE__ = 'ready' })
    })))
    return () => { live = false }
  }, [design])
  // The box keeps the margins of its blocks inside, or they would be missing from the measured height.
  return <DesignProvider design={design} data={data}><div ref={all} style={{ display: 'flow-root', position: 'relative' }}><SectionBlocks section="header" /><SectionBlocks section="body" /><SectionBlocks section="footer" /><Watermark place={{}} /></div></DesignProvider>
}

/** Measuring starts the font downloads. Page numbers are outside the document, so their digits are asked for by name. */
function loaded({ theme }: Design) {
  document.body.getBoundingClientRect()
  return Promise.all([
    document.fonts.load(`8pt ${fontFamily(theme.font)}`, '0123456789 /').then(() => document.fonts.ready),
    ...[...document.images].map((i) => i.decode().catch(() => undefined)),
  ])
}

function PrintPage({ design, data }: { design: Design; data: Data }) {
  const footer = useRef<HTMLDivElement>(null)
  const [space, setSpace] = useState(0)

  useLayoutEffect(() => {
    let live = true
    void Promise.all([pageBackground(design, data), loaded(design)]).then(([background]) => {
      if (!live) return
      setPage(design, pageSize(design.page)[1]!, background)
      setSpace(footer.current!.offsetHeight)
      // Two frames: one for the new footer space, one for the charts that measure themselves.
      requestAnimationFrame(() => requestAnimationFrame(() => { window.__PRINT_STATE__ = 'ready' }))
    })
    return () => { live = false }
  }, [design, data])

  return (
    <DesignProvider design={design} data={data}>
      <table className="pd-paper">
        <thead><tr><td><SectionBlocks section="header" /></td></tr></thead>
        <tbody><tr><td><SectionBlocks section="body" /></td></tr></tbody>
        <tfoot><tr><td style={{ height: space }} /></tr></tfoot>
      </table>
      <div className="pd-print-footer" ref={footer}><SectionBlocks section="footer" /></div>
      <Watermark place={{ position: 'fixed', top: 0, left: 0 }} />
    </DesignProvider>
  )
}

const payload = window.__PRINT__
if (!payload) window.__PRINT_STATE__ = 'no data was given'
else {
  window.addEventListener('error', (e) => { window.__PRINT_STATE__ = e.message })
  const { page } = payload.design
  const height = pageSize(page)[1]
  setPage(payload.design, height ?? LONGEST_MM)
  document.head.append(pageStyle)
  document.title = page.language === 'en' ? 'Document' : 'مستند'
  createRoot(document.getElementById('root')!, { onUncaughtError: (e) => { window.__PRINT_STATE__ = String(e) } }).render(height ? <PrintPage {...payload} /> : <Roll {...payload} />)
}
