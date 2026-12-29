import { useQuery } from '@tanstack/react-query'
import { FileText } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { DesignsApi, DesignSummary } from '../api'
import type { Data } from '../data'
import { pageSize, REPORT, SECTIONS } from '../model'
import { ScreenPage } from '../renderer/Renderer'
import { t } from '../strings'

const WIDTH = 96, PX_PER_MM = 96 / 25.4

/**
 * The top of a design as it is now, unpublished changes included. It is loaded once it comes into view,
 * because a long list would otherwise ask for every design, and run every report, at once.
 */
export function DesignThumb({ api, design, sample }: { api: DesignsApi; design: DesignSummary; sample?: Data }) {
  const box = useRef<HTMLDivElement>(null)
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    const watch = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) { setSeen(true); watch.disconnect() } }, { rootMargin: '200px' })
    watch.observe(box.current!)
    return () => watch.disconnect()
  }, [])
  const report = design.documentType === REPORT
  // The revision goes up on every change, so an old picture is never shown for a changed design.
  const key = [api.surface, design.id, design.revision]
  const content = useQuery({ queryKey: ['thumb', ...key], queryFn: async () => (await api.get(design.id)).content, enabled: seen, staleTime: Infinity, retry: false })
  const live = useQuery({ queryKey: ['thumb-data', ...key], queryFn: () => api.reportData(content.data!, undefined, design.id), enabled: seen && report && !!content.data, staleTime: Infinity, retry: false })
  const data = report ? live.data : sample
  const scale = content.data ? WIDTH / (pageSize(content.data.page)[0] * PX_PER_MM) : 1
  const empty = content.data && SECTIONS.every((s) => content.data[s].length === 0)
  return (
    <div ref={box} inert dir="ltr" style={{ width: WIDTH }} className="relative h-28 shrink-0 overflow-hidden rounded-lg border border-line bg-canvas">
      {content.data && data
        // Scaled and not zoomed: zoom would keep very small letters at the browser's smallest size.
        ? <div className="absolute top-0 left-0 w-max origin-top-left" style={{ transform: `scale(${scale})` }}><ScreenPage design={content.data} data={data} /></div>
        : (content.isError || live.isError) && <FileText size={24} className="absolute inset-0 m-auto text-muted" />}
      {/* Without a word, a blank page looks like a picture that did not load. */}
      {empty && data && <span className="absolute inset-0 flex items-center justify-center text-xs text-gray-500">{t('thumbEmpty')}</span>}
    </div>
  )
}
