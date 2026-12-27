import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // print.html is the page headless Chromium opens to make a PDF.
  build: { rollupOptions: { input: { main: 'index.html', print: 'print.html' } } },
  server: { port: 5173, proxy: { '/api': 'http://localhost:5080' } },
})
