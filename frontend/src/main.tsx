import i18n from 'i18next'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { initReactI18next } from 'react-i18next'
import { App } from './host/App'
import './index.css'
import { resources } from './print-designs/strings'

let lng = 'ar'
try { if (localStorage.getItem('lang') === 'en') lng = 'en' } catch { /* private window */ }
document.documentElement.lang = lng
document.documentElement.dir = lng === 'ar' ? 'rtl' : 'ltr'

void i18n.use(initReactI18next).init({ lng, fallbackLng: 'ar', resources, interpolation: { escapeValue: false } }).then(() => {
  createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
})
