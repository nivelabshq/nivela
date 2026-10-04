import type { Avatar } from '@nivela/shared';
import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import { CatmullRomCurve3, Group, Mesh, Vector3 } from 'three';
import { AVATAR_COLORS, COLORS } from '../theme';

/** How the avatar reacts: idle breathing, a happy jump, a thoughtful tilt or a sad droop. */
export type Mood = 'idle' | 'happy' | 'thinking' | 'sad';

type AvatarProps = {
  kind: Avatar;
  mood?: Mood;
  /** Changing this value replays the mood animation (e.g. after every graded answer). */
  moodKey?: number;
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: number;
};

const EYE_DARK = '#25212b';

/**
 * A toy-like animal built from rounded primitives: no model files to download.
 * About 1.6 units tall with its feet at y = 0.
 */
export function Avatar3D({ kind, mood = 'idle', moodKey = 0, position, rotation, scale = 1 }: AvatarProps) {
  const root = useRef<Group>(null);
  const body = useRef<Group>(null);
  const head = useRef<Group>(null);
  const eyes = useRef<Group>(null);
  const started = useRef<{ key: number; at: number }>({ key: -1, at: 0 });
  const colors = AVATAR_COLORS[kind];

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    if (started.current.key !== moodKey) started.current = { key: moodKey, at: t };
    const since = t - started.current.at;
    if (!root.current || !body.current || !head.current || !eyes.current) return;

    // Idle: breathing, a gentle head sway and a blink every few seconds.
    body.current.scale.y = 1 + Math.sin(t * 2.2) * 0.025;
    const blink = t % 3.6 < 0.12 ? 0.15 : 1;
    eyes.current.scale.y = blink;

    let jump = 0;
    let headTiltZ = Math.sin(t * 0.8) * 0.05;
    let headTiltX = 0;
    let spin = 0;

    if (mood === 'happy' && since < 1.4) {
      jump = Math.abs(Math.sin(since * Math.PI * 2.1)) * 0.35 * (1 - since / 1.4);
      spin = since < 0.9 ? (since / 0.9) * Math.PI * 2 : 0;
    } else if (mood === 'thinking') {
      headTiltZ = 0.28 + Math.sin(t * 1.5) * 0.03;
    } else if (mood === 'sad' && since < 2.5) {
      headTiltX = 0.3 * Math.min(1, since * 3);
    }

    root.current.position.y = (position?.[1] ?? 0) + jump;
    root.current.rotation.y = (rotation?.[1] ?? 0) + spin;
    head.current.rotation.z = headTiltZ;
    head.current.rotation.x = headTiltX;
  });

  return (
    <group ref={root} position={position} rotation={rotation} scale={scale}>
      <group ref={body}>
        <Part color={colors.fur} position={[0, 0.45, 0]} scale={[0.42, 0.45, 0.38]} />
        <Part color={colors.accent} position={[0, 0.42, 0.27]} scale={[0.27, 0.3, 0.14]} />
        <Part color={colors.fur} position={[-0.4, 0.5, 0.06]} scale={[0.1, 0.2, 0.1]} rotation={[0, 0, 0.5]} />
        <Part color={colors.fur} position={[0.4, 0.5, 0.06]} scale={[0.1, 0.2, 0.1]} rotation={[0, 0, -0.5]} />
        <Part color={colors.accent} position={[-0.17, 0.06, 0.1]} scale={[0.13, 0.08, 0.17]} />
        <Part color={colors.accent} position={[0.17, 0.06, 0.1]} scale={[0.13, 0.08, 0.17]} />
        <Tail kind={kind} fur={colors.fur} accent={colors.accent} />
      </group>

      <group ref={head} position={[0, 1.08, 0]}>
        <Part color={colors.fur} scale={[0.43, 0.4, 0.4]} />
        <Part color={colors.accent} position={[0, -0.09, 0.3]} scale={[0.2, 0.14, 0.12]} />
        <Part color={kind === 'rabbit' ? '#ff8fab' : EYE_DARK} position={[0, -0.03, 0.41]} scale={[0.05, 0.035, 0.035]} />
        <group ref={eyes}>
          <Part color={EYE_DARK} position={[-0.15, 0.06, 0.34]} scale={[0.055, 0.065, 0.04]} />
          <Part color={EYE_DARK} position={[0.15, 0.06, 0.34]} scale={[0.055, 0.065, 0.04]} />
          <Part color={COLORS.white} position={[-0.13, 0.09, 0.375]} scale={0.018} />
          <Part color={COLORS.white} position={[0.17, 0.09, 0.375]} scale={0.018} />
        </group>
        <Part color="#ff9aa8" position={[-0.25, -0.07, 0.29]} scale={[0.07, 0.04, 0.03]} />
        <Part color="#ff9aa8" position={[0.25, -0.07, 0.29]} scale={[0.07, 0.04, 0.03]} />
        <Ears kind={kind} fur={colors.fur} inner={colors.inner} />
      </group>
    </group>
  );
}

/** A smooth ellipsoid: the basic building block of the toy look. */
function Part({
  color,
  position,
  scale = 1,
  rotation,
}: {
  color: string;
  position?: [number, number, number];
  scale?: number | [number, number, number];
  rotation?: [number, number, number];
}) {
  return (
    <mesh castShadow position={position} scale={scale} rotation={rotation}>
      <sphereGeometry args={[1, 28, 20]} />
      <meshStandardMaterial color={color} roughness={0.7} />
    </mesh>
  );
}

function Ears({ kind, fur, inner }: { kind: Avatar; fur: string; inner: string }) {
  if (kind === 'cat') {
    return (
      <>
        {[-1, 1].map((side) => (
          <group key={side} position={[side * 0.25, 0.36, 0]} rotation={[0, 0, -side * 0.3]}>
            <mesh castShadow>
              <coneGeometry args={[0.17, 0.38, 16]} />
              <meshStandardMaterial color={fur} roughness={0.7} />
            </mesh>
            <mesh position={[0, -0.03, 0.07]} scale={[0.6, 0.72, 0.4]}>
              <coneGeometry args={[0.17, 0.38, 16]} />
              <meshStandardMaterial color={inner} roughness={0.8} />
            </mesh>
          </group>
        ))}
      </>
    );
  }
  if (kind === 'dog') {
    return (
      <>
        {[-1, 1].map((side) => (
          <Part key={side} color={inner} position={[side * 0.4, 0.02, 0]} scale={[0.11, 0.25, 0.07]} rotation={[0, 0, side * 0.35]} />
        ))}
      </>
    );
  }
  return (
    <>
      {[-1, 1].map((side) => (
        <group key={side} position={[side * 0.15, 0.55, 0]} rotation={[0, 0, -side * 0.14]}>
          <mesh castShadow>
            <capsuleGeometry args={[0.085, 0.42, 8, 16]} />
            <meshStandardMaterial color={fur} roughness={0.7} />
          </mesh>
          <mesh position={[0, 0, 0.05]} scale={[0.6, 0.85, 0.4]}>
            <capsuleGeometry args={[0.085, 0.42, 8, 16]} />
            <meshStandardMaterial color={inner} roughness={0.8} />
          </mesh>
        </group>
      ))}
    </>
  );
}

function Tail({ kind, fur, accent }: { kind: Avatar; fur: string; accent: string }) {
  const tail = useRef<Mesh>(null);
  const curve = useMemo(
    () => new CatmullRomCurve3([new Vector3(0, 0.3, -0.32), new Vector3(0.15, 0.35, -0.55), new Vector3(0.22, 0.7, -0.6), new Vector3(0.1, 0.9, -0.5)]),
    [],
  );

  useFrame(({ clock }) => {
    if (tail.current) tail.current.rotation.y = Math.sin(clock.elapsedTime * (kind === 'dog' ? 9 : 2)) * (kind === 'dog' ? 0.35 : 0.15);
  });

  if (kind === 'cat') {
    return (
      <mesh ref={tail} castShadow>
        <tubeGeometry args={[curve, 24, 0.055, 12, false]} />
        <meshStandardMaterial color={fur} roughness={0.7} />
      </mesh>
    );
  }
  if (kind === 'dog') {
    return (
      <mesh ref={tail} castShadow position={[0, 0.55, -0.38]} rotation={[-0.9, 0, 0]}>
        <capsuleGeometry args={[0.06, 0.22, 6, 12]} />
        <meshStandardMaterial color={fur} roughness={0.7} />
      </mesh>
    );
  }
  return <Part color={accent} position={[0, 0.32, -0.38]} scale={0.13} />;
}
