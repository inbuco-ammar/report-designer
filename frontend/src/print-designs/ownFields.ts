import type { Field } from './model'

/** Fields that a tenant adds and fills in by hand. All others come from the system. */
export const isOwn = (f: Field) => f.path.startsWith('custom.')

/** The same word written in different ways: with or without marks, hamza and the article. */
const words = (s: string) => s.toLowerCase().replace(/\(.*?\)/g, ' ').replace(/[\u064B-\u0652\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
  .split(/[^\p{L}\p{N}]+/u).filter(Boolean).map((w) => (w.length > 4 && w.startsWith('ال') ? w.slice(2) : w))

/** Fields of the system that already hold what the person is about to type by hand. */
export function alreadyThere(names: string[], fields: Field[]): Field[] {
  const wanted = names.map(words).filter((w) => w.join('').length >= 3)
  return fields.filter((f) => f.type !== 'list' && !isOwn(f) && wanted.some((w) => [f.labelAr, f.labelEn].some((l) => { const has = words(l); return w.every((x) => has.includes(x)) }))).slice(0, 3)
}

/** An inner name that nobody has to think about: from the English name if there is one, otherwise a number. */
export function ownCode(labelEn: string, taken: string[]): string {
  const base = labelEn.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^[^a-z]+|_+$/g, '').slice(0, 26).replace(/_+$/, '')
  if (base && !taken.includes(base)) return base
  for (let i = base ? 2 : 1; ; i++) { const code = `${base || 'field'}_${i}`; if (!taken.includes(code)) return code }
}
