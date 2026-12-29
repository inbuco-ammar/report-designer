import { Lock, Plus, X } from 'lucide-react'
import { useRef, useState, type ReactNode } from 'react'
import {
  formatOf, isNumeric, REPORT, type Agg, type Block, type BlockOf, type ChartKind, type Condition, type Design, type Field, type Format, type Op, type Style,
  changePaper, FONTS, isSheet, marginsOf, maxSide, PARTS, settleMargins, type Background, type FontName, type Watermark, maxMargin, pageSize, type PaperSize, type TableLook,
} from '../model'
import { pagePicture } from './image'
import { BARCODES } from '../barcode'
import { tokenText, withNames, withPaths } from '../tokens'
import { SERIES_COLORS } from '../renderer/Chart'
import { fieldLabel, t, type Key } from '../strings'
import { Button, Check, ColorInput, IconButton, Input, LabelInput, NumberInput, SizeInput, Row, Select } from '../ui'
import { useDesigner } from './store'
import { ArrangeTools } from './Toolbar'
import { find, frozen } from './tree'

const FORMATS: Format[] = ['text', 'number', 'currency', 'date', 'percent']
const OPS: Op[] = ['exists', 'eq', 'ne', 'gt', 'lt']
const TOTALS: Agg[] = ['NONE', 'SUM', 'AVG', 'MIN', 'MAX', 'COUNT']

const Options = ({ list, prefix }: { list: readonly string[]; prefix: string }) => list.map((v) => <option key={v} value={v}>{t(`${prefix}.${v}` as Key)}</option>)
const Group = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="space-y-3 border-t border-line p-4 first:border-t-0"><h3 className="text-xs font-semibold text-muted">{title}</h3>{children}</section>
)

export function FieldSelect({ fields, value, onChange, extra }: { fields: Field[]; value: string; onChange: (path: string, field?: Field) => void; extra?: ReactNode }) {
  return (
    <Select value={value} onChange={(e) => onChange(e.target.value, fields.find((f) => f.path === e.target.value))}>
      {extra}
      {!fields.some((f) => f.path === value) && value !== '' && value !== '#' && <option value={value}>⚠ {value}</option>}
      {fields.map((f) => <option key={f.path} value={f.path}>{fieldLabel(f)}</option>)}
    </Select>
  )
}

export function Properties({ fields }: { fields: Field[] }) {
  const design = useDesigner((s) => s.design)
  const selected = useDesigner((s) => s.selected)
  const f = selected ? find(design, selected) : undefined
  const mode = useDesigner((s) => s.mode)
  const selection = useDesigner((s) => s.selection)
  const change = useDesigner((s) => s.change)
  const lock = mode === 'lock' && (
    <Group title={t('lockTitle')}>
      <Check label={t(f ? 'lockBlock' : 'lockPage')} checked={!!(f ? f.block.locked : design.pageLocked)} onChange={(on) => change((d) => {
        const target = f ? find(d, f.block.id)!.block : d
        const key = f ? 'locked' : 'pageLocked'
        if (on) Object.assign(target, { [key]: true })
        else delete (target as Record<string, unknown>)[key]
      })} />
      <p className="text-xs text-muted">{t(f ? 'lockBlockHint' : 'lockPageHint')}</p>
    </Group>
  )
  const chosen = selection.map((id) => find(design, id)).filter((x) => !!x)
  if (chosen.length > 1) {
    const together = chosen.every((x) => x.free && x.free.parent.id === chosen[0].free?.parent.id)
    return <Group title={t('manySelected', { n: chosen.length })}>{together ? <ArrangeTools count={chosen.length} /> : <p className="text-xs text-muted">{t('manyHint')}</p>}</Group>
  }
  if (mode === 'copy' && (f ? frozen(design, f.block.id) : design.pageLocked))
    return <div className="flex gap-2 p-4 text-sm text-muted"><Lock size={16} className="mt-0.5 shrink-0" /><p>{t(f && !f.block.locked ? 'lockedInside' : f ? 'lockedHint' : 'lockedPage')}</p></div>
  if (!f) return <>{lock}<PageProperties fields={fields.filter((x) => x.type !== 'list')} /></>
  return <>{lock}<BlockProperties key={f.block.id} block={f.block} fields={fields} free={f.free?.item} /></>
}

function PageProperties({ fields }: { fields: Field[] }) {
  const page = useDesigner((s) => s.design.page)
  const theme = useDesigner((s) => s.design.theme)
  const change = useDesigner((s) => s.change)
  const set = (p: Partial<Design['page']>, key?: string) => change((d) => { Object.assign(d.page, p) }, key)
  const paper = (to: Parameters<typeof changePaper>[1], key?: string) => change((d) => changePaper(d.page, to), key)
  const [width, height] = pageSize(page)
  return (
    <>
    <Group title={t('pageSettings')}>
      <div className="grid grid-cols-2 gap-3">
        <Row label={t('paper')}>
          <Select value={page.size} onChange={(e) => paper({ size: e.target.value as PaperSize })}>
            <option>A4</option><option>A5</option><option value="LETTER">Letter</option>
            <option value="ROLL80">{t('roll80')}</option><option value="ROLL58">{t('roll58')}</option><option value="CUSTOM">{t('customSize')}</option>
          </Select>
        </Row>
        {isSheet(page.size) && <Row label={t('orientation')}><Select value={page.orientation} onChange={(e) => set({ orientation: e.target.value as 'portrait' })}><option value="portrait">{t('portrait')}</option><option value="landscape">{t('landscape')}</option></Select></Row>}
        {page.size === 'CUSTOM' && <Row label={t('paperWidth')}><NumberInput value={width} min={30} max={600} onChange={(widthMm) => paper({ size: 'CUSTOM', widthMm, heightMm: height }, 'paper')} /></Row>}
        {page.size === 'CUSTOM' && height !== undefined && <Row label={t('height')}><NumberInput value={height} min={20} max={1200} onChange={(heightMm) => paper({ size: 'CUSTOM', widthMm: width, heightMm }, 'paper')} /></Row>}
        <Row label={t('direction')}><Select value={page.direction} onChange={(e) => set({ direction: e.target.value as 'rtl' })}><option value="rtl">{t('rtl')}</option><option value="ltr">{t('ltr')}</option></Select></Row>
        {!page.margins && <Row label={t('margin')}><NumberInput value={page.marginMm} min={0} max={maxMargin(page)} onChange={(marginMm) => set({ marginMm }, 'margin')} /></Row>}
      </div>
      <Check label={t('sideMargins')} checked={!!page.margins} onChange={(on) => change((d) => { if (on) d.page.margins = { ...marginsOf(d.page) }; else delete d.page.margins })} />
      {page.margins && (
        <div className="grid grid-cols-2 gap-3">
          {(['top', 'bottom', 'right', 'left'] as const).map((side) => (
            <Row key={side} label={t(`side.${side}`)}><NumberInput value={page.margins![side]} min={0} max={maxSide(page, side)} onChange={(n) => change((d) => { d.page.margins![side] = n }, `margin.${side}`)} /></Row>
          ))}
        </div>
      )}
      {page.size === 'CUSTOM' && <Check label={t('autoHeight')} checked={height === undefined} onChange={(auto) => paper({ size: 'CUSTOM', widthMm: width, ...(auto ? {} : { heightMm: Math.max(50, Math.round(width * 1.4)) }) })} />}
      {height === undefined && <p className="text-xs text-muted">{t('rollHint')}</p>}
      <Row label={t('pageLanguage')}><Select value={page.language} onChange={(e) => set({ language: e.target.value as 'ar' })}><option value="ar">العربية</option><option value="en">English</option><option value="both">{t('both')}</option></Select></Row>
      {height !== undefined && <Check label={t('pageNumbers')} checked={!!page.pageNumbers} onChange={(pageNumbers) => change((d) => { d.page.pageNumbers = pageNumbers; settleMargins(d.page) })} />}
      <Row label={t('mainColor')}>
        <div className="flex gap-1.5">
          <Select value={theme.primary === 'brand' ? 'brand' : 'custom'} onChange={(e) => change((d) => { d.theme.primary = e.target.value === 'brand' ? 'brand' : '#465fff' })}><option value="brand">{t('brandColor')}</option><option value="custom">{t('custom')}</option></Select>
          {theme.primary !== 'brand' && <input type="color" aria-label={t('mainColor')} value={theme.primary} onChange={(e) => change((d) => { d.theme.primary = e.target.value }, 'primary')} className="h-8.5 w-11 rounded-lg border border-line bg-field p-1" />}
        </div>
      </Row>
    </Group>
    {height !== undefined && <BackgroundEditor value={page.background} />}
    <WatermarkEditor value={page.watermark} fields={fields} />
    <Group title={t('fonts')}>
      <Row label={t('font')}><FontSelect value={theme.font ?? 'noto-sans'} onChange={(font) => change((d) => { if (font === 'noto-sans') delete d.theme.font; else d.theme.font = font })} /></Row>
      <div className="grid grid-cols-2 gap-3">
        <Row label={t('fontSize')}><NumberInput value={theme.fontSize} min={7} max={18} step={0.5} onChange={(n) => change((d) => { d.theme.fontSize = n }, 'font')} /></Row>
        <Row label={t('lineSpacing')}><SizeInput value={theme.lineHeight} min={1} max={3} step={0.1} onChange={(n) => change((d) => { if (n) d.theme.lineHeight = n; else delete d.theme.lineHeight }, 'line')} /></Row>
      </div>
      <p className="text-xs text-muted">{t('partSizes')}</p>
      <div className="grid grid-cols-2 gap-3">
        {PARTS.filter((p) => p !== 'pageNumber' || (page.pageNumbers && height !== undefined)).map((p) => (
          <Row key={p} label={t(`part.${p}`)}><SizeInput value={theme.sizes?.[p]} max={p === 'pageNumber' ? 14 : p === 'chart' ? 24 : 60} onChange={(n) => change((d) => {
            const sizes = { ...d.theme.sizes }
            if (n) sizes[p] = n
            else delete sizes[p]
            if (Object.keys(sizes).length) d.theme.sizes = sizes
            else delete d.theme.sizes
          }, `part.${p}`)} /></Row>
        ))}
      </div>
    </Group>
    </>
  )
}

function BackgroundEditor({ value }: { value?: Background }) {
  const change = useDesigner((s) => s.change)
  const [bad, setBad] = useState(false)
  const put = (p: Partial<Background>, key?: string) => change((d) => { d.page.background = { source: 'upload', fit: 'cover', opacity: 100, ...d.page.background, ...p } }, key && `background.${key}`)
  const upload = async (file?: File) => {
    if (!file) return
    const dataUrl = await pagePicture(file)
    setBad(!dataUrl)
    if (dataUrl) put({ source: 'upload', dataUrl })
  }
  return (
    <Group title={t('pageBackground')}>
      <Row label={t('uploadBackground')} error={bad ? t('backgroundBad') : undefined} hint={t('backgroundHint')}><input type="file" accept="image/png,image/jpeg" className="w-full text-xs" onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = '' }} /></Row>
      {value?.source !== 'brand.logo' && <Button onClick={() => change((d) => { d.page.background = { source: 'brand.logo', fit: 'contain', scale: 60, opacity: 10 } })}>{t('logoBackground')}</Button>}
      {value && (
        <>
          <div className="grid grid-cols-2 gap-3">
            <Row label={t('fit')}><Select value={value.fit} onChange={(e) => put({ fit: e.target.value as Background['fit'] })}><Options prefix="fit" list={['cover', 'contain', 'stretch']} /></Select></Row>
            <Row label={t('opacity')}><NumberInput value={value.opacity} min={5} max={100} onChange={(opacity) => put({ opacity }, 'opacity')} /></Row>
            {value.fit === 'contain' && <Row label={t('scale')}><NumberInput value={value.scale ?? 100} min={10} max={100} onChange={(scale) => put({ scale }, 'scale')} /></Row>}
          </div>
          <Check label={t('firstPageOnly')} checked={!!value.firstOnly} onChange={(firstOnly) => put({ firstOnly })} />
          <Button look="ghost" onClick={() => change((d) => { delete d.page.background })}><X size={14} />{t('removeBackground')}</Button>
        </>
      )}
    </Group>
  )
}

function WatermarkEditor({ value, fields }: { value?: Watermark; fields: Field[] }) {
  const change = useDesigner((s) => s.change)
  const put = (fn: (w: Watermark) => void, key?: string) => change((d) => { if (d.page.watermark) fn(d.page.watermark) }, key && `watermark.${key}`)
  return (
    <Group title={t('watermark')}>
      <Check label={t('showWatermark')} checked={!!value} onChange={(on) => change((d) => { if (on) d.page.watermark = { text: { ar: 'مسودة', en: 'Draft' }, opacity: 15, angle: -45 }; else delete d.page.watermark })} />
      {value && (
        <>
          <LabelInput value={value.text} onChange={(text) => put((w) => { w.text = text }, 'text')} />
          <Row label={t('color')}><ColorInput value={value.color} onChange={(c) => put((w) => { if (c) w.color = c; else delete w.color }, 'color')} /></Row>
          <div className="grid grid-cols-3 gap-2">
            <Row label={t('opacity')}><NumberInput value={value.opacity} min={5} max={100} onChange={(n) => put((w) => { w.opacity = n }, 'opacity')} /></Row>
            <Row label={t('angle')}><NumberInput value={value.angle} min={-90} max={90} onChange={(n) => put((w) => { w.angle = n }, 'angle')} /></Row>
            <Row label={t('size')}><SizeInput value={value.size} min={10} max={300} onChange={(n) => put((w) => { if (n) w.size = n; else delete w.size }, 'size')} /></Row>
          </div>
          {value.visibleWhen ? (
            <>
              <span className="text-xs text-muted">{t('condition')}</span>
              <ConditionInputs value={value.visibleWhen} fields={fields} onChange={(c) => put((w) => { w.visibleWhen = c }, 'when')} />
              <Button look="ghost" onClick={() => put((w) => { delete w.visibleWhen })}><X size={14} />{t('always')}</Button>
            </>
          ) : <Button look="dashed" disabled={!fields.length} onClick={() => put((w) => { w.visibleWhen = { path: fields[0].path, op: 'exists' } })}><Plus size={14} />{t('condition')}</Button>}
        </>
      )}
    </Group>
  )
}

function FontSelect({ value, auto, onChange }: { value?: FontName; auto?: boolean; onChange: (f?: FontName) => void }) {
  return <Select value={value ?? ''} onChange={(e) => onChange((e.target.value || undefined) as FontName | undefined)}>{auto && <option value="">{t('auto')}</option>}<Options prefix="font" list={FONTS} /></Select>
}

/** Gives each editor a typed way to change its own block. */
function useBlock<T extends Block>(block: T) {
  const change = useDesigner((s) => s.change)
  return (fn: (b: T) => void, key?: string) => change((d) => { const f = find(d, block.id); if (f) fn(f.block as T) }, key && `${block.id}.${key}`)
}

function BlockProperties({ block, fields, free }: { block: Block; fields: Field[]; free?: { x: number; y: number; w: number; h: number } }) {
  const change = useDesigner((s) => s.change)
  const styled = !['spacer', 'pageBreak', 'line', 'shape'].includes(block.type)
  return (
    <>
      <Group title={t(`block.${block.type}` as Key)}><Editor block={block} fields={fields} free={!!free} /></Group>
      {free && (
        <Group title={t('position')}>
          <div className="grid grid-cols-4 gap-1.5" dir="ltr">
            {(['x', 'y', 'w', 'h'] as const).map((k) => (
              <Row key={k} label={k.toUpperCase()}><NumberInput step={0.5} value={free[k]} min={k === 'w' ? 2 : k === 'h' ? 1 : 0} max={280} onChange={(n) => change((d) => { const f = find(d, block.id)?.free; if (f) f.item[k] = n }, `${block.id}.${k}`)} /></Row>
            ))}
          </div>
          <ArrangeTools count={1} />
        </Group>
      )}
      {(block.type === 'table' || block.type === 'pivot' || block.type === 'totals') && <TableLookEditor block={block} />}
      {styled && <StyleEditor block={block} />}
      {block.type === 'line' && <LineColor block={block} />}
      {block.type !== 'pageBreak' && <ConditionEditor block={block} fields={fields.filter((f) => f.type !== 'list')} />}
    </>
  )
}

function LineColor({ block }: { block: BlockOf<'line'> }) {
  const set = useBlock(block)
  return <Group title={t('look')}><Row label={t('color')}><ColorInput value={block.style?.color} onChange={(c) => set((b) => { b.style = c ? { color: c } : undefined }, 'color')} /></Row></Group>
}

function TableLookEditor({ block }: { block: BlockOf<'table' | 'pivot' | 'totals'> }) {
  const set = useBlock(block)
  const l = block.look ?? {}
  const put = (p: Partial<TableLook>, key?: string) => set((b) => {
    const next = Object.fromEntries(Object.entries({ ...b.look, ...p }).filter(([, v]) => v !== undefined)) as TableLook
    if (Object.keys(next).length) b.look = next
    else delete b.look
  }, key && `look.${key}`)
  const plain = l.headBackground === 'none'
  const totals = block.type === 'totals'
  return (
    <Group title={t('tableLook')}>
      {!totals && (
        <>
          <Check label={t('headFilled')} checked={!plain} onChange={(on) => put({ headBackground: on ? undefined : 'none' })} />
          {!plain && <Row label={t('headBackground')}><ColorInput value={l.headBackground} onChange={(headBackground) => put({ headBackground }, 'hb')} /></Row>}
          <Row label={t('headColor')}><ColorInput value={l.headColor} onChange={(headColor) => put({ headColor }, 'hc')} /></Row>
        </>
      )}
      {block.type === 'table' && block.striped && <Row label={t('stripeColor')}><ColorInput value={l.stripeColor} onChange={(stripeColor) => put({ stripeColor }, 'sc')} /></Row>}
      <Row label={t('lines')}><Select value={l.lines ?? ''} onChange={(e) => put({ lines: (e.target.value || undefined) as TableLook['lines'] })}><option value="">{t('auto')}</option><Options prefix="lines" list={['rows', 'grid', 'outline', 'none']} /></Select></Row>
      {l.lines !== 'none' && (
        <>
          <div className="grid grid-cols-2 gap-3">
            <Row label={t('lineStyle')}><Select value={l.lineStyle ?? 'solid'} onChange={(e) => put({ lineStyle: e.target.value === 'solid' ? undefined : (e.target.value as 'dashed') })}><Options prefix="lineStyle" list={['solid', 'dashed', 'dotted']} /></Select></Row>
            <Row label={t('lineWidth')}><NumberInput value={l.lineMm ?? 0.3} min={0.1} max={2} step={0.1} onChange={(lineMm) => put({ lineMm }, 'lw')} /></Row>
          </div>
          <Row label={t('lineColor')}><ColorInput value={l.lineColor} onChange={(lineColor) => put({ lineColor }, 'lc')} /></Row>
        </>
      )}
      <Check label={t('fixedRows')} checked={l.rowMm !== undefined} onChange={(on) => put({ rowMm: on ? 8 : undefined })} />
      {l.rowMm !== undefined && <Row label={t('rowHeight')} hint={t('rowHeightHint')}><NumberInput value={l.rowMm} min={4} max={40} step={0.5} onChange={(rowMm) => put({ rowMm }, 'rh')} /></Row>}
    </Group>
  )
}

function StyleEditor({ block }: { block: Block }) {
  const set = useBlock(block)
  const s = block.style ?? {}
  const parts: ['headSize' | 'labelSize' | 'valueSize', Key][] =
    block.type === 'table' || block.type === 'pivot' ? [['headSize', 'part.tableHead']]
      : block.type === 'field' && block.label ? [['labelSize', 'part.label']]
        : block.type === 'kpi' ? [['labelSize', 'part.kpiLabel'], ['valueSize', 'part.kpiValue']] : []
  const put = (p: Partial<Style>, key?: string) => set((b) => {
    const next = { ...b.style, ...p }
    for (const k of Object.keys(next) as (keyof Style)[]) if (next[k] === undefined) delete next[k]
    b.style = next
  }, key)
  return (
    <Group title={t('look')}>
      <div className="grid grid-cols-2 gap-3">
        <Row label={t('size')}><SizeInput value={s.size} max={block.type === 'chart' ? 24 : 60} onChange={(size) => put({ size }, 'size')} /></Row>
        <Row label={t('align')}><Select value={s.align ?? ''} onChange={(e) => put({ align: (e.target.value || undefined) as Style['align'] })}><option value="">{t('auto')}</option><Options prefix="align" list={['start', 'center', 'end']} /></Select></Row>
      </div>
      {parts.length > 0 && <div className="grid grid-cols-2 gap-3">{parts.map(([key, label]) => <Row key={key} label={t(label)}><SizeInput value={s[key]} onChange={(n) => put({ [key]: n }, key)} /></Row>)}</div>}
      <div className="grid grid-cols-2 gap-3">
        <Row label={t('font')}><FontSelect auto value={s.font} onChange={(font) => put({ font })} /></Row>
        <Row label={t('lineSpacing')}><SizeInput value={s.lineHeight} min={1} max={3} step={0.1} onChange={(lineHeight) => put({ lineHeight }, 'line')} /></Row>
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-2">
        <Check label={t('bold')} checked={!!s.bold} onChange={(bold) => put({ bold: bold || undefined })} />
        <Check label={t('italic')} checked={!!s.italic} onChange={(italic) => put({ italic: italic || undefined })} />
        <Check label={t('underline')} checked={!!s.underline} onChange={(underline) => put({ underline: underline || undefined })} />
      </div>
      <Row label={t('color')}><ColorInput value={s.color} onChange={(color) => put({ color }, 'color')} /></Row>
      <Row label={t('background')}><ColorInput value={s.background} onChange={(background) => put({ background }, 'background')} /></Row>
      <Row label={t('border')}><ColorInput value={s.borderColor} onChange={(borderColor) => put({ borderColor }, 'border')} /></Row>
      <Row label={t('padding')}><NumberInput value={s.paddingMm ?? 0} min={0} max={20} onChange={(n) => put({ paddingMm: n || undefined }, 'padding')} /></Row>
    </Group>
  )
}

function ConditionInputs({ value, fields, onChange }: { value: Condition; fields: Field[]; onChange: (c: Condition) => void }) {
  return (
    <>
      <FieldSelect fields={fields} value={value.path} onChange={(path) => onChange({ ...value, path })} />
      <div className="flex gap-1.5">
        <Select value={value.op} onChange={(e) => onChange({ ...value, op: e.target.value as Op })}><Options prefix="cond" list={OPS} /></Select>
        {value.op !== 'exists' && <Input aria-label={t('value')} value={value.value ?? ''} maxLength={200} onChange={(e) => onChange({ ...value, value: e.target.value })} />}
      </div>
    </>
  )
}

function ConditionEditor({ block, fields }: { block: Block; fields: Field[] }) {
  const set = useBlock(block)
  return (
    <Group title={t('condition')}>
      {block.visibleWhen ? (
        <>
          <ConditionInputs value={block.visibleWhen} fields={fields} onChange={(c) => set((b) => { b.visibleWhen = c }, 'when')} />
          <Button look="ghost" onClick={() => set((b) => { delete b.visibleWhen })}><X size={14} />{t('always')}</Button>
        </>
      ) : <Button look="dashed" disabled={!fields.length} onClick={() => set((b) => { b.visibleWhen = { path: fields[0].path, op: 'exists' } })}><Plus size={14} />{t('condition')}</Button>}
    </Group>
  )
}

const FormatRow = ({ value, words, onChange }: { value: Format; words?: boolean; onChange: (f: Format) => void }) => (
  <Row label={t('formatAs')}><Select value={value} onChange={(e) => onChange(e.target.value as Format)}><Options prefix="format" list={words || value === 'words' ? [...FORMATS, 'words'] : FORMATS} /></Select></Row>
)

function Editor({ block, fields, free }: { block: Block; fields: Field[]; free: boolean }): ReactNode {
  const single = fields.filter((f) => f.type !== 'list')
  switch (block.type) {
    case 'text': return <TextEditor block={block} fields={single} />
    case 'field': return <FieldEditor block={block} fields={single} />
    case 'image': return <ImageEditor block={block} />
    case 'table': return <TableEditor block={block} fields={fields} />
    case 'totals': return <TotalsEditor block={block} fields={single} />
    case 'columns': return <ColumnsEditor block={block} />
    case 'free': return <FreeEditor block={block} />
    case 'chart': return <ChartEditor block={block} fields={fields} />
    case 'kpi': return <KpiEditor block={block} fields={fields} />
    case 'pivot': return <PivotEditor block={block} fields={fields} />
    case 'spacer': return <SpacerEditor block={block} />
    case 'qr': return <QrEditor block={block} fields={single} />
    case 'barcode': return <BarcodeEditor block={block} fields={single} />
    case 'shape': return <ShapeEditor block={block} free={free} />
    case 'signature': return <SignatureEditor block={block} />
    case 'pen': return <PenEditor block={block} />
    case 'line': case 'pageBreak': return null
  }
}

/** Text with fields in it. The fields are shown by their names and kept by their paths. */
function TextEditor({ block, fields }: { block: BlockOf<'text'>; fields: Field[] }) {
  const set = useBlock(block)
  const language = useDesigner((s) => s.design.page.language)
  const boxes = { ar: useRef<HTMLTextAreaElement>(null), en: useRef<HTMLTextAreaElement>(null) }
  const last = useRef<'ar' | 'en'>(language === 'en' ? 'en' : 'ar')
  const formatName = (f: Format) => t(`format.${f}`)
  const shown = (l: 'ar' | 'en') => withNames(block.text[l], fields, l, formatName)
  const write = (l: 'ar' | 'en', text: string, key?: string) => {
    const stored = withPaths(text, fields, l, formatName)
    if (stored.length <= 2000) set((b) => { b.text[l] = stored }, key)
  }
  const insert = (choice: string) => {
    const [path, words] = choice.split(':')
    const f = fields.find((x) => x.path === path)
    if (!f) return
    const l = last.current, box = boxes[l].current!
    const name = withNames(tokenText({ path, format: words ? 'words' : formatOf(f.type) }), fields, l, formatName)
    const [from, to] = [box.selectionStart, box.selectionEnd]
    write(l, box.value.slice(0, from) + name + box.value.slice(to))
    requestAnimationFrame(() => { box.focus(); box.setSelectionRange(from + name.length, from + name.length) })
  }
  const area = 'w-full rounded-lg border border-line bg-field px-2.5 py-1.5 text-sm focus:border-brand focus:outline-none'
  return (
    <>
      {(['ar', 'en'] as const).map((l) => (
        <Row key={l} label={t(l === 'ar' ? 'arabic' : 'english')}><textarea ref={boxes[l]} dir={l === 'ar' ? 'rtl' : 'ltr'} rows={3} maxLength={2000} className={area} value={shown(l)} onFocus={() => { last.current = l }} onChange={(e) => write(l, e.target.value, l)} /></Row>
      ))}
      {fields.length > 0 && (
        <Row label={t('insertField')} hint={t('insertFieldHint')}>
          <Select value="" onChange={(e) => insert(e.target.value)}>
            <option value="">{t('chooseField')}</option>
            {fields.flatMap((f) => [
              <option key={f.path} value={f.path}>{fieldLabel(f)}</option>,
              ...(f.type === 'currency' ? [<option key={`${f.path}:words`} value={`${f.path}:words`}>{fieldLabel(f)}: {formatName('words')}</option>] : []),
            ])}
          </Select>
        </Row>
      )}
    </>
  )
}

function FieldEditor({ block, fields }: { block: BlockOf<'field'>; fields: Field[] }) {
  const set = useBlock(block)
  return (
    <>
      <Row label={t('field')}><FieldSelect fields={fields} value={block.path} onChange={(path, f) => set((b) => {
        b.path = path
        if (f) { b.format = formatOf(f.type); if (b.label) b.label = { ar: f.labelAr, en: f.labelEn } }
      })} /></Row>
      <Check label={t('showLabel')} checked={!!block.label} onChange={(on) => set((b) => {
        const f = fields.find((x) => x.path === b.path)
        if (on) b.label = { ar: f?.labelAr ?? '', en: f?.labelEn ?? '' }
        else delete b.label
      })} />
      {block.label && <LabelInput value={block.label} onChange={(l) => set((b) => { b.label = l }, 'label')} />}
      <FormatRow value={block.format} words={fields.some((f) => f.path === block.path && f.type === 'currency')} onChange={(f) => set((b) => { b.format = f })} />
      {block.format === 'words' && <p className="text-xs text-muted">{t('wordsHint')}</p>}
    </>
  )
}

function PictureInput({ label, hint, onPick }: { label: string; hint?: string; onPick: (dataUrl: string) => void }) {
  const [bad, setBad] = useState(false)
  const pick = (file?: File) => {
    if (!file) return
    const ok = ['image/png', 'image/jpeg'].includes(file.type) && file.size < 290_000
    setBad(!ok)
    if (!ok) return
    const reader = new FileReader()
    reader.onload = () => onPick(reader.result as string)
    reader.readAsDataURL(file)
  }
  return <Row label={label} error={bad ? t('imageBad') : undefined} hint={hint ?? t('imageBad')}><input type="file" accept="image/png,image/jpeg" className="w-full text-xs" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = '' }} /></Row>
}

function ImageEditor({ block }: { block: BlockOf<'image'> }) {
  const set = useBlock(block)
  return (
    <>
      <PictureInput label={t('imageSource')} onPick={(dataUrl) => set((b) => { b.source = 'upload'; b.dataUrl = dataUrl })} />
      {block.source === 'upload' && <Button onClick={() => set((b) => { b.source = 'brand.logo'; delete b.dataUrl })}>{t('logo')}</Button>}
      <Row label={t('height')}><NumberInput value={block.heightMm} min={5} max={120} onChange={(n) => set((b) => { b.heightMm = n }, 'height')} /></Row>
    </>
  )
}

const SpacerEditor = ({ block }: { block: BlockOf<'spacer'> }) => {
  const set = useBlock(block)
  return <Row label={t('height')}><NumberInput value={block.heightMm} min={1} max={100} onChange={(n) => set((b) => { b.heightMm = n }, 'height')} /></Row>
}

const FreeEditor = ({ block }: { block: BlockOf<'free'> }) => {
  const set = useBlock(block)
  return <Row label={t('height')} hint={t('freeHint')}><NumberInput value={block.heightMm} min={5} max={280} onChange={(n) => set((b) => { b.heightMm = n }, 'height')} /></Row>
}

function QrEditor({ block, fields }: { block: BlockOf<'qr'>; fields: Field[] }) {
  const set = useBlock(block)
  return (
    <>
      <Row label={t('field')}><FieldSelect fields={fields} value={block.path} onChange={(p) => set((b) => { b.path = p })} /></Row>
      <Row label={t('height')}><NumberInput value={block.sizeMm} min={10} max={80} onChange={(n) => set((b) => { b.sizeMm = n }, 'size')} /></Row>
    </>
  )
}

function BarcodeEditor({ block, fields }: { block: BlockOf<'barcode'>; fields: Field[] }) {
  const set = useBlock(block)
  return (
    <>
      <Row label={t('field')}><FieldSelect fields={fields} value={block.path} onChange={(p) => set((b) => { b.path = p })} /></Row>
      <Row label={t('barcodeKind')} hint={t(`barcodeHint.${block.kind}`)}><Select value={block.kind} onChange={(e) => set((b) => { b.kind = e.target.value as typeof b.kind })}><Options prefix="barcode" list={BARCODES} /></Select></Row>
      <div className="grid grid-cols-2 gap-3">
        <Row label={t('height')}><NumberInput value={block.heightMm} min={5} max={60} onChange={(n) => set((b) => { b.heightMm = n }, 'height')} /></Row>
        <Row label={t('barWidth')}><NumberInput value={block.barMm} min={0.15} max={1} step={0.05} onChange={(n) => set((b) => { b.barMm = n }, 'bar')} /></Row>
      </div>
      <Check label={t('barcodeText')} checked={!!block.showValue} onChange={(on) => set((b) => { b.showValue = on })} />
    </>
  )
}

function ShapeEditor({ block, free }: { block: BlockOf<'shape'>; free: boolean }) {
  const set = useBlock(block)
  return (
    <>
      <Row label={t('shapeKind')}><Select value={block.shape} onChange={(e) => set((b) => { b.shape = e.target.value as typeof b.shape })}><Options prefix="shape" list={['rect', 'ellipse', 'vline']} /></Select></Row>
      {!free && <Row label={t('height')} hint={t('shapeHint')}><NumberInput value={block.heightMm} min={2} max={250} onChange={(n) => set((b) => { b.heightMm = n }, 'height')} /></Row>}
      <Check label={t('shapeLine')} checked={block.line !== 'none'} onChange={(on) => set((b) => { if (on) delete b.line; else b.line = 'none' })} />
      {block.line !== 'none' && (
        <>
          <Row label={t('lineColor')}><ColorInput value={block.line} onChange={(c) => set((b) => { if (c) b.line = c; else delete b.line }, 'line')} /></Row>
          <div className="grid grid-cols-2 gap-3">
            <Row label={t('lineStyle')}><Select value={block.lineStyle ?? 'solid'} onChange={(e) => set((b) => { b.lineStyle = e.target.value as typeof b.lineStyle })}><Options prefix="lineStyle" list={['solid', 'dashed', 'dotted']} /></Select></Row>
            <Row label={t('lineWidth')}><NumberInput value={block.lineMm ?? 0.3} min={0.1} max={5} step={0.1} onChange={(n) => set((b) => { b.lineMm = n }, 'lineMm')} /></Row>
          </div>
        </>
      )}
      {block.shape !== 'vline' && <Row label={t('shapeFill')}><ColorInput empty={t('none')} value={block.fill} onChange={(c) => set((b) => { if (c) b.fill = c; else delete b.fill }, 'fill')} /></Row>}
      {block.shape === 'rect' && <Row label={t('radius')}><NumberInput value={block.radiusMm ?? 0} min={0} max={50} step={0.5} onChange={(n) => set((b) => { if (n) b.radiusMm = n; else delete b.radiusMm }, 'radius')} /></Row>}
    </>
  )
}

function SignatureEditor({ block }: { block: BlockOf<'signature'> }) {
  const set = useBlock(block)
  return (
    <>
      <Row label={t('signShape')}><Select value={block.shape} onChange={(e) => set((b) => {
        b.shape = e.target.value as typeof b.shape
        // The first text follows the shape, until somebody writes another one.
        const usual = [{ ar: 'التوقيع', en: 'Signature' }, { ar: 'الختم', en: 'Stamp' }]
        if (usual.some((l) => l.ar === b.label.ar && l.en === b.label.en)) b.label = usual[b.shape === 'line' ? 0 : 1]
      })}><Options prefix="sign" list={['line', 'circle', 'box']} /></Select></Row>
      <LabelInput value={block.label} onChange={(l) => set((b) => { b.label = l }, 'label')} />
      <Row label={t('height')}><NumberInput value={block.heightMm} min={5} max={80} onChange={(n) => set((b) => { b.heightMm = n }, 'height')} /></Row>
      <PictureInput label={t('signPicture')} hint={t('signPictureHint')} onPick={(dataUrl) => set((b) => { b.dataUrl = dataUrl })} />
      {block.dataUrl && <Button look="ghost" onClick={() => set((b) => { delete b.dataUrl })}><X size={14} />{t('removePicture')}</Button>}
    </>
  )
}

function PenEditor({ block }: { block: BlockOf<'pen'> }) {
  const set = useBlock(block)
  const roll = useDesigner((s) => !pageSize(s.design.page)[1])
  return (
    <>
      <p className="text-xs text-muted">{t('penHint')}</p>
      {block.items.map((item, i) => (
        <div key={i} className="flex gap-1">
          <div className="min-w-0 flex-1"><LabelInput compact maxLength={200} value={item.label} onChange={(l) => set((b) => { b.items[i].label = l }, `l${i}`)} /></div>
          <IconButton label={t('remove')} disabled={block.items.length === 1} onClick={() => set((b) => { b.items.splice(i, 1) })}><X size={14} /></IconButton>
        </div>
      ))}
      {block.items.length < 12 && <Button look="dashed" onClick={() => set((b) => { b.items.push({ label: { ar: '', en: '' } }) })}><Plus size={14} />{t('penAdd')}</Button>}
      <div className="grid grid-cols-2 gap-3">
        {!roll && <Row label={t('penPerRow')}><Select value={block.perRow} onChange={(e) => set((b) => { b.perRow = Number(e.target.value) })}>{[1, 2, 3, 4].map((n) => <option key={n}>{n}</option>)}</Select></Row>}
        <Row label={t('penRow')}><NumberInput value={block.rowMm} min={6} max={40} onChange={(n) => set((b) => { b.rowMm = n }, 'row')} /></Row>
      </div>
      <Row label={t('lineStyle')}><Select value={block.lineStyle ?? 'solid'} onChange={(e) => set((b) => { b.lineStyle = e.target.value as typeof b.lineStyle })}><Options prefix="lineStyle" list={['dotted', 'solid', 'dashed']} /></Select></Row>
    </>
  )
}

function ColumnsEditor({ block }: { block: BlockOf<'columns'> }) {
  const set = useBlock(block)
  return (
    <>
      <Row label={t('columnCount')}><Select value={block.columns.length} onChange={(e) => set((b) => {
        if (e.target.value === '3') b.columns.push({ weight: 1, blocks: [] })
        // The content of a removed column moves to the one before it.
        else b.columns[1].blocks.push(...b.columns.pop()!.blocks)
      })}><option>2</option><option>3</option></Select></Row>
      <Row label={t('width')}><div className="flex gap-1.5">{block.columns.map((c, i) => <NumberInput key={i} aria-label={`${t('width')} ${i + 1}`} value={c.weight} min={1} max={12} onChange={(n) => set((b) => { b.columns[i].weight = n }, `w${i}`)} />)}</div></Row>
    </>
  )
}

function ListSelect({ fields, value, onChange }: { fields: Field[]; value: string; onChange: (f: Field) => void }) {
  const lists = fields.filter((f) => f.type === 'list')
  return <Row label={t('list')}><FieldSelect fields={lists} value={value} onChange={(_, f) => f && onChange(f)} /></Row>
}
const childrenOf = (fields: Field[], path: string) => fields.find((f) => f.path === path && f.type === 'list')?.children ?? []

function TableEditor({ block, fields }: { block: BlockOf<'table'>; fields: Field[] }) {
  const set = useBlock(block)
  const [open, setOpen] = useState<number | null>(null)
  const children = childrenOf(fields, block.path)
  const words = children.filter((c) => !isNumeric(c.type))
  const add = (path: string, f?: Field) => set((b) => { b.columns.push({ path, label: f ? { ar: f.labelAr, en: f.labelEn } : { ar: 'م', en: 'No.' }, weight: f ? 3 : 1, format: f ? formatOf(f.type) : 'number', ...(f && isNumeric(f.type) ? { align: 'end' as const } : {}) }) })
  return (
    <>
      <ListSelect fields={fields} value={block.path} onChange={(f) => set((b) => {
        b.path = f.path
        b.columns = (f.children ?? []).slice(0, 12).map((c) => ({ path: c.path, label: { ar: c.labelAr, en: c.labelEn }, weight: 2, format: formatOf(c.type), ...(isNumeric(c.type) ? { align: 'end' as const } : {}) }))
        delete b.groupBy; delete b.rules
      })} />
      <div className="space-y-1.5">
        <span className="text-xs text-muted">{t('columns')}</span>
        {block.columns.map((c, i) => (
          <div key={i} className="rounded-lg border border-line">
            <div className="flex items-center">
              <button type="button" className="min-w-0 flex-1 truncate px-2.5 py-1.5 text-start text-sm" onClick={() => setOpen(open === i ? null : i)}>{c.path === '#' ? t('rowNumber') : c.label.ar || c.path}</button>
              <IconButton label={t('up')} disabled={i === 0} onClick={() => { set((b) => { b.columns.splice(i - 1, 0, ...b.columns.splice(i, 1)) }); setOpen(null) }}>↑</IconButton>
              <IconButton label={t('down')} disabled={i === block.columns.length - 1} onClick={() => { set((b) => { b.columns.splice(i + 1, 0, ...b.columns.splice(i, 1)) }); setOpen(null) }}>↓</IconButton>
              <IconButton label={t('remove')} disabled={block.columns.length === 1} onClick={() => { set((b) => { b.columns.splice(i, 1) }); setOpen(null) }}><X size={14} /></IconButton>
            </div>
            {open === i && (
              <div className="space-y-2 border-t border-line p-2.5">
                <LabelInput value={c.label} onChange={(l) => set((b) => { b.columns[i].label = l }, `cl${i}`)} />
                <div className="grid grid-cols-2 gap-1.5">
                  <FormatRow value={c.format} onChange={(f) => set((b) => { b.columns[i].format = f })} />
                  <Row label={t('width')}><NumberInput value={c.weight} min={1} max={100} onChange={(n) => set((b) => { b.columns[i].weight = n }, `cw${i}`)} /></Row>
                  <Row label={t('align')}><Select value={c.align ?? 'start'} onChange={(e) => set((b) => { b.columns[i].align = e.target.value as 'start' })}><Options prefix="align" list={['start', 'center', 'end']} /></Select></Row>
                  {c.path !== '#' && <Row label={t('columnTotal')}><Select value={c.total ?? 'NONE'} onChange={(e) => set((b) => { b.columns[i].total = e.target.value as Agg })}><Options prefix="agg" list={TOTALS} /></Select></Row>}
                </div>
              </div>
            )}
          </div>
        ))}
        {block.columns.length < 12 && (
          <Select value="" onChange={(e) => e.target.value && add(e.target.value, children.find((x) => x.path === e.target.value))}>
            <option value="">+ {t('addColumn')}</option><option value="#">{t('rowNumber')}</option>{children.map((c) => <option key={c.path} value={c.path}>{fieldLabel(c)}</option>)}
          </Select>
        )}
      </div>
      <Check label={t('striped')} checked={!!block.striped} onChange={(v) => set((b) => { b.striped = v })} />
      <div className="space-y-1.5">
        <span className="text-xs text-muted">{t('groupLevels')}</span>
        {(block.groupBy ?? []).map((g, i) => (
          <div key={i} className="flex gap-1"><FieldSelect fields={words} value={g} onChange={(p) => set((b) => { b.groupBy![i] = p })} /><IconButton label={t('remove')} onClick={() => set((b) => { b.groupBy!.splice(i, 1) })}><X size={14} /></IconButton></div>
        ))}
        {(block.groupBy?.length ?? 0) < 3 && words.length > 0 && <Button look="dashed" onClick={() => set((b) => { (b.groupBy ??= []).push((words.find((w) => !b.groupBy!.includes(w.path)) ?? words[0]).path) })}><Plus size={14} />{t('addGroup')}</Button>}
      </div>
      <div className="space-y-1.5">
        <span className="text-xs text-muted">{t('rules')}</span>
        {(block.rules ?? []).map((r, i) => (
          <div key={i} className="space-y-1.5 rounded-lg border border-line p-2.5">
            <ConditionInputs value={r} fields={children} onChange={(c) => set((b) => { Object.assign(b.rules![i], c) }, `r${i}`)} />
            <Select aria-label={t('rules')} value={r.target} onChange={(e) => set((b) => { b.rules![i].target = e.target.value as 'row' })}><Options prefix="target" list={['row', 'cell']} /></Select>
            <Row label={t('color')}><ColorInput brand={false} value={r.color} onChange={(c) => set((b) => { if (c) b.rules![i].color = c; else delete b.rules![i].color }, `rc${i}`)} /></Row>
            <Row label={t('background')}><ColorInput brand={false} value={r.background} onChange={(c) => set((b) => { if (c) b.rules![i].background = c; else delete b.rules![i].background }, `rb${i}`)} /></Row>
            <Button look="ghost" onClick={() => set((b) => { b.rules!.splice(i, 1) })}><X size={14} />{t('remove')}</Button>
          </div>
        ))}
        {(block.rules?.length ?? 0) < 10 && children.length > 0 && <Button look="dashed" onClick={() => set((b) => { (b.rules ??= []).push({ path: (children.find((c) => isNumeric(c.type)) ?? children[0]).path, op: 'gt', value: '0', target: 'cell', color: '#b42318' }) })}><Plus size={14} />{t('addRule')}</Button>}
      </div>
    </>
  )
}

function TotalsEditor({ block, fields }: { block: BlockOf<'totals'>; fields: Field[] }) {
  const set = useBlock(block)
  return (
    <>
      {block.rows.map((r, i) => (
        <div key={i} className="space-y-1.5 rounded-lg border border-line p-2.5">
          <div className="flex gap-1"><FieldSelect fields={fields} value={r.path} onChange={(p, f) => set((b) => { b.rows[i].path = p; if (f) { b.rows[i].label = { ar: f.labelAr, en: f.labelEn }; b.rows[i].format = formatOf(f.type) } })} />
            <IconButton label={t('remove')} disabled={block.rows.length === 1} onClick={() => set((b) => { b.rows.splice(i, 1) })}><X size={14} /></IconButton></div>
          <LabelInput compact value={r.label} onChange={(l) => set((b) => { b.rows[i].label = l }, `l${i}`)} />
          <Check label={t('strong')} checked={!!r.strong} onChange={(v) => set((b) => { b.rows[i].strong = v })} />
        </div>
      ))}
      {block.rows.length < 12 && <Button look="dashed" onClick={() => set((b) => { const f = fields[0]; b.rows.push({ path: f.path, label: { ar: f.labelAr, en: f.labelEn }, format: formatOf(f.type) }) })}><Plus size={14} />{t('addRow')}</Button>}
    </>
  )
}

function ChartEditor({ block, fields }: { block: BlockOf<'chart'>; fields: Field[] }) {
  const set = useBlock(block)
  const children = childrenOf(fields, block.path)
  const numbers = children.filter((c) => isNumeric(c.type))
  const round = block.chart === 'pie' || block.chart === 'donut'
  return (
    <>
      <Row label={t('chartKind')}><Select value={block.chart} onChange={(e) => set((b) => { b.chart = e.target.value as ChartKind })}><Options prefix="chart" list={['bar', 'hbar', 'stacked', 'line', 'area', 'pie', 'donut']} /></Select></Row>
      <ListSelect fields={fields} value={block.path} onChange={(f) => set((b) => {
        const n = f.children?.find((c) => isNumeric(c.type)), w = f.children?.find((c) => !isNumeric(c.type))
        if (!n || !w) return
        b.path = f.path; b.category = w.path; b.series = [{ path: n.path, label: { ar: n.labelAr, en: n.labelEn } }]; b.format = formatOf(n.type)
      })} />
      <Row label={t('title')}><LabelInput value={block.title} onChange={(l) => set((b) => { b.title = l }, 'title')} /></Row>
      <Row label={t('category')}><FieldSelect fields={children} value={block.category} onChange={(p) => set((b) => { b.category = p })} /></Row>
      <div className="space-y-1.5">
        <span className="text-xs text-muted">{t('series')}</span>
        {(round ? block.series.slice(0, 1) : block.series).map((s, i) => (
          <div key={i} className="space-y-1.5 rounded-lg border border-line p-2.5">
            <div className="flex gap-1"><FieldSelect fields={numbers} value={s.path} onChange={(p, f) => set((b) => { b.series[i].path = p; if (f) b.series[i].label = { ar: f.labelAr, en: f.labelEn } })} />
              {block.series.length > 1 && <IconButton label={t('remove')} onClick={() => set((b) => {
                // Remaining series keep the colour they had.
                b.series.forEach((x, k) => { x.color ??= SERIES_COLORS[k] })
                b.series.splice(i, 1)
              })}><X size={14} /></IconButton>}</div>
            <LabelInput compact value={s.label} onChange={(l) => set((b) => { b.series[i].label = l }, `s${i}`)} />
            {!round && <ColorInput value={s.color} onChange={(c) => set((b) => { if (c) b.series[i].color = c; else delete b.series[i].color }, `c${i}`)} />}
          </div>
        ))}
        {!round && block.series.length < 8 && numbers.length > 0 && <Button look="dashed" onClick={() => set((b) => { const f = numbers.find((n) => b.series.every((s) => s.path !== n.path)) ?? numbers[0]; b.series.push({ path: f.path, label: { ar: f.labelAr, en: f.labelEn } }) })}><Plus size={14} />{t('addSeries')}</Button>}
      </div>
      <FormatRow value={block.format} onChange={(f) => set((b) => { b.format = f })} />
      <Row label={t('height')}><NumberInput value={block.heightMm} min={20} max={250} onChange={(n) => set((b) => { b.heightMm = n }, 'height')} /></Row>
      {!round && <Check label={t('showValues')} checked={!!block.showValues} onChange={(v) => set((b) => { b.showValues = v })} />}
    </>
  )
}

const AGGS: Agg[] = ['SUM', 'AVG', 'MIN', 'MAX', 'COUNT']

function KpiEditor({ block, fields }: { block: BlockOf<'kpi'>; fields: Field[] }) {
  const set = useBlock(block)
  const children = childrenOf(fields, block.path)
  const usable = block.agg === 'COUNT' ? children : children.filter((c) => isNumeric(c.type))
  return (
    <>
      <ListSelect fields={fields} value={block.path} onChange={(f) => set((b) => { const n = f.children?.find((c) => isNumeric(c.type)); if (n) { b.path = f.path; b.value = n.path; b.format = formatOf(n.type) } })} />
      <Row label={t('calculation')}><Select value={block.agg} onChange={(e) => set((b) => { b.agg = e.target.value as typeof b.agg; if (e.target.value === 'COUNT') b.format = 'number' })}><Options prefix="agg" list={AGGS} /></Select></Row>
      {block.agg !== 'COUNT' && <Row label={t('value')}><FieldSelect fields={usable} value={block.value} onChange={(p, f) => set((b) => { b.value = p; if (f) b.format = formatOf(f.type) })} /></Row>}
      <Row label={t('label')}><LabelInput value={block.label} onChange={(l) => set((b) => { b.label = l }, 'label')} /></Row>
      <FormatRow value={block.format} onChange={(f) => set((b) => { b.format = f })} />
    </>
  )
}

function PivotEditor({ block, fields }: { block: BlockOf<'pivot'>; fields: Field[] }) {
  const set = useBlock(block)
  const children = childrenOf(fields, block.path)
  return (
    <>
      <ListSelect fields={fields} value={block.path} onChange={(f) => set((b) => {
        const w = (f.children ?? []).filter((c) => !isNumeric(c.type)), n = f.children?.find((c) => isNumeric(c.type))
        if (n && w.length > 1) { b.path = f.path; b.row = w[0].path; b.column = w[1].path; b.value = n.path; b.format = formatOf(n.type) }
      })} />
      <Row label={t('title')}><LabelInput value={block.label} onChange={(l) => set((b) => { b.label = l }, 'label')} /></Row>
      <Row label={t('pivotRow')}><FieldSelect fields={children} value={block.row} onChange={(p) => set((b) => { b.row = p })} /></Row>
      <Row label={t('pivotColumn')}><FieldSelect fields={children} value={block.column} onChange={(p) => set((b) => { b.column = p })} /></Row>
      <Row label={t('value')}><FieldSelect fields={children.filter((c) => isNumeric(c.type))} value={block.value} onChange={(p, f) => set((b) => { b.value = p; if (f) b.format = formatOf(f.type) })} /></Row>
      <Row label={t('calculation')}><Select value={block.agg} onChange={(e) => set((b) => { b.agg = e.target.value as 'SUM' })}><Options prefix="agg" list={AGGS} /></Select></Row>
      <FormatRow value={block.format} onChange={(f) => set((b) => { b.format = f })} />
    </>
  )
}

export const isReport = (d: Design) => d.documentType === REPORT
