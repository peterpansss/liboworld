// Libo Landing — liboworld.com
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HelmetProvider } from 'react-helmet-async'

// Self-hosted fonts (replaces Google Fonts CDN). Imported before index.css
// so @font-face declarations are processed first.
import '@fontsource/inter/400.css'
import '@fontsource/inter/500.css'
import '@fontsource/inter/600.css'
import '@fontsource/inter/700.css'
import '@fontsource/inter/800.css'
import '@fontsource/inter/900.css'
import '@fontsource/barlow-condensed/400.css'
import '@fontsource/barlow-condensed/600.css'
import '@fontsource/barlow-condensed/700.css'
import '@fontsource/barlow-condensed/800.css'
import '@fontsource/barlow-condensed/900.css'

import './index.css'
import { i18nReady } from './i18n'
import App from './App'

const mount = () =>
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <HelmetProvider>
        <App />
      </HelmetProvider>
    </StrictMode>,
  )

// A visitor whose saved language is code-split (it, nl, zh, ...) would see one
// English frame before their bundle arrives. Wait for it, but never longer
// than 1.5 s: on a slow or failed fetch the page renders in English and the
// bundle swaps in when it lands. Inlined languages resolve immediately.
let mounted = false
const mountOnce = () => {
  if (mounted) return
  mounted = true
  mount()
}
void i18nReady.then(mountOnce)
setTimeout(mountOnce, 1500)
