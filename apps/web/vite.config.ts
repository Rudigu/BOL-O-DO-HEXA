import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

function normalizeBasePath(raw?: string): string {
  const trimmed = raw?.trim();
  if (!trimmed || trimmed === '/') {
    return '/';
  }
  const withLeading = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return withLeading.endsWith('/') ? withLeading : `${withLeading}/`;
}

const base = normalizeBasePath(process.env.VITE_BASE_PATH);

export default defineConfig({
  base,
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: [
        'brand/BebasNeue-Regular.ttf',
        'brand/simbolo-escuro.svg',
        'brand/simbolo-claro.svg',
        'brand/monograma-h6.svg',
        'brand/icone-app-512.png',
        'brand/icone-app-1024.png',
      ],
      manifest: {
        name: 'Bolão do Hexa',
        short_name: 'Hexa',
        description: 'Bolão entre amigos: ranking, palpites e mural dos campeões.',
        lang: 'pt-BR',
        theme_color: '#0B0D0C',
        background_color: '#0B0D0C',
        display: 'standalone',
        start_url: base,
        scope: base,
        icons: [
          {
            src: `${base}brand/icone-app-512.png`,
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable',
          },
          {
            src: `${base}brand/icone-app-1024.png`,
            sizes: '1024x1024',
            type: 'image/png',
            purpose: 'any',
          },
        ],
      },
    }),
  ],
});
