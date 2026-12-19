/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { VitePWA } from 'vite-plugin-pwa';

// The site is served from https://<user>.github.io/trainer-app/
export default defineConfig({
  base: '/trainer-app/',
  plugins: [
    preact(),
    VitePWA({
      registerType: 'autoUpdate',
      // The documentation pages are separate HTML files, not routes of the app
      workbox: { navigateFallbackDenylist: [/\.html$/] },
      manifest: {
        name: 'Trainer App',
        short_name: 'Trainer',
        display: 'fullscreen',
        orientation: 'landscape',
        background_color: '#0b0d10',
        theme_color: '#0b0d10',
        icons: [{ src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
      },
    }),
  ],
  test: {
    environment: 'jsdom',
    include: ['tests/**/*.test.ts'],
  },
});
