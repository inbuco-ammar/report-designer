import { CircleX, TriangleAlert } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { THINNEST_MM } from '../barcode'
import type { Data } from '../data'
import type { Design, Field } from '../model'
import { t, type Key } from '../strings'
import { Button, Modal } from '../ui'
import { isFrozen } from './actions'
import { checkDesign, type Issue } from './check'
import { describe, reveal } from './Outline'
import { useDesigner } from './store'
import { find } from './tree'
import { useLive } from './view'

const ROOM = 1

/** Measures the page on the screen, with the data that is shown now, for content that does not fit its place. */
function measure(design: Design): Issue[] {
  const issues: Issue[] = []
  const page = document.querySelector('[data-canvas] .pd-sheet')
  page?.querySelectorAll<HTMLElement>('[data-block]').forEach((el) => {
    const id = el.dataset.block!
    const f = find(design, id)
    const content = el.querySelector<HTMLElement>(':scope > div > .pd-block')
    if (!f || !content) return
    const type = f.block.type
    if (f.free) {
      const box = el.parentElement!
      const mm = f.free.item.h / box.offsetHeight
      // A line needs its upper space and its own thickness, not the space under it.
      const height = type === 'line' ? 2.3 / mm : content.offsetHeight
      if (height > box.offsetHeight + ROOM) {
        const need = Math.ceil(height * mm)
        issues.push({
          id, type, level: 'warn', text: 'issue.cut', fix: f.free.item.y + need > 280 ? undefined : (d) => {
            const here = find(d, id)?.free
            if (here) { here.item.h = need; here.parent.heightMm = Math.max(here.parent.heightMm, Math.ceil(here.item.y + need)) }
          },
        })
      }
    }
    if (type === 'barcode' && content.querySelector('.pd-no-barcode')) issues.push({ id, type, level: 'warn', text: 'issue.barcode' })
    const bars = type === 'barcode' && content.querySelector<SVGSVGElement>('.pd-bars svg')
    if (bars && (bars.clientWidth * 25.4) / 96 / bars.viewBox.baseVal.width < THINNEST_MM) issues.push({ id, type, level: 'warn', text: 'issue.thinBars' })
    const wide = content.querySelector<HTMLElement>(':scope > table')
    if (wide && wide.offsetWidth > content.clientWidth + ROOM) issues.push({ id, type, level: 'warn', text: 'issue.wide' })
  })
  return issues
}

/** What is wrong with the design now, a moment after the last change. */
export function useIssues(fields: Field[], data: Data) {
  const design = useDesigner((s) => s.design)
  const dragging = useLive((s) => s.lead !== null)
  const [issues, setIssues] = useState<Issue[]>([])
  const check = useCallback(() => {
    const now = useDesigner.getState().design
    const found = [...checkDesign(now, fields), ...measure(now)].sort((a, b) => Number(b.level === 'error') - Number(a.level === 'error'))
    setIssues(found)
    return found
  }, [fields])
  useEffect(() => {
    if (dragging) return
    const timer = setTimeout(check, 400)
    return () => clearTimeout(timer)
  }, [design, data, dragging, check])
  return { issues, check }
}

export function IssuesDialog({ issues, fields, onClose, onPublish }: { issues: Issue[]; fields: Field[]; onClose: () => void; onPublish?: () => void }) {
  const { design, select, change } = useDesigner()
  const errors = issues.some((i) => i.level === 'error')
  const name = (i: Issue) => {
    if (!i.id || !i.type) return t('pageSettings')
    const b = find(design, i.id)?.block, about = b && describe(b, design, fields)
    return about ? `${t(`block.${i.type}` as Key)}: ${about}` : t(`block.${i.type}` as Key)
  }
  return (
    <Modal title={t('checkDesign')} onClose={onClose} footer={<><Button onClick={onClose}>{t('close')}</Button>{onPublish && <Button look="main" disabled={errors} onClick={onPublish}>{t(issues.length ? 'publishAnyway' : 'publish')}</Button>}</>}>
      {issues.length === 0 ? <p className="text-sm text-good">{t('noIssues')}</p> : (
        <>
          <p className="mb-3 text-sm text-muted">{t(errors ? 'issuesBlock' : 'issuesAdvice')}</p>
          <ul className="divide-y divide-line">
            {issues.map((i, n) => (
              <li key={n} className="flex items-start gap-3 py-3">
                {i.level === 'error' ? <CircleX size={17} className="mt-0.5 shrink-0 text-bad" aria-label={t('error')} /> : <TriangleAlert size={17} className="mt-0.5 shrink-0 text-warn" aria-label={t('warning')} />}
                <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{name(i)}</p><p className="text-sm text-muted">{t(i.text)}</p></div>
                {i.fix && !(i.id && isFrozen(i.id)) && <Button onClick={() => change(i.fix!)}>{t('fixIt')}</Button>}
                {i.id && <Button onClick={() => { select(i.id!); onClose(); reveal(i.id!) }}>{t('showIt')}</Button>}
              </li>
            ))}
          </ul>
        </>
      )}
    </Modal>
  )
}
