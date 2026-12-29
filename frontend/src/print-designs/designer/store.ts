import { create } from 'zustand'
import type { Design } from '../model'

type Snapshot = { design: Design; nameAr: string; nameEn: string }
/** 'lock': the admin may lock parts of a general design. 'copy': a tenant's copy, where locked parts stay as they are. */
export type Mode = 'free' | 'lock' | 'copy'
type State = Snapshot & {
  mode: Mode
  /** The block whose properties are shown: the last one of the selection. */
  selected: string | null
  selection: string[]
  past: Snapshot[]; future: Snapshot[]
  /** Goes up on every change. Autosave compares it with what it last sent. */
  edits: number
  load: (s: Snapshot, mode?: Mode) => void
  /** With `add`, the block joins the selection, or leaves it when it was in it. */
  select: (id: string | null, add?: boolean) => void
  selectAll: (ids: string[]) => void
  /** Changes with the same key in quick succession, such as typing, undo as one step. */
  change: (fn: (d: Design) => void, key?: string) => void
  /** Another content altogether, such as an earlier version. One step back undoes it. */
  replace: (design: Design) => void
  rename: (names: { nameAr: string; nameEn: string }) => void
  undo: () => void
  redo: () => void
}

const LIMIT = 100
let lastKey: string | undefined
let lastAt = 0
const picked = (selection: string[]) => ({ selection, selected: selection.at(-1) ?? null })
const shot = (s: State): Snapshot => ({ design: s.design, nameAr: s.nameAr, nameEn: s.nameEn })

export const useDesigner = create<State>((set) => {
  const remember = (s: State, key?: string) => {
    const merge = key !== undefined && key === lastKey && Date.now() - lastAt < 1000
    lastKey = key
    lastAt = Date.now()
    return { past: merge ? s.past : [...s.past.slice(-LIMIT), shot(s)], future: [], edits: s.edits + 1 }
  }
  return {
    mode: 'free', design: null!, nameAr: '', nameEn: '', selected: null, selection: [], past: [], future: [], edits: 0,
    load: (s, mode = 'free') => { lastKey = undefined; set({ ...s, mode, selected: null, selection: [], past: [], future: [], edits: 0 }) },
    select: (id, add) => set((s) => picked(!id ? [] : !add ? [id] : s.selection.includes(id) ? s.selection.filter((x) => x !== id) : [...s.selection, id])),
    selectAll: (ids) => set(picked(ids)),
    change: (fn, key) => set((s) => { const design = structuredClone(s.design); fn(design); return { ...remember(s, key), design } }),
    replace: (design) => set((s) => ({ ...remember(s), ...picked([]), design })),
    rename: (names) => set((s) => ({ ...remember(s, 'name'), ...names })),
    undo: () => set((s) => { lastKey = undefined; const p = s.past.at(-1); return p ? { ...p, past: s.past.slice(0, -1), future: [shot(s), ...s.future], edits: s.edits + 1 } : s }),
    redo: () => set((s) => { lastKey = undefined; const [n, ...future] = s.future; return n ? { ...n, future, past: [...s.past, shot(s)], edits: s.edits + 1 } : s }),
  }
})
