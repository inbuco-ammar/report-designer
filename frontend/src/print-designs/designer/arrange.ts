import { marginsOf, pageSize, type BlockOf, type BlockType, type Design } from '../model'

/** Places in a free area, in millimetres. X counts from the side where reading starts. */
export type Box = { x: number; y: number; w: number; h: number }
export type Area = { w: number; h: number }
export type Snap = { guides: boolean; grid: boolean }
export type Guides = { x?: number; y?: number }

export const GRID_MM = 5
/** How near an edge must be to another one to jump to it. */
const NEAR_MM = 1.5

const tenth = (n: number) => Math.round(n * 10) / 10
const clamp = (n: number, lo: number, hi: number) => Math.min(Math.max(n, lo), Math.max(lo, hi))

export function areaOf(design: Design, free: BlockOf<'free'>): Area {
  const m = marginsOf(design.page)
  return { w: tenth(pageSize(design.page)[0] - m.left - m.right - 2 * (free.style?.paddingMm ?? 0)), h: free.heightMm }
}

export function bounds(boxes: Box[]): Box {
  const x = Math.min(...boxes.map((b) => b.x)), y = Math.min(...boxes.map((b) => b.y))
  return { x, y, w: Math.max(...boxes.map((b) => b.x + b.w)) - x, h: Math.max(...boxes.map((b) => b.y + b.h)) - y }
}

/** The size of a block that is new in a free area. */
export function firstBox(type: BlockType, area: Area): Box {
  const [w, h] = ['table', 'chart', 'pivot'].includes(type) ? [90, 40] : type === 'signature' ? [50, 22] : type === 'pen' ? [180, 12] : type === 'barcode' ? [50, 18] : type === 'shape' ? [50, 20] : [50, 10]
  return { x: 0, y: 0, w: Math.min(w, Math.floor(area.w)), h: Math.min(h, area.h) }
}

export const inside = (b: Box, area: Area): Box => ({ ...b, x: tenth(clamp(b.x, 0, area.w - b.w)), y: tenth(clamp(b.y, 0, area.h - b.h)) })

/** Moves a value so that one of the points on it meets the nearest line, or else to the next whole step. */
function meet(value: number, points: number[], lines: number[], snap: Snap): { value: number; line?: number } {
  let best: { value: number; line: number; far: number } | undefined
  if (snap.guides)
    for (const line of lines) for (const p of points) {
      const far = Math.abs(line - (value + p))
      if (far <= NEAR_MM && (!best || far < best.far - 0.001)) best = { value: line - p, line, far }
    }
  if (best) return best
  const step = snap.grid ? GRID_MM : 1
  return { value: Math.round(value / step) * step }
}

const linesX = (others: Box[], area: Area) => [0, area.w / 2, area.w, ...others.flatMap((o) => [o.x, o.x + o.w / 2, o.x + o.w])]
const linesY = (others: Box[], area: Area) => [0, area.h / 2, area.h, ...others.flatMap((o) => [o.y, o.y + o.h / 2, o.y + o.h])]

export function snapMove(b: Box, others: Box[], area: Area, snap: Snap): { box: Box; guides: Guides } {
  const x = meet(b.x, [0, b.w / 2, b.w], linesX(others, area), snap), y = meet(b.y, [0, b.h / 2, b.h], linesY(others, area), snap)
  const box = inside({ ...b, x: x.value, y: y.value }, area)
  // A guide is shown only when the box really ended up on it.
  return { box, guides: { x: Math.abs(box.x - x.value) < 0.06 ? x.line : undefined, y: Math.abs(box.y - y.value) < 0.06 ? y.line : undefined } }
}

export function snapSize(b: Box, others: Box[], area: Area, snap: Snap): { box: Box; guides: Guides } {
  const right = meet(b.x + b.w, [0], linesX(others, area), snap), bottom = meet(b.y + b.h, [0], linesY(others, area), snap)
  const w = clamp(right.value - b.x, 5, area.w - b.x), h = clamp(bottom.value - b.y, 3, area.h - b.y)
  return {
    box: { ...b, w: tenth(w), h: tenth(h) },
    guides: { x: Math.abs(b.x + w - right.value) < 0.06 ? right.line : undefined, y: Math.abs(b.y + h - bottom.value) < 0.06 ? bottom.line : undefined },
  }
}

export const ALIGNS = ['start', 'centre', 'end', 'top', 'middle', 'bottom'] as const
export type Arrange = (typeof ALIGNS)[number] | 'sameWidth' | 'sameHeight' | 'spaceX' | 'spaceY'

/** One box is aligned to its area, several to each other. The last box is the one whose size the others take. */
export function arrange(boxes: Box[], how: Arrange, area: Area): Box[] {
  const to = boxes.length > 1 ? bounds(boxes) : { x: 0, y: 0, ...area }
  const last = boxes[boxes.length - 1]
  const spread = (at: 'x' | 'y', size: 'w' | 'h') => {
    const order = boxes.map((_, i) => i).sort((a, b) => boxes[a][at] - boxes[b][at])
    const gap = (to[size] - boxes.reduce((s, b) => s + b[size], 0)) / Math.max(1, boxes.length - 1)
    const result = [...boxes]
    let next = to[at]
    for (const i of order) { result[i] = { ...boxes[i], [at]: next }; next += boxes[i][size] + gap }
    return result
  }
  const each = (fn: (b: Box) => Partial<Box>) => boxes.map((b) => ({ ...b, ...fn(b) }))
  const done = {
    start: () => each(() => ({ x: to.x })), centre: () => each((b) => ({ x: to.x + (to.w - b.w) / 2 })), end: () => each((b) => ({ x: to.x + to.w - b.w })),
    top: () => each(() => ({ y: to.y })), middle: () => each((b) => ({ y: to.y + (to.h - b.h) / 2 })), bottom: () => each((b) => ({ y: to.y + to.h - b.h })),
    sameWidth: () => each(() => ({ w: last.w })), sameHeight: () => each(() => ({ h: last.h })),
    spaceX: () => spread('x', 'w'), spaceY: () => spread('y', 'h'),
  }[how]()
  return done.map((b) => inside(b, area))
}

export type Order = 'front' | 'forward' | 'backward' | 'back'

/** Later items are drawn above earlier ones. The chosen ones keep their order among themselves. */
export function reorder<T>(items: T[], chosen: (item: T) => boolean, how: Order): T[] {
  const mine = items.filter(chosen), rest = items.filter((i) => !chosen(i))
  if (how === 'front') return [...rest, ...mine]
  if (how === 'back') return [...mine, ...rest]
  const list = how === 'forward' ? [...items].reverse() : [...items]
  for (let i = 1; i < list.length; i++) if (chosen(list[i]) && !chosen(list[i - 1])) [list[i - 1], list[i]] = [list[i], list[i - 1]]
  return how === 'forward' ? list.reverse() : list
}
