import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const DEFAULT_BANK_DIR = fileURLToPath(new URL('../../../content', import.meta.url));

const envSchema = z
  .object({
    DATABASE_URL: z.string().url(),
    PORT: z.coerce.number().int().default(4712),
    /** Origins allowed by CORS, comma-separated. */
    WEB_ORIGIN: z.string().default('http://localhost:4710'),
    /** Token for the team-only endpoints (CSV export, grading lab). */
    ADMIN_TOKEN: z.string().min(16, 'ADMIN_TOKEN must be at least 16 characters long'),
    BANK_DIR: z.string().default(DEFAULT_BANK_DIR),
    /** Development only: also serve exercises pending review. Never enable in production. */
    BANK_INCLUDE_PENDING: z
      .enum(['true', 'false'])
      .default('false')
      .transform((v) => v === 'true'),

    /** `openai`: cloud model · `local`: Ollama / LM Studio · `fake`: deterministic, for tests. */
    GRADER: z.enum(['openai', 'local', 'fake']).default('fake'),
    GRADER_TIMEOUT_MS: z.coerce.number().int().positive().default(45_000),

    OPENAI_API_KEY: z.string().optional(),
    OPENAI_MODEL: z.string().default('gpt-6-luna'),
    OPENAI_REASONING_EFFORT: z.enum(['none', 'minimal', 'low', 'medium', 'high']).default('low'),

    /** Ollama: `http://localhost:11434/v1` · LM Studio: `http://localhost:1234/v1` */
    LOCAL_BASE_URL: z.string().url().default('http://localhost:11434/v1'),
    LOCAL_MODEL: z.string().default('gemma4:e4b'),
    /** `none` disables the local model's reasoning, which is much faster on a laptop. */
    LOCAL_REASONING_EFFORT: z.enum(['none', 'low', 'medium', 'high']).optional(),
  })
  .superRefine((env, ctx) => {
    if (env.GRADER === 'openai' && !env.OPENAI_API_KEY) {
      ctx.addIssue({ code: 'custom', path: ['OPENAI_API_KEY'], message: 'GRADER=openai requires OPENAI_API_KEY' });
    }
  });

export type Env = z.infer<typeof envSchema>;

/**
 * Validates the environment variables.
 *
 * @throws With the full list of invalid variables.
 */
export function readEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const detail = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid environment variables:\n${detail}`);
  }
  return parsed.data;
}

/** Injection token for the validated {@link Env}. */
export const ENV = Symbol('ENV');
