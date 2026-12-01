import type { World } from '@nivela/shared';
import { useEffect, useSyncExternalStore } from 'react';

/**
 * Minimal router: the app has a handful of screens and does not justify another dependency.
 * URLs are in Spanish because students see them.
 *
 * @packageDocumentation
 */

const NAVIGATE_EVENT = 'nivela:navigate';

function subscribe(callback: () => void) {
  window.addEventListener('popstate', callback);
  window.addEventListener(NAVIGATE_EVENT, callback);
  return () => {
    window.removeEventListener('popstate', callback);
    window.removeEventListener(NAVIGATE_EVENT, callback);
  };
}

/** Current pathname, re-rendering on navigation. */
export function usePath(): string {
  return useSyncExternalStore(subscribe, () => window.location.pathname);
}

export function navigate(path: string, { replace = false } = {}) {
  if (replace) history.replaceState(null, '', path);
  else history.pushState(null, '', path);
  window.dispatchEvent(new Event(NAVIGATE_EVENT));
  window.scrollTo({ top: 0 });
}

/** Sets the document title as `<title> · Nivela`. */
export function useTitle(title: string) {
  useEffect(() => {
    document.title = title ? `${title} · Nivela` : 'Nivela';
  }, [title]);
}

/** URL slug of each world. */
export const WORLD_SLUG: Record<World, string> = {
  verbal_reasoning: 'razonamiento-verbal',
  science: 'ciencias',
  math: 'matematicas',
};

export function worldFromSlug(slug: string | undefined): World | null {
  const match = Object.entries(WORLD_SLUG).find(([, s]) => s === slug);
  return match ? (match[0] as World) : null;
}

export const paths = {
  home: '/',
  worlds: '/mundos',
  lab: '/lab',
  levelMap: (world: World) => `/${WORLD_SLUG[world]}`,
  placement: (world: World) => `/${WORLD_SLUG[world]}/ubicacion`,
  session: (world: World, id: string) => `/${WORLD_SLUG[world]}/pasada/${id}`,
  rooms: '/sala',
  newRoom: '/sala/nueva',
  room: (code: string) => `/sala/${code}`,
};
