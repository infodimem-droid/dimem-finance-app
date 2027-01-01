import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// kiosk.html is a second page (workshop clock phone) with its own manifest
const kioskManifest = () => ({
  name: 'kiosk-manifest',
  transformIndexHtml: { order: 'post', handler(html, ctx) {
    if (!String(ctx.path || ctx.filename || '').includes('kiosk')) return html
    return html.replace(/<link rel="manifest"[^>]*>/g, m => (m.includes('kiosk') ? m : ''))
  } },
})

export default defineConfig({
  build: { rollupOptions: { input: { main: 'index.html', kiosk: 'kiosk.html' } } },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      workbox: { navigateFallbackDenylist: [/^\/kiosk/] },
      devOptions: {
        enabled: true, // lets the service worker run on localhost during npm run dev, so you can test installability now
      },
      manifest: {
        name: 'DiMEM Finance — The Ledger',
        short_name: 'The Ledger',
        description: 'DiMEM (Pty) Ltd company books',
        start_url: '/',
        display: 'standalone',
        background_color: '#ffffff',
        theme_color: '#1a1a2e',
        icons: [
          {
            src: 'pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
          },
        ],
      },
    }),
    kioskManifest(),
  ],
})
