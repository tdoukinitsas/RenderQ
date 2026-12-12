import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (file: string) => JSON.parse(readFileSync(resolve(__dirname, file), 'utf8'));
const SITE_URL = 'https://tdoukinitsas.github.io/RenderQ/';
const BASE = '/RenderQ/';

// Every release in releases.json gets its page prerendered
const releaseRoutes = read('app/data/releases.json').releases.map((r: { slug: string }) => `/whats-new/${r.slug}/`);

export default defineNuxtConfig({
  // Prerendered to real HTML at build time: search engines and most AI crawlers read the page without running JavaScript.
  ssr: true,

  app: {
    baseURL: BASE,
    buildAssetsDir: 'assets',
    head: {
      htmlAttrs: { lang: 'en' },
      meta: [
        { charset: 'utf-8' },
        { name: 'viewport', content: 'width=device-width, initial-scale=1' },
        { name: 'theme-color', content: '#09090b' },
        { name: 'color-scheme', content: 'dark' },
        { name: 'application-name', content: 'RenderQ' },
        { name: 'apple-mobile-web-app-title', content: 'RenderQ' },
      ],
      link: [
        { rel: 'icon', type: 'image/svg+xml', href: `${BASE}icon.svg` },
        { rel: 'icon', type: 'image/png', sizes: '48x48', href: `${BASE}og/icon-48.png` },
        { rel: 'apple-touch-icon', sizes: '180x180', href: `${BASE}og/apple-touch-icon.png` },
        { rel: 'sitemap', type: 'application/xml', href: `${SITE_URL}sitemap.xml` },
        { rel: 'alternate', type: 'text/plain', title: 'RenderQ for AI assistants', href: `${SITE_URL}llms.txt` },
      ],
    },
  },

  // The version on the site, and in the download links, is the app's
  runtimeConfig: { public: { version: read('../package.json').version } },

  css: [
    '@fontsource-variable/ibm-plex-sans/index.css',
    '@fontsource/ibm-plex-sans-condensed/latin-700.css',
    '@fontsource/ibm-plex-mono/latin-400.css',
    '@fontsource/ibm-plex-mono/latin-600.css',
    '~/assets/styles/main.scss',
  ],

  nitro: {
    preset: 'static',
    // GitHub Pages serves real files only, so each page gets its own HTML. 404.html is the page for every other address.
    prerender: { crawlLinks: false, failOnError: true, routes: ['/', '/whats-new/', ...releaseRoutes] },
  },

  typescript: { strict: true, typeCheck: false },
  compatibilityDate: '2025-07-15',
});
