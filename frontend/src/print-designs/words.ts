import type { Lang } from './format'

/** Arabic forms after one, two, a few (3 to 10) and many (11 to 99). English: one and more. */
type Unit = { ar: [string, string, string, string]; feminine?: boolean; en: [string, string] }

const unit = (ar: Unit['ar'], en: string, more = `${en}s`, feminine = false): Unit => ({ ar, en: [en, more], feminine })
/** A noun with the name of its country. `of` is the masculine adjective, which ends in ي. */
const national = (noun: Unit['ar'], of: string, en: string, feminine = false, more = `${en}s`): Unit => {
  const [one, two, many] = feminine ? [`${of}ة`, `${of}تان`, `${of}ة`] : [of, `${of}ان`, `${of}اً`]
  return unit([`${noun[0]} ${one}`, `${noun[1]} ${two}`, `${noun[2]} ${of}ة`, `${noun[3]} ${many}`], en, more, feminine)
}

const RIYAL: Unit['ar'] = ['ريال', 'ريالان', 'ريالات', 'ريالاً']
const DINAR: Unit['ar'] = ['دينار', 'ديناران', 'دنانير', 'ديناراً']
const DIRHAM: Unit['ar'] = ['درهم', 'درهمان', 'دراهم', 'درهماً']
const POUND: Unit['ar'] = ['جنيه', 'جنيهان', 'جنيهات', 'جنيهاً']
const LIRA: Unit['ar'] = ['ليرة', 'ليرتان', 'ليرات', 'ليرة']
const FILS = unit(['فلس', 'فلسان', 'فلوس', 'فلساً'], 'fils', 'fils')
const PIASTRE = unit(['قرش', 'قرشان', 'قروش', 'قرشاً'], 'piastre')
const CENTIME = unit(['سنتيم', 'سنتيمان', 'سنتيمات', 'سنتيماً'], 'centime')
const CENT = unit(['سنت', 'سنتان', 'سنتات', 'سنتاً'], 'cent')
const BAISA = unit(['بيسة', 'بيستان', 'بيسات', 'بيسة'], 'baisa', 'baisas', true)

const MONEY: Record<string, [Unit, Unit]> = {
  SAR: [national(RIYAL, 'سعودي', 'Saudi riyal'), unit(['هللة', 'هللتان', 'هللات', 'هللة'], 'halala', 'halalas', true)],
  AED: [national(DIRHAM, 'إماراتي', 'UAE dirham'), FILS],
  QAR: [national(RIYAL, 'قطري', 'Qatari riyal'), unit(DIRHAM, 'dirham')],
  KWD: [national(DINAR, 'كويتي', 'Kuwaiti dinar'), FILS],
  BHD: [national(DINAR, 'بحريني', 'Bahraini dinar'), FILS],
  OMR: [national(RIYAL, 'عماني', 'Omani rial'), BAISA],
  YER: [national(RIYAL, 'يمني', 'Yemeni rial'), FILS],
  JOD: [national(DINAR, 'أردني', 'Jordanian dinar'), FILS],
  IQD: [national(DINAR, 'عراقي', 'Iraqi dinar'), FILS],
  EGP: [national(POUND, 'مصري', 'Egyptian pound'), PIASTRE],
  SDG: [national(POUND, 'سوداني', 'Sudanese pound'), PIASTRE],
  SYP: [national(LIRA, 'سوري', 'Syrian pound', true), PIASTRE],
  LBP: [national(LIRA, 'لبناني', 'Lebanese pound', true), PIASTRE],
  TRY: [national(LIRA, 'تركي', 'Turkish lira', true), unit(PIASTRE.ar, 'kurus', 'kurus')],
  LYD: [national(DINAR, 'ليبي', 'Libyan dinar'), unit(DIRHAM, 'dirham')],
  TND: [national(DINAR, 'تونسي', 'Tunisian dinar'), unit(['مليم', 'مليمان', 'مليمات', 'مليماً'], 'millime')],
  DZD: [national(DINAR, 'جزائري', 'Algerian dinar'), CENTIME],
  MAD: [national(DIRHAM, 'مغربي', 'Moroccan dirham'), CENTIME],
  USD: [national(['دولار', 'دولاران', 'دولارات', 'دولاراً'], 'أمريكي', 'US dollar'), CENT],
  EUR: [unit(['يورو', 'اثنان يورو', 'يورو', 'يورو'], 'euro'), CENT],
  GBP: [national(POUND, 'إسترليني', 'pound sterling', false, 'pounds sterling'), unit(['بنس', 'بنسان', 'بنسات', 'بنساً'], 'penny', 'pence')],
}

const ONES = ['', 'واحد', 'اثنان', 'ثلاثة', 'أربعة', 'خمسة', 'ستة', 'سبعة', 'ثمانية', 'تسعة', 'عشرة']
const ONES_F = ['', 'واحدة', 'اثنتان', 'ثلاث', 'أربع', 'خمس', 'ست', 'سبع', 'ثماني', 'تسع', 'عشر']
const TENS = ['', '', 'عشرون', 'ثلاثون', 'أربعون', 'خمسون', 'ستون', 'سبعون', 'ثمانون', 'تسعون']
const HUNDREDS = ['', 'مائة', 'مائتان', 'ثلاثمائة', 'أربعمائة', 'خمسمائة', 'ستمائة', 'سبعمائة', 'ثمانمائة', 'تسعمائة']
const SCALES: Unit['ar'][] = [
  ['ألف', 'ألفان', 'آلاف', 'ألفاً'], ['مليون', 'مليونان', 'ملايين', 'مليوناً'],
  ['مليار', 'ملياران', 'مليارات', 'ملياراً'], ['تريليون', 'تريليونان', 'تريليونات', 'تريليوناً'],
]

/** Which form of a noun follows this number. */
const formAfter = (n: number) => (n % 100 >= 3 && n % 100 <= 10 ? 2 : n % 100 >= 11 ? 3 : 0)
/** A dual loses its last letter in front of its noun: ألفان, but ألفا ريال. */
const joined = (word: string) => word.replace(/(ألف|مليون|مليار|تريليون|مائت)ان$/, '$1ا')

function under1000(n: number, feminine: boolean): string {
  const rest = n % 100, one = rest % 10
  const names = feminine ? ONES_F : ONES
  const small = rest <= 10 ? names[rest]
    : rest < 20 ? `${rest === 11 ? (feminine ? 'إحدى' : 'أحد') : rest === 12 ? (feminine ? 'اثنتا' : 'اثنا') : names[one]} ${feminine ? 'عشرة' : 'عشر'}`
      : [feminine && one === 1 ? 'إحدى' : feminine && one === 8 ? 'ثمان' : names[one], TENS[Math.floor(rest / 10)]].filter(Boolean).join(' و')
  return [HUNDREDS[Math.floor(n / 100)], small].filter(Boolean).join(' و')
}

/** Splits into groups of three digits, the lowest first. */
const groups = (n: number) => { const g: number[] = []; for (let r = n; r > 0; r = Math.floor(r / 1000)) g.push(r % 1000); return g }

/** The number in front of its noun. */
function arabic(n: number, feminine: boolean): string {
  if (n === 0) return 'صفر'
  const all = groups(n), lowest = all.findIndex((v) => v > 0)
  return all.map((v, i) => {
    if (v === 0) return ''
    const last = i === lowest
    const word = i === 0 ? under1000(v, feminine)
      : v === 1 ? SCALES[i - 1][0]
        : v === 2 ? SCALES[i - 1][1]
          // The ending of "many" is dropped in front of the noun: خمسة عشر ألف ريال.
          : `${joined(under1000(v, false))} ${SCALES[i - 1][last && formAfter(v) === 3 ? 0 : formAfter(v)]}`
    return last ? joined(word) : word
  }).filter(Boolean).reverse().join(' و')
}

const counted = (n: number, u: Unit) => (n === 1 ? (u.feminine ? `${u.ar[0]} واحدة` : `${u.ar[0]} واحد`) : n === 2 ? u.ar[1] : `${arabic(n, !!u.feminine)} ${u.ar[formAfter(n)]}`)

const SMALL = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen']
const TENS_EN = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety']
const SCALES_EN = ['', 'thousand', 'million', 'billion', 'trillion']

function english(n: number): string {
  if (n === 0) return 'zero'
  const part = (v: number) => {
    const r = v % 100
    return [v >= 100 && `${SMALL[Math.floor(v / 100)]} hundred`, r < 20 ? SMALL[r] : [TENS_EN[Math.floor(r / 10)], SMALL[r % 10]].filter(Boolean).join('-')].filter(Boolean).join(' ')
  }
  return groups(n).map((v, i) => (v ? `${part(v)} ${SCALES_EN[i]}`.trim() : '')).filter(Boolean).reverse().join(' ')
}

/**
 * An amount of money in words, or nothing when it is too large. The parts come from the printed number,
 * so the words can never say something else than the figures.
 */
export function amountInWords(value: number, lang: Lang, currency: string): string | undefined {
  const digits = new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits!
  const [whole, part = ''] = new Intl.NumberFormat('en-US', { useGrouping: false, minimumFractionDigits: digits, maximumFractionDigits: digits }).format(Math.abs(value)).split('.')
  const major = Number(whole), minor = Number(part)
  if (major >= 1e15) return undefined
  const minus = value < 0 && (major > 0 || minor > 0)
  const money = MONEY[currency]

  if (lang === 'en') {
    const count = (n: number, u: Unit) => `${english(n)} ${u.en[n === 1 ? 0 : 1]}`
    const text = money ? [(major || !minor) && count(major, money[0]), minor && count(minor, money[1])].filter(Boolean).join(' and ')
      : `${english(major)}${minor ? ` and ${part}/${10 ** digits}` : ''} ${currency}`
    const all = `${minus ? 'minus ' : ''}${text} only`
    return all[0].toUpperCase() + all.slice(1)
  }
  const text = money ? [(major || !minor) && counted(major, money[0]), minor && counted(minor, money[1])].filter(Boolean).join(' و')
    : `${arabic(major, false)}${minor ? ` و${part}/${10 ** digits}` : ''} ${currency}`
  return `فقط ${minus ? 'سالب ' : ''}${text} لا غير`
}
