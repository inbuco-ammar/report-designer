// Every font here is free (OFL), has Arabic and Latin letters, and is served by the application itself.
// The browser downloads a file only when a page uses it.
import '@fontsource-variable/noto-sans-arabic'
import '@fontsource-variable/cairo'
import '@fontsource-variable/noto-kufi-arabic'
import '@fontsource-variable/noto-naskh-arabic'
import '@fontsource/tajawal/400.css'
import '@fontsource/tajawal/700.css'
import '@fontsource/ibm-plex-sans-arabic/400.css'
import '@fontsource/ibm-plex-sans-arabic/700.css'
import '@fontsource/amiri/400.css'
import '@fontsource/amiri/700.css'
import type { CSSProperties } from 'react'
import type { Design, FontName, Style } from '../model'

const FAMILIES: Record<FontName, string> = {
  'noto-sans': 'Noto Sans Arabic Variable', cairo: 'Cairo Variable', tajawal: 'Tajawal', plex: 'IBM Plex Sans Arabic',
  kufi: 'Noto Kufi Arabic Variable', naskh: 'Noto Naskh Arabic Variable', amiri: 'Amiri',
}

/** A letter missing from the chosen font comes from the standard one, never from whatever the server has installed. */
export const fontFamily = (f: FontName = 'noto-sans') =>
  [...new Set([FAMILIES[f], FAMILIES['noto-sans']])].map((n) => `'${n}'`).join(', ') + `, 'Segoe UI', sans-serif`

const pt = (n?: number) => (n ? `${n}pt` : undefined)
const only = (o: Record<string, string | undefined>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as CSSProperties

/** Fonts and sizes for the whole document. renderer.css has the automatic size next to each variable. */
export function documentText({ fontSize, font, lineHeight, sizes = {} }: Design['theme']): CSSProperties {
  return only({
    fontFamily: fontFamily(font), fontSize: pt(fontSize), lineHeight: lineHeight && String(lineHeight),
    '--pd-body-size': pt(sizes.tableBody), '--pd-head-size': pt(sizes.tableHead), '--pd-totals-size': pt(sizes.totals), '--pd-label-size': pt(sizes.label),
    '--pd-kpi-label-size': pt(sizes.kpiLabel), '--pd-kpi-value-size': pt(sizes.kpiValue),
  } as Record<string, string | undefined>)
}

/** The closest choice wins: a block with its own size no longer follows the document's sizes for its parts. */
export function blockText(s: Style): CSSProperties {
  const own = s.size !== undefined
  return only({
    fontFamily: s.font && fontFamily(s.font), fontSize: pt(s.size), lineHeight: s.lineHeight && String(s.lineHeight),
    fontWeight: s.bold ? '700' : undefined, fontStyle: s.italic ? 'italic' : undefined, textDecoration: s.underline ? 'underline' : undefined,
    '--pd-body-size': own ? '1em' : undefined, '--pd-totals-size': own ? '1em' : undefined,
    '--pd-head-size': pt(s.headSize) ?? (own ? '1em' : undefined),
    '--pd-label-size': pt(s.labelSize) ?? (own ? '1em' : undefined),
    '--pd-kpi-label-size': pt(s.labelSize) ?? (own ? '0.95em' : undefined),
    '--pd-kpi-value-size': pt(s.valueSize) ?? (own ? '1.9em' : undefined),
  } as Record<string, string | undefined>)
}

/** Charts are drawn in pixels. */
export const chartText = (theme: Design['theme'], s?: Style) => ((s?.size ?? theme.sizes?.chart ?? 8.25) * 96) / 72
