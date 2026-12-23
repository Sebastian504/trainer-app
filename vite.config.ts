/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { VitePWA } from 'vite-plugin-pwa';
import { routesPlugin } from './build/routesPlugin.ts';
import { appVersion, versionPlugin } from './build/version.ts';

const version = appVersion();

// The site is served from https://<user>.github.io/trainer-app/
export default defineConfig({
  base: '/trainer-app/',
  define: { __APP_VERSION__: JSON.stringify(version) },
  plugins: [
    preact(),
    routesPlugin(),
    versionPlugin(version),
    VitePWA({
      // 'prompt': the new worker waits until src/main.tsx applies it, which it only does between rides
      registerType: 'prompt',
      // The documentation pages and the notices are separate files, not routes of the app
      // Built-in routes are cached with the page, so they work offline (FR-11.12)
      workbox: {
        navigateFallbackDenylist: [/\.html$/, /\.txt$/],
        globPatterns: ['**/*.{js,css,html,svg,json,txt,woff2}'],
        // version.json is how a running app learns the number of a new version: never from the cache
        globIgnores: ['version.json'],
      },
      manifest: {
        name: 'Trainer App',
        short_name: 'Trainer',
        display: 'fullscreen',
        orientation: 'landscape',
        background_color: '#0c1512',
        theme_color: '#0c1512',
        icons: [{ src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
      },
    }),
  ],
  test: {
    environment: 'jsdom',
    include: ['tests/**/*.test.ts'],
  },
});
