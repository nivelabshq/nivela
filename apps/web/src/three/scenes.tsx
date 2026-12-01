import { AVATARS, LEVEL_STAGE, type Avatar, type Level, type LevelOnMap, type World, type WorldInProfile } from '@nivela/shared';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useRef, useState } from 'react';
import { Group, Mesh } from 'three';
import { WORLD_PALETTE } from '../theme';
import { Avatar3D, type Mood } from './Avatar3D';
import { Island, type IslandKind } from './Island';
import { Cloud, DistantIslands, Stage } from './Scenery';
import { LabelAnchor, LabelLayer, labelProps, useLabelRefs, type LabelRefs } from './labels';

/** Whether the canvas is taller than wide: scenes rearrange their objects vertically on phones. */
function usePortrait() {
  return useThree((s) => s.size.width < s.size.height);
}

function pointer(active: boolean) {
  document.body.style.cursor = active ? 'pointer' : '';
}

// ---------------------------------------------------------------------------------------------
// World selector
// ---------------------------------------------------------------------------------------------

type WorldsSceneProps = {
  worlds: WorldInProfile[];
  avatar: Avatar;
  onSelect: (world: World) => void;
  onLocked: () => void;
};

/** Floating islands, one per world, plus a grey locked island "coming soon". */
export function WorldsScene(props: WorldsSceneProps) {
  const labels = useLabelRefs();
  return (
    <>
      <Stage className="!fixed inset-0" camera={{ position: [0, 1, 12], fov: 48 }} lookAt={[0, 0, 0]} loadingLabel="Preparando los mundos">
        <WorldsLayout {...props} labels={labels} />
        <DistantIslands />
        <Cloud position={[-7, 4.5, -6]} scale={1.2} />
        <Cloud position={[4, -3.5, -5]} scale={0.9} speed={0.1} />
        <Cloud position={[9, 3, -9]} scale={1.4} speed={0.08} />
      </Stage>
      <LabelLayer>
        {props.worlds.map((w) => (
          <button
            key={w.world}
            type="button"
            {...labelProps(labels, w.world)}
            onClick={() => props.onSelect(w.world)}
            className="pointer-events-auto whitespace-nowrap rounded-full bg-white/95 px-4 py-2 text-center shadow-[0_4px_0_rgb(30_42_59/0.12)]"
          >
            <span className="block font-display text-base font-semibold leading-tight text-ink sm:text-[1.05rem]">{w.name}</span>
            <span className={`block text-xs font-medium ${WORLD_PALETTE[w.world].text}`}>{worldStatus(w)}</span>
          </button>
        ))}
        <button
          type="button"
          {...labelProps(labels, 'locked')}
          onClick={props.onLocked}
          className="pointer-events-auto whitespace-nowrap rounded-full bg-white/80 px-4 py-2 font-display font-semibold text-muted"
        >
          Próximamente
        </button>
      </LabelLayer>
    </>
  );
}

const WORLD_POSITIONS: Record<'portrait' | 'landscape', Record<IslandKind, [number, number, number]>> = {
  portrait: {
    verbal_reasoning: [-0.85, 1.5, 0],
    science: [0.9, -0.75, -0.4],
    math: [-0.85, -3.0, 0],
    locked: [1.0, -5.0, -1.5],
  },
  // Kept low enough that the labels clear the title on short landscape windows.
  landscape: {
    verbal_reasoning: [-4.4, 0.2, 0],
    science: [0, 0.95, -1.5],
    math: [4.4, 0.2, 0],
    locked: [2.4, -3.2, -4],
  },
};

function WorldsLayout({ worlds, avatar, onSelect, onLocked, labels }: WorldsSceneProps & { labels: LabelRefs }) {
  const portrait = usePortrait();
  const positions = WORLD_POSITIONS[portrait ? 'portrait' : 'landscape'];
  const scale = portrait ? 0.62 : 1;

  return (
    <>
      {worlds.map((w, i) => (
        <group
          key={w.world}
          onClick={(e) => {
            e.stopPropagation();
            onSelect(w.world);
          }}
          onPointerOver={() => pointer(true)}
          onPointerOut={() => pointer(false)}
        >
          <Island kind={w.world} position={positions[w.world]} scale={scale} phase={i * 1.3}>
            <LabelAnchor id={w.world} labels={labels} position={[0, 1.55, 0]} />
          </Island>
        </group>
      ))}

      <group onClick={onLocked} onPointerOver={() => pointer(true)} onPointerOut={() => pointer(false)}>
        <Island kind="locked" position={positions.locked} scale={scale * 0.82} phase={4}>
          <LabelAnchor id="locked" labels={labels} position={[0, 1.6, 0]} />
          <Cloud position={[-1.2, -0.6, 0.8]} scale={0.7} speed={0} />
          <Cloud position={[1.1, -0.9, 0.5]} scale={0.6} speed={0} />
        </Island>
      </group>

      {!portrait && (
        <group position={[-2.4, -3.1, 2.4]}>
          <mesh receiveShadow castShadow position={[0, -0.12, 0]}>
            <cylinderGeometry args={[0.7, 0.55, 0.24, 9]} />
            <meshStandardMaterial color="#cfe3c4" flatShading />
          </mesh>
          <mesh castShadow position={[0, -0.65, 0]} rotation={[Math.PI, 0, 0]}>
            <coneGeometry args={[0.55, 0.8, 7]} />
            <meshStandardMaterial color="#c9b49c" flatShading />
          </mesh>
          <Avatar3D kind={avatar} scale={0.62} rotation={[0, 0.5, 0]} />
        </group>
      )}
    </>
  );
}

function worldStatus(w: WorldInProfile): string {
  if (w.placementInProgress) return 'Test en curso';
  if (w.placementLevel === null) return 'Empieza aquí';
  const completed = w.levels.filter((l) => l.status === 'completed').length;
  return completed === w.levels.length ? 'Completado' : `${completed} de ${w.levels.length} niveles`;
}

// ---------------------------------------------------------------------------------------------
// Level map of one world
// ---------------------------------------------------------------------------------------------

type LevelMapSceneProps = {
  world: World;
  levels: LevelOnMap[];
  suggested: Level | null;
  avatar: Avatar;
  onOpen: (level: Level) => void;
};

/** The world's island with four floating platforms climbing above it, one per level. */
export function LevelMapScene(props: LevelMapSceneProps) {
  const labels = useLabelRefs();
  return (
    <>
      <Stage className="!fixed inset-0" camera={{ position: [0, 6.5, 12.5], fov: 50 }} lookAt={[0, 1.1, 0]} loadingLabel="Subiendo a la isla">
        <LevelMapLayout {...props} labels={labels} />
        <DistantIslands />
        <Cloud position={[-6, 5, -5]} scale={1.1} />
        <Cloud position={[5, -1, -6]} scale={0.9} speed={0.1} />
      </Stage>
      <LabelLayer>
        {props.levels.map((l) => {
          const locked = l.status === 'locked';
          return (
            <button
              key={l.level}
              type="button"
              disabled={locked}
              {...labelProps(labels, `level-${l.level}`)}
              onClick={() => props.onOpen(l.level)}
              className={`pointer-events-auto whitespace-nowrap rounded-full px-3 py-1 text-center shadow-[0_3px_0_rgb(30_42_59/0.12)] ${locked ? 'bg-white/70 text-muted' : 'bg-white/95 text-ink'}`}
            >
              <span className="block font-display text-sm font-semibold leading-tight">Nivel {l.level}</span>
              <span className="block text-[0.7rem] leading-tight text-ink/80">{LEVEL_STAGE[l.level]}</span>
              <span className="block text-[0.7rem] text-muted">{l.bestScore !== null ? `Mejor: ${l.bestScore}` : STATUS_LABEL[l.status]}</span>
            </button>
          );
        })}
      </LabelLayer>
    </>
  );
}

const PLATFORMS: Record<'portrait' | 'landscape', [number, number, number][]> = {
  portrait: [
    [-1.1, 0.6, 1.7],
    [1.15, 1.75, 0.9],
    [-1.1, 2.9, 0.1],
    [1.05, 4.05, -0.7],
  ],
  landscape: [
    [-3.2, -0.2, 1.2],
    [-1.0, 1.0, 0.6],
    [1.3, 2.2, 0.1],
    [3.4, 3.4, -0.4],
  ],
};

function LevelMapLayout({ world, levels, suggested, avatar, onOpen, labels }: LevelMapSceneProps & { labels: LabelRefs }) {
  const portrait = usePortrait();
  const spots = PLATFORMS[portrait ? 'portrait' : 'landscape'];
  const avatarLevel = suggested ?? levels.filter((l) => l.status !== 'locked').at(-1)?.level ?? 1;

  return (
    <>
      <Island kind={world} position={portrait ? [0.3, -1.7, -2.2] : [0, -2.4, -1.5]} scale={portrait ? 1.0 : 1.35} />
      {levels.map((l, i) => {
        const spot = spots[i]!;
        const next = spots[i + 1];
        return (
          <group key={l.level}>
            {next && <PathDots from={spot} to={next} lit={levels[i + 1]?.status !== 'locked'} />}
            <Platform
              level={l}
              world={world}
              position={spot}
              suggested={l.level === suggested}
              onOpen={() => onOpen(l.level)}
              withAvatar={l.level === avatarLevel ? avatar : null}
              labels={labels}
            />
          </group>
        );
      })}
    </>
  );
}

function PathDots({ from, to, lit }: { from: [number, number, number]; to: [number, number, number]; lit: boolean }) {
  const dots = [0.25, 0.42, 0.58, 0.75];
  return (
    <>
      {dots.map((t) => (
        <mesh key={t} position={[from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t + 0.15, from[2] + (to[2] - from[2]) * t]}>
          <sphereGeometry args={[0.07, 10, 8]} />
          <meshStandardMaterial color={lit ? '#ffffff' : '#c3ccd6'} roughness={0.6} />
        </mesh>
      ))}
    </>
  );
}

type PlatformProps = {
  labels: LabelRefs;
  level: LevelOnMap;
  world: World;
  position: [number, number, number];
  suggested: boolean;
  withAvatar: Avatar | null;
  onOpen: () => void;
};

const STATUS_LABEL = { locked: 'Bloqueado', available: 'Disponible', completed: 'Completado' } as const;

function Platform({ level, world, position, suggested, withAvatar, onOpen, labels }: PlatformProps) {
  const ring = useRef<Mesh>(null);
  const group = useRef<Group>(null);
  const palette = WORLD_PALETTE[world];
  const locked = level.status === 'locked';
  const top = locked ? '#d3d8de' : level.status === 'completed' ? '#8fe0c8' : palette.grass;

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    if (group.current) group.current.position.y = position[1] + Math.sin(t * 1.1 + level.level) * 0.06;
    if (ring.current) ring.current.scale.setScalar(1 + Math.sin(t * 3) * 0.06);
  });

  return (
    <group
      ref={group}
      position={position}
      scale={1.2}
      onClick={(e) => {
        e.stopPropagation();
        if (!locked) onOpen();
      }}
      onPointerOver={() => pointer(!locked)}
      onPointerOut={() => pointer(false)}
    >
      <mesh receiveShadow castShadow>
        <cylinderGeometry args={[0.62, 0.55, 0.22, 9]} />
        <meshStandardMaterial color={top} flatShading roughness={0.85} />
      </mesh>
      <mesh castShadow position={[0, -0.36, 0]} rotation={[Math.PI, 0.2, 0]}>
        <coneGeometry args={[0.52, 0.5, 7]} />
        <meshStandardMaterial color={locked ? '#b4bac2' : palette.rock} flatShading roughness={0.95} />
      </mesh>
      {suggested && !withAvatar && (
        <mesh ref={ring} position={[0, 0.13, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.66, 0.76, 32]} />
          <meshBasicMaterial color={palette.main} transparent opacity={0.85} />
        </mesh>
      )}
      {level.status === 'completed' && !withAvatar && <Flag />}
      {locked && <MiniPadlock />}
      {withAvatar && <Avatar3D kind={withAvatar} scale={0.5} position={[0, 0.11, 0]} />}
      {/* The label sits beside the platform, toward the center of the screen, so it never covers the avatar. */}
      <LabelAnchor id={`level-${level.level}`} labels={labels} position={[position[0] > 0 ? -1.35 : 1.35, 0.05, 0]} />
    </group>
  );
}

function Flag() {
  return (
    <group position={[0.25, 0.11, 0]}>
      <mesh castShadow position={[0, 0.3, 0]}>
        <cylinderGeometry args={[0.02, 0.02, 0.6, 6]} />
        <meshStandardMaterial color="#ffffff" />
      </mesh>
      <mesh castShadow position={[0.14, 0.5, 0]}>
        <boxGeometry args={[0.26, 0.17, 0.02]} />
        <meshStandardMaterial color="#1fb89a" />
      </mesh>
    </group>
  );
}

function MiniPadlock() {
  return (
    <group position={[0, 0.32, 0]} scale={0.45}>
      <mesh castShadow>
        <boxGeometry args={[0.6, 0.48, 0.24]} />
        <meshStandardMaterial color="#8b95a3" roughness={0.5} />
      </mesh>
      <mesh position={[0, 0.3, 0]}>
        <torusGeometry args={[0.18, 0.055, 10, 20, Math.PI]} />
        <meshStandardMaterial color="#9aa4b1" />
      </mesh>
    </group>
  );
}

// ---------------------------------------------------------------------------------------------
// Avatar picker
// ---------------------------------------------------------------------------------------------

const PEDESTAL_COLORS: Record<Avatar, string> = { cat: '#ffeedd', dog: '#e6f6ee', rabbit: '#e9ecff' };

/** Three pedestals with the cat, the dog and the rabbit; the chosen one celebrates. */
export function AvatarPickerScene({ selected, onSelect }: { selected: Avatar | null; onSelect: (avatar: Avatar) => void }) {
  return (
    <Stage className="!h-full !w-full" camera={{ position: [0, 1.5, 6.6], fov: 40 }} lookAt={[0, 0.6, 0]} fogNear={20} fogFar={40}>
      <AvatarPickerLayout selected={selected} onSelect={onSelect} />
    </Stage>
  );
}

function AvatarPickerLayout({ selected, onSelect }: { selected: Avatar | null; onSelect: (avatar: Avatar) => void }) {
  const [pickCount, setPickCount] = useState(0);
  // Spread the three pedestals over the visible width, up to a comfortable maximum.
  const visibleWidth = useThree((s) => s.viewport.width);
  const gap = Math.min(1.7, visibleWidth / 3.3);

  return (
    <>
      {AVATARS.map((kind, i) => {
        const x = (i - 1) * gap;
        const isSelected = selected === kind;
        return (
          <group
            key={kind}
            position={[x, 0, 0]}
            onClick={(e) => {
              e.stopPropagation();
              onSelect(kind);
              setPickCount((c) => c + 1);
            }}
            onPointerOver={() => pointer(true)}
            onPointerOut={() => pointer(false)}
          >
            <mesh receiveShadow castShadow position={[0, -0.12, 0]}>
              <cylinderGeometry args={[0.55, 0.6, 0.24, 9]} />
              <meshStandardMaterial color={isSelected ? '#ffd2ad' : PEDESTAL_COLORS[kind]} flatShading roughness={0.9} />
            </mesh>
            {isSelected && (
              <mesh position={[0, 0.01, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                <ringGeometry args={[0.6, 0.7, 32]} />
                <meshBasicMaterial color="#ff8a3d" />
              </mesh>
            )}
            <Avatar3D kind={kind} scale={0.72} mood={isSelected ? 'happy' : 'idle'} moodKey={isSelected ? pickCount : 0} rotation={[0, -x * 0.12, 0]} />
          </group>
        );
      })}
    </>
  );
}

// ---------------------------------------------------------------------------------------------
// Small pieces used by 2D screens
// ---------------------------------------------------------------------------------------------

/** The world's island slowly turning behind the exercise card, blurred so it never competes with the text. */
export function IslandBackdrop({ world }: { world: World }) {
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-1 opacity-80 [filter:blur(10px)]">
      <Stage camera={{ position: [0, 2.4, 7.5], fov: 50 }} lookAt={[0, 0, 0]}>
        <Turntable>
          <Island kind={world} position={[0, -0.6, 0]} scale={1.5} />
        </Turntable>
        <Cloud position={[-5, 2.5, -3]} scale={1.2} />
        <Cloud position={[4, 1.2, -4]} scale={0.9} speed={0.1} />
      </Stage>
    </div>
  );
}

function Turntable({ children }: { children: React.ReactNode }) {
  const group = useRef<Group>(null);
  useFrame((_, delta) => {
    if (group.current) group.current.rotation.y += delta * 0.08;
  });
  return <group ref={group}>{children}</group>;
}

/** A small framed avatar that reacts to the student's results. */
export function AvatarBadge({ kind, mood = 'idle', moodKey = 0, className = 'h-12 w-12' }: { kind: Avatar; mood?: Mood; moodKey?: number; className?: string }) {
  return (
    <div className={className} aria-hidden="true">
      <Canvas
        dpr={[1, 2]}
        gl={{ alpha: true, antialias: true }}
        camera={{ position: [0, 1.0, 3.6], fov: 30 }}
        onCreated={({ camera }) => camera.lookAt(0, 0.85, 0)}
      >
        <hemisphereLight args={['#ffffff', '#ffe8cf', 1.4]} />
        <directionalLight position={[2, 4, 3]} intensity={1.3} />
        <Avatar3D kind={kind} mood={mood} moodKey={moodKey} position={[0, 0.15, 0]} scale={0.95} />
      </Canvas>
    </div>
  );
}
