import { AVATAR_NAME, AVATARS, type Avatar, type World, type WorldInProfile } from '@nivela/shared';
import { AnimatePresence, motion } from 'motion/react';
import { lazy, Suspense, useEffect, useState } from 'react';
import { api } from '../api';
import { Button, Loading, Notice, Panel, TopBar } from '../components/ui';
import { navigate, paths, useTitle } from '../router';
import { sound, useMusicScene } from '../sound';
import { WORLD_PALETTE } from '../theme';
import { hasWebGL } from '../three/webgl';
import { useLoad } from '../use-load';

const WorldsScene = lazy(() => import('../three/scenes').then((m) => ({ default: m.WorldsScene })));
const AvatarPickerScene = lazy(() => import('../three/scenes').then((m) => ({ default: m.AvatarPickerScene })));

/** World selector (HU-07): three worlds and one locked "coming soon". */
export function Worlds() {
  useTitle('Mundos');
  useMusicScene('play');
  const profile = useLoad(() => api.profile(), []);
  const activeRoom = useLoad(() => api.rooms.active().catch(() => null), []);
  const [toast, setToast] = useState<string | null>(null);
  const [changingAvatar, setChangingAvatar] = useState(false);
  const webgl = hasWebGL();

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(timer);
  }, [toast]);

  function open(world: World) {
    const w = profile.data?.worlds.find((x) => x.world === world);
    if (!w) return;
    sound.tap();
    // A world whose placement test is pending opens the test first (HU-07, scenario 2).
    navigate(w.placementLevel === null ? paths.placement(world) : paths.levelMap(world));
  }

  function locked() {
    sound.tap();
    setToast('Muy pronto llegará un nuevo mundo. ¡Sigue entrenando!');
  }

  if (profile.loading && !profile.data) return <Loading />;
  if (profile.error || !profile.data) {
    return (
      <div className="mx-auto max-w-md p-6">
        <Notice tone="error">{profile.error ?? 'No pudimos cargar tus mundos.'}</Notice>
        <Button variant="secondary" onClick={profile.reload} className="mt-4">
          Reintentar
        </Button>
      </div>
    );
  }

  const { nickname, avatar, worlds } = profile.data;

  return (
    <div className="flex min-h-dvh flex-col">
      <TopBar
        avatar={avatar}
        onAvatarClick={() => setChangingAvatar(true)}
        center={
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => {
                sound.tap();
                navigate(paths.rooms);
              }}
              className="flex h-11 items-center gap-2 rounded-full bg-white/85 px-4 font-display font-semibold text-ink shadow-[0_3px_0_rgb(30_42_59/0.1)]"
            >
              <svg viewBox="0 0 24 24" className="h-5 w-5 text-blue" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
                <circle cx="9" cy="8" r="3.2" />
                <path d="M3.5 19c.6-3 2.8-4.8 5.5-4.8s4.9 1.8 5.5 4.8" />
                <circle cx="17" cy="9" r="2.4" />
                <path d="M15.5 14.4c2.6-.4 4.6 1.2 5 4.1" />
              </svg>
              <span className="hidden sm:inline">Jugar en grupo</span>
              <span className="sm:hidden">En grupo</span>
            </button>
          </div>
        }
      />
      <div className="pointer-events-none relative z-20 px-4 text-center">
        <h1 className="font-display text-3xl font-semibold leading-tight drop-shadow-[0_2px_0_rgb(255_255_255/0.8)] sm:text-4xl">¿A qué mundo vamos, {nickname}?</h1>
      </div>

      {webgl ? (
        <Suspense fallback={<Loading label="Preparando los mundos" />}>
          <WorldsScene worlds={worlds} avatar={avatar} onSelect={open} onLocked={locked} />
        </Suspense>
      ) : (
        <WorldCards worlds={worlds} onSelect={open} onLocked={locked} />
      )}

      <AnimatePresence>
        {activeRoom.data && !toast && (
          <motion.div
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 30 }}
            transition={{ type: 'spring', stiffness: 260, damping: 24, delay: 0.4 }}
            className="fixed inset-x-4 bottom-6 z-40 mx-auto flex max-w-md items-center gap-3 rounded-2xl bg-white/95 px-4 py-3 shadow-[0_10px_30px_rgb(30_42_59/0.18)]"
          >
            <div className="min-w-0 flex-1">
              <p className="font-display font-semibold text-ink">
                {activeRoom.data.role === 'host' ? 'Tu sala sigue abierta' : 'Tienes una sala en curso'}
              </p>
              <p className="truncate text-sm text-muted">
                Sala {activeRoom.data.code} · {activeRoom.data.role === 'host' ? 'eres el anfitrión' : `con ${activeRoom.data.hostNickname}`}
              </p>
            </div>
            <Button onClick={() => navigate(paths.room(activeRoom.data!.code))} className="min-h-11 shrink-0 px-4 text-base">
              Volver
            </Button>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {toast && (
          <motion.div
            role="status"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 20 }}
            className="fixed inset-x-4 bottom-6 z-40 mx-auto max-w-sm rounded-2xl bg-ink px-5 py-3 text-center text-white"
          >
            {toast}
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {changingAvatar && <AvatarChanger current={avatar} webgl={webgl} onClose={() => setChangingAvatar(false)} onSaved={profile.reload} />}
      </AnimatePresence>
    </div>
  );
}

/** 2D fallback when the browser cannot draw WebGL. */
function WorldCards({ worlds, onSelect, onLocked }: { worlds: WorldInProfile[]; onSelect: (w: World) => void; onLocked: () => void }) {
  return (
    <div className="mx-auto mt-8 grid w-full max-w-3xl gap-4 px-4 sm:grid-cols-2">
      {worlds.map((w) => (
        <button key={w.world} type="button" onClick={() => onSelect(w.world)} className={`rounded-3xl p-6 text-left shadow-[0_6px_0_rgb(30_42_59/0.08)] ${WORLD_PALETTE[w.world].bgSoft}`}>
          <span className={`font-display text-2xl font-semibold ${WORLD_PALETTE[w.world].text}`}>{w.name}</span>
        </button>
      ))}
      <button type="button" onClick={onLocked} className="rounded-3xl bg-white/60 p-6 text-left font-display text-2xl font-semibold text-muted">
        Próximamente
      </button>
    </div>
  );
}

/** Modal to pick another character. */
function AvatarChanger({ current, webgl, onClose, onSaved }: { current: Avatar; webgl: boolean; onClose: () => void; onSaved: () => void }) {
  const [selected, setSelected] = useState<Avatar>(current);
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true);
    try {
      await api.updateAvatar(selected);
      onSaved();
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <motion.div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/30 p-4 sm:items-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-label="Cambiar personaje"
        initial={{ y: 40, scale: 0.97 }}
        animate={{ y: 0, scale: 1 }}
        exit={{ y: 40, scale: 0.97 }}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg"
      >
        <Panel>
          <h2 className="text-center font-display text-2xl font-semibold">Cambia de compañero</h2>
          <div className="mt-2 h-56">
            {webgl && (
              <Suspense fallback={null}>
                <AvatarPickerScene selected={selected} onSelect={setSelected} />
              </Suspense>
            )}
          </div>
          <div role="radiogroup" aria-label="Personaje" className="grid grid-cols-3 gap-2">
            {AVATARS.map((kind) => (
              <button
                key={kind}
                type="button"
                role="radio"
                aria-checked={selected === kind}
                onClick={() => setSelected(kind)}
                className={`rounded-2xl px-2 py-2 font-display font-semibold ${selected === kind ? 'bg-orange text-white' : 'bg-surface-soft text-ink'}`}
              >
                {AVATAR_NAME[kind]}
              </button>
            ))}
          </div>
          <div className="mt-5 flex gap-3">
            <Button variant="secondary" onClick={onClose} className="flex-1">
              Cancelar
            </Button>
            <Button onClick={save} disabled={saving || selected === current} className="flex-1">
              Guardar
            </Button>
          </div>
        </Panel>
      </motion.div>
    </motion.div>
  );
}
