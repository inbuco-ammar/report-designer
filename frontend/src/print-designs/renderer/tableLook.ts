import type { CSSProperties } from 'react'
import type { TableLook } from '../model'

/** WCAG relative luminance, from 0 for black to 1 for white. */
export function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** Black or white, whichever is easier to read on the colour. */
export const inkOn = (hex: string) => (luminance(hex) > 0.4 ? '#1d2939' : '#ffffff')

/** Turns the chosen look into the classes and variables that renderer.css draws tables with. */
export function tableLook(look: TableLook | undefined, primary: string, roll: boolean): { className: string; style: CSSProperties } {
  const l = look ?? {}
  const color = (c?: string) => (c === 'brand' ? primary : c)
  // Receipt printers print in black only, so a roll has a filled head only when the design asks for one.
  const fill = l.headBackground === 'none' ? undefined : color(l.headBackground) ?? (roll ? undefined : primary)
  const lineColor = color(l.lineColor)
  // The light grey between rows is too faint for a frame, or for dashes and dots.
  const strong = roll || l.lines === 'grid' || l.lines === 'outline' || (l.lineStyle ?? 'solid') !== 'solid'
  const style = {
    '--pd-head-bg': fill ?? 'transparent',
    '--pd-head-ink': color(l.headColor) ?? (fill ? inkOn(fill) : 'inherit'),
    '--pd-line': `${l.lineMm ? `${l.lineMm}mm` : '1px'} ${l.lineStyle ?? 'solid'} ${lineColor ?? (strong ? '#98a2b3' : '#e4e7ec')}`,
    '--pd-stripe': color(l.stripeColor) ?? (roll ? 'transparent' : '#f9fafb'),
    ...(lineColor ? { '--pd-line-strong': lineColor } : {}),
    ...(l.rowMm ? { '--pd-row': `${l.rowMm}mm` } : {}),
  } as CSSProperties
  return { className: [l.lines && `pd-lines-${l.lines}`, !fill && 'pd-head-plain', l.rowMm && 'pd-rows-fixed'].filter(Boolean).join(' '), style }
}
