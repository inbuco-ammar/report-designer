import { useSyncExternalStore } from 'react'
import { create } from 'zustand'
import type { Box, Guides } from './arrange'

type Prefs = {
  rulers: boolean; grid: boolean; guides: boolean
  /** 'fit' makes the page as wide as the room for it, but never larger than it is on paper. */
  zoom: number | 'fit'
  /** The side panels. Without a choice for the blocks it depends on the screen. On a phone both lie over the page and start closed. */
  blocks?: boolean; props: boolean
  /** The tour was finished or skipped, so it does not open by itself any more. */
  toured?: boolean
}
const KEY = 'print-designs.view'

function saved(): Prefs {
  const start: Prefs = { rulers: true, grid: false, guides: true, zoom: 'fit', props: true }
  try { return { ...start, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') } } catch { return start }
}

/** How this person likes to work. Kept in the browser, not in the design. */
export const useView = create<Prefs & { prefer: (p: Partial<Prefs>) => void }>((set, get) => ({
  ...saved(),
  prefer: (p) => {
    set(p)
    try { localStorage.setItem(KEY, JSON.stringify(get())) } catch { /* Private windows may refuse. The choice then lasts until the page closes. */ }
  },
}))

/** True while the window matches, such as '(max-width: 767px)'. */
export const useMedia = (query: string) => useSyncExternalStore((changed) => {
  const m = window.matchMedia(query)
  m.addEventListener('change', changed)
  return () => m.removeEventListener('change', changed)
}, () => window.matchMedia(query).matches)

/** Where boxes are while they are being dragged. The design changes once, at the end. */
export const useLive = create<{ boxes: Record<string, Box>; lead: string | null; guides: Guides }>(() => ({ boxes: {}, lead: null, guides: {} }))
export const stopLive = () => useLive.setState({ boxes: {}, lead: null, guides: {} })
