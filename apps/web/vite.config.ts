import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg'],
      manifest: {
        name: 'Nivela',
        short_name: 'Nivela',
        description: 'Entrena razonamiento verbal, razonamiento matemático y ciencias escribiendo tu razonamiento. Retroalimentación en segundos, solo o en grupo.',
        lang: 'es-PE',
        start_url: '/',
        display: 'standalone',
        background_color: '#d6efff',
        theme_color: '#ff8a3d',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // The app opens offline; API calls are never cached.
        navigateFallback: '/index.html',
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        // Spanish only needs the Latin font subsets: the others are not precached.
        globIgnores: ['**/*-{greek,greek-ext,cyrillic,cyrillic-ext,vietnamese}-*.woff2'],
      },
    }),
  ],
  // Fixed ports in the 471x block so Nivela never collides with other local projects.
  server: { port: 4710, strictPort: true },
  preview: { port: 4711, strictPort: true },
});
