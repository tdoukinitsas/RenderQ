// Makes the docs site's social cards (1200 x 630, shown when a page is shared) and its PNG icons, from the words in
// docs-site/app/data and the screenshots. Run it after capture.mjs, and when a release page is added:
//
//   node scripts/screenshots/cards.mjs
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openChrome } from './chrome.mjs';

const site = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'docs-site');
const json = file => JSON.parse(readFileSync(join(site, file), 'utf8'));
const data = (file, type) => `data:${type};base64,${readFileSync(join(site, file)).toString('base64')}`;
const { pages } = json('app/data/seo.json');
const { releases } = json('app/data/releases.json');

// The panel and text colours of the site (app/assets/styles/main.scss)
const TONES = {
  ink: ['#09090b', '#fff'], run: ['#1546c8', '#fff'], mix: ['#ff7a1a', '#160a02'], room: ['#6320e0', '#fff'],
  rely: ['#12c78f', '#03130e'], go: ['#f5c518', '#151004'], rose: ['#d31b5d', '#fff'],
};
// The jobs of the sample queue, in their applications' colours
const JOBS = ['#ff7a12', '#ff7a12', '#f1c21b', '#ff5022', '#4aa8ff', '#00d2c0', '#8a3ffc'];

const CARDS = [
  { file: pages.home.og, tone: 'ink', title: 'Every render. One queue.', shot: 'main' },
  { file: pages.whatsNew.og, tone: 'go', title: "What's new in RenderQ", shot: 'main' },
  ...releases.map(r => ({ file: pages[r.slug].og, tone: r.tone, version: r.version, title: r.title, shot: r.shot })),
];

const font = data('node_modules/@fontsource/ibm-plex-sans-condensed/files/ibm-plex-sans-condensed-latin-700-normal.woff2', 'font/woff2');
const logo = data('public/icon.svg', 'image/svg+xml');
const escape = text => text.replace(/&/g, '&amp;').replace(/</g, '&lt;');

function card({ tone, title, version, shot }) {
  const [panel, ink] = TONES[tone];
  // The motif of the site (QueueBand.vue): one job done, the second on its way, the rest waiting
  const rows = JOBS.slice(0, version ? 4 : 5).map((color, i) => {
    const mix = share => (tone === 'ink' ? `color-mix(in srgb, ${color} ${share}%, ${panel})` : `rgba(0,0,0,${share / 200})`);
    const fill = i === 1 ? `linear-gradient(90deg, ${mix(40)} 34%, ${mix(19)} 0)` : mix(i === 0 ? 10 : 19);
    return `<div style="height:44px;border-radius:3px;border-left:5px solid ${tone === 'ink' ? color : 'rgba(0,0,0,.3)'};background:${fill}"></div>`;
  }).join('');
  return `<!DOCTYPE html><style>
    @font-face { font-family: Display; font-weight: 700; src: url(${font}); }
    * { margin: 0; box-sizing: border-box; }
    body { position: relative; width: 1200px; height: 630px; overflow: hidden; background: ${panel}; color: ${ink}; font: 700 86px/0.98 Display; letter-spacing: -0.015em; }
    .rows { position: absolute; left: 14px; right: 14px; bottom: ${version ? -40 : -22}px; display: grid; gap: 6px; }
    .copy { position: absolute; left: 60px; top: 56px; width: 520px; }
    .brand { display: flex; align-items: center; gap: 16px; font-size: 44px; }
    .version { font-size: 150px; line-height: .9; margin-top: 40px; }
    h1 { font-size: ${version ? 74 : 92}px; font-weight: 700; margin-top: ${version ? 14 : 62}px; text-wrap: balance; }
    img.shot { position: absolute; left: 620px; top: 84px; height: 560px; border-radius: 12px 0 0 0; box-shadow: 0 20px 70px rgba(0,0,0,.55); border: 1px solid rgba(255,255,255,.2); }
  </style><div class="rows">${rows}</div>
  <div class="copy"><div class="brand"><img src="${logo}" width="58" height="58" style="${tone === 'go' ? 'filter:brightness(0)' : ''}">RenderQ</div>
    ${version ? `<div class="version">${version}</div>` : ''}<h1>${escape(title)}</h1></div>
  <img class="shot" src="${data(`public/screenshots/${shot}.webp`, 'image/webp')}">`;
}

const icon = (size, background, scale) => `<!DOCTYPE html><style>* { margin: 0 } body { width: ${size}px; height: ${size}px; display: grid; place-items: center; background: ${background} }</style><img src="${logo}" width="${size * scale}" height="${size * scale}">`;

const page = await openChrome();
try {
  mkdirSync(join(site, 'public', 'og'), { recursive: true });
  const render = async (file, html, width, height, options) => {
    await page.size(width, height, 1);
    await page.go('about:blank');
    await page.run(`(async () => {
      document.open(); document.write(${JSON.stringify(html)}); document.close();
      await Promise.all([...document.images].map(i => i.decode()));
      await document.fonts.ready;
      await new Promise(r => setTimeout(r, 150));
    })()`);
    const { data: picture } = await page.send('Page.captureScreenshot', { ...options, clip: { x: 0, y: 0, width, height, scale: 1 } });
    writeFileSync(join(site, 'public', 'og', file), Buffer.from(picture, 'base64'));
    console.log(`og/${file}`);
  };
  for (const c of CARDS) await render(`${c.file}.jpg`, card(c), 1200, 630, { format: 'jpeg', quality: 88 });
  await render('apple-touch-icon.png', icon(180, '#09090b', 0.74), 180, 180, { format: 'png' });
  await page.send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
  await render('icon-48.png', icon(48, 'transparent', 1), 48, 48, { format: 'png' });
} finally {
  await page.close();
}
