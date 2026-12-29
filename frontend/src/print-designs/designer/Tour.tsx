import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { t, type Key } from '../strings'
import { Button } from '../ui'
import { placeCard } from './place'

/** What a step talks about has `data-tour` with the name of the step. */
const STEPS = ['add', 'edit', 'publish', 'use'] as const
/** What happens to a design after publishing depends on what it is and whose it is. */
export type TourKind = 'invoice' | 'report' | 'general'

/** From an empty page to a design in use, in four steps. A dialog, so nothing behind it changes by accident. */
export function Tour({ kind, phone, onClose }: { kind: TourKind; phone: boolean; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null), card = useRef<HTMLDivElement>(null), next = useRef<HTMLButtonElement>(null)
  const id = useId()
  const [at, setAt] = useState(0)
  const [spot, setSpot] = useState<{ left: number; top: number; width: number; height: number }>()
  const [place, setPlace] = useState({ left: 0, top: 0 })
  const step = STEPS[at], last = at === STEPS.length - 1

  useEffect(() => { dialog.current!.showModal(); next.current!.focus() }, [])

  useLayoutEffect(() => {
    const measure = () => {
      const view = { width: window.innerWidth, height: window.innerHeight }
      const r = document.querySelector(`[data-tour="${step}"]`)?.getBoundingClientRect()
      setSpot(r && { left: r.left - 4, top: r.top - 4, width: r.width + 8, height: r.height + 8 })
      setPlace(placeCard(r ?? { left: view.width / 2, top: view.height / 3, width: 0, height: 0 }, { width: card.current!.offsetWidth, height: card.current!.offsetHeight }, view))
    }
    measure()
    // A frame later, because a narrower window may also swap the panels for buttons.
    let frame = 0
    const again = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(measure) }
    const size = new ResizeObserver(again)
    size.observe(document.documentElement)
    size.observe(card.current!)
    return () => { size.disconnect(); cancelAnimationFrame(frame) }
  }, [step, phone])

  const text: Key = step === 'use' ? `tour.use.${kind}` : phone && step !== 'publish' ? `tour.${step}.touch` : `tour.${step}.text`
  return (
    <dialog ref={dialog} aria-labelledby={`${id}t`} aria-describedby={`${id}d`} onCancel={(e) => { e.preventDefault(); onClose() }}
      className="fixed inset-0 m-0 size-full max-h-none max-w-none overflow-hidden bg-transparent text-ink backdrop:bg-transparent">
      {/* The shadow darkens everything but the thing itself. It does not glide: on a slow device the text would be ahead of it. */}
      <div className={`pointer-events-none absolute rounded-xl shadow-[0_0_0_9999px_rgb(0_0_0/0.6)] ${spot ? 'ring-2 ring-brand' : ''}`} style={spot ?? { left: 0, top: 0, width: 0, height: 0 }} />
      <div ref={card} className="absolute w-80 max-w-[calc(100vw-1.5rem)] rounded-2xl border border-line bg-panel p-4 shadow-2xl" style={place}>
        <div aria-live="polite">
          <p className="mb-1 text-xs text-muted">{t('tourStep', { n: at + 1, of: STEPS.length })}</p>
          <h2 id={`${id}t`} className="mb-1.5 font-semibold">{t(step === 'use' ? `tour.use.${kind}.title` : `tour.${step}`)}</h2>
          <p id={`${id}d`} className="text-sm leading-relaxed">{t(text)}</p>
          {last && <p className="mt-2 text-xs text-muted">{t('tourAgain')}</p>}
        </div>
        <div className="mt-4 flex items-center gap-2">
          {!last && <Button look="ghost" onClick={onClose}>{t('tourSkip')}</Button>}
          <span className="flex-1" />
          {at > 0 && <Button onClick={() => setAt(at - 1)}>{t('tourBack')}</Button>}
          <Button ref={next} look="main" onClick={() => (last ? onClose() : setAt(at + 1))}>{t(last ? 'tourDone' : 'tourNext')}</Button>
        </div>
      </div>
    </dialog>
  )
}
