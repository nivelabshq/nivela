import type { World } from '@nivela/shared';
import { RoundedBox } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useMemo, useRef, type ReactNode } from 'react';
import { CanvasTexture, DoubleSide, Group, RepeatWrapping, Texture } from 'three';
import { LOCKED_PALETTE, WORLD_PALETTE } from '../theme';

/** Which decoration set an island carries: one per world, plus the locked "coming soon" island. */
export type IslandKind = World | 'locked';

type IslandProps = {
  kind: IslandKind;
  position?: [number, number, number];
  scale?: number;
  /** Phase offset so neighboring islands do not bob in sync. */
  phase?: number;
  waterfall?: boolean;
  children?: ReactNode;
};

/**
 * A floating low-poly island: faceted rock underneath, a grassy top, a waterfall falling
 * into the void and the decorations of its world. Bobs gently in the air.
 */
export function Island({ kind, position = [0, 0, 0], scale = 1, phase = 0, waterfall = true, children }: IslandProps) {
  const group = useRef<Group>(null);
  const palette = kind === 'locked' ? LOCKED_PALETTE : WORLD_PALETTE[kind];

  useFrame(({ clock }) => {
    if (group.current) group.current.position.y = position[1] + Math.sin(clock.elapsedTime * 0.9 + phase) * 0.08;
  });

  return (
    <group ref={group} position={position} scale={scale}>
      <mesh receiveShadow castShadow position={[0, 0, 0]}>
        <cylinderGeometry args={[1.6, 1.5, 0.34, 9]} />
        <meshStandardMaterial color={palette.grass} flatShading roughness={0.9} />
      </mesh>
      <mesh castShadow position={[0, -0.3, 0]}>
        <cylinderGeometry args={[1.5, 1.32, 0.3, 9]} />
        <meshStandardMaterial color={palette.rock} flatShading roughness={0.95} />
      </mesh>
      <mesh castShadow position={[0, -1.15, 0]} rotation={[Math.PI, 0.3, 0]}>
        <coneGeometry args={[1.32, 1.5, 8]} />
        <meshStandardMaterial color={palette.rock} flatShading roughness={0.95} />
      </mesh>
      <mesh castShadow position={[0.75, -0.75, 0.45]} rotation={[Math.PI, 1.1, 0.2]}>
        <coneGeometry args={[0.55, 0.9, 6]} />
        <meshStandardMaterial color={palette.rock} flatShading roughness={0.95} />
      </mesh>
      <mesh castShadow position={[-0.8, -0.75, -0.3]} rotation={[Math.PI, 0.4, -0.15]}>
        <coneGeometry args={[0.5, 0.9, 6]} />
        <meshStandardMaterial color={palette.rock} flatShading roughness={0.95} />
      </mesh>

      {waterfall && kind !== 'locked' && <Waterfall />}
      <Decorations kind={kind} />
      {children}
    </group>
  );
}

/** Vertical fade so the waterfall dissolves into mist instead of ending in a hard edge. */
let fadeTexture: Texture | null = null;
function getFadeTexture(): Texture {
  if (fadeTexture) return fadeTexture;
  const canvas = document.createElement('canvas');
  canvas.width = 4;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const gradient = ctx.createLinearGradient(0, 0, 0, 64);
  gradient.addColorStop(0, '#ffffff');
  gradient.addColorStop(0.55, '#bbbbbb');
  gradient.addColorStop(1, '#000000');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 4, 64);
  fadeTexture = new CanvasTexture(canvas);
  return fadeTexture;
}

/** A stripe texture shared by every waterfall; scrolling it makes the water fall. */
let waterTexture: Texture | null = null;
function getWaterTexture(): Texture {
  if (waterTexture) return waterTexture;
  const canvas = document.createElement('canvas');
  canvas.width = 32;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const gradient = ctx.createLinearGradient(0, 0, 32, 0);
  gradient.addColorStop(0, 'rgba(120,200,255,0)');
  gradient.addColorStop(0.2, 'rgba(150,215,255,0.85)');
  gradient.addColorStop(0.8, 'rgba(150,215,255,0.85)');
  gradient.addColorStop(1, 'rgba(120,200,255,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 32, 128);
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  for (let y = 0; y < 128; y += 12) ctx.fillRect(5 + ((y / 12) % 4) * 6, y, 3, 7);
  waterTexture = new CanvasTexture(canvas);
  waterTexture.wrapS = waterTexture.wrapT = RepeatWrapping;
  waterTexture.repeat.set(1, 3);
  return waterTexture;
}

function Waterfall() {
  const texture = useMemo(getWaterTexture, []);
  const fade = useMemo(getFadeTexture, []);
  useFrame((_, delta) => {
    texture.offset.y += delta * 0.6;
  });

  return (
    <group position={[1.05, 0, 0.9]} rotation={[0, -0.85, 0]}>
      <mesh position={[0, 0.18, -0.25]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.3, 10]} />
        <meshStandardMaterial color="#8fd3ff" roughness={0.2} />
      </mesh>
      <mesh position={[0, -0.95, 0]}>
        <planeGeometry args={[0.42, 2.2]} />
        <meshBasicMaterial map={texture} alphaMap={fade} transparent depthWrite={false} side={DoubleSide} />
      </mesh>
    </group>
  );
}

function Decorations({ kind }: { kind: IslandKind }) {
  switch (kind) {
    case 'verbal_reasoning':
      return (
        <group position={[0, 0.17, 0]}>
          <Tree position={[-0.55, 0, -0.35]} colors={['#ff9f5a', '#ffb27a', '#ffcf9e']} />
          <BookStack position={[0.45, 0, 0.2]} />
          <Tree position={[0.65, 0, -0.75]} colors={['#ffc08a', '#ffd9b3', '#ffb27a']} size={0.6} />
        </group>
      );
    case 'science':
      return (
        <group position={[0, 0.17, 0]}>
          <Volcano position={[-0.5, 0, -0.3]} />
          <Crystal position={[0.55, 0, 0.1]} color="#7ee8fa" height={0.7} />
          <Crystal position={[0.8, 0, -0.25]} color="#a0f0d8" height={0.5} tilt={0.3} />
          <Crystal position={[0.35, 0, -0.45]} color="#c5f5ff" height={0.42} tilt={-0.35} />
        </group>
      );
    case 'math':
      return (
        <group position={[0, 0.17, 0]}>
          <RoundedBox args={[0.5, 0.5, 0.5]} radius={0.07} smoothness={3} position={[-0.55, 0.25, -0.2]} castShadow>
            <meshStandardMaterial color="#6c7cff" roughness={0.6} />
          </RoundedBox>
          <mesh castShadow position={[0.35, 0.35, -0.35]} rotation={[0, Math.PI / 4, 0]}>
            <coneGeometry args={[0.38, 0.7, 4]} />
            <meshStandardMaterial color="#9aa6ff" flatShading roughness={0.6} />
          </mesh>
          <mesh castShadow position={[0.55, 0.2, 0.4]}>
            <icosahedronGeometry args={[0.2, 0]} />
            <meshStandardMaterial color="#ffd166" flatShading roughness={0.5} />
          </mesh>
          {[0, 1, 2].map((i) => (
            <RoundedBox key={i} args={[0.28, 0.12 + i * 0.12, 0.28]} radius={0.04} smoothness={3} position={[-0.25 + i * 0.28, (0.12 + i * 0.12) / 2, 0.55]} castShadow>
              <meshStandardMaterial color={['#c7cdff', '#aeb6ff', '#8f9bff'][i]} roughness={0.6} />
            </RoundedBox>
          ))}
        </group>
      );
    case 'locked':
      return <Padlock position={[0, 0.75, 0]} />;
  }
}

function Tree({ position, colors, size = 1 }: { position: [number, number, number]; colors: [string, string, string]; size?: number }) {
  return (
    <group position={position} scale={size}>
      <mesh castShadow position={[0, 0.3, 0]}>
        <cylinderGeometry args={[0.07, 0.1, 0.6, 6]} />
        <meshStandardMaterial color="#a8714f" flatShading />
      </mesh>
      <mesh castShadow position={[0, 0.75, 0]}>
        <icosahedronGeometry args={[0.38, 0]} />
        <meshStandardMaterial color={colors[0]} flatShading roughness={0.8} />
      </mesh>
      <mesh castShadow position={[0.22, 0.62, 0.1]}>
        <icosahedronGeometry args={[0.24, 0]} />
        <meshStandardMaterial color={colors[1]} flatShading roughness={0.8} />
      </mesh>
      <mesh castShadow position={[-0.2, 0.95, -0.05]}>
        <icosahedronGeometry args={[0.22, 0]} />
        <meshStandardMaterial color={colors[2]} flatShading roughness={0.8} />
      </mesh>
    </group>
  );
}

function BookStack({ position }: { position: [number, number, number] }) {
  const books: [string, number][] = [
    ['#3d7bff', 0.1],
    ['#ee6470', -0.15],
    ['#1fb89a', 0.25],
  ];
  return (
    <group position={position}>
      {books.map(([color, rot], i) => (
        <RoundedBox key={color} args={[0.5, 0.12, 0.36]} radius={0.03} smoothness={3} position={[0, 0.06 + i * 0.13, 0]} rotation={[0, rot, 0]} castShadow>
          <meshStandardMaterial color={color} roughness={0.6} />
        </RoundedBox>
      ))}
    </group>
  );
}

function Crystal({ position, color, height, tilt = 0 }: { position: [number, number, number]; color: string; height: number; tilt?: number }) {
  return (
    <mesh castShadow position={[position[0], position[1] + height / 2, position[2]]} rotation={[0, 0.4, tilt]} scale={[0.22, height, 0.22]}>
      <octahedronGeometry args={[1, 0]} />
      <meshStandardMaterial color={color} flatShading roughness={0.25} emissive={color} emissiveIntensity={0.25} />
    </mesh>
  );
}

function Volcano({ position }: { position: [number, number, number] }) {
  const glow = useRef<Group>(null);
  useFrame(({ clock }) => {
    if (glow.current) glow.current.scale.setScalar(1 + Math.sin(clock.elapsedTime * 2.5) * 0.08);
  });
  return (
    <group position={position}>
      <mesh castShadow position={[0, 0.35, 0]}>
        <cylinderGeometry args={[0.16, 0.55, 0.7, 7]} />
        <meshStandardMaterial color="#b98a6e" flatShading roughness={0.9} />
      </mesh>
      <group ref={glow} position={[0, 0.72, 0]}>
        <mesh>
          <sphereGeometry args={[0.13, 10, 8]} />
          <meshStandardMaterial color="#ff8a3d" emissive="#ff6a00" emissiveIntensity={0.9} flatShading />
        </mesh>
      </group>
    </group>
  );
}

function Padlock({ position }: { position: [number, number, number] }) {
  return (
    <group position={position}>
      <RoundedBox args={[0.6, 0.5, 0.24]} radius={0.08} smoothness={4} castShadow>
        <meshStandardMaterial color="#8b95a3" roughness={0.5} metalness={0.2} />
      </RoundedBox>
      <mesh castShadow position={[0, 0.3, 0]}>
        <torusGeometry args={[0.18, 0.055, 12, 24, Math.PI]} />
        <meshStandardMaterial color="#9aa4b1" roughness={0.4} metalness={0.3} />
      </mesh>
      <mesh position={[0, -0.02, 0.125]}>
        <cylinderGeometry args={[0.05, 0.05, 0.02, 12]} />
        <meshStandardMaterial color="#5a6371" />
      </mesh>
    </group>
  );
}
