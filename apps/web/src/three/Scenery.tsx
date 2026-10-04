import { Canvas, useFrame } from '@react-three/fiber';
import { useRef, useState, type ReactNode } from 'react';
import { Group } from 'three';
import { COLORS } from '../theme';
import { Island, type IslandKind } from './Island';

type StageProps = {
  children: ReactNode;
  camera?: { position: [number, number, number]; fov?: number };
  /** Camera target; the camera keeps looking at this point. */
  lookAt?: [number, number, number];
  className?: string;
  /** Distance where the fog starts; it tints far islands with the horizon color for depth. */
  fogNear?: number;
  fogFar?: number;
  /** Shows a loading message until the first frame is drawn (shader compilation can take a moment). */
  loadingLabel?: string;
};

/**
 * A transparent canvas drawn over the CSS sky, with the soft lighting every scene shares:
 * a sky/ground hemisphere light and a warm sun that casts soft shadows.
 */
export function Stage({ children, camera = { position: [0, 2, 9], fov: 45 }, lookAt = [0, 0, 0], className, fogNear = 14, fogFar = 34, loadingLabel }: StageProps) {
  const [ready, setReady] = useState(false);
  return (
    <>
      {loadingLabel && !ready && (
        <p className="pending-dots fixed inset-x-0 top-1/2 z-0 text-center font-display text-lg text-muted" role="status">
          {loadingLabel}
          <span>.</span>
          <span>.</span>
          <span>.</span>
        </p>
      )}
      <Canvas
      className={className}
      shadows
      dpr={[1, 2]}
      gl={{ antialias: true, alpha: true }}
      camera={{ position: camera.position, fov: camera.fov ?? 45 }}
      onCreated={({ camera: cam }) => {
        cam.lookAt(...lookAt);
        requestAnimationFrame(() => setReady(true));
      }}
    >
      <fog attach="fog" args={[COLORS.skyHorizon, fogNear, fogFar]} />
      <hemisphereLight args={['#e6f5ff', '#fff1e0', 1.5]} />
      <ambientLight intensity={0.35} />
      <directionalLight
        castShadow
        position={[5, 9, 6]}
        intensity={1.35}
        color="#fff3e0"
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-8}
        shadow-camera-right={8}
        shadow-camera-top={8}
        shadow-camera-bottom={-8}
        shadow-radius={4}
      />
      {children}
      </Canvas>
    </>
  );
}

/** A puffy cloud made of a few spheres, drifting slowly sideways and wrapping around. */
export function Cloud({ position, scale = 1, speed = 0.15 }: { position: [number, number, number]; scale?: number; speed?: number }) {
  const group = useRef<Group>(null);
  useFrame((_, delta) => {
    if (!group.current) return;
    group.current.position.x += delta * speed;
    if (speed > 0 && group.current.position.x > 16) group.current.position.x = -16;
  });
  const puffs: [number, number, number, number][] = [
    [0, 0, 0, 0.6],
    [0.55, -0.1, 0.1, 0.45],
    [-0.55, -0.12, 0, 0.42],
    [0.2, 0.3, -0.1, 0.42],
    [-0.25, 0.22, 0.1, 0.35],
  ];
  return (
    <group ref={group} position={position} scale={scale}>
      {puffs.map(([x, y, z, r], i) => (
        <mesh key={i} position={[x, y, z]}>
          <sphereGeometry args={[r, 16, 12]} />
          <meshStandardMaterial color="#ffffff" roughness={1} transparent opacity={0.92} />
        </mesh>
      ))}
    </group>
  );
}

/** Small islands far behind the scene, faded by the fog: the world feels larger than the screen. */
export function DistantIslands() {
  const islands: [IslandKind, [number, number, number], number][] = [
    ['science', [-9, 2.5, -16], 0.55],
    ['verbal_reasoning', [8, 4, -18], 0.45],
    ['math', [11, -1.5, -14], 0.5],
    ['locked', [-12, -2, -20], 0.6],
  ];
  return (
    <>
      {islands.map(([kind, position, scale], i) => (
        <Island key={i} kind={kind} position={position} scale={scale} phase={i * 1.7} />
      ))}
    </>
  );
}
