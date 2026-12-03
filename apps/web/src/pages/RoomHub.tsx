import {
  DEFAULT_ROOM_ROUNDS,
  LEVEL_STAGE,
  LEVELS,
  MAX_ROOM_ROUNDS,
  MIN_ROOM_ROUNDS,
  normalizeRoomCode,
  ROOM_CODE_LENGTH,
  ROOM_MODE_NAME,
  ROOM_MODES,
  WORLD_NAME,
  WORLDS,
  type Level,
  type RoomMode,
  type World,
} from '@nivela/shared';
import { motion } from 'motion/react';
import { useEffect, useState, type FormEvent } from 'react';
import { api, ApiRequestError } from '../api';
import { Button, Notice, Panel, TopBar } from '../components/ui';
import { getToken, returnPath } from '../identity';
import { navigate, paths, useTitle } from '../router';
import { sound, useMusicScene } from '../sound';
import { WORLD_PALETTE } from '../theme';

/** Without identity, rooms send the visitor through the welcome flow and bring them back. */
function useRequireIdentity(path: string) {
  const token = getToken();
  useEffect(() => {
    if (!token) {
      returnPath.save(path);
      navigate(paths.home, { replace: true });
    }
  }, [token, path]);
  return token !== null;
}

/** Entry to group play: join with a code (HU-11) or create a room. */
export function RoomHub() {
  useTitle('Jugar en grupo');
  useMusicScene('play');
  const ready = useRequireIdentity(paths.rooms);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);

  async function join(e: FormEvent) {
    e.preventDefault();
    const normalized = normalizeRoomCode(code);
    if (normalized.length !== ROOM_CODE_LENGTH) {
      setError(`El código tiene ${ROOM_CODE_LENGTH} letras o números.`);
      return;
    }
    setJoining(true);
    setError(null);
    try {
      await api.rooms.join(normalized);
      navigate(paths.room(normalized));
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'No pudimos entrar a la sala.');
      setJoining(false);
    }
  }

  if (!ready) return null;
  return (
    <div className="min-h-dvh">
      <TopBar back={{ path: paths.worlds, label: 'Mundos' }} />
      <main className="mx-auto flex max-w-lg flex-col gap-5 px-4 pt-4 pb-10">
        <div className="text-center">
          <h1 className="font-display text-3xl font-semibold leading-tight sm:text-4xl">Jugar en grupo</h1>
          <p className="mt-2 text-muted">Todos responden la misma pregunta desde su celular, ven cómo pensó el grupo y vuelven a responder.</p>
        </div>

        <Panel>
          <h2 className="font-display text-2xl font-semibold">Unirme a una sala</h2>
          <form onSubmit={join} className="mt-4 flex flex-col gap-3" noValidate>
            <label htmlFor="room-code" className="text-sm text-muted">
              Escribe el código que ves en la pantalla
            </label>
            <input
              id="room-code"
              value={code}
              onChange={(e) => {
                setCode(normalizeRoomCode(e.target.value).slice(0, ROOM_CODE_LENGTH));
                setError(null);
              }}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              inputMode="text"
              placeholder="ABCDE"
              aria-invalid={error !== null}
              aria-describedby="room-code-error"
              className="min-h-16 rounded-2xl border-2 border-line bg-surface-soft px-4 text-center font-display text-4xl font-semibold tracking-[0.3em] text-ink uppercase outline-none focus:border-blue"
            />
            <p id="room-code-error" className="min-h-5 text-sm text-coral" aria-live="polite">
              {error}
            </p>
            <Button type="submit" disabled={joining}>
              {joining ? 'Entrando…' : 'Entrar a la sala'}
            </Button>
          </form>
          <p className="mt-3 text-sm text-muted">También puedes escanear el código QR o abrir el enlace que comparte el anfitrión.</p>
        </Panel>

        <Panel>
          <h2 className="font-display text-2xl font-semibold">Crear una sala</h2>
          <p className="mt-2 text-muted">Para profesores o para jugar con tus amigos. Proyecta la sala y comparte el código o el QR.</p>
          <Button variant="teal" onClick={() => navigate(paths.newRoom)} className="mt-4 w-full">
            Crear sala
          </Button>
        </Panel>
      </main>
    </div>
  );
}

/** Room setup: worlds (one or several, HU-15), level, rounds and mode (HU-16). */
export function NewRoom() {
  useTitle('Nueva sala');
  useMusicScene('play');
  const ready = useRequireIdentity(paths.newRoom);
  const [worlds, setWorlds] = useState<World[]>(['verbal_reasoning']);
  const [level, setLevel] = useState<Level>(2);
  const [rounds, setRounds] = useState(DEFAULT_ROOM_ROUNDS);
  const [mode, setMode] = useState<RoomMode>('classic');
  const [hostPlays, setHostPlays] = useState(false);
  const [showNames, setShowNames] = useState(false);
  const [timed, setTimed] = useState(false);
  // The second turn suits classic rooms; tournaments and timed rooms flow better without it,
  // unless the host chose it explicitly.
  const [secondTurnChoice, setSecondTurnChoice] = useState<boolean | null>(null);
  const secondTurn = secondTurnChoice ?? (mode === 'classic' && !timed);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  function toggle(world: World) {
    sound.tap();
    setError(null);
    setWorlds((current) => (current.includes(world) ? current.filter((w) => w !== world) : WORLDS.filter((w) => w === world || current.includes(w))));
  }

  async function create() {
    if (worlds.length === 0) {
      setError('Elige al menos un mundo.');
      return;
    }
    setCreating(true);
    setError(null);
    try {
      const room = await api.rooms.create({ worlds, level, rounds, mode, hostPlays, showNames, secondTurn, timed });
      navigate(paths.room(room.code), { replace: true });
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'No pudimos crear la sala.');
      setCreating(false);
    }
  }

  if (!ready) return null;
  return (
    <div className="min-h-dvh">
      <TopBar back={{ path: paths.rooms, label: 'Volver' }} />
      <motion.main initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="mx-auto max-w-lg px-4 pt-4 pb-10">
        <Panel>
          <h1 className="font-display text-3xl font-semibold">Nueva sala</h1>

          <fieldset className="mt-6">
            <legend className="font-display text-lg font-semibold">Mundos</legend>
            <p className="text-sm text-muted">Con más de uno, las rondas se alternan entre ellos (tema surtido).</p>
            <div className="mt-3 flex flex-col gap-2">
              {WORLDS.map((w) => {
                const on = worlds.includes(w);
                return (
                  <button
                    key={w}
                    type="button"
                    role="checkbox"
                    aria-checked={on}
                    onClick={() => toggle(w)}
                    className={`flex min-h-13 items-center justify-between rounded-2xl px-4 font-display text-lg font-semibold transition-colors ${
                      on ? `${WORLD_PALETTE[w].bgSoft} ${WORLD_PALETTE[w].text}` : 'bg-surface-soft text-muted'
                    }`}
                  >
                    {WORLD_NAME[w]}
                    <span aria-hidden="true" className={`flex h-6 w-6 items-center justify-center rounded-full ${on ? 'bg-white' : 'border-2 border-line'}`}>
                      {on ? '✓' : ''}
                    </span>
                  </button>
                );
              })}
            </div>
          </fieldset>

          <fieldset className="mt-6">
            <legend className="font-display text-lg font-semibold">Nivel de las preguntas</legend>
            <div role="radiogroup" aria-label="Nivel" className="mt-3 grid grid-cols-2 gap-2">
              {LEVELS.map((l) => (
                <button
                  key={l}
                  type="button"
                  role="radio"
                  aria-checked={level === l}
                  onClick={() => setLevel(l)}
                  className={`rounded-2xl px-3 py-2 text-left ${level === l ? 'bg-orange text-white' : 'bg-surface-soft text-ink'}`}
                >
                  <span className="block font-display text-lg font-semibold">Nivel {l}</span>
                  <span className={`block text-sm ${level === l ? 'text-white/90' : 'text-muted'}`}>{LEVEL_STAGE[l]}</span>
                </button>
              ))}
            </div>
          </fieldset>

          <fieldset className="mt-6">
            <legend className="font-display text-lg font-semibold">Rondas</legend>
            <div className="mt-3 flex items-center gap-4">
              <Button variant="secondary" aria-label="Menos rondas" onClick={() => setRounds((r) => Math.max(MIN_ROOM_ROUNDS, r - 1))} className="w-14 px-0">
                −
              </Button>
              <span className="w-12 text-center font-display text-4xl font-semibold tabular-nums" aria-live="polite">
                {rounds}
              </span>
              <Button variant="secondary" aria-label="Más rondas" onClick={() => setRounds((r) => Math.min(MAX_ROOM_ROUNDS, r + 1))} className="w-14 px-0">
                +
              </Button>
            </div>
          </fieldset>

          <fieldset className="mt-6">
            <legend className="font-display text-lg font-semibold">Modo</legend>
            <div role="radiogroup" aria-label="Modo" className="mt-3 grid grid-cols-2 gap-2">
              {ROOM_MODES.map((m) => (
                <button
                  key={m}
                  type="button"
                  role="radio"
                  aria-checked={mode === m}
                  onClick={() => setMode(m)}
                  className={`rounded-2xl px-3 py-2 text-left ${mode === m ? 'bg-blue text-white' : 'bg-surface-soft text-ink'}`}
                >
                  <span className="block font-display text-lg font-semibold">{ROOM_MODE_NAME[m]}</span>
                  <span className={`block text-sm ${mode === m ? 'text-white/90' : 'text-muted'}`}>
                    {m === 'classic' ? 'Todos juegan todas las rondas' : 'Tras cada ronda sigue la mitad con más puntos'}
                  </span>
                </button>
              ))}
            </div>
          </fieldset>

          <fieldset className="mt-6">
            <legend className="font-display text-lg font-semibold">Opciones</legend>
            <div className="mt-3 flex flex-col gap-2">
              <Toggle
                label="Contrarreloj"
                hint="Cada pregunta tiene un tiempo según su nivel y su largo. Al acabarse, se envía lo escrito."
                checked={timed}
                onChange={setTimed}
              />
              <Toggle
                label="Segunda vuelta"
                hint="Tras ver cómo respondió el grupo, cada uno puede mejorar su respuesta o mantenerla."
                checked={secondTurn}
                onChange={setSecondTurnChoice}
              />
              <Toggle
                label="Mostrar nombres"
                hint="Al final de cada ronda se ve quién escribió cada respuesta. Si está apagado, se muestran sin nombre."
                checked={showNames}
                onChange={setShowNames}
              />
              <Toggle
                label="También juego"
                hint="Respondes desde esta pantalla. Úsalo si no la proyectas: los demás verían lo que escribes."
                checked={hostPlays}
                onChange={setHostPlays}
              />
            </div>
          </fieldset>

          {error && (
            <div className="mt-5">
              <Notice tone="error">{error}</Notice>
            </div>
          )}

          <Button onClick={create} disabled={creating} className="mt-6 w-full">
            {creating ? 'Creando…' : 'Crear sala'}
          </Button>
        </Panel>
      </motion.main>
    </div>
  );
}

/** An on/off option with a short explanation. */
function Toggle({ label, hint, checked, onChange }: { label: string; hint: string; checked: boolean; onChange: (value: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => {
        sound.tap();
        onChange(!checked);
      }}
      className={`flex items-center gap-3 rounded-2xl px-4 py-3 text-left transition-colors ${checked ? 'bg-teal/10' : 'bg-surface-soft'}`}
    >
      <span className="min-w-0 flex-1">
        <span className="block font-display text-lg font-semibold">{label}</span>
        <span className="block text-sm text-muted">{hint}</span>
      </span>
      <span aria-hidden="true" className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${checked ? 'bg-teal' : 'bg-line'}`}>
        <motion.span
          className="absolute top-1 left-1 h-5 w-5 rounded-full bg-white shadow"
          animate={{ x: checked ? 20 : 0 }}
          transition={{ type: 'spring', stiffness: 500, damping: 32 }}
        />
      </span>
    </button>
  );
}
