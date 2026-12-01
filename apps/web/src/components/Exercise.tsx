import {
  BAND_LABEL,
  EXERCISE_TYPE_NAME,
  EXPECTED_GRADING_SECONDS,
  LEVEL_STAGE,
  MAX_ANSWER_LENGTH,
  MIN_ANSWER_LENGTH,
  TOPIC_NAME,
  type Avatar,
  type Band,
  type GradingResult,
  type PublicExercise,
} from '@nivela/shared';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { ApiRequestError } from '../api';
import { drafts } from '../identity';
import { sound } from '../sound';
import { WORLD_PALETTE } from '../theme';
import type { Mood } from '../three/Avatar3D';
import { AvatarBadge } from './AvatarBadge';
import { Button } from './ui';

type Phase = { name: 'writing'; error?: string } | { name: 'grading' } | { name: 'graded'; result: GradingResult };

type ExerciseProps = {
  exercise: PublicExercise;
  avatar: Avatar;
  /** Draft namespace (e.g. the session id) so drafts from different attempts do not mix. */
  draftKey: string;
  submit: (answer: string, writingTimeMs: number) => Promise<GradingResult>;
  onContinue: () => void;
  continueLabel: string;
};

const BAND_MOOD: Record<Band, Mood> = { correct: 'happy', almost: 'thinking', partial: 'thinking', incorrect: 'sad' };
export const BAND_STYLE: Record<Band, { text: string; bar: string; button: 'teal' | 'primary' }> = {
  correct: { text: 'text-teal-deep', bar: 'bg-teal', button: 'teal' },
  almost: { text: 'text-blue', bar: 'bg-blue', button: 'primary' },
  partial: { text: 'text-amber', bar: 'bg-amber', button: 'primary' },
  incorrect: { text: 'text-coral', bar: 'bg-coral', button: 'primary' },
};
const BAND_SOUND: Record<Band, () => void> = { correct: sound.correct, almost: sound.partial, partial: sound.partial, incorrect: sound.incorrect };

/** One short item: read, answer in one line, get the feedback card (HU-01, HU-02). */
export function ExerciseView({ exercise, avatar, draftKey, submit, onContinue, continueLabel }: ExerciseProps) {
  const key = `${draftKey}.${exercise.id}`;
  const [answer, setAnswer] = useState(() => drafts.read(key));
  const [phase, setPhase] = useState<Phase>({ name: 'writing' });
  const startedAt = useRef(Date.now());
  const field = useRef<HTMLTextAreaElement>(null);
  const length = answer.trim().length;
  const missingChars = MIN_ANSWER_LENGTH - length;

  async function handleSubmit() {
    if (phase.name !== 'writing') return;
    if (length === 0 || missingChars > 0) {
      setPhase({ name: 'writing', error: length === 0 ? 'Escribe tu respuesta antes de enviar.' : 'Agrega el porqué: te faltan unas palabras.' });
      field.current?.focus();
      return;
    }
    setPhase({ name: 'grading' });
    try {
      const result = await submit(answer.trim(), Date.now() - startedAt.current);
      drafts.remove(key);
      BAND_SOUND[result.band]();
      setPhase({ name: 'graded', result });
    } catch (e) {
      setPhase({ name: 'writing', error: e instanceof ApiRequestError ? e.message : 'Algo falló al enviar. Tu respuesta sigue aquí: vuelve a intentarlo.' });
    }
  }

  return (
    <div className="flex flex-col gap-4 pb-56">
      <motion.article
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 260, damping: 26 }}
        className="rounded-3xl bg-white/95 p-5 shadow-[0_8px_0_rgb(30_42_59/0.06),0_20px_40px_rgb(30_42_59/0.08)] sm:p-7"
      >
        <ExerciseStatement exercise={exercise} />

        <label htmlFor="answer" className="sr-only">
          Tu respuesta
        </label>
        <textarea
          id="answer"
          ref={field}
          value={answer}
          readOnly={phase.name !== 'writing'}
          maxLength={MAX_ANSWER_LENGTH}
          rows={2}
          enterKeyHint="send"
          onChange={(e) => {
            setAnswer(e.target.value);
            drafts.save(key, e.target.value);
            if (phase.name === 'writing' && phase.error) setPhase({ name: 'writing' });
          }}
          onKeyDown={(e) => {
            // One-line answers: Enter sends, Shift+Enter adds a line break.
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void handleSubmit();
            }
          }}
          placeholder="Tu respuesta y el porqué, en una línea"
          aria-describedby="answer-help"
          className="mt-3 w-full resize-none rounded-2xl border-2 border-line bg-surface-soft px-4 py-3 text-[1.05rem] leading-relaxed text-ink outline-none transition-colors placeholder:text-muted/70 focus:border-blue read-only:opacity-80"
        />
        <p id="answer-help" className="mt-2 min-h-5 text-sm" aria-live="polite">
          {phase.name === 'writing' && phase.error ? <span className="text-coral">{phase.error}</span> : null}
        </p>

        {phase.name !== 'graded' && (
          <Button onClick={handleSubmit} disabled={phase.name === 'grading'} className="mt-2 w-full">
            {phase.name === 'grading' ? <GradingLabel /> : 'Comprobar'}
          </Button>
        )}
      </motion.article>

      <AnimatePresence>
        {phase.name === 'graded' && (
          <FeedbackSheet result={phase.result} avatar={avatar} onContinue={onContinue} continueLabel={continueLabel} />
        )}
      </AnimatePresence>
    </div>
  );
}

/** Type, stage, stimulus, altered premise and question of an item. `projected` enlarges it for a classroom screen. */
export function ExerciseStatement({ exercise, projected = false }: { exercise: PublicExercise; projected?: boolean }) {
  const palette = WORLD_PALETTE[exercise.world];
  const short = exercise.stimulus.length <= 48;
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <span className={`inline-block rounded-full px-3 py-1 font-display text-sm font-semibold ${palette.bgSoft} ${palette.text}`}>
          {EXERCISE_TYPE_NAME[exercise.type]}
        </span>
        {/* The stage tells the student how hard the question is, e.g. "Nivel 2 · Preuniversitario". */}
        <span className="inline-block rounded-full border border-ink/10 px-3 py-1 text-sm font-medium text-muted">
          Nivel {exercise.level} · {LEVEL_STAGE[exercise.level]}
        </span>
        {exercise.topic && <span className="text-sm text-muted">{TOPIC_NAME[exercise.topic]}</span>}
      </div>

      {/* Very short stimuli (a sequence, an analogy, an equation) are the whole challenge: show them big. */}
      <p
        className={`mt-4 whitespace-pre-line text-ink ${
          projected
            ? short
              ? 'font-display text-4xl font-semibold tracking-wide lg:text-5xl'
              : 'text-2xl leading-relaxed lg:text-3xl'
            : short
              ? 'font-display text-2xl font-semibold tracking-wide sm:text-3xl'
              : 'text-[1.15rem] leading-relaxed sm:text-xl'
        }`}
      >
        {exercise.stimulus}
      </p>

      {exercise.alteredPremise && (
        <div className="mt-4">
          <p className="text-sm font-medium text-muted">Ahora cambia algo:</p>
          <p className={`mt-1 leading-relaxed ${projected ? 'text-2xl' : 'text-[1.05rem]'}`}>
            <mark className="highlight text-ink">{exercise.alteredPremise}</mark>
          </p>
        </div>
      )}

      <h2 className={`mt-5 font-display font-semibold leading-snug ${projected ? 'text-3xl lg:text-4xl' : 'text-xl sm:text-2xl'}`}>{exercise.question}</h2>
    </>
  );
}

/** "Leyendo…" while grading; after the expected time, says it is still working (RNF-02). */
export function GradingLabel({ label = 'Leyendo tu respuesta' }: { label?: string }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), EXPECTED_GRADING_SECONDS * 1000);
    return () => clearTimeout(timer);
  }, []);
  return (
    <span className="pending-dots" role="status">
      {slow ? 'Sigue leyendo, no cierres' : label}
      <span>.</span>
      <span>.</span>
      <span>.</span>
    </span>
  );
}

/** Bottom sheet with the score, the one-line feedback and the avatar reacting to the result. */
function FeedbackSheet({ result, avatar, onContinue, continueLabel }: { result: GradingResult; avatar: Avatar; onContinue: () => void; continueLabel: string }) {
  const style = BAND_STYLE[result.band];
  const continueRef = useRef<HTMLButtonElement>(null);
  useEffect(() => continueRef.current?.focus(), []);

  return (
    <motion.aside
      aria-label="Retroalimentación"
      initial={{ y: '110%' }}
      animate={{ y: 0 }}
      exit={{ y: '110%' }}
      transition={{ type: 'spring', stiffness: 300, damping: 30 }}
      className="fixed inset-x-0 bottom-0 z-40 rounded-t-[2rem] bg-white px-5 pt-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-[0_-12px_40px_rgb(30_42_59/0.15)]"
    >
      <div className="mx-auto max-w-2xl">
        <div className="flex items-center gap-4">
          <AvatarBadge kind={avatar} mood={BAND_MOOD[result.band]} moodKey={1} className="h-20 w-20 shrink-0" />
          <div className="min-w-0">
            <p className={`font-display text-2xl font-semibold ${style.text}`}>{BAND_LABEL[result.band]}</p>
            <div className="mt-1 flex items-center gap-2">
              <div className="h-2.5 w-32 overflow-hidden rounded-full bg-line">
                <motion.div className={`h-full rounded-full ${style.bar}`} initial={{ width: 0 }} animate={{ width: `${result.score}%` }} transition={{ duration: 0.6, delay: 0.2 }} />
              </div>
              <span className="font-display text-lg font-semibold tabular-nums text-ink">{result.score}</span>
            </div>
          </div>
        </div>
        <p className="mt-3 text-[1.05rem] leading-relaxed text-ink">{result.feedback}</p>
        <Button ref={continueRef} variant={style.button} onClick={onContinue} className="mt-4 w-full">
          {continueLabel}
        </Button>
      </div>
    </motion.aside>
  );
}

/** Progress through the items of a session or placement test. */
export function ProgressBar({ done, total, color }: { done: number; total: number; color: string }) {
  return (
    <div className="flex items-center gap-3" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} aria-label="Progreso">
      <div className="h-3.5 flex-1 overflow-hidden rounded-full bg-white/80">
        <motion.div className="h-full rounded-full" style={{ background: color }} animate={{ width: `${(done / total) * 100}%` }} transition={{ type: 'spring', stiffness: 120, damping: 20 }} />
      </div>
      <span className="font-display text-sm font-semibold tabular-nums text-ink">
        {done}/{total}
      </span>
    </div>
  );
}
