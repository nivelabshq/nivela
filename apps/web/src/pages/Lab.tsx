import { BAND_LABEL, EXERCISE_TYPE_NAME, LEVEL_STAGE, TOPIC_NAME, WORLD_NAME, type AdminExercise, type DetailedGrading, type Verdict } from '@nivela/shared';
import { useMemo, useState, type FormEvent } from 'react';
import { api, ApiRequestError } from '../api';
import { Button, Notice, TopBar } from '../components/ui';
import { useTitle } from '../router';
import { useMusicScene } from '../sound';

const ADMIN_KEY_STORAGE = 'nivela.admin';

function readAdminKey(): string {
  try {
    return sessionStorage.getItem(ADMIN_KEY_STORAGE) ?? '';
  } catch {
    return '';
  }
}

const VERDICT_COLOR: Record<Verdict, string> = {
  meets: 'text-teal-deep',
  partial: 'text-amber',
  missing: 'text-coral',
};

const VERDICT_LABEL: Record<Verdict, string> = { meets: 'Cumple', partial: 'Parcial', missing: 'No cumple' };

/**
 * Team-only grading lab: tries answers against any exercise (pending ones included) to
 * calibrate the rubric, and downloads every recorded attempt (HT-02).
 */
export function Lab() {
  useTitle('Laboratorio');
  useMusicScene('off');
  const [adminKey, setAdminKey] = useState(readAdminKey);
  const [exercises, setExercises] = useState<AdminExercise[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState('');
  const [answer, setAnswer] = useState('');
  const [grading, setGrading] = useState(false);
  const [results, setResults] = useState<{ answer: string; detail: DetailedGrading }[]>([]);

  const exercise = useMemo(() => exercises?.find((e) => e.id === selectedId), [exercises, selectedId]);

  async function connect(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const list = await api.admin.exercises(adminKey);
      try {
        sessionStorage.setItem(ADMIN_KEY_STORAGE, adminKey);
      } catch {
        // Without storage the key is asked again after a reload.
      }
      setExercises(list);
      setSelectedId(list[0]?.id ?? '');
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'No se pudo conectar con la API.');
    }
  }

  async function grade() {
    if (!exercise || !answer.trim()) return;
    setGrading(true);
    setError(null);
    try {
      const detail = await api.admin.grade(adminKey, exercise.id, answer);
      setResults((r) => [{ answer, detail }, ...r]);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Falló la evaluación.');
    } finally {
      setGrading(false);
    }
  }

  async function downloadCsv() {
    try {
      const csv = await api.admin.attemptsCsv(adminKey);
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      const link = Object.assign(document.createElement('a'), { href: url, download: `nivela-attempts-${new Date().toISOString().slice(0, 10)}.csv` });
      link.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'No se pudo descargar el CSV.');
    }
  }

  if (!exercises) {
    return (
      <div className="min-h-dvh"><TopBar /><main className="mx-auto flex max-w-2xl flex-col px-4 pb-16">
        <h1 className="mt-6 font-display text-3xl font-semibold">Laboratorio del equipo</h1>
        <p className="mt-2 max-w-[56ch] text-muted">Para probar la rúbrica con respuestas de ejemplo y descargar los intentos registrados.</p>
        <form onSubmit={connect} className="mt-8 flex flex-col gap-3">
          <label htmlFor="admin-key" className="font-bold">
            Clave de administración
          </label>
          <input
            id="admin-key"
            type="password"
            value={adminKey}
            onChange={(e) => setAdminKey(e.target.value)}
            autoComplete="off"
            className="min-h-12 rounded-xl border border-line bg-surface px-4 focus:border-blue focus:outline-none"
          />
          {error && <Notice tone="error">{error}</Notice>}
          <Button type="submit" className="self-start">
            Entrar
          </Button>
        </form>
      </main></div>
    );
  }

  return (
    <div className="min-h-dvh"><TopBar /><main className="mx-auto flex max-w-2xl flex-col px-4 pb-16">
      <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-2xl font-semibold">Laboratorio</h1>
        <Button variant="secondary" onClick={downloadCsv}>
          Descargar intentos (CSV)
        </Button>
      </div>

      <label htmlFor="exercise" className="mt-6 font-bold">
        Ejercicio
      </label>
      <select
        id="exercise"
        value={selectedId}
        onChange={(e) => {
          setSelectedId(e.target.value);
          setResults([]);
        }}
        className="mt-2 min-h-12 rounded-xl border border-line bg-surface px-3"
      >
        {exercises.map((e) => (
          <option key={e.id} value={e.id}>
            {e.id}: {e.title} ({e.review.status})
          </option>
        ))}
      </select>

      {exercise && (
        <div className="mt-6 flex flex-col gap-5">
          <p className="text-[0.95rem] text-muted">
            {WORLD_NAME[exercise.world]}, nivel {exercise.level} ({LEVEL_STAGE[exercise.level]}), {EXERCISE_TYPE_NAME[exercise.type].toLowerCase()}
            {exercise.topic && `, ${TOPIC_NAME[exercise.topic].toLowerCase()}`}, versión {exercise.version}
          </p>
          <section className="rounded-2xl bg-surface px-5 py-5">
            <h2 className="mb-3 font-display text-xl font-semibold">{exercise.title}</h2>
            <p className="whitespace-pre-line text-[1.05rem] leading-relaxed">{exercise.stimulus}</p>
            {exercise.alteredPremise && (
              <p className="mt-4 text-[1.05rem]">
                <mark className="highlight">{exercise.alteredPremise}</mark>
              </p>
            )}
            <p className="mt-4 font-display font-semibold">{exercise.question}</p>
          </section>

          <details className="rounded-xl border border-line px-4 py-3">
            <summary className="cursor-pointer font-bold">Rúbrica (no la ve el estudiante)</summary>
            <ul className="mt-3 flex flex-col gap-2 text-[0.95rem]">
              {exercise.criteria.map((c) => (
                <li key={c.id}>
                  <strong>
                    {c.id} ({c.weight})
                  </strong>{' '}
                  {c.description}
                </li>
              ))}
            </ul>
            <p className="mt-3 text-[0.95rem]">
              <strong>Referencia:</strong> {exercise.referenceAnswer}
            </p>
            <ul className="mt-3 list-disc pl-5 text-[0.95rem] text-muted">
              {exercise.commonMistakes.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          </details>

          <label htmlFor="trial-answer" className="font-bold">
            Respuesta de prueba
          </label>
          <textarea
            id="trial-answer"
            value={answer}
            onChange={(e) => setAnswer(e.target.value)}
            rows={5}
            className="rounded-xl border border-line bg-surface px-4 py-3 focus:border-blue focus:outline-none"
          />
          {error && <Notice tone="error">{error}</Notice>}
          <Button onClick={grade} disabled={grading || !answer.trim()} className="self-start">
            {grading ? 'Evaluando…' : 'Evaluar'}
          </Button>

          {results.map(({ answer: tried, detail }, i) => (
            <article key={results.length - i} className="rounded-xl border border-line px-4 py-4">
              <p className="text-[0.95rem] text-blue">{tried}</p>
              <p className="mt-3 flex flex-wrap items-baseline gap-x-3">
                <strong className="font-display text-3xl tabular-nums">{detail.score}</strong>
                <span>{BAND_LABEL[detail.band]}</span>
                <span className="text-sm text-muted">
                  {detail.model}, {(detail.latencyMs / 1000).toFixed(1)} s
                </span>
              </p>
              <ul className="mt-3 flex flex-col gap-1 text-[0.95rem]">
                {detail.output.criteria.map((c) => (
                  <li key={c.id}>
                    <strong>{c.id}</strong> <span className={`font-bold ${VERDICT_COLOR[c.verdict]}`}>{VERDICT_LABEL[c.verdict]}</span>
                    {c.evidence && <span className="text-muted"> «{c.evidence}»</span>}
                  </li>
                ))}
              </ul>
              <p className="mt-3 border-l-4 border-highlight pl-3 font-display">{detail.output.feedback}</p>
            </article>
          ))}
        </div>
      )}
    </main></div>
  );
}
