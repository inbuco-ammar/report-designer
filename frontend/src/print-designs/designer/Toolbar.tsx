import {
  AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignHorizontalSpaceAround, AlignStartHorizontal, AlignStartVertical, AlignVerticalSpaceAround,
  ArrowDownToLine, ArrowUpToLine, ChevronDown, ChevronUp, ClipboardPaste, Copy, CopyPlus, MoveHorizontal, MoveVertical, Paintbrush, PaintRoller, Scissors, Trash2, type LucideIcon,
} from 'lucide-react'
import type { Field } from '../model'
import { t, type Key } from '../strings'
import { IconButton } from '../ui'
import { arrangeBlocks, copyBlocks, copyStyle, cutBlocks, duplicateBlocks, orderBlocks, pasteBlocks, pasteStyle, removeBlocks, useClipboard } from './actions'
import type { Arrange, Order } from './arrange'
import { useDesigner } from './store'
import { find } from './tree'

/** Copying and the like, for whatever is selected. */
export function ActionBar({ fields }: { fields: Field[] }) {
  const any = useDesigner((s) => s.selection.some((id) => find(s.design, id)))
  const blocks = useClipboard((s) => s.blocks.length > 0), style = useClipboard((s) => !!s.style)
  const tool = (label: Key, Icon: LucideIcon, run: () => void, on: boolean) => <IconButton label={t(label)} disabled={!on} onClick={run}><Icon size={15} /></IconButton>
  return (
    <div className="flex items-center justify-between border-b border-line px-3 py-1.5" role="toolbar" aria-label={t('editing')}>
      {tool('cutBlock', Scissors, cutBlocks, any)}
      {tool('copyBlock', Copy, () => void copyBlocks(), any)}
      {tool('pasteBlock', ClipboardPaste, () => pasteBlocks(fields), blocks)}
      {tool('duplicateBlock', CopyPlus, () => duplicateBlocks(), any)}
      {tool('copyStyle', Paintbrush, copyStyle, any)}
      {tool('pasteStyle', PaintRoller, pasteStyle, any && style)}
      {tool('removeBlock', Trash2, () => removeBlocks(), any)}
    </div>
  )
}

/** Aligning and stacking, for items of one free area. */
export function ArrangeTools({ count }: { count: number }) {
  const rtl = useDesigner((s) => s.design.page.direction === 'rtl')
  const line = (label: Key, Icon: LucideIcon, how: Arrange, least = 1) => <IconButton key={how} label={t(label)} disabled={count < least} onClick={() => arrangeBlocks(how)}><Icon size={16} /></IconButton>
  const layer = (label: Key, Icon: LucideIcon, how: Order) => <IconButton key={how} label={t(label)} onClick={() => orderBlocks(how)}><Icon size={16} /></IconButton>
  return (
    <>
      <p className="text-xs text-muted">{t(count > 1 ? 'alignEachOther' : 'alignArea')}</p>
      <div className="flex justify-between" dir="ltr">
        {line('alignLeft', AlignStartVertical, rtl ? 'end' : 'start')}{line('alignCentre', AlignCenterVertical, 'centre')}{line('alignRight', AlignEndVertical, rtl ? 'start' : 'end')}
        {line('alignTop', AlignStartHorizontal, 'top')}{line('alignMiddle', AlignCenterHorizontal, 'middle')}{line('alignBottom', AlignEndHorizontal, 'bottom')}
      </div>
      {count > 1 && (
        <div className="flex justify-between" dir="ltr">
          {line('sameWidth', MoveHorizontal, 'sameWidth')}{line('sameHeight', MoveVertical, 'sameHeight')}
          {line('spaceX', AlignHorizontalSpaceAround, 'spaceX', 3)}{line('spaceY', AlignVerticalSpaceAround, 'spaceY', 3)}
        </div>
      )}
      <p className="text-xs text-muted">{t('layers')}</p>
      <div className="flex justify-between" dir="ltr">
        {layer('toFront', ArrowUpToLine, 'front')}{layer('forward', ChevronUp, 'forward')}{layer('backward', ChevronDown, 'backward')}{layer('toBack', ArrowDownToLine, 'back')}
      </div>
    </>
  )
}
