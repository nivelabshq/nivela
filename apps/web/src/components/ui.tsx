import type { Avatar } from '@nivela/shared';
import { motion } from 'motion/react';
import { useMemo, type ComponentPropsWithRef, type ReactNode } from 'react';
import { navigate } from '../router';
import { setMuted, sound, useMuted } from '../sound';
import { AvatarBadge } from './AvatarBadge';

/** The CSS sky with drifting clouds, behind every screen. */
export function Sky() {
  const clouds = useMemo(
    () => [
      { top: '8%', scale: 1, duration: 90, delay: -20 },
      { top: '22%', scale: 0.7, duration: 120, delay: -70 },
      { top: '48%', scale: 1.2, duration: 140, delay: -10 },
      { top: '70%', scale: 0.8, duration: 110, delay: -50 },
    ],
    [],
  );
  return (
    <div className="sky" aria-hidden="true">
      {clouds.map((c, i) => (
        <div key={i} className="sky-cloud" style={{ top: c.top, scale: String(c.scale), animationDuration: `${c.duration}s`, animationDelay: `${c.delay}s` }} />
      ))}
    </div>
  );
}

type TopBarProps = {
  back?: { path: string; label: string } | undefined;
  avatar?: Avatar | undefined;
  onAvatarClick?: (() => void) | undefined;
  /** Optional content in the middle, e.g. the session progress bar. */
  center?: ReactNode;
};

/** Top bar: back link or logo, an optional center slot, the avatar and the sound toggle. */
export function TopBar({ back, avatar, onAvatarClick, center }: TopBarProps) {
  const muted = useMuted();
  return (
    <header className="relative z-30 mx-auto flex w-full max-w-5xl items-center gap-3 px-4 pt-3 pb-2 sm:px-6">
      {back ? (
        <button
          type="button"
          onClick={() => navigate(back.path)}
          className="flex h-11 items-center gap-1 rounded-full bg-white/85 px-4 font-display font-semibold text-ink shadow-[0_3px_0_rgb(30_42_59/0.1)]"
        >
          <span aria-hidden="true">←</span> {back.label}
        </button>
      ) : (
        <Logo />
      )}
      <div className="min-w-0 flex-1">{center}</div>
      <button
        type="button"
        onClick={() => setMuted(!muted)}
        aria-label={muted ? 'Activar sonido' : 'Silenciar'}
        aria-pressed={muted}
        className="flex h-11 w-11 items-center justify-center rounded-full bg-white/85 text-ink shadow-[0_3px_0_rgb(30_42_59/0.1)]"
      >
        <SpeakerIcon muted={muted} />
      </button>
      {avatar &&
        (onAvatarClick ? (
          <button type="button" onClick={onAvatarClick} aria-label="Cambiar personaje" className="rounded-full bg-white/85 shadow-[0_3px_0_rgb(30_42_59/0.1)]">
            <AvatarBadge kind={avatar} className="h-11 w-11" />
          </button>
        ) : (
          <div className="rounded-full bg-white/85 shadow-[0_3px_0_rgb(30_42_59/0.1)]">
            <AvatarBadge kind={avatar} className="h-11 w-11" />
          </div>
        ))}
    </header>
  );
}

export function Logo() {
  return (
    <span className="flex items-center gap-1.5 font-display text-2xl font-semibold tracking-tight text-ink">
      <svg viewBox="0 0 24 24" className="h-6 w-6 text-orange" aria-hidden="true">
        <path d="M3 20h6v-6h6V8h6" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      nivela
    </span>
  );
}

function SpeakerIcon({ muted }: { muted: boolean }) {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" />
      {muted ? <path d="M17 9l5 6M22 9l-5 6" /> : <path d="M17 8.5a5 5 0 0 1 0 7M19.5 6a8.5 8.5 0 0 1 0 12" />}
    </svg>
  );
}

type ButtonVariant = 'primary' | 'secondary' | 'teal' | 'ghost';

const BUTTON_STYLES: Record<ButtonVariant, string> = {
  primary: 'bg-orange text-white shadow-[0_5px_0_var(--orange-deep)] active:shadow-[0_1px_0_var(--orange-deep)]',
  teal: 'bg-teal text-white shadow-[0_5px_0_var(--teal-deep)] active:shadow-[0_1px_0_var(--teal-deep)]',
  secondary: 'bg-white text-ink shadow-[0_5px_0_var(--line)] active:shadow-[0_1px_0_var(--line)]',
  ghost: 'bg-transparent text-ink underline-offset-4 hover:underline',
};

/** Chunky game button that presses down on tap. */
export function Button({ variant = 'primary', className = '', onClick, ...props }: ComponentPropsWithRef<'button'> & { variant?: ButtonVariant }) {
  return (
    <button
      type="button"
      {...props}
      onClick={(e) => {
        sound.tap();
        onClick?.(e);
      }}
      className={`inline-flex min-h-13 items-center justify-center rounded-2xl px-6 font-display text-lg font-semibold tracking-wide transition-[transform,box-shadow] duration-100 active:translate-y-1 disabled:pointer-events-none disabled:opacity-50 ${BUTTON_STYLES[variant]} ${className}`}
    />
  );
}

/** White rounded panel floating over the sky. */
export function Panel({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-3xl bg-white/95 p-5 shadow-[0_8px_0_rgb(30_42_59/0.06),0_20px_40px_rgb(30_42_59/0.08)] sm:p-7 ${className}`}>{children}</div>;
}

export function Loading({ label = 'Cargando' }: { label?: string }) {
  return (
    <p className="pending-dots py-16 text-center font-display text-lg text-muted" role="status">
      {label}
      <span>.</span>
      <span>.</span>
      <span>.</span>
    </p>
  );
}

export function Notice({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'neutral' | 'error' }) {
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={`rounded-2xl px-4 py-3 text-[0.95rem] ${tone === 'error' ? 'bg-coral/10 text-coral' : 'bg-white/80 text-muted'}`}
    >
      {children}
    </div>
  );
}

const CONFETTI_COLORS = ['#ff8a3d', '#1fb89a', '#6c7cff', '#ffe45c', '#ee6470', '#3d7bff'];

/** A one-off confetti burst for finished levels. */
export function Confetti() {
  const pieces = useMemo(
    () =>
      Array.from({ length: 48 }, (_, i) => ({
        x: Math.random() * 100,
        delay: Math.random() * 0.4,
        duration: 1.8 + Math.random() * 1.2,
        rotate: Math.random() * 720 - 360,
        color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
        size: 6 + Math.random() * 6,
      })),
    [],
  );
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-40 overflow-hidden">
      {pieces.map((p, i) => (
        <motion.span
          key={i}
          className="absolute top-0 block rounded-sm"
          style={{ left: `${p.x}%`, width: p.size, height: p.size * 0.6, background: p.color }}
          initial={{ y: -20, opacity: 1, rotate: 0 }}
          animate={{ y: '105vh', opacity: [1, 1, 0], rotate: p.rotate }}
          transition={{ duration: p.duration, delay: p.delay, ease: 'easeIn' }}
        />
      ))}
    </div>
  );
}
