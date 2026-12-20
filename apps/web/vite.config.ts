// Vite config for the donor pages and the mandal app.
//
// - Donor pages (/, /m/:slug, /r/:id) and the app (/app/*) are separate lazy chunks.
// - The PWA service worker is registered only by the /app chunk and scoped to /app/,
//   so donors never download dashboard code.
// - In development, /api and /socket.io are proxied to the API (default http://localhost:4000).
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

const apiTarget = process.env.VITE_API_PROXY_TARGET ?? 'http://localhost:4000';

export default defineConfig({
  envDir: '../..', // one .env at the repo root for every app
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      injectRegister: false, // registered manually from the /app chunk (src/pwa/register.ts)
      registerType: 'autoUpdate',
      scope: '/app/',
      manifest: {
        name: 'Vargani',
        short_name: 'Vargani',
        description: 'Collect vargani and watch collections live',
        start_url: '/app/',
        scope: '/app/',
        display: 'standalone',
        background_color: '#fff7ed',
        theme_color: '#c2410c',
        lang: 'mr',
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        navigateFallback: '/index.html',
        navigateFallbackAllowlist: [/^\/app/],
        globPatterns: ['**/*.{js,css,html,woff2,png,svg}'],
      },
    }),
  ],
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': { target: apiTarget, changeOrigin: false },
      '/socket.io': { target: apiTarget, ws: true },
    },
  },
  preview: { port: 4173 },
});
