let cached: boolean | null = null;

/**
 * Whether the browser can draw WebGL. Without it, screens fall back to their 2D layout.
 * Kept apart from the scenes so checking it never pulls Three.js into the first bundle.
 */
export function hasWebGL(): boolean {
  if (cached !== null) return cached;
  try {
    const canvas = document.createElement('canvas');
    cached = !!(canvas.getContext('webgl2') ?? canvas.getContext('webgl'));
  } catch {
    cached = false;
  }
  return cached;
}
