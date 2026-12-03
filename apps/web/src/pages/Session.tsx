import { BAND_LABEL, LEVEL_STAGE, PASSING_SCORE, type Avatar, type Band, type Level, type PublicSession, type World } from '@nivela/shared';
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

type FinishedSession = Extract<PublicSession, { finished: true }>;

const BAND_DOT: Record<Band, string> = { correct: 'bg-teal', almost: 'bg-blue', partial: 'bg-amber', incorrect: 'bg-coral' };

/** One session of a level: ten short items and a closing screen (HU-08, HU-09). */
export function Session({ world, id }: { world: World; id: string }) {
  const profile = useLoad(() => api.profile(), []);
  const initial = useLoad(() => api.session(id), [id]);
  const [session, setSession] = useState<PublicSession | null>(null);
  // Session returned after grading; shown once the student chooses to continue.
  const [next, setNext] = useState<PublicSession | null>(null);
  useTitle(session ? `Nivel ${session.level}` : '');
  // Quiet while the student thinks and writes.
  useMusicScene('off');

  useEffect(() => {
    if (initial.data) setSession(initial.data);
  }, [initial.data]);

  const backdrop = hasWebGL() && (
    <Suspense fallback={null}>
      <IslandBackdrop world={world} />
    </Suspense>
  );

  if (initial.error) return <Notice tone="error">{initial.error}</Notice>;
  if (!session || !profile.data) return <Loading />;
  const avatar = profile.data.avatar;

  if (session.finished) return <SessionSummary session={session} world={world} avatar={avatar} backdrop={backdrop} />;

  return (
    <div className="min-h-dvh">
      {backdrop}
      <TopBar
        back={{ path: paths.levelMap(world), label: 'Salir' }}
        center={<ProgressBar done={session.results.length} total={session.total} color={WORLD_PALETTE[world].main} />}
      />
      <main className="mx-auto max-w-2xl px-4 pt-2">
        <ExerciseView
          key={session.exercise.id}
          exercise={session.exercise}
          avatar={avatar}
          draftKey={`session.${session.id}`}
          submit={async (answer, writingTimeMs) => {
            const r = await api.answerSession(session.id, { exerciseId: session.exercise.id, answer, writingTimeMs });
            setNext(r.session);
            return r.grading;
          }}
          onContinue={() => {
            if (next) setSession(next);
            setNext(null);
            window.scrollTo({ top: 0 });
          }}
          continueLabel={session.results.length + 1 === session.total ? 'Ver cómo me fue' : 'Siguiente'}
        />
      </main>
    </div>
  );
}

/** Closing screen: average, unlock message and one dot per item. Celebrates a passed level. */
function SessionSummary({ session, world, avatar, backdrop }: { session: FinishedSession; world: World; avatar: Avatar; backdrop: React.ReactNode }) {
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (session.passed) sound.levelUp();
  }, [session.passed]);

  async function practice(level: Level) {
    setOpening(true);
    try {
      const started = await api.startSession(world, level);
      navigate(paths.session(world, started.id));
    } catch (e) {
      setError(e instanceof ApiRequestError ? e.message : 'No pudimos abrir el nivel.');
      setOpening(false);
    }
  }

  const headline = !session.passed
    ? `Te faltaron ${PASSING_SCORE - session.average} puntos para completarlo`
    : session.unlockedLevel
      ? `¡Abriste el nivel ${session.unlockedLevel}!`
      : session.nextLevel
        ? '¡Nivel completado!'
        : '¡Completaste el último nivel!';

  return (
    <div className="min-h-dvh">
      {backdrop}
      {session.passed && <Confetti />}
      <TopBar back={{ path: paths.levelMap(world), label: 'Niveles' }} />
      <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className="mx-auto max-w-lg px-4 pt-4 pb-8">
        <Panel className="text-center">
          <div className="mx-auto h-28 w-28">
            <AvatarBadge kind={avatar} mood={session.passed ? 'happy' : 'thinking'} moodKey={1} className="h-28 w-28" />
          </div>
          <p className="font-display text-lg text-muted">Nivel {session.level} · {LEVEL_STAGE[session.level]}</p>
          <p className="font-display text-6xl font-semibold tabular-nums">{session.average}</p>
          <h1 className="mt-1 font-display text-2xl font-semibold leading-snug">{headline}</h1>
          {session.bestScore > session.average && <p className="mt-1 text-sm text-muted">Tu mejor promedio en este nivel sigue siendo {session.bestScore}.</p>}

          <ol className="mt-5 flex flex-col gap-1.5 text-left" aria-label="Resultados por reto">
            {session.results.map((r) => (
              <li key={r.exerciseId} className="flex items-center gap-3 rounded-xl bg-surface-soft px-3 py-2">
                <span className={`h-3 w-3 shrink-0 rounded-full ${BAND_DOT[r.band]}`} aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate">{r.title}</span>
                <span className="text-sm text-muted">
                  <span className="font-semibold tabular-nums text-ink">{r.score}</span> {BAND_LABEL[r.band].toLowerCase()}
                </span>
              </li>
            ))}
          </ol>

          {error && (
            <div className="mt-4">
              <Notice tone="error">{error}</Notice>
            </div>
          )}

          <div className="mt-6 flex flex-col gap-3">
            {!session.passed ? (
              <Button onClick={() => practice(session.level)} disabled={opening}>
                Reintentar el nivel {session.level}
              </Button>
            ) : (
              session.nextLevel && (
                <Button variant="teal" onClick={() => practice(session.nextLevel!)} disabled={opening}>
                  Ir al nivel {session.nextLevel}
                </Button>
              )
            )}
            <Button variant="secondary" onClick={() => navigate(paths.levelMap(world))}>
              Volver a la isla
            </Button>
          </div>
        </Panel>
      </motion.div>
    </div>
  );
}
