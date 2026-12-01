import { MotionConfig } from 'motion/react';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Button, Panel, Sky } from './components/ui';
import { Home } from './pages/Home';
import { Lab } from './pages/Lab';
import { LevelMap } from './pages/LevelMap';
import { Placement } from './pages/Placement';
import { Room } from './pages/Room';
import { NewRoom, RoomHub } from './pages/RoomHub';
import { Session } from './pages/Session';
import { Worlds } from './pages/Worlds';
import { navigate, paths, usePath, worldFromSlug } from './router';
import './styles.css';

/**
 * Maps the current URL to a page. URLs are in Spanish:
 * `/mundos`, `/<mundo>`, `/<mundo>/ubicacion`, `/<mundo>/pasada/<id>`, `/sala`, `/sala/nueva`, `/sala/<código>`.
 */
function Page() {
  const path = usePath();
  if (path === paths.home) return <Home />;
  if (path === paths.worlds) return <Worlds />;
  if (path === paths.lab) return <Lab />;
  if (path === paths.rooms) return <RoomHub />;
  if (path === paths.newRoom) return <NewRoom />;

  const [, slug, section, id] = path.split('/');
  if (slug === 'sala' && section) return <Room code={section} />;
  const world = worldFromSlug(slug);
  if (world) {
    if (!section) return <LevelMap world={world} />;
    if (section === 'ubicacion') return <Placement world={world} />;
    if (section === 'pasada' && id) return <Session world={world} id={id} />;
  }
  return <NotFound />;
}

function NotFound() {
  return (
    <div className="mx-auto max-w-md px-4 pt-20">
      <Panel className="text-center">
        <h1 className="font-display text-3xl font-semibold">Este camino no existe</h1>
        <p className="mt-2 text-muted">Puede que el enlace esté incompleto.</p>
        <Button onClick={() => navigate(paths.home)} className="mt-6 w-full">
          Volver al inicio
        </Button>
      </Panel>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* Respects the system "reduce motion" setting for every animation. */}
    <MotionConfig reducedMotion="user">
      <Sky />
      <Page />
    </MotionConfig>
  </StrictMode>,
);
