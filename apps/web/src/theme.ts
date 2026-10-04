import type { Avatar, World } from '@nivela/shared';

/**
 * Colors shared by the 2D UI and the 3D scenes. Values mirror the CSS tokens in `styles.css`.
 *
 * @packageDocumentation
 */

export type WorldPalette = {
  /** Main hue: buttons, active platforms, accents. */
  main: string;
  /** Pale version for backgrounds and chips. */
  soft: string;
  /** Grass on top of the island. */
  grass: string;
  /** Rock under the island. */
  rock: string;
  /** Tailwind classes for text and backgrounds in this hue. */
  text: string;
  bg: string;
  bgSoft: string;
};

export const WORLD_PALETTE: Record<World, WorldPalette> = {
  verbal_reasoning: {
    main: '#ff8a3d',
    soft: '#ffe1cc',
    grass: '#ffd0a6',
    rock: '#f0c3a0',
    text: 'text-verbal',
    bg: 'bg-verbal',
    bgSoft: 'bg-verbal-soft',
  },
  science: {
    main: '#1fb89a',
    soft: '#ccf3ea',
    grass: '#9fe8c4',
    rock: '#b9dcc8',
    text: 'text-science',
    bg: 'bg-science',
    bgSoft: 'bg-science-soft',
  },
  math: {
    main: '#6c7cff',
    soft: '#dde1ff',
    grass: '#c4cbff',
    rock: '#c9c6ea',
    text: 'text-math',
    bg: 'bg-math',
    bgSoft: 'bg-math-soft',
  },
};

/** Palette of the locked "coming soon" world. */
export const LOCKED_PALETTE = { main: '#a7b0bc', grass: '#e1e5ea', rock: '#cdd2d9' };

/** Fur colors of each avatar. */
export const AVATAR_COLORS: Record<Avatar, { fur: string; accent: string; inner: string }> = {
  cat: { fur: '#f4a259', accent: '#fff4e6', inner: '#ffb3a7' },
  dog: { fur: '#c98b5b', accent: '#f6e2cc', inner: '#8a5a3a' },
  rabbit: { fur: '#f3eef9', accent: '#ffffff', inner: '#ffc2d1' },
};

export const COLORS = {
  ink: '#1e2a3b',
  white: '#ffffff',
  skyHorizon: '#d6efff',
  teal: '#1fb89a',
  amber: '#f0a020',
  coral: '#ee6470',
};
