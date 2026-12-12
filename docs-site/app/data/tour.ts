// The home page's feature tour, in tour.json (scripts/generate-seo.mjs reads the same words for llms-full.txt).
import tour from './tour.json';

export type Tone = 'run' | 'mix' | 'room' | 'rely' | 'go' | 'rose';

export interface TourFeature {
  id: string;
  title: string;
  text: string;
  points?: string[];
  /** A picture from scripts/screenshots/capture.mjs, or one of the components in FeatureVisual.vue */
  shot?: string;
  visual?: string;
  /** Added in the current release: shows a badge that leads to What's New */
  isNew?: boolean;
}

export interface Chapter {
  id: string;
  tone: Tone;
  title: string;
  intro: string;
  lead: TourFeature;
  rows: TourFeature[];
  tiles: TourFeature[];
}

export const chapters = tour as Chapter[];
