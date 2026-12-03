import { LEVEL_STAGE, PASSING_SCORE, requiredLevelFor, WORLD_NAME, type Level, type World } from '@nivela/shared';
import { lazy, Suspense, useEffect, useState } from 'react';
import { api, ApiRequestError } from '../api';
import { Button, Loading, Notice, Panel, TopBar } from '../components/ui';
import { navigate, paths, useTitle } from '../router';
import { WORLD_PALETTE } from '../theme';
import { hasWebGL } from '../three/webgl';
import { useMusicScene } from '../sound';
import { useLoad } from '../use-load';

const LevelMapScene = lazy(() => import('../three/scenes').then((m) => ({ default: m.LevelMapScene })));

/** What each level asks for, by world. */
const LEVEL_HINT: Record<World, Record<Level, string>> = {
  verbal_reasoning: {
    1: 'Relaciones directas entre palabras e ideas.',
    2: 'Conectores, sentido figurado y conclusiones con cuidado.',
    3: 'Inferencias que no se dejan engañar.',
    4: 'Matices, ironía y razonamientos finos.',
  },
  science: {
    1: 'Fenómenos de todos los días.',
    2: 'Presión, energía y seres vivos.',
    3: 'Causas que no se ven a simple vista.',
    4: 'La Tierra, el clima y la vida en profundidad.',
  },
  math: {
    1: 'Operaciones y patrones básicos.',
    2: 'Álgebra y errores frecuentes.',
    3: 'Proporciones, potencias y trampas.',
    4: 'Demostrar y desconfiar de lo obvio.',
  },
};

/** Level map of a world (HU-08): four floating platforms climbing over the world's island. */
export function LevelMap({ world }: { world: World }) {
  useTitle(WORLD_NAME[world]);
  useMusicScene('play');
  const profile = useLoad(() => api.profile(), [world]);
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const worldData = profile.data?.worlds.find((w) => w.world === world);
  const withoutPlacement = worldData !== undefined && worldData.placementLevel === null;

  // Without a placement test yet, the world opens with its test.
  useEffect(() => {
    if (withoutPlacement) navigate(paths.placement(world), { replace: true });
  }, [withoutPlacement, world]);

  async function open(level: Level) {
    if (opening) return;
    setOpening(true);
    setError(null);
    try {
      const session = await api.startSession(world, level);
      navigate(paths.session(world, session.id));
    } catch (e) {
      setError(e instanceof ApiRequestError ? e.message : 'No pudimos abrir el nivel. Vuelve a intentarlo.');
      setOpening(false);
    }
  }

  if (profile.loading && !profile.data) return <Loading />;
  if (!profile.data || !worldData) return <Notice tone="error">{profile.error ?? 'No pudimos cargar tus niveles.'}</Notice>;
  if (withoutPlacement) return null;

  const palette = WORLD_PALETTE[world];
  // The suggested level is the highest one already open and not yet completed.
  const suggested = worldData.levels.filter((l) => l.status === 'available').at(-1)?.level ?? null;
  const target = suggested ?? worldData.levels.filter((l) => l.status !== 'locked').at(-1)?.level ?? 1;

  return (
    <div className="flex min-h-dvh flex-col">
      <TopBar back={{ path: paths.worlds, label: 'Mundos' }} avatar={profile.data.avatar} />
      <div className="pointer-events-none relative z-20 px-4 text-center">
        <h1 className={`font-display text-3xl font-semibold drop-shadow-[0_2px_0_rgb(255_255_255/0.8)] ${palette.text}`}>{WORLD_NAME[world]}</h1>
      </div>

      {hasWebGL() && (
        <Suspense fallback={<Loading label="Subiendo a la isla" />}>
          <LevelMapScene world={world} levels={worldData.levels} suggested={suggested} avatar={profile.data.avatar} onOpen={open} />
        </Suspense>
      )}

      <div className="relative z-20 mt-auto px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <Panel className="mx-auto max-w-md !p-4">
          {error && (
            <div className="mb-3">
              <Notice tone="error">{error}</Notice>
            </div>
          )}
          <p className="font-display text-lg font-semibold">
            Nivel {target} <span className="font-sans text-base font-medium text-muted">· {LEVEL_STAGE[target]}</span>
          </p>
          <p className="text-sm text-muted">{LEVEL_HINT[world][target]}</p>
          <p className="mt-1 text-xs text-muted">Completa un nivel con {PASSING_SCORE} de promedio para abrir el siguiente.</p>
          <Button onClick={() => open(target)} disabled={opening} className="mt-3 w-full">
            {opening ? 'Abriendo…' : suggested ? `Jugar el nivel ${target}` : `Repetir el nivel ${target}`}
          </Button>
          {!hasWebGL() && (
            <ul className="mt-4 flex flex-col gap-2">
              {worldData.levels.map((l) => (
                <li key={l.level}>
                  <Button variant="secondary" disabled={l.status === 'locked'} onClick={() => open(l.level)} className="w-full">
                    Nivel {l.level} · {LEVEL_STAGE[l.level]} {l.status === 'locked' && requiredLevelFor(l.level) ? `(completa el ${requiredLevelFor(l.level)})` : ''}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}
