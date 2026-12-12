// Generates public/sitemap.xml, public/llms.txt and public/llms-full.txt from the same words as the pages, so what search
// engines and AI assistants read can't drift from the site. Runs before dev and generate; the output is not committed.
import { execSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const json = file => JSON.parse(readFileSync(resolve(root, file), 'utf8'));
const { site, pages, features, faq } = json('app/data/seo.json');
const { releases, timeline } = json('app/data/releases.json');
const apps = json('app/data/apps.json');
const chapters = json('app/data/tour.json');
const shots = json('app/data/shots.json');
const { version } = json('../package.json');

// ---- Nothing may be missing ------------------------------------------------------
for (const { slug, sections } of releases) {
  if (!pages[slug]) throw new Error(`app/data/seo.json has no page entry for release ${slug}`);
  for (const s of sections) if (s.shot && !shots[s.shot]) throw new Error(`Release ${slug} shows a screenshot that doesn't exist: ${s.shot}`);
}
for (const page of Object.values(pages)) {
  if (!existsSync(resolve(root, `public/og/${page.og}.jpg`))) throw new Error(`Missing social card: public/og/${page.og}.jpg`);
}
for (const name of Object.keys(shots)) {
  if (!existsSync(resolve(root, `public/screenshots/${name}.webp`))) throw new Error(`Missing screenshot: public/screenshots/${name}.webp`);
}
if (!version.startsWith(`${releases[0].version}.`)) {
  console.warn(`[generate-seo] RenderQ is at ${version}, but the newest release in app/data/releases.json is ${releases[0].version}`);
}

// ---- Sitemap ----------------------------------------------------------------------
let lastmod = '';
try {
  lastmod = execSync('git log -1 --format=%cs', { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
} catch { /* no git history: the date is optional */ }

const urls = Object.values(pages).map(p => site.url + p.path);
writeFileSync(resolve(root, 'public/sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(u => `  <url><loc>${u}</loc>${lastmod ? `<lastmod>${lastmod}</lastmod>` : ''}</url>`).join('\n')}
</urlset>
`);

// ---- llms.txt ---------------------------------------------------------------------
const facts = `- Current version: ${version}
- Price: free, with no accounts or paid tiers
- Licence: GNU AGPL-3.0
- Platforms: Windows 10 and 11, macOS 10.15 or later (Apple Silicon and Intel), Linux
- Renders: ${apps.map(a => `${a.name} (${a.extensions.replaceAll(' ', ', ')})`).join('; ')}
- Scope: one computer, one job at a time; not a render farm manager
- Created by: ${site.author.name}`;

writeFileSync(resolve(root, 'public/llms.txt'), `# ${site.name}

> ${site.summary}

${facts}

## Product

- [Feature tour](${site.url}): Everything RenderQ does, written for someone new to it
- [Download](${site.url}#download): Installers for Windows, macOS and Linux
- [Questions and answers](${site.url}#faq): Price, platforms, applications, overnight renders and AI agents
- [Complete product description](${site.url}llms-full.txt): All features and release notes as plain text

## Release notes

- [What's new](${site.url}${pages.whatsNew.path}): Every release, newest first
${releases.map(r => `- [RenderQ ${r.version}](${site.url}${pages[r.slug].path}): ${pages[r.slug].description}`).join('\n')}

## Developers

- [MCP server](${site.url}#mcp): The address, the access token and the twenty tools for AI agents
- [Full guide to the MCP server](${site.repo}#ai-agents-mcp-server): Setup, tools, events and security
- [Source code](${site.repo}): GitHub repository

## Optional

- [All releases](${site.repo}/releases): Downloads on GitHub
`);

// ---- llms-full.txt ----------------------------------------------------------------
const points = list => (list?.length ? `\n\n${list.map(p => `- ${p}`).join('\n')}` : '');
const feature = f => `#### ${f.title}\n\n${f.text}${points(f.points)}`;

writeFileSync(resolve(root, 'public/llms-full.txt'), `# ${site.name}

> ${site.summary}

Website: ${site.url}
Source: ${site.repo}
Download: ${site.releases}

${facts}

## In short

${features.map(f => `- ${f}`).join('\n')}

## Supported applications

${apps.map(a => `- ${a.name} (${a.extensions.replaceAll(' ', ', ')}): ${a.text}`).join('\n')}

## Questions and answers

${faq.map(({ q, a }) => `### ${q}\n\n${a}`).join('\n\n')}

## Features

${chapters.map(c => `### ${c.title}\n\n${c.intro}\n\n${[c.lead, ...c.rows, ...c.tiles].map(feature).join('\n\n')}`).join('\n\n')}

## Release notes

${releases.map(r => `### RenderQ ${r.version}: ${r.title}

${r.lead}

${r.sections.map(s => `#### ${s.kicker}: ${s.title}\n\n${s.text}${points(s.points)}`).join('\n\n')}

#### Also in ${r.version}

${r.more.map(m => `- ${m.title}: ${m.text}`).join('\n')}${r.fixes ? `\n\nFixed: ${r.fixes}` : ''}`).join('\n\n')}

### Earlier releases

${timeline.map(t => `- RenderQ ${t.version}, ${t.title}: ${t.text}`).join('\n')}
`);

console.log(`[generate-seo] sitemap (${urls.length} pages), llms.txt, llms-full.txt`);
