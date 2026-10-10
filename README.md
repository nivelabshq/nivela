# Nivela

Adaptive training for the Peruvian university admission exam: three worlds (verbal reasoning, science, math reasoning) of short items answered in one line, with immediate feedback. A playful sky of low-poly islands built with Three.js.

## Language conventions

- **Code, docs and commits**: English. Comments use TSDoc on declarations; a short `//` inside a function only when a step is not obvious.
- **Everything the student sees**: Spanish. That includes UI copy, URLs (`/razonamiento-verbal/ubicacion`), exercise content and the grading prompt.

## Structure

| Folder | What it is |
|---|---|
| `apps/web` | Frontend: Vite + React + Tailwind, React Three Fiber for the 3D scenes, Motion for animations; installable as a PWA. Deployed to Vercel |
| `apps/api` | Backend: NestJS + Prisma + Postgres. Deployed to Azure Container Apps |
| `infra/azure` | Scripts that bring the API up on Azure and take it down |
| `packages/shared` | Shared by web and API: schemas, HTTP contract types and domain logic (scoring, placement test, progression) |
| `content` | The exercise bank, one JSON file per exercise. See [content/README.md](content/README.md) |

## Requirements

- Node **24.15 or later**
- pnpm **11.9.0**: `corepack enable` installs it from the `packageManager` field in `package.json`
- Docker, for the local database

**Only pnpm is allowed.** `npm install` and `yarn` fail on purpose before installing anything. On top of that, `pnpm-workspace.yaml` enforces three safety rules:

- `minimumReleaseAge: 10080`: only versions published at least 7 days ago are installed.
- `engineStrict: true`: installation fails if a package is not compatible with your Node version.
- `ignoreScripts: true`: no script runs on install. That is why `prisma generate` runs explicitly in the `dev` and `build` scripts.

## Getting started

```bash
corepack enable
pnpm install
docker compose up -d
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env
```

Fill in `ADMIN_TOKEN` in `apps/api/.env` (generate one with `openssl rand -hex 24`) and set `BANK_INCLUDE_PENDING=true` while the exercises are not approved yet. Then:

```bash
pnpm --filter @nivela/api migrate:dev
pnpm dev
```

The web app runs at http://localhost:4710 and the API at http://localhost:4712.

## Data model

Postgres, managed with Prisma. **Naming**: tables are plural snake_case (`level_sessions`), columns snake_case (`student_id`), enum types snake_case (`attempt_status`). The Prisma schema maps them with `@@map` / `@map`, so TypeScript keeps camelCase.

| Table | Holds |
|---|---|
| `students` | Nickname, avatar (cat, dog or rabbit) and hash of the device token (HU-10) |
| `exercises` | Identity of each bank exercise: world, level, type and pointer to its current version |
| `exercise_versions` | Immutable content of an item (stimulus, question, reference answer) and its review state. Editing an item creates a new version |
| `exercise_criteria` | Rubric criteria of a version, with weight |
| `exercise_common_mistakes` | Predictable misreadings of a version |
| `placement_tests` | One per student and world: current exercise and assigned level. The staircase state is replayed from its attempts |
| `level_sessions` | One pass through a level: average, passed, level it unlocked |
| `level_session_exercises` | The ordered exercises of a session |
| `level_progress` | Best result per level. A deliberate cache of `level_sessions`, updated in the same transaction that closes a session |
| `attempts` | Every submitted answer, pointing to the exact exercise version graded (HT-02) |
| `attempt_verdicts` | The grader's verdict and evidence for each criterion of an attempt (basis of OE-3) |

The migration adds `CHECK` constraints Prisma cannot express: score and level ranges, an attempt belongs to exactly one placement test or session matching its context, and a graded attempt always has a score and band.

## The grader

The API grades answers with the grader selected by `GRADER` in `apps/api/.env`:

| Value | Use |
|---|---|
| `fake` | UI work and tests. Calls no model: scores by answer length. An answer containing `#fail` simulates a grader outage |
| `local` | Ollama or LM Studio (`LOCAL_BASE_URL`, `LOCAL_MODEL`). With `LOCAL_REASONING_EFFORT=none` it answers in 5–15 s on a MacBook M4 |
| `openai` | Production and calibration: `OPENAI_API_KEY` and `OPENAI_MODEL` (defaults to `gpt-6-luna`) |

The model does not assign the score: it judges each rubric criterion as `meets`, `partial` or `missing`, and the system computes the score from the exercise weights. The band the student sees comes from the verdicts, not from a score threshold: **correct** only when every criterion is met, **almost** when nothing is missing but something is partial, **partial** when something is achieved but a criterion is missing, **incorrect** otherwise. Only a correct answer counts as a hit in the placement test. **Calibrate the rubric and prompt with the production model**, not the local one: a small model grades differently.

## Student flow

Pick a character and a nickname → world selector (three islands and a locked "coming soon" one) → the first time in a world, its 8-item placement test → the world's level map, four platforms over its island → sessions of 10 short items, each with an immediate feedback card.

The 3D scenes (avatar picker, world selector, level map) are code-built low-poly models: no model files to download. The exercise screen stays 2D over a blurred island so reading is never competing with the scene. Sound effects are synthesized with the Web Audio API and can be muted; animations respect the system "reduce motion" setting.

## Team lab

`/lab` (with the `ADMIN_TOKEN`) lets the team try answers against any exercise, pending ones included, see the verdict per criterion, and download every attempt as CSV for the AI–human agreement study (OE-3).

## Commands

| Command | What it does |
|---|---|
| `pnpm dev` | Runs shared, API and web in development mode |
| `pnpm test` | Tests for shared and the API |
| `pnpm typecheck` | Type-checks the whole monorepo |
| `pnpm bank:validate` | Validates the bank and prints coverage |
| `pnpm bank:approve <id> --reviewer "Name"` | Approves an exercise |
| `pnpm bank:reject <id> --reviewer "Name" --notes "Reason"` | Rejects an exercise |

## Deployment

**API on Azure.** `infra/azure/up.sh` creates a Container App for the API (image built from `apps/api/Dockerfile`, which runs the migrations on start), a PostgreSQL Flexible Server and a container registry, and prints the API URL. `infra/azure/down.sh` backs the database up to `infra/azure/backups/` and deletes the paid resources; the next `up.sh` restores the latest backup. The Container Apps environment is kept, so the API URL does not change between runs.

Before the first run, copy `infra/azure/env.example` to `infra/azure/.env.azure` (ignored by git) and fill in `OPENAI_API_KEY`. The script generates `ADMIN_TOKEN` and the database password and stores them in that file. It needs the Azure CLI signed in and Docker running. `BANK_INCLUDE_PENDING=true` is a temporary setting until the team approves the bank.

**Web on Vercel.** *Root Directory*: `apps/web`. Set `VITE_API_URL` to the API URL printed by `up.sh` and `ENABLE_EXPERIMENTAL_COREPACK=1`, so Vercel uses the pnpm version pinned in `package.json`. `vercel.json` already rewrites every route to the app.
