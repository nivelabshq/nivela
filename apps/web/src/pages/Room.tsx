import {
  BAND_LABEL,
  BANDS,
  LEVEL_STAGE,
  MAX_ANSWER_LENGTH,
  MIN_ANSWER_LENGTH,
  MIN_ANSWERS_TO_COMPARE,
  ROOM_MODE_NAME,
  WORLD_NAME,
  type AnswerDistribution,
  type Band,
  type PublicRoom,
  type RoomGrading,
} from '@nivela/shared';
import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { encode } from 'uqr';
import { api, ApiRequestError } from '../api';
import { AvatarBadge } from '../components/AvatarBadge';
import { BAND_STYLE, ExerciseStatement, GradingLabel } from '../components/Exercise';
import { Button, Confetti, Loading, Notice, Panel, TopBar } from '../components/ui';
import { drafts, forgetIdentity, getToken, returnPath } from '../identity';
import { navigate, paths, useTitle } from '../router';
import { sound } from '../sound';
import { WORLD_PALETTE } from '../theme';

/** Polling interval used only while the event stream is down. */
const FALLBACK_POLL_MS = 4000;

type Live = { room: PublicRoom | null; error: string | null; apply: (room: PublicRoom) => void };

/**
 * Joins the room and keeps it in sync: the server pushes an "update" event on every change
 * and the client refetches its own view. If the stream drops, it polls until it comes back.
 */
function useLiveRoom(code: string): Live {
  const [room, setRoom] = useState<PublicRoom | null>(null);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);
  const again = useRef(false);

  const fail = useCallback((e: unknown) => {
    if (e instanceof ApiRequestError && e.status === 401) {
      forgetIdentity();
      returnPath.save(paths.room(code));
      navigate(paths.home, { replace: true });
      return;
    }
    if (e instanceof ApiRequestError && e.isOffline) return; // transient: the next event or poll retries
    setError(e instanceof Error ? e.message : 'No pudimos cargar la sala.');
  }, [code]);

  const refresh = useCallback(async () => {
    if (inFlight.current) {
      again.current = true;
      return;
    }
    inFlight.current = true;
    try {
      setRoom(await api.rooms.get(code));
    } catch (e) {
      fail(e);
    } finally {
      inFlight.current = false;
      if (again.current) {
        again.current = false;
        void refresh();
      }
    }
  }, [code, fail]);

  useEffect(() => {
    let alive = true;
    api.rooms
      .join(code)
      .then((r) => alive && setRoom(r))
      .catch((e) => alive && fail(e));

    let poll: ReturnType<typeof setInterval> | null = null;
    const startPolling = () => {
      poll ??= setInterval(() => void refresh(), FALLBACK_POLL_MS);
    };
    const stopPolling = () => {
      if (poll) clearInterval(poll);
      poll = null;
    };

    let source: EventSource | null = null;
    if (typeof EventSource === 'undefined') startPolling();
    else {
      source = new EventSource(api.rooms.eventsUrl(code));
      source.addEventListener('update', () => void refresh());
      source.onopen = stopPolling;
      source.onerror = startPolling;
    }
    return () => {
      alive = false;
      source?.close();
      stopPolling();
    };
  }, [code, refresh, fail]);

  return { room, error, apply: setRoom };
}

/** A multiplayer room (HU-11 to HU-16). The host sees the projected view; participants, the phone view. */
export function Room({ code }: { code: string }) {
  useTitle(`Sala ${code}`);
  const hasIdentity = getToken() !== null;
  useEffect(() => {
    if (!hasIdentity) {
      returnPath.save(paths.room(code));
      navigate(paths.home, { replace: true });
    }
  }, [hasIdentity, code]);

  const live = useLiveRoom(code);
  if (!hasIdentity) return null;
  if (live.error && !live.room) {
    return (
      <div className="mx-auto max-w-md px-4 pt-20">
        <Panel className="text-center">
          <h1 className="font-display text-2xl font-semibold">No pudimos entrar</h1>
          <p className="mt-2 text-muted">{live.error}</p>
          <Button onClick={() => navigate(paths.rooms)} className="mt-6 w-full">
            Probar otro código
          </Button>
        </Panel>
      </div>
    );
  }
  if (!live.room) return <Loading label="Entrando a la sala" />;
  return live.room.role === 'host' ? <HostView room={live.room} apply={live.apply} /> : <PlayerView room={live.room} apply={live.apply} />;
}

// ------------------------------------------------------------------ host (projected)

function HostView({ room, apply }: { room: PublicRoom; apply: (r: PublicRoom) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const joinUrl = `${window.location.origin}${paths.room(room.code)}`;

  async function run(action: () => Promise<PublicRoom>) {
    setBusy(true);
    setError(null);
    try {
      apply(await action());
    } catch (e) {
      setError(e instanceof ApiRequestError ? e.message : 'Algo falló. Vuelve a intentarlo.');
    } finally {
      setBusy(false);
    }
  }
  const advance = () => run(() => api.rooms.advance(room.code, room.phase));
  const finish = () => {
    if (window.confirm('¿Terminar la sala para todos?')) void run(() => api.rooms.finish(room.code));
  };

  const r = room.round;
  return (
    <div className="min-h-dvh">
      <TopBar
        back={{ path: paths.rooms, label: 'Salir' }}
        center={
          room.phase !== 'lobby' && (
            <p className="text-center font-display text-lg font-semibold text-ink">
              Sala <span className="tracking-[0.2em]">{room.code}</span>
              {room.phase !== 'finished' && <span className="text-muted"> · Ronda {room.roundNumber} de {room.roundCount}</span>}
            </p>
          )
        }
      />
      <main className="mx-auto max-w-6xl px-4 pt-2 pb-10 sm:px-6">
        {error && (
          <div className="mb-4">
            <Notice tone="error">{error}</Notice>
          </div>
        )}

        {room.phase === 'lobby' && (
          <div className="grid items-start gap-6 lg:grid-cols-[auto_1fr]">
            <Panel className="flex flex-col items-center text-center">
              <p className="font-display text-lg text-muted">Entra con este código</p>
              <p className="font-display text-7xl font-semibold tracking-[0.18em] text-ink">{room.code}</p>
              <QrCode value={joinUrl} className="mt-4 h-64 w-64" />
              <p className="mt-3 break-all text-muted">{joinUrl.replace(/^https?:\/\//, '')}</p>
            </Panel>
            <Panel>
              <RoomHeadline room={room} />
              <h2 className="mt-6 font-display text-2xl font-semibold">
                {room.participants.length === 0 ? 'Esperando participantes…' : `${room.participants.length} ${room.participants.length === 1 ? 'participante' : 'participantes'}`}
              </h2>
              <ul className="mt-3 flex flex-wrap gap-2" aria-live="polite">
                <AnimatePresence>
                  {room.participants.map((p) => (
                    <motion.li key={p.nickname} initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="flex items-center gap-2 rounded-full bg-surface-soft py-1 pr-4 pl-1">
                      <AvatarBadge kind={p.avatar} className="h-9 w-9" />
                      <span className="font-display font-semibold">{p.nickname}</span>
                    </motion.li>
                  ))}
                </AnimatePresence>
              </ul>
              <Button onClick={advance} disabled={busy || room.participants.length === 0} className="mt-8 w-full sm:w-auto">
                Empezar
              </Button>
            </Panel>
          </div>
        )}

        {r && (room.phase === 'answering' || room.phase === 'second') && (
          <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
            <Panel>
              <RoundTag room={room} />
              {room.phase === 'second' && <p className="mt-3 rounded-2xl bg-highlight/40 px-4 py-2 font-display text-lg font-semibold">Segunda vuelta: ¿mantienes tu idea o la cambias?</p>}
              <div className="mt-4">
                <ExerciseStatement exercise={r.exercise} projected />
              </div>
            </Panel>
            <Panel className="flex flex-col">
              <p className="font-display text-lg text-muted">Respondieron</p>
              <p className="font-display text-7xl font-semibold tabular-nums">
                {room.phase === 'answering' ? r.answeredFirst : r.answeredSecond}
                <span className="text-3xl text-muted">/{r.playing}</span>
              </p>
              <ul className="mt-3 flex flex-wrap gap-1.5">
                {room.participants
                  .filter((p) => !p.eliminated)
                  .map((p) => (
                    <li key={p.nickname} title={p.nickname} className={`rounded-full transition-opacity ${p.answered ? 'opacity-100' : 'opacity-30'}`}>
                      <AvatarBadge kind={p.avatar} className="h-9 w-9" />
                    </li>
                  ))}
              </ul>
              <Button onClick={advance} disabled={busy} className="mt-auto w-full">
                {busy ? <GradingLabel label={room.phase === 'answering' ? 'Agrupando respuestas' : 'Calculando'} /> : room.phase === 'answering' ? 'Revelar respuestas' : 'Ver resultados'}
              </Button>
            </Panel>
          </div>
        )}

        {r && room.phase === 'revealed' && r.distribution && (
          <Panel>
            <RoundTag room={room} />
            <h1 className="mt-3 font-display text-3xl font-semibold lg:text-4xl">Así respondió el grupo</h1>
            <p className="mt-1 text-lg text-muted">{r.exercise.question}</p>
            <Distribution distribution={r.distribution} projected />
            {r.secondTurnSkipped ? (
              <p className="mt-6 text-lg text-muted">Hubo menos de {MIN_ANSWERS_TO_COMPARE} respuestas: no hay interpretaciones suficientes para comparar, así que esta ronda no tiene segunda vuelta.</p>
            ) : (
              <p className="mt-6 text-lg text-muted">Conversen un momento: ¿qué idea los convence más y por qué? Luego cada uno vuelve a responder.</p>
            )}
            <Button onClick={advance} disabled={busy} className="mt-6">
              {r.secondTurnSkipped ? 'Ver resultados' : 'Empezar la segunda vuelta'}
            </Button>
          </Panel>
        )}

        {r && room.phase === 'results' && r.summary && (
          <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
            <Panel>
              <RoundTag room={room} />
              <h1 className="mt-3 font-display text-3xl font-semibold">Resultados de la ronda</h1>
              <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
                <Stat label="Respondieron" value={r.summary.answered} />
                <Stat label="Promedio 1.ª vuelta" value={r.summary.firstAverage} />
                <Stat label="Promedio final" value={r.summary.finalAverage} highlight={r.summary.finalAverage > r.summary.firstAverage} />
                <Stat label="Mejoraron" value={r.summary.improved} highlight={r.summary.improved > 0} />
              </div>
              <BandBar bands={r.summary.bands} />
              {r.summary.confirmed > 0 && (
                <p className="mt-4 text-muted">
                  {r.summary.confirmed} {r.summary.confirmed === 1 ? 'participante mantuvo' : 'participantes mantuvieron'} su respuesta: mantenerla no resta puntos.
                </p>
              )}
              <Button onClick={advance} disabled={busy} className="mt-8">
                {room.roundNumber >= room.roundCount ? 'Terminar y ver el informe' : 'Siguiente ronda'}
              </Button>
            </Panel>
            {room.standings && (
              <Panel>
                <Standings standings={room.standings} title="Torneo" />
              </Panel>
            )}
          </div>
        )}

        {room.phase === 'finished' && <HostReport room={room} />}

        {room.phase !== 'finished' && room.phase !== 'lobby' && (
          <div className="mt-8 text-center">
            <Button variant="ghost" onClick={finish} disabled={busy}>
              Terminar la sala
            </Button>
          </div>
        )}
      </main>
    </div>
  );
}

function RoomHeadline({ room }: { room: PublicRoom }) {
  return (
    <div>
      <p className="font-display text-lg text-muted">Anfitrión: {room.hostNickname}</p>
      <h1 className="font-display text-3xl font-semibold leading-tight">
        {room.worlds.map((w) => WORLD_NAME[w]).join(' · ')}
      </h1>
      <p className="mt-1 text-muted">
        Nivel {room.level} · {LEVEL_STAGE[room.level]} · {room.roundCount} {room.roundCount === 1 ? 'ronda' : 'rondas'} · {ROOM_MODE_NAME[room.mode]}
      </p>
    </div>
  );
}

/** Which round and world, as the mixed-topic rooms require (HU-15, scenario 2). */
function RoundTag({ room }: { room: PublicRoom }) {
  if (!room.round) return null;
  const palette = WORLD_PALETTE[room.round.world];
  return (
    <span className={`inline-block rounded-full px-3 py-1 font-display text-sm font-semibold ${palette.bgSoft} ${palette.text}`}>
      Ronda {room.roundNumber} de {room.roundCount} · {WORLD_NAME[room.round.world]}
    </span>
  );
}

function Stat({ label, value, highlight = false }: { label: string; value: number; highlight?: boolean }) {
  return (
    <div className="rounded-2xl bg-surface-soft p-4">
      <p className="text-sm text-muted">{label}</p>
      <p className={`font-display text-4xl font-semibold tabular-nums ${highlight ? 'text-teal-deep' : 'text-ink'}`}>{value}</p>
    </div>
  );
}

const BAND_BG: Record<Band, string> = { correct: 'bg-teal', almost: 'bg-blue', partial: 'bg-amber', incorrect: 'bg-coral' };

/** Final answers of the round by band. */
function BandBar({ bands }: { bands: Record<Band, number> }) {
  const total = BANDS.reduce((s, b) => s + bands[b], 0);
  if (total === 0) return null;
  return (
    <div className="mt-6">
      <div className="flex h-5 overflow-hidden rounded-full bg-line" aria-hidden="true">
        {BANDS.map((b) => bands[b] > 0 && <div key={b} className={BAND_BG[b]} style={{ width: `${(100 * bands[b]) / total}%` }} />)}
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {BANDS.map((b) => (
          <li key={b} className="flex items-center gap-1.5">
            <span className={`h-3 w-3 rounded-full ${BAND_BG[b]}`} aria-hidden="true" />
            {BAND_LABEL[b]}: <span className="font-semibold tabular-nums">{bands[b]}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

const GROUP_COLORS = ['#3d7bff', '#ff8a3d', '#1fb89a', '#6c7cff', '#f0a020'];

/** The group's interpretations without names (HU-12, scenario 3): grouped, or one by one when there are few. */
function Distribution({ distribution, projected = false }: { distribution: AnswerDistribution; projected?: boolean }) {
  if (distribution.mode === 'individual') {
    return (
      <ul className="mt-5 grid gap-3 sm:grid-cols-2">
        {distribution.answers.map((a, i) => (
          <li key={i} className={`rounded-2xl bg-surface-soft px-4 py-3 ${projected ? 'text-xl' : ''}`}>
            «{a}»
          </li>
        ))}
        {distribution.answers.length === 0 && <li className="text-muted">Nadie respondió en esta ronda.</li>}
      </ul>
    );
  }
  return (
    <ul className="mt-5 flex flex-col gap-4">
      {distribution.groups.map((g, i) => {
        const share = Math.round((100 * g.count) / Math.max(1, distribution.total));
        return (
          <li key={i}>
            <div className={`flex items-baseline justify-between gap-4 ${projected ? 'text-2xl' : 'text-base'}`}>
              <span className="font-medium">{g.label}</span>
              <span className="shrink-0 font-display font-semibold tabular-nums">
                {g.count} <span className="text-muted">· {share} %</span>
              </span>
            </div>
            <div className={`mt-1.5 overflow-hidden rounded-full bg-line ${projected ? 'h-5' : 'h-3'}`}>
              <motion.div
                className="h-full rounded-full"
                style={{ background: GROUP_COLORS[i % GROUP_COLORS.length] }}
                initial={{ width: 0 }}
                animate={{ width: `${share}%` }}
                transition={{ duration: 0.7, delay: 0.1 * i }}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function Standings({ standings, title }: { standings: NonNullable<PublicRoom['standings']>; title: string }) {
  return (
    <div>
      <h2 className="font-display text-2xl font-semibold">{title}</h2>
      <ol className="mt-3 flex flex-col gap-1.5">
        {standings.map((s, i) => (
          <li key={s.nickname} className={`flex items-center gap-3 rounded-xl px-3 py-2 ${s.me ? 'bg-highlight/40' : 'bg-surface-soft'} ${s.eliminated ? 'opacity-50' : ''}`}>
            <span className="w-6 font-display font-semibold tabular-nums text-muted">{i + 1}</span>
            <AvatarBadge kind={s.avatar} className="h-8 w-8" />
            <span className="min-w-0 flex-1 truncate font-medium">{s.nickname}</span>
            {s.eliminated && <span className="text-xs text-muted">espectador</span>}
            <span className="font-display font-semibold tabular-nums">{s.points}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** Report for the teacher when the room ends (HU-13). */
function HostReport({ room }: { room: PublicRoom }) {
  const report = room.report;
  return (
    <div className="flex flex-col gap-6">
      <Panel>
        <h1 className="font-display text-3xl font-semibold">Informe del grupo</h1>
        {!report || !report.available ? (
          <p className="mt-3 text-lg text-muted">{report && !report.available ? report.reason : 'Cargando el informe…'}</p>
        ) : (
          <>
            <div className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-3">
              <Stat label="Participaron" value={report.participants} />
              <Stat label="Rondas" value={report.rounds.length} />
              <Stat label="Mejora media en la 2.ª vuelta" value={report.averageImprovement} highlight={report.averageImprovement > 0} />
            </div>
            <p className="mt-6 rounded-2xl bg-highlight/30 px-4 py-3 text-lg">
              <span className="font-display font-semibold">Recomendación: </span>
              {report.recommendation}
            </p>
            <ol className="mt-6 flex flex-col gap-4">
              {report.rounds.map((r) => (
                <li key={r.number} className="rounded-2xl border-2 border-line p-4">
                  <p className="font-display text-lg font-semibold">
                    Ronda {r.number} · {r.title} <span className="text-muted">({WORLD_NAME[r.world]})</span>
                  </p>
                  <p className="text-muted">Promedio final: {r.finalAverage}</p>
                  {r.confusions.length > 0 && (
                    <div className="mt-2">
                      <p className="font-medium">Confusiones que predominaron:</p>
                      <ul className="mt-1 list-disc pl-5">
                        {r.confusions.map((c, i) => (
                          <li key={i}>
                            {c.label} — {c.count} ({c.share} %)
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {r.review.length > 0 && (
                    <div className="mt-2">
                      <p className="font-medium">Ideas que más faltaron:</p>
                      <ul className="mt-1 list-disc pl-5">
                        {r.review.map((idea, i) => (
                          <li key={i}>{idea}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {r.confusions.length === 0 && r.review.length === 0 && <p className="mt-2 text-teal-deep">Sin confusiones predominantes.</p>}
                </li>
              ))}
            </ol>
          </>
        )}
      </Panel>
      {room.standings && (
        <Panel>
          <Standings standings={room.standings} title="Clasificación final" />
        </Panel>
      )}
      <div className="flex flex-wrap justify-center gap-3">
        <Button variant="teal" onClick={() => navigate(paths.newRoom)}>
          Nueva sala
        </Button>
        <Button variant="secondary" onClick={() => navigate(paths.worlds)}>
          Volver a los mundos
        </Button>
      </div>
    </div>
  );
}

/** QR code drawn as SVG, so it stays sharp on a projector. */
function QrCode({ value, className = '' }: { value: string; className?: string }) {
  const { data, size } = useMemo(() => encode(value, { ecc: 'M', border: 2 }), [value]);
  const path = useMemo(() => {
    let d = '';
    data.forEach((row, y) => row.forEach((on, x) => on && (d += `M${x} ${y}h1v1h-1z`)));
    return d;
  }, [data]);
  return (
    <svg viewBox={`0 0 ${size} ${size}`} className={`rounded-2xl bg-white ${className}`} role="img" aria-label={`Código QR para entrar: ${value}`} shapeRendering="crispEdges">
      <path d={path} fill="#1e2a3b" />
    </svg>
  );
}

// ------------------------------------------------------------------ participant (phone)

function PlayerView({ room, apply }: { room: PublicRoom; apply: (r: PublicRoom) => void }) {
  const me = room.me!;
  const r = room.round;
  const my = me.round;

  return (
    <div className="min-h-dvh">
      <TopBar
        back={{ path: paths.worlds, label: 'Salir' }}
        center={
          <p className="truncate text-center font-display font-semibold text-ink">
            Sala {room.code}
            {room.roundNumber > 0 && room.phase !== 'finished' && <span className="text-muted"> · {room.roundNumber}/{room.roundCount}</span>}
          </p>
        }
      />
      <main className="mx-auto max-w-2xl px-4 pt-2 pb-10">
        {room.phase === 'lobby' && (
          <Panel className="text-center">
            <p className="font-display text-lg text-muted">¡Estás dentro!</p>
            <h1 className="font-display text-3xl font-semibold">{me.nickname}</h1>
            <p className="mt-3 text-muted">
              {room.participants.length} en la sala. Espera a que {room.hostNickname} empiece.
            </p>
            <p className="mt-1 text-sm text-muted">
              {room.worlds.map((w) => WORLD_NAME[w]).join(' · ')} · Nivel {room.level} · {ROOM_MODE_NAME[room.mode]}
            </p>
          </Panel>
        )}

        {me.eliminated && room.phase !== 'finished' && room.phase !== 'lobby' && (
          <div className="mb-4">
            <Notice>Quedaste como espectador en este torneo: sigue la partida en la pantalla.</Notice>
          </div>
        )}

        {r && room.phase === 'answering' && !me.eliminated && (
          my?.first ? (
            <Waiting title="Respuesta enviada" text="Mira la pantalla: cuando todos respondan, verán cómo pensó el grupo." answer={my.first.answer} />
          ) : (
            <AnswerForm key={`${room.roundNumber}.1`} room={room} apply={apply} turn={1} />
          )
        )}

        {r && room.phase === 'revealed' && r.distribution && (
          <Panel>
            <RoundTag room={room} />
            <h1 className="mt-3 font-display text-2xl font-semibold">Así respondió el grupo</h1>
            <Distribution distribution={r.distribution} />
            <p className="mt-5 text-muted">{r.secondTurnSkipped ? 'En esta ronda no hay segunda vuelta.' : 'Piensa: ¿qué idea te convence más? En un momento podrás volver a responder.'}</p>
          </Panel>
        )}

        {r && room.phase === 'second' && !me.eliminated && (
          my?.second ? (
            <Waiting title={my.second.confirmed ? 'Mantuviste tu respuesta' : 'Nueva respuesta enviada'} text="Espera los resultados en la pantalla." answer={my.second.answer} />
          ) : (
            <AnswerForm key={`${room.roundNumber}.2`} room={room} apply={apply} turn={2} first={my?.first?.answer ?? null} />
          )
        )}

        {r && room.phase === 'results' && <MyResults room={room} />}

        {room.phase === 'finished' && (
          <Panel className="text-center">
            <h1 className="font-display text-3xl font-semibold">¡Terminó la sala!</h1>
            <p className="mt-2 text-muted">Gracias por jugar. Puedes seguir entrenando por tu cuenta en los mundos.</p>
            {room.standings && (
              <div className="mt-5 text-left">
                <Standings standings={room.standings} title="Clasificación final" />
              </div>
            )}
            <Button onClick={() => navigate(paths.worlds)} className="mt-6 w-full">
              Ir a los mundos
            </Button>
          </Panel>
        )}
      </main>
    </div>
  );
}

function Waiting({ title, text, answer }: { title: string; text: string; answer: string }) {
  return (
    <Panel className="text-center">
      <p className="font-display text-2xl font-semibold text-teal-deep">{title}</p>
      <p className="mt-2 text-muted">{text}</p>
      <p className="mt-4 rounded-2xl bg-surface-soft px-4 py-3 text-left">«{answer}»</p>
    </Panel>
  );
}

/** First or second turn answer. The second turn starts from the first answer and can keep it (HU-14). */
function AnswerForm({ room, apply, turn, first = null }: { room: PublicRoom; apply: (r: PublicRoom) => void; turn: 1 | 2; first?: string | null }) {
  const draftKey = `room.${room.code}.${room.roundNumber}.${turn}`;
  const [answer, setAnswer] = useState(() => drafts.read(draftKey) || first || '');
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState<'answer' | 'keep' | null>(null);
  const startedAt = useRef(Date.now());
  const length = answer.trim().length;

  async function send(keep: boolean) {
    if (sending) return;
    if (!keep && length < MIN_ANSWER_LENGTH) {
      setError(length === 0 ? 'Escribe tu respuesta antes de enviar.' : 'Agrega el porqué: te faltan unas palabras.');
      return;
    }
    setSending(keep ? 'keep' : 'answer');
    setError(null);
    try {
      const next = await api.rooms.answer(room.code, keep ? { keep: true } : { answer: answer.trim(), writingTimeMs: Date.now() - startedAt.current });
      drafts.remove(draftKey);
      sound.correct();
      apply(next);
    } catch (e) {
      setError(e instanceof ApiRequestError ? e.message : 'No se pudo enviar. Tu respuesta sigue aquí: vuelve a intentarlo.');
      setSending(null);
    }
  }

  return (
    <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
      <Panel>
        <RoundTag room={room} />
        {turn === 2 && <p className="mt-3 rounded-2xl bg-highlight/40 px-4 py-2 font-display font-semibold">Segunda vuelta: puedes mejorar tu respuesta o mantenerla.</p>}
        <div className="mt-4">
          <ExerciseStatement exercise={room.round!.exercise} />
        </div>
        <label htmlFor="room-answer" className="sr-only">
          Tu respuesta
        </label>
        <textarea
          id="room-answer"
          value={answer}
          maxLength={MAX_ANSWER_LENGTH}
          rows={3}
          readOnly={sending !== null}
          onChange={(e) => {
            setAnswer(e.target.value);
            drafts.save(draftKey, e.target.value);
            setError(null);
          }}
          placeholder="Tu respuesta y el porqué, en una línea"
          className="mt-3 w-full resize-none rounded-2xl border-2 border-line bg-surface-soft px-4 py-3 text-[1.05rem] leading-relaxed text-ink outline-none focus:border-blue"
        />
        <p className="mt-1 min-h-5 text-sm text-coral" aria-live="polite">
          {error}
        </p>
        <div className="mt-1 flex flex-col gap-3">
          <Button onClick={() => send(false)} disabled={sending !== null}>
            {sending === 'answer' ? <GradingLabel /> : turn === 2 && first ? 'Enviar nueva respuesta' : 'Enviar'}
          </Button>
          {turn === 2 && first && (
            <Button variant="secondary" onClick={() => send(true)} disabled={sending !== null}>
              Mantener mi respuesta
            </Button>
          )}
        </div>
      </Panel>
    </motion.div>
  );
}

/** The participant's own grades for the round, with the improvement between turns (HU-14, scenario 1). */
function MyResults({ room }: { room: PublicRoom }) {
  const my = room.me?.round;
  const delta = my?.first?.score != null && my.second?.score != null ? my.second.score - my.first.score : 0;
  useEffect(() => {
    if (my?.improved) sound.levelUp();
  }, [my?.improved]);

  return (
    <div className="flex flex-col gap-4">
      {my?.improved && <Confetti />}
      {my?.improved && (
        <Panel className="text-center">
          <p className="font-display text-2xl font-semibold text-teal-deep">¡Mejoraste {delta} puntos después de ver al grupo!</p>
        </Panel>
      )}
      {!my?.first && !my?.second && (
        <Panel className="text-center">
          <p className="text-muted">No enviaste respuesta en esta ronda. Espera la siguiente.</p>
        </Panel>
      )}
      {my?.first && <GradingCard title="Primera vuelta" grading={my.first} />}
      {my?.second && <GradingCard title={my.second.confirmed ? 'Segunda vuelta · mantuviste tu respuesta' : 'Segunda vuelta'} grading={my.second} />}
      {room.standings && (
        <Panel>
          <Standings standings={room.standings} title="Torneo" />
        </Panel>
      )}
      <p className="text-center text-muted">{room.roundNumber >= room.roundCount ? 'Esta fue la última ronda.' : 'Espera la siguiente ronda.'}</p>
    </div>
  );
}

function GradingCard({ title, grading }: { title: string; grading: RoomGrading }) {
  if (grading.band === null || grading.score === null) return null;
  const style = BAND_STYLE[grading.band];
  return (
    <Panel>
      <p className="text-sm font-medium text-muted">{title}</p>
      <div className="mt-1 flex items-center gap-3">
        <p className={`font-display text-2xl font-semibold ${style.text}`}>{BAND_LABEL[grading.band]}</p>
        <span className="font-display text-xl font-semibold tabular-nums">{grading.score}</span>
      </div>
      <p className="mt-2 rounded-xl bg-surface-soft px-3 py-2 text-muted">«{grading.answer}»</p>
      <p className="mt-3 text-[1.05rem] leading-relaxed">{grading.feedback}</p>
    </Panel>
  );
}
