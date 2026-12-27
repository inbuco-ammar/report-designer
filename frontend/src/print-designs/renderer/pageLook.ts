import type { Data } from '../data'
import { pageSize, type Design } from '../model'

/** The picture behind the page. A roll has none: it has no fixed length, and receipt printers print in black only. */
export function backgroundSource({ page }: Design, data: Data): string | undefined {
  if (!page.background || !pageSize(page)[1]) return undefined
  return (page.background.source === 'brand.logo' ? data.brand?.logo : page.background.dataUrl) || undefined
}

/** Width divided by height, or nothing when the picture cannot be read. */
export async function imageRatio(src: string): Promise<number | undefined> {
  const image = new Image()
  image.src = src
  try { await image.decode() } catch { return undefined }
  return image.naturalHeight ? image.naturalWidth / image.naturalHeight : undefined
}

/** The picture mixed with white. Page backgrounds in a PDF have no opacity, and some readers skip a transparent layer over them. */
export async function faded(src: string, opacity: number): Promise<string | undefined> {
  if (opacity >= 100) return src
  const image = new Image()
  image.src = src
  try {
    await image.decode()
    // Drawings such as SVG logos can be tiny, so they are drawn large enough for paper.
    const scale = Math.min(Math.max(1, 1600 / Math.max(image.naturalWidth, image.naturalHeight)), 40)
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(image.naturalWidth * scale)
    canvas.height = Math.round(image.naturalHeight * scale)
    const g = canvas.getContext('2d')!
    g.fillStyle = '#fff'
    g.fillRect(0, 0, canvas.width, canvas.height)
    g.globalAlpha = opacity / 100
    g.drawImage(image, 0, 0, canvas.width, canvas.height)
    return src.startsWith('data:image/jpeg') ? canvas.toDataURL('image/jpeg', 0.9) : canvas.toDataURL('image/png')
  } catch { return undefined }
}

/** Where the picture goes, in millimetres from the top left corner of the paper. */
export function backgroundBox(page: Design['page'], ratio: number) {
  const [w, height] = pageSize(page), h = height ?? 0
  const { fit, scale = 100 } = page.background!
  if (fit === 'stretch') return { x: 0, y: 0, w, h }
  const wide = ratio > w / h
  const full = wide === (fit === 'contain') ? { w, h: w / ratio } : { w: h * ratio, h }
  const part = fit === 'contain' ? scale / 100 : 1
  const size = { w: full.w * part, h: full.h * part }
  return { x: (w - size.w) / 2, y: (h - size.h) / 2, ...size }
}

/** The largest text size at which the turned text still fits the area. Width and height are those of the text at size 1. */
export function fitTurned(text: { w: number; h: number }, area: { w: number; h: number }, angle: number): number {
  const sin = Math.abs(Math.sin((angle * Math.PI) / 180)), cos = Math.abs(Math.cos((angle * Math.PI) / 180))
  return 0.9 * Math.min(area.w / (text.w * cos + text.h * sin), area.h / (text.w * sin + text.h * cos))
}
