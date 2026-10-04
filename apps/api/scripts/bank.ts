/**
 * Exercise bank review tool (HT-01). Runs directly with Node:
 *
 * ```bash
 * pnpm bank:validate
 * pnpm bank:approve vr-l1-03 --reviewer "Andrea"
 * pnpm bank:reject vr-l1-03 --reviewer "Andrea" --notes "The reference answer needs a fact the passage does not give"
 * ```
 *
 * @packageDocumentation
 */
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { readBank } from '@nivela/shared/bank';

const BANK_DIR = process.env.BANK_DIR ?? fileURLToPath(new URL('../../../content', import.meta.url));

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { reviewer: { type: 'string' }, notes: { type: 'string' } },
});
const [command, ...ids] = positionals;

/** Validates the bank and prints coverage by world and level. */
async function validate() {
  const bank = await readBank(BANK_DIR);
  const summary = new Map<string, { total: number; approved: number; pending: number; rejected: number }>();
  for (const e of bank) {
    const key = `${e.world} · level ${e.level}`;
    const row = summary.get(key) ?? { total: 0, approved: 0, pending: 0, rejected: 0 };
    row.total++;
    row[e.review.status === 'approved' ? 'approved' : e.review.status === 'pending' ? 'pending' : 'rejected']++;
    summary.set(key, row);
  }
  console.table(Object.fromEntries([...summary.entries()].sort()));
  const approved = bank.filter((e) => e.review.status === 'approved').length;
  console.log(`\n${bank.length} valid exercises · ${approved} approved · coverage ${Math.round((approved / Math.max(1, bank.length)) * 100)} %`);
}

/** Sets the review state of the given exercises, keeping the rest of each file untouched. */
async function setReview(status: 'approved' | 'rejected') {
  if (ids.length === 0) throw new Error('Pass at least one exercise id');
  if (!values.reviewer) throw new Error('Pass who reviewed it with --reviewer "Name"');
  if (status === 'rejected' && !values.notes) throw new Error('A rejection needs --notes with the reason');

  const bank = await readBank(BANK_DIR);
  for (const id of ids) {
    const exercise = bank.find((e) => e.id === id);
    if (!exercise) throw new Error(`Exercise ${id} does not exist`);
    const json = JSON.parse(await readFile(exercise.file, 'utf8'));
    json.review = {
      status,
      reviewer: values.reviewer,
      date: new Date().toISOString().slice(0, 10),
      ...(values.notes ? { notes: values.notes } : {}),
    };
    await writeFile(exercise.file, JSON.stringify(json, null, 2) + '\n');
    console.log(`${id}: ${status} by ${values.reviewer}`);
  }
}

try {
  if (command === 'validate') await validate();
  else if (command === 'approve') await setReview('approved');
  else if (command === 'reject') await setReview('rejected');
  else throw new Error('Usage: bank <validate|approve|reject> [ids...] [--reviewer "Name"] [--notes "..."]');
} catch (e) {
  console.error((e as Error).message);
  process.exit(1);
}
