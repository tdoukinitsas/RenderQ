// What's New, in releases.json. New features get a designed section each, and smaller ones a place under "more".
import data from './releases.json';
import type { Tone } from './tour';

export interface ReleaseSection {
  id: string;
  kicker: string;
  title: string;
  /** Links as [words](https://address) */
  text: string;
  points: string[];
  shot?: string;
  visual?: string;
  tone: Tone;
  /** panel: full-bleed colour, with the picture below. split: on black, beside the picture. */
  layout: 'panel' | 'split';
}

export interface Release {
  slug: string;
  version: string;
  tag: string;
  tone: Tone;
  shot: string;
  title: string;
  summary: string;
  lead: string;
  sections: ReleaseSection[];
  more: { icon: string; title: string; text: string }[];
  /** Bug fixes, as one short paragraph */
  fixes?: string;
}

export const releases = data.releases as Release[];

/** Earlier releases, as a short timeline. `tag` is the first release of the line. */
export const timeline = data.timeline;

export const releaseUrl = (tag: string) => `https://github.com/tdoukinitsas/RenderQ/releases/tag/${tag}`;
