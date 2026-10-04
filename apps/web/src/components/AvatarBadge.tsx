import type { Avatar } from '@nivela/shared';
import { lazy, Suspense } from 'react';
import type { Mood } from '../three/Avatar3D';
import { hasWebGL } from '../three/webgl';

const Badge = lazy(() => import('../three/scenes').then((m) => ({ default: m.AvatarBadge })));

/**
 * The 3D avatar badge, loaded on demand so Three.js never blocks the first screen.
 * Without WebGL it renders nothing and the surrounding layout keeps its size.
 */
export function AvatarBadge({ kind, mood, moodKey, className = 'h-12 w-12' }: { kind: Avatar; mood?: Mood; moodKey?: number; className?: string }) {
  if (!hasWebGL()) return <div className={className} aria-hidden="true" />;
  return (
    <Suspense fallback={<div className={className} aria-hidden="true" />}>
      <Badge kind={kind} {...(mood ? { mood } : {})} {...(moodKey !== undefined ? { moodKey } : {})} className={className} />
    </Suspense>
  );
}
