import { LEVEL_STAGE, PLACEMENT_QUESTIONS, WORLD_NAME, type Avatar, type Level, type PublicPlacementState, type World } from '@nivela/shared';
import { motion } from 'motion/react';
import { lazy, Suspense, useEffect, useState } from 'react';
import { api, ApiRequestError } from '../api';
import { AvatarBadge } from '../components/AvatarBadge';
import { ExerciseView, ProgressBar } from '../components/Exercise';
import { Button, Confetti, Loading, Notice, Panel, TopBar } from '../components/ui';
import { navigate, paths, useTitle } from '../router';
import { sound, useMusicScene } from '../sound';
import { WORLD_PALETTE } from '../theme';
import { hasWebGL } from '../three/webgl';
import { useLoad } from '../use-load';

const IslandBackdrop = lazy(() => import('../three/scenes').then((m) => ({ default: m.IslandBackdrop })));

/** Adaptive placement test of one world (HU-06), offered the first time the student enters it. */
export function Placement({ world }: { world: World }) {
  useTitle(`Ubicación: ${WORLD_NAME[world]}`);
  // Quiet while the student thinks and writes.
  useMusicScene('off');
  const profile = useLoad(() => api.profile(), [world]);
  const [state, setState] = useState<PublicPlacementState | null>(null);
  // State returned after grading; shown once the student chooses to continue.
  const [next, setNext] = useState<PublicPlacementState | null>(null);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const palette = WORLD_PALETTE[world];
  const back = { path: paths.worlds, label: 'Mundos' };

  async function start() {
    setStarting(true);
    setError(null);
    try {
      setState(await api.placement(world));
    } catch (e) {
      setError(e instanceof ApiRequestError ? e.message : 'No pudimos iniciar el test.');
    } finally {
      setStarting(false);
    }
  }

  const worldData = profile.data?.worlds.find((w) => w.world === world);
  const inProgress = worldData?.placementInProgress ?? false;
  const alreadyPlaced = worldData !== undefined && worldData.placementLevel !== null;

  // A world already placed has nothing to test: go straight to its level map.
  useEffect(() => {
    if (alreadyPlaced && !state) navigate(paths.levelMap(world), { replace: true });
  }, [alreadyPlaced, state, world]);

  // An unfinished test resumes directly; a new one gets an introduction first.
  useEffect(() => {
    if (inProgress && !state) void start();
  }, [inProgress]);

  if (profile.loading && !profile.data) return <Loading />;
  if (!profile.data) return <Notice tone="error">{profile.error ?? 'No pudimos cargar tu perfil.'}</Notice>;
  const avatar = profile.data.avatar;

  const backdrop = hasWebGL() && (
    <Suspense fallback={null}>
      <IslandBackdrop world={world} />
    </Suspense>
  );

  if (!state) {
    return (
      <div className="min-h-dvh">
        {backdrop}
        <TopBar back={back} avatar={avatar} />
        <div className="mx-auto max-w-lg px-4 pt-6">
          <Panel className="text-center">
            <p className={`font-display text-lg font-semibold ${palette.text}`}>{WORLD_NAME[world]}</p>
            <h1 className="mt-1 font-display text-3xl font-semibold leading-tight">¿Desde qué nivel empiezas?</h1>
            <p className="mt-3 leading-relaxed text-muted">
              {PLACEMENT_QUESTIONS} retos rápidos, desde 5to de secundaria hasta nivel universitario. Si aciertas, suben de dificultad; si no, bajan. Al final te decimos en qué nivel empezar y por qué.
            </p>
            {error && (
              <div className="mt-4">
                <Notice tone="error">{error}</Notice>
              </div>
            )}
            <Button onClick={start} disabled={starting} className="mt-6 w-full">
              {starting ? 'Preparando…' : 'Empezar el test'}
            </Button>
          </Panel>
        </div>
      </div>
    );
  }

  if (state.finished) {
    return <PlacementResult world={world} avatar={avatar} level={state.result.assignedLevel} rationale={state.result.rationale} backdrop={backdrop} />;
  }

  return (
    <div className="min-h-dvh">
      {backdrop}
      <TopBar back={back} center={<ProgressBar done={state.question - 1} total={state.total} color={palette.main} />} />
      <main className="mx-auto max-w-2xl px-4 pt-2">
        <ExerciseView
          key={state.exercise.id}
          exercise={state.exercise}
          avatar={avatar}
          draftKey={`placement.${world}`}
          submit={async (answer, writingTimeMs) => {
            const r = await api.answerPlacement(world, { exerciseId: state.exercise.id, answer, writingTimeMs });
            setNext(r.state);
            return r.grading;
          }}
          onContinue={() => {
            if (next) setState(next);
            setNext(null);
            window.scrollTo({ top: 0 });
          }}
          continueLabel={state.question === state.total ? 'Ver mi resultado' : 'Siguiente'}
        />
      </main>
    </div>
  );
}

function PlacementResult({ world, avatar, level, rationale, backdrop }: { world: World; avatar: Avatar; level: Level; rationale: string; backdrop: React.ReactNode }) {
  useEffect(() => sound.levelUp(), []);
  return (
    <div className="min-h-dvh">
      {backdrop}
      <Confetti />
      <TopBar back={{ path: paths.worlds, label: 'Mundos' }} />
      <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className="mx-auto max-w-lg px-4 pt-6">
        <Panel className="text-center">
          <div className="mx-auto h-32 w-32">
            <AvatarBadge kind={avatar} mood="happy" moodKey={1} className="h-32 w-32" />
          </div>
          <p className="font-display text-lg text-muted">Terminaste el test</p>
          <h1 className="mt-1 font-display text-4xl font-semibold leading-tight">Empiezas en el nivel {level}</h1>
          <p className="mt-1 font-display text-lg font-semibold text-muted">Preguntas de {LEVEL_STAGE[level]}</p>
          <p className="mt-3 leading-relaxed text-ink">{rationale}</p>
          <Button onClick={() => navigate(paths.levelMap(world), { replace: true })} className="mt-6 w-full">
            Ir a mis niveles
          </Button>
        </Panel>
      </motion.div>
    </div>
  );
}
