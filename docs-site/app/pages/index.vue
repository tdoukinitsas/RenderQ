<template>
  <div>
    <section class="hero">
      <div class="container hero__copy">
        <p class="eyebrow">Free render queue for 3D, VFX and motion design</p>
        <h1 class="display display--xl">Every render. One queue.</h1>
        <p class="hero__lead">
          RenderQ renders your Blender, Cinema 4D, Houdini, After Effects, Nuke and Maya files one after another.
          See each frame as it lands, know when it all finishes, and leave the rest to the queue.
        </p>
        <div class="hero__cta">
          <NuxtLink :to="{ path: '/', hash: '#download' }" class="btn btn--brand"><SiteIcon name="download" />Download RenderQ</NuxtLink>
          <NuxtLink :to="releasePath" class="btn btn--go">See what's new in {{ shortVersion }}</NuxtLink>
        </div>
      </div>
      <div class="hero__stage">
        <QueueBand class="hero__band" live />
        <div class="container">
          <ShotFrame
            class="shot--hero"
            name="main"
            alt="RenderQ rendering a Blender shot: the queue on the left, the newest frame top right and the system monitor below it"
            eager
          />
        </div>
      </div>
    </section>

    <section class="apps" aria-label="Supported applications">
      <div class="container apps__grid">
        <div v-for="app in apps" :key="app.key" v-reveal class="apps__item" :style="{ '--color': `var(--app-${app.key})` }">
          <h2>{{ app.name }}</h2>
          <code>{{ app.extensions }}</code>
          <p>{{ app.text }}</p>
        </div>
      </div>
    </section>

    <section class="how">
      <div class="container">
        <h2 v-reveal class="display display--lg">From scene file to finished frames</h2>
        <ol class="how__steps">
          <li v-for="(step, i) in STEPS" :key="step.title" v-reveal>
            <span class="how__num">{{ i + 1 }}</span>
            <h3>{{ step.title }}</h3>
            <p>{{ step.text }}</p>
          </li>
        </ol>
      </div>
    </section>

    <div id="features">
      <section v-for="(chapter, c) in chapters" :id="chapter.id" :key="chapter.id" class="chapter" :class="`tone-${chapter.tone}`">
        <header class="chapter__head">
          <QueueBand class="chapter__band" :at="1.4 + c * 1.1" />
          <div class="container">
            <h2 class="display display--xl">{{ chapter.title }}</h2>
            <p class="chapter__intro">{{ chapter.intro }}</p>
          </div>
        </header>
        <div class="container chapter__body">
          <FeatureRow :feature="chapter.lead" lead />
          <FeatureRow v-for="(feature, i) in chapter.rows" :key="feature.id" :feature="feature" :flip="i % 2 === 0" />
          <div v-if="chapter.tiles.length" class="tiles">
            <article v-for="tile in chapter.tiles" :key="tile.id" v-reveal class="tile">
              <ShotFrame :name="tile.shot!" :alt="`RenderQ: ${tile.title}`" />
              <NuxtLink v-if="tile.isNew" :to="releasePath" class="new-badge">New in {{ shortVersion }}</NuxtLink>
              <h3>{{ tile.title }}</h3>
              <p>{{ tile.text }}</p>
            </article>
          </div>
        </div>
      </section>
    </div>

    <section class="numbers" aria-label="RenderQ in numbers">
      <div class="container numbers__grid">
        <div v-for="n in NUMBERS" :key="n.text" v-reveal>
          <b>{{ n.value }}</b>
          <span>{{ n.text }}</span>
        </div>
      </div>
    </section>

    <section class="teaser tone-go">
      <div class="container teaser__grid">
        <div>
          <p class="eyebrow">What's new</p>
          <h2 class="display display--lg">RenderQ {{ latest.version }}: {{ latest.title.toLowerCase() }}</h2>
          <p class="lede">{{ latest.summary }}</p>
          <NuxtLink :to="`/whats-new/${latest.slug}/`" class="btn btn--ink">Read about {{ latest.version }}</NuxtLink>
        </div>
        <ul class="teaser__list">
          <li v-for="s in latest.sections" :key="s.id">{{ s.kicker }}</li>
        </ul>
      </div>
    </section>

    <DownloadPanel />

    <section id="mcp" class="tech">
      <div class="container tech__grid">
        <div>
          <p class="eyebrow">For AI agents and scripts</p>
          <h2 class="display display--md">An MCP server inside your render queue</h2>
          <p class="lede">
            RenderQ speaks the Model Context Protocol, so any MCP client on your computer can run the queue. Connect an agent in
            Settings, or copy the command and the address for a client of your own.
          </p>
          <dl class="facts">
            <div><dt>127.0.0.1:47770</dt><dd><strong>This computer only</strong>Streamable HTTP at /mcp. Change the port in Settings.</dd></div>
            <div><dt>stdio</dt><dd><strong>A bridge for agents</strong>Built into RenderQ, and it starts the app when needed.</dd></div>
            <div><dt>token</dt><dd><strong>Every request needs it</strong>It changes each time RenderQ starts, and only your user can read it.</dd></div>
          </dl>
          <a href="https://github.com/tdoukinitsas/RenderQ#ai-agents-mcp-server" target="_blank" rel="noopener noreferrer" class="btn btn--ghost">Read the full guide</a>
        </div>
        <div class="tech__tools">
          <h3>The twenty tools</h3>
          <ToolList />
        </div>
      </div>
    </section>

    <section id="faq" class="faq">
      <div class="container faq__grid">
        <h2 class="display display--lg">Questions, answered</h2>
        <div>
          <details v-for="(item, i) in seo.faq" :key="item.q" :open="i === 0">
            <summary><h3>{{ item.q }}</h3></summary>
            <p>{{ item.a }}</p>
          </details>
        </div>
      </div>
    </section>

    <section class="open">
      <div class="container">
        <h2 class="display display--lg">Free, and open to everyone</h2>
        <div class="open__grid">
          <div>
            <h3>Free to use</h3>
            <p>No accounts, no subscriptions and no render limits, for personal and commercial work.</p>
          </div>
          <div>
            <h3>Yours to read</h3>
            <p>The source is open under the AGPL-3.0 licence. Build it yourself, or adapt it to your pipeline.</p>
          </div>
          <div>
            <h3>Open to help</h3>
            <p>Bug reports, ideas and pull requests are all welcome on GitHub.</p>
          </div>
        </div>
        <a href="https://github.com/tdoukinitsas/RenderQ" target="_blank" rel="noopener noreferrer" class="btn btn--brand">See RenderQ on GitHub</a>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import apps from '../data/apps.json';
import seo from '../data/seo.json';
import { releases } from '../data/releases';
import { chapters } from '../data/tour';

const { shortVersion, releasePath } = useSite();
const latest = releases[0]!;

const STEPS = [
  { title: 'Drop in your files', text: 'RenderQ reads the frame range, resolution and output of each scene. The applications you have installed are found for you.' },
  { title: 'Put them in order', text: 'Drag jobs into place, and change the frames or settings of any that need it.' },
  { title: 'Press start', text: 'Jobs render one after another. Watch the frames, or come back at the time in the header.' },
];
const NUMBERS = [
  { value: '6', text: 'applications in one queue' },
  { value: '20', text: 'tools for AI agents' },
  { value: '7', text: 'agents connected with one click' },
  { value: '3', text: 'systems: Windows, macOS and Linux' },
  { value: '0', text: 'accounts, fees or render limits' },
];

usePageSeo('home');
</script>
