/**
 * End-to-end check of a running API: the individual flow and a full multiplayer room.
 * Meant for CI against an API started with `GRADER=fake`, and for a quick check after a deploy:
 *
 * ```bash
 * API_URL=http://localhost:4712 node scripts/smoke.ts
 * ```
 *
 * Exits with code 1 at the first failed expectation.
 *
 * @packageDocumentation
 */
import assert from 'node:assert/strict';

const API = process.env.API_URL ?? 'http://localhost:4712';
const LONG = 'porque la idea central del texto se sostiene con el dato que da el enunciado y por eso concluyo esto';

type Json = Record<string, any>;

async function call(method: string, path: string, token?: string, body?: unknown): Promise<{ status: number; json: Json }> {
  const response = await fetch(API + path, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { 'x-nivela-token': token } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  return { status: response.status, json: text ? JSON.parse(text) : {} };
}

async function ok(method: string, path: string, token?: string, body?: unknown): Promise<Json> {
  const { status, json } = await call(method, path, token, body);
  assert.ok(status >= 200 && status < 300, `${method} ${path} → ${status} ${JSON.stringify(json)}`);
  return json;
}

const student = async (nickname: string) => (await ok('POST', '/students', undefined, { nickname, avatar: 'cat' })).token as string;

function step(name: string) {
  console.log(`✓ ${name}`);
}

// ---- Individual flow (HU-10, HU-06, HU-08, HU-01, HU-02)
assert.deepEqual(await ok('GET', '/health'), { ok: true });
step('health');

const solo = await student('Smoke');
const profile = await ok('GET', '/me', solo);
assert.equal(profile.worlds.length, 3);
step('login-free student and profile with three worlds');

let placement = await ok('POST', '/worlds/verbal_reasoning/placement', solo);
while (!placement.finished) {
  const answered = await ok('POST', '/worlds/verbal_reasoning/placement/answers', solo, { exerciseId: placement.exercise.id, answer: LONG, writingTimeMs: 1000 });
  assert.ok(answered.grading.score >= 0 && answered.grading.feedback);
  placement = answered.state;
}
assert.ok(placement.result.assignedLevel >= 1);
step(`placement test finished at level ${placement.result.assignedLevel}`);

const session = await ok('POST', `/worlds/verbal_reasoning/levels/${placement.result.assignedLevel}/sessions`, solo);
const graded = await ok('POST', `/sessions/${session.id}/answers`, solo, { exerciseId: session.exercise.id, answer: LONG, writingTimeMs: 1000 });
assert.equal(graded.session.results.length, 1);
step('level session answer graded');

const empty = await call('POST', `/sessions/${session.id}/answers`, solo, { exerciseId: graded.session.exercise.id, answer: 'corta', writingTimeMs: 1 });
assert.equal(empty.status, 400);
step('too-short answer rejected');

// ---- Multiplayer room (HU-11 to HU-16)
const host = await student('Anfitrión');
const players = await Promise.all(['Ana', 'Beto', 'Caro', 'Dani'].map(student));
const room = await ok('POST', '/rooms', host, { worlds: ['verbal_reasoning', 'science'], level: 2, rounds: 2, mode: 'tournament' });
assert.equal(room.role, 'host');
assert.match(room.code, /^[A-Z2-9]{5}$/);
step(`room ${room.code} created`);

const events = new AbortController();
const updates: string[] = [];
void fetch(`${API}/rooms/${room.code}/events`, { signal: events.signal })
  .then(async (r) => {
    const reader = r.body!.pipeThrough(new TextDecoderStream()).getReader();
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value.includes('event: update')) updates.push(value);
    }
  })
  .catch(() => {});

assert.equal((await call('POST', '/rooms/ZZZZZ/join', players[0])).status, 404);
for (const p of players) assert.equal((await ok('POST', `/rooms/${room.code}/join`, p)).role, 'player');
step('participants joined; an unknown code is rejected');

const players0 = await ok('POST', `/rooms/${room.code}/advance`, host, { from: 'lobby' });
assert.equal(players0.phase, 'answering');
assert.equal(players0.round.world, 'verbal_reasoning');

for (const [i, p] of players.entries()) await ok('POST', `/rooms/${room.code}/answers`, p, { answer: `${i % 2 ? 'creo' : 'pienso'} ${LONG}`, writingTimeMs: 1000 * (i + 1) });
assert.equal((await call('POST', `/rooms/${room.code}/answers`, players[0], { answer: LONG, writingTimeMs: 1 })).status, 409);
step('first turn answered; a second answer in the same turn is rejected');

const revealed = await ok('POST', `/rooms/${room.code}/advance`, host, { from: 'answering' });
assert.equal(revealed.phase, 'revealed');
assert.equal(revealed.round.distribution.mode, 'groups');
assert.equal(revealed.round.distribution.total, 4);
assert.ok(!JSON.stringify(revealed.round.distribution).includes('Ana'), 'the distribution must not carry names');
step('distribution revealed without names');

await ok('POST', `/rooms/${room.code}/advance`, host, { from: 'revealed' });
await ok('POST', `/rooms/${room.code}/answers`, players[0], { keep: true });
for (const p of players.slice(1)) await ok('POST', `/rooms/${room.code}/answers`, p, { answer: `${LONG} ${LONG}`, writingTimeMs: 500 });
const results = await ok('POST', `/rooms/${room.code}/advance`, host, { from: 'second' });
assert.equal(results.phase, 'results');
assert.equal(results.round.summary.answered, 4);
assert.equal(results.round.summary.confirmed, 1);
const mine = await ok('GET', `/rooms/${room.code}`, players[0]);
assert.equal(mine.me.round.second.confirmed, true);
step('second turn with a kept answer, round summary');

const round2 = await ok('POST', `/rooms/${room.code}/advance`, host, { from: 'results' });
assert.equal(round2.round.world, 'science');
assert.equal(round2.participants.filter((p: Json) => p.eliminated).length, 2);
step('tournament cut to the upper half; mixed room alternates worlds');

const finished = await ok('POST', `/rooms/${room.code}/finish`, host);
assert.equal(finished.phase, 'finished');
assert.equal(finished.report.available, true);
assert.ok(finished.report.recommendation.length > 0);
assert.equal((await call('POST', `/rooms/${room.code}/advance`, players[1], { from: 'finished' })).status, 403);
assert.equal((await ok('POST', `/rooms/${room.code}/join`, host)).report.available, true);
assert.equal((await call('POST', `/rooms/${room.code}/join`, await student('Tarde'))).status, 404);
step('room finished with the group report; only the host controls the room; it reopens for its members only');

await new Promise((r) => setTimeout(r, 300));
events.abort();
assert.ok(updates.length > 0, 'the event stream should have sent updates');
step(`event stream sent ${updates.length} updates`);

console.log('\nSmoke test passed.');
