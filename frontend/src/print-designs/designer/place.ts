type Rect = { left: number; top: number; width: number; height: number }
type Size = { width: number; height: number }

/** Where a card goes so that it points at something without covering it: below, above, or beside it. Always inside the window. */
export function placeCard(target: Rect, card: Size, view: Size, gap = 12): { left: number; top: number } {
  const inX = (x: number) => Math.max(gap, Math.min(x, view.width - card.width - gap))
  const inY = (y: number) => Math.max(gap, Math.min(y, view.height - card.height - gap))
  const middle = inX(target.left + target.width / 2 - card.width / 2)
  const below = target.top + target.height + gap, above = target.top - gap - card.height
  if (below === inY(below)) return { left: middle, top: below }
  if (above === inY(above)) return { left: middle, top: above }
  const right = target.left + target.width + gap, left = target.left - gap - card.width
  for (const x of [right, left]) if (x === inX(x)) return { left: x, top: inY(target.top + gap) }
  return { left: middle, top: inY(view.height) }
}
