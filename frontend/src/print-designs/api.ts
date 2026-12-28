import type { Data } from './data'
import type { Design, Field, Paper, ReportSource } from './model'
import { t, type Key } from './strings'

export type Surface = 'platform' | 'tenant'
export type DesignSummary = {
  id: number; documentType: string; nameAr: string; nameEn: string; status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED'
  publishedVersion: number; hasDraft: boolean; copiedFromGlobalId: number | null; updatedAt: string; revision: number
  /** Of the published version. */
  paper: Paper | null
}
export type DocumentType = { documentType: string; nameAr: string; nameEn: string; fields: Field[]; sample: Data }
export type GalleryItem = { id: number; documentType: string; nameAr: string; nameEn: string; version: number; content: Design }
export type Choice = { documentType: string; paper: Paper; isMain: boolean; source: 'GLOBAL' | 'TENANT'; designId: number; version: number; nameAr: string; nameEn: string; isDefault: boolean; newerVersion: number | null }
export type ReportRow = { source: 'GLOBAL' | 'TENANT'; id: number; nameAr: string; nameEn: string; version: number }
export type DocumentRow = { document: { id: number; number: string; date: string; partyAr: string; partyEn: string; total: number; currency: string }; issuedAt: string | null; design: DocumentDesign | null }
/** The design an invoice was issued with, or the one chosen for it alone. */
export type DocumentDesign = { paper: Paper; source: 'GLOBAL' | 'TENANT'; designId: number; version: number; nameAr: string; nameEn: string; newerVersion: number | null }
export type CustomField = { id: number; documentType: string; code: string; labelAr: string; labelEn: string; dataType: 'TEXT' | 'NUMBER' | 'DATE' }
export type HiddenField = { scope: string; path: string }
export type ParamValues = Record<string, string | null>

export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, readonly details: string[]) { super(code) }
}

const KNOWN = ['VALIDATION_FAILED', 'CONCURRENCY_CONFLICT', 'DESIGN_IN_USE', 'DESIGN_NOT_PUBLISHED', 'NOTHING_TO_PUBLISH', 'CODE_IN_USE', 'FIELD_IN_USE', 'ALREADY_ISSUED', 'NO_DESIGN', 'ELEMENT_LOCKED']
export function errorText(e: unknown): string {
  if (!(e instanceof ApiError) || !KNOWN.includes(e.code)) return t('error.other')
  const text = t(`error.${e.code}` as Key)
  return e.details.length ? `${text}: ${e.details.slice(0, 3).join(' · ')}` : text
}

async function send(url: string, method = 'GET', body?: unknown): Promise<Response> {
  const r = await fetch(url, { method, headers: body === undefined ? undefined : { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })
  if (r.ok) return r
  const p = await r.json().catch(() => ({})) as { code?: string; details?: string[] }
  throw new ApiError(r.status, p.code ?? 'UNKNOWN', p.details ?? [])
}
const json = async <T,>(url: string, method?: string, body?: unknown): Promise<T> => {
  const r = await send(url, method, body)
  return (r.status === 204 ? undefined : await r.json()) as T
}
const blob = async (url: string, method?: string, body?: unknown) => (await send(url, method, body)).blob()

export function designsApi(surface: Surface) {
  const base = `/api/${surface}/v1/print-designs`
  // A tenant's design keeps the hidden fields it already uses, so the server is told which design is open.
  const open = (designId?: number) => (surface === 'tenant' && designId ? `?designId=${designId}` : '')
  return {
    surface,
    documentTypes: (designId?: number) => json<DocumentType[]>(`${base}/document-types${open(designId)}`),
    sources: (designId?: number) => json<ReportSource[]>(`${base}/report-sources${open(designId)}`),
    list: () => json<DesignSummary[]>(`${base}/designs`),
    get: (id: number) => json<{ design: DesignSummary; content: Design }>(`${base}/designs/${id}`),
    create: (b: { documentType: string; nameAr: string; nameEn: string; content: Design }) => json<DesignSummary>(`${base}/designs`, 'POST', b),
    save: (id: number, b: { nameAr: string; nameEn: string; content: Design; revision: number }) => json<DesignSummary>(`${base}/designs/${id}`, 'PUT', b),
    act: (id: number, action: 'publish' | 'archive' | 'restore', revision: number) => json<DesignSummary>(`${base}/designs/${id}/${action}`, 'POST', { revision }),
    preview: (b: { documentType: string; content: Design; documentId?: number; params?: ParamValues; designId?: number }) => blob(`${base}/preview`, 'POST', b),
    reportData: (content: Design, params?: ParamValues, designId?: number) => json<Data>(`${base}/report-data`, 'POST', { documentType: 'REPORT', content, params, designId }),
  }
}
export const platformApi = {
  hiddenFields: () => json<HiddenField[]>('/api/platform/v1/print-designs/hidden-fields'),
  setHidden: (field: HiddenField, hidden: boolean) => json<void>('/api/platform/v1/print-designs/hidden-fields', 'PUT', { ...field, hidden }),
}
export type DesignsApi = ReturnType<typeof designsApi>

/** Mirrors ReportDefinition.MaxExportRows on the server. */
export const EXCEL_ROWS = 50_000

const T = '/api/tenant/v1/print-designs'
export const tenantApi = {
  gallery: () => json<GalleryItem[]>(`${T}/gallery`),
  copy: (id: number) => json<DesignSummary>(`${T}/gallery/${id}/copy`, 'POST', {}),
  choices: () => json<Choice[]>(`${T}/choices`),
  choose: (type: string, source: 'GLOBAL' | 'TENANT', designId: number) => json<Choice>(`${T}/choices/${type}`, 'PUT', { source, designId }),
  forget: (type: string, paper: Paper) => json<void>(`${T}/choices/${type}/${paper}`, 'DELETE'),
  setMain: (type: string, paper: Paper) => json<void>(`${T}/choices/${type}/${paper}/main`, 'PUT'),
  reports: () => json<ReportRow[]>(`${T}/reports`),
  report: (source: string, id: number) => json<{ report: ReportRow; content: Design }>(`${T}/reports/${source}/${id}`),
  /** `forExcel` brings longer lists than the screen shows. */
  run: (source: string, id: number, params?: ParamValues, forExcel = false) => json<Data>(`${T}/reports/${source}/${id}/run`, 'POST', { params, export: forExcel }),
  reportPdf: (source: string, id: number, params?: ParamValues) => blob(`${T}/reports/${source}/${id}/pdf`, 'POST', { params }),
  documents: (type: string) => json<DocumentRow[]>(`${T}/documents/${type}`),
  documentData: (type: string, id: number, designId?: number) => json<Data>(`${T}/documents/${type}/${id}/data${designId ? `?designId=${designId}` : ''}`),
  documentPdf: (type: string, id: number, paper?: Paper) => blob(`${T}/documents/${type}/${id}/pdf${paper ? `?paper=${paper}` : ''}`),
  chooseFor: (type: string, id: number, design: { source: 'GLOBAL' | 'TENANT'; designId: number } | null) => json<void>(`${T}/documents/${type}/${id}/design`, design ? 'PUT' : 'DELETE', design ?? undefined),
  issue: (type: string, id: number) => json<void>(`${T}/documents/${type}/${id}/issue`, 'POST', {}),
  saveValues: (type: string, id: number, values: Record<string, string>) => json<void>(`${T}/documents/${type}/${id}/custom-values`, 'PUT', values),
  customFields: () => json<CustomField[]>(`${T}/custom-fields`),
  addCustomField: (b: Omit<CustomField, 'id'>) => json<CustomField>(`${T}/custom-fields`, 'POST', b),
  deleteCustomField: (id: number) => json<void>(`${T}/custom-fields/${id}`, 'DELETE'),
}
