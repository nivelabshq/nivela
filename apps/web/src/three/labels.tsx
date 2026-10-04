import { useFrame } from '@react-three/fiber';
import { useMemo, useRef, type ReactNode, type RefObject } from 'react';
import { Group, Vector3 } from 'three';

/**
 * DOM labels that follow points of a 3D scene.
 *
 * Inside the canvas, {@link LabelAnchor} projects its position to screen pixels every frame and moves
 * the matching DOM element with a CSS transform. Outside the canvas, {@link LabelLayer} renders the
 * elements as regular, accessible buttons. No React re-render happens per frame.
 *
 * @packageDocumentation
 */

/** DOM elements of a label layer, keyed by label id. */
export type LabelRefs = RefObject<Record<string, HTMLElement | null>>;

export function useLabelRefs(): LabelRefs {
  return useRef<Record<string, HTMLElement | null>>({});
}

/** An invisible point in the scene that drives the position of the label with the same id. */
export function LabelAnchor({ id, labels, position = [0, 0, 0] }: { id: string; labels: LabelRefs; position?: [number, number, number] }) {
  const anchor = useRef<Group>(null);
  const point = useMemo(() => new Vector3(), []);

  useFrame(({ camera, size }) => {
    const el = labels.current?.[id];
    if (!el || !anchor.current) return;
    anchor.current.getWorldPosition(point);
    point.project(camera);
    const x = (point.x * 0.5 + 0.5) * size.width;
    const y = (-point.y * 0.5 + 0.5) * size.height;
    el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
    el.style.visibility = point.z < 1 ? 'visible' : 'hidden';
  });

  return <group ref={anchor} position={position} />;
}

/** Full-screen layer over a fixed canvas where the labels live. */
export function LabelLayer({ children }: { children: ReactNode }) {
  return <div className="pointer-events-none fixed inset-0 z-10">{children}</div>;
}

/** Props that bind a DOM element to its anchor; spread them on the label element. */
export function labelProps(labels: LabelRefs, id: string) {
  return {
    ref: (el: HTMLElement | null) => {
      if (labels.current) labels.current[id] = el;
    },
    style: { position: 'absolute', left: 0, top: 0, visibility: 'hidden' } as const,
  };
}
