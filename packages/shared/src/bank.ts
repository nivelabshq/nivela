import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { exerciseSchema, type Exercise } from './exercise.js';

/**
 * Node-only helpers to read the exercise bank from disk. Imported as `@nivela/shared/bank`
 * so the web bundle never pulls in `node:fs`.
 *
 * @packageDocumentation
 */

/** An exercise plus the hash of its gradable content and the file it came from. */
export type VersionedExercise = Exercise & { version: string; file: string };

/**
 * Reads and validates the whole bank.
 *
 * @throws If any file is invalid, with the complete list of problems.
 */
export async function readBank(dir: string): Promise<VersionedExercise[]> {
  const files = (await readdir(dir, { recursive: true })).filter((f) => f.endsWith('.json')).sort();
  const errors: string[] = [];
  const exercises: VersionedExercise[] = [];

  for (const file of files) {
    const raw = await readFile(join(dir, file), 'utf8');
    let json: unknown;
    try {
      json = JSON.parse(raw);
    } catch (e) {
      errors.push(`${file}: invalid JSON (${(e as Error).message})`);
      continue;
    }
    const parsed = exerciseSchema.safeParse(json);
    if (!parsed.success) {
      errors.push(...parsed.error.issues.map((i) => `${file}: ${i.path.join('.') || '(root)'}: ${i.message}`));
      continue;
    }
    if (!file.endsWith(`${parsed.data.id}.json`)) errors.push(`${file}: the file name must be ${parsed.data.id}.json`);
    exercises.push({ ...parsed.data, version: versionOf(parsed.data), file: join(dir, file) });
  }

  const ids = new Set<string>();
  for (const e of exercises) {
    if (ids.has(e.id)) errors.push(`duplicated id: ${e.id}`);
    ids.add(e.id);
  }
  if (errors.length > 0) throw new Error(`Invalid exercise bank:\n${errors.join('\n')}`);
  return exercises;
}

/**
 * Hash of the gradable content. The review state is excluded: approving an exercise
 * does not change what is graded, so it does not change the version.
 */
export function versionOf(e: Exercise): string {
  const { review: _review, ...gradable } = e;
  return createHash('sha256').update(JSON.stringify(gradable)).digest('hex').slice(0, 12);
}
