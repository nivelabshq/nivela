import { AVATAR_NAME, MAX_NICKNAME_LENGTH, MIN_NICKNAME_LENGTH, type Avatar } from '@nivela/shared';
import { AnimatePresence, motion } from 'motion/react';
import { lazy, Suspense, useEffect, useState, type FormEvent } from 'react';
import { api, ApiRequestError } from '../api';
import { Button, Logo, Panel } from '../components/ui';
import { getToken, returnPath, saveToken } from '../identity';
import { navigate, paths, useTitle } from '../router';
import { sound, useMusicScene } from '../sound';
import { hasWebGL } from '../three/webgl';

const AvatarPickerScene = lazy(() => import('../three/scenes').then((m) => ({ default: m.AvatarPickerScene })));

/** Entry point: without identity, the welcome flow; with identity, straight to the world selector. */
export function Home() {
  const token = getToken();
  useEffect(() => {
    if (token) navigate(returnPath.take() ?? paths.worlds, { replace: true });
  }, [token]);
  return token ? null : <Welcome />;
}

/** Login-free sign-up (HU-10): pick a character, then a nickname. */
function Welcome() {
  useTitle('');
  useMusicScene('play');
  const [step, setStep] = useState<'avatar' | 'nickname'>('avatar');
  const [avatar, setAvatar] = useState<Avatar | null>(null);
  const [nickname, setNickname] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function enter(e: FormEvent) {
    e.preventDefault();
    if (!avatar) return;
    const trimmed = nickname.trim();
    if (trimmed.length < MIN_NICKNAME_LENGTH) {
      setError('Escribe un apodo para empezar.');
      return;
    }
    setSubmitting(true);
    try {
      const created = await api.createStudent(trimmed, avatar);
      saveToken(created.token);
      sound.levelUp();
      navigate(returnPath.take() ?? paths.worlds, { replace: true });
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'No pudimos crear tu ingreso. Vuelve a intentarlo.');
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col px-4 pt-6 pb-8 sm:px-6">
      <Logo />
      <AnimatePresence mode="wait">
        {step === 'avatar' ? (
          <motion.section key="avatar" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -16 }} className="flex flex-1 flex-col">
            <h1 className="mt-8 text-center font-display text-3xl font-semibold leading-tight sm:text-4xl">Elige a tu compañero de viaje</h1>
            <p className="mt-2 text-center text-muted">Te acompañará por los mundos y celebrará contigo cada avance.</p>

            <div className="relative mt-4 h-[42dvh] min-h-64">
              {hasWebGL() ? (
                <Suspense fallback={null}>
                  <AvatarPickerScene selected={avatar} onSelect={setAvatar} />
                </Suspense>
              ) : null}
            </div>

            <div role="radiogroup" aria-label="Personaje" className="mt-2 grid grid-cols-3 gap-3">
              {(['cat', 'dog', 'rabbit'] as const).map((kind) => (
                <button
                  key={kind}
                  type="button"
                  role="radio"
                  aria-checked={avatar === kind}
                  onClick={() => {
                    sound.tap();
                    setAvatar(kind);
                  }}
                  className={`rounded-2xl px-3 py-3 font-display text-lg font-semibold transition-colors ${
                    avatar === kind ? 'bg-orange text-white shadow-[0_4px_0_var(--orange-deep)]' : 'bg-white/90 text-ink shadow-[0_4px_0_var(--line)]'
                  }`}
                >
                  {AVATAR_NAME[kind]}
                </button>
              ))}
            </div>

            <Button onClick={() => setStep('nickname')} disabled={!avatar} className="mt-6 w-full sm:mx-auto sm:w-80">
              Continuar
            </Button>
          </motion.section>
        ) : (
          <motion.section key="nickname" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -16 }} className="mt-10 flex flex-1 flex-col">
            <Panel className="mx-auto w-full max-w-md">
              <h1 className="font-display text-3xl font-semibold leading-tight">¿Cómo te llamamos?</h1>
              <p className="mt-2 text-muted">
                Tu {AVATAR_NAME[avatar!].toLowerCase()} necesita saber tu nombre de aventura. Sin correo ni contraseña: tu avance se guarda en este dispositivo.
              </p>
              <form onSubmit={enter} className="mt-6 flex flex-col gap-3" noValidate>
                <label htmlFor="nickname" className="sr-only">
                  Apodo
                </label>
                <input
                  id="nickname"
                  value={nickname}
                  onChange={(e) => {
                    setNickname(e.target.value);
                    setError(null);
                  }}
                  maxLength={MAX_NICKNAME_LENGTH}
                  autoComplete="nickname"
                  autoFocus
                  placeholder="Tu apodo"
                  aria-invalid={error !== null}
                  aria-describedby="nickname-error"
                  className="min-h-14 rounded-2xl border-2 border-line bg-surface-soft px-4 font-display text-xl text-ink outline-none focus:border-blue"
                />
                <p id="nickname-error" className="min-h-5 text-sm text-coral" aria-live="polite">
                  {error}
                </p>
                <Button type="submit" disabled={submitting} className="w-full">
                  {submitting ? 'Entrando…' : '¡Empezar!'}
                </Button>
                <Button variant="ghost" onClick={() => setStep('avatar')} className="w-full">
                  Cambiar de personaje
                </Button>
              </form>
            </Panel>
          </motion.section>
        )}
      </AnimatePresence>
    </div>
  );
}
