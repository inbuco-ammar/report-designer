import { describe, expect, it } from 'vitest'
import type { Field } from './model'
import { alreadyThere, isOwn, ownCode } from './ownFields'

const f = (path: string, labelAr: string, labelEn: string, type: Field['type'] = 'text'): Field => ({ path, type, labelAr, labelEn })
const fields = [f('invoice.number', 'رقم الفاتورة', 'Invoice number'), f('invoice.total', 'الإجمالي', 'Total', 'currency'), f('customer.nameAr', 'اسم العميل (عربي)', 'Customer name (Arabic)'), f('invoice.lines', 'بنود الفاتورة', 'Invoice lines', 'list'), f('custom.po', 'أمر الشراء', 'PO')]
const found = (...names: string[]) => alreadyThere(names, fields).map((x) => x.path)

describe('fields that a tenant adds', () => {
  it('notices what the system already has, however it is written', () => {
    expect(found('اجمالي')).toEqual(['invoice.total'])
    expect(found('الفاتورة رقم')).toEqual(['invoice.number'])
    expect(found('', 'TOTAL')).toEqual(['invoice.total'])
    expect(found('العميل')).toEqual(['customer.nameAr'])
  })
  it('stays quiet for something new', () => {
    expect(found('رقم أمر الشراء', 'PO number')).toEqual([])
    expect(found('', ' ', 'no')).toEqual([])
    expect(isOwn(fields[4])).toBe(true)
  })
  it('makes codes that the server accepts', () => {
    const ok = /^[a-z][a-z0-9_]{0,29}$/
    expect(ownCode('PO number', [])).toBe('po_number')
    expect(ownCode('PO number', ['po_number', 'po_number_2'])).toBe('po_number_3')
    expect(ownCode('', ['field_1'])).toBe('field_2')
    for (const s of ['رقم', '123', '_x_', '2nd date', 'A very long name that does not fit in there']) expect(ownCode(s, [])).toMatch(ok)
  })
})
