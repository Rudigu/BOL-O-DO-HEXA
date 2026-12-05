import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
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
        start_url: '/',
        icons: [
          {
            src: '/brand/icone-app-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable',
          },
          {
            src: '/brand/icone-app-1024.png',
            sizes: '1024x1024',
            type: 'image/png',
            purpose: 'any',
          },
        ],
      },
    }),
  ],
});
