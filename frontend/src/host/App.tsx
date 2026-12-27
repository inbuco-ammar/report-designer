import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query'
import i18n from 'i18next'
import { FileText, Globe, LayoutTemplate, Languages, LibraryBig, ListChecks, ListPlus, Moon, PieChart, Sun, type LucideIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { BrowserRouter, Navigate, NavLink, Outlet, Route, Routes } from 'react-router'
import { designsApi } from '../print-designs/api'
import { DesignerPage, DesignsPage } from '../print-designs/pages/DesignsPage'
import { FieldAccessPage } from '../print-designs/pages/FieldAccessPage'
import { CustomFieldsPage, DocumentsPage, GalleryPage, ReportPage, ReportsPage } from '../print-designs/pages/TenantPages'
import { t, type Key } from '../print-designs/strings'
import { IconButton, Select, Toasts } from '../print-designs/ui'

// Stands in for the main project's shell: menu, sign-in, language and theme. Only src/print-designs moves in the merge.

const queries = new QueryClient({ defaultOptions: { queries: { staleTime: 10_000, refetchOnWindowFocus: false, retry: 1 } } })
const platform = designsApi('platform')
const tenant = designsApi('tenant')

type Session = { user: string | null; current: string | null; tenants: { key: string; schemaName: string; nameAr: string; nameEn: string }[] }
const TENANT_MENU: [string, Key, LucideIcon][] = [
  ['/gallery', 'gallery', LibraryBig], ['/designs', 'myDesigns', LayoutTemplate], ['/reports', 'reports', PieChart], ['/documents', 'documents', FileText], ['/custom-fields', 'customFields', ListPlus],
]

const store = { get: (k: string) => { try { return localStorage.getItem(k) } catch { return null } }, set: (k: string, v: string) => { try { localStorage.setItem(k, v) } catch { /* private window */ } } }

export function App() {
  const [lang, setLang] = useState(store.get('lang') === 'en' ? 'en' : 'ar')
  const [dark, setDark] = useState(store.get('theme') !== 'light')
  useEffect(() => { document.documentElement.classList.toggle('dark', dark); store.set('theme', dark ? 'dark' : 'light') }, [dark])
  const switchLang = () => {
    const next = lang === 'ar' ? 'en' : 'ar'
    void i18n.changeLanguage(next).then(() => { document.documentElement.lang = next; document.documentElement.dir = next === 'ar' ? 'rtl' : 'ltr'; store.set('lang', next); setLang(next) })
  }
  return (
    <QueryClientProvider client={queries}>
      <BrowserRouter><Shell key={lang} dark={dark} onDark={() => setDark(!dark)} onLang={switchLang} /></BrowserRouter>
      <Toasts />
    </QueryClientProvider>
  )
}

function Shell({ dark, onDark, onLang }: { dark: boolean; onDark: () => void; onLang: () => void }) {
  const session = useQuery({ queryKey: ['session'], queryFn: async () => (await fetch('/api/example/session')).json() as Promise<Session> })
  const enter = async (user: string) => {
    await fetch(`/api/example/session/${user}`, { method: 'POST' })
    window.location.assign('/')
  }
  const user = session.data?.user
  useEffect(() => { if (session.data && !session.data.user) void enter('acme') }, [session.data])
  if (session.isError) return <p className="p-10 text-center text-bad">{t('error.other')}</p>
  if (!user) return <p className="p-10 text-center text-muted">{t('loading')}</p>
  const admin = user === 'admin'
  const menu = admin ? ([['/admin/designs', 'generalDesigns', Globe], ['/admin/fields', 'fieldAccess', ListChecks]] as typeof TENANT_MENU) : TENANT_MENU
  const ar = i18n.language !== 'en'

  const layout = (
    <div className="flex min-h-dvh flex-col lg:flex-row">
      <nav className="flex shrink-0 flex-col gap-1 border-line bg-panel p-4 max-lg:border-b lg:w-64 lg:border-e">
        <label className="mb-4 block text-xs text-muted">{ar ? 'الدخول باسم (للتجربة فقط)' : 'Signed in as (example only)'}
          <Select className="mt-1" value={user} onChange={(e) => void enter(e.target.value)}>
            <option value="admin">{ar ? 'مدير المنصة' : 'Platform admin'}</option>
            {session.data!.tenants.map((x) => <option key={x.key} value={x.key}>{ar ? x.nameAr : x.nameEn}</option>)}
          </Select>
        </label>
        <div className="flex gap-1 max-lg:overflow-x-auto lg:flex-col">
          {menu.map(([to, key, Icon]) => <NavLink key={to} to={to} className={({ isActive }) => `flex items-center gap-2.5 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium ${isActive ? 'bg-brand/15 text-brand' : 'text-muted hover:bg-soft'}`}><Icon size={17} />{t(key)}</NavLink>)}
        </div>
        <div className="flex gap-1 lg:mt-auto">
          <IconButton label={ar ? 'English' : 'العربية'} onClick={onLang}><Languages size={17} /></IconButton>
          <IconButton label={ar ? 'المظهر' : 'Theme'} onClick={onDark}>{dark ? <Sun size={17} /> : <Moon size={17} />}</IconButton>
          {session.data!.current && <code className="ms-auto self-center text-xs text-muted" dir="ltr">{session.data!.current}</code>}
        </div>
      </nav>
      <main className="min-w-0 flex-1 p-6"><div className="mx-auto max-w-6xl"><Outlet /></div></main>
    </div>
  )

  return admin ? (
    <Routes>
      <Route element={layout}>
        <Route path="/admin/designs" element={<DesignsPage api={platform} base="/admin/designs" />} />
        <Route path="/admin/fields" element={<FieldAccessPage />} />
      </Route>
      <Route path="/admin/designs/:id" element={<DesignerPage api={platform} base="/admin/designs" />} />
      <Route path="*" element={<Navigate to="/admin/designs" replace />} />
    </Routes>
  ) : (
    <Routes>
      <Route element={layout}>
        <Route path="/gallery" element={<GalleryPage />} />
        <Route path="/designs" element={<DesignsPage api={tenant} base="/designs" />} />
        <Route path="/reports" element={<ReportsPage />} />
        <Route path="/reports/:source/:id" element={<ReportPage />} />
        <Route path="/documents" element={<DocumentsPage />} />
        <Route path="/custom-fields" element={<CustomFieldsPage />} />
      </Route>
      <Route path="/designs/:id" element={<DesignerPage api={tenant} base="/designs" />} />
      <Route path="*" element={<Navigate to="/gallery" replace />} />
    </Routes>
  )
}
