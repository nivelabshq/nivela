import { Module } from '@nestjs/common';
import { ENV, type Env } from '../config.js';
import { FakeGrader, GRADER, OpenAiCompatibleGrader, type Grader } from './grader.js';
import { GradingService } from './grading.service.js';

/** Builds the grader selected by the `GRADER` environment variable. */
function createGrader(env: Env): Grader {
  switch (env.GRADER) {
    case 'openai':
      return new OpenAiCompatibleGrader({
        provider: 'openai',
        model: env.OPENAI_MODEL,
        apiKey: env.OPENAI_API_KEY!,
        reasoningEffort: env.OPENAI_REASONING_EFFORT,
      });
    case 'local':
      return new OpenAiCompatibleGrader({
        provider: 'local',
        model: env.LOCAL_MODEL,
        apiKey: 'local',
        baseURL: env.LOCAL_BASE_URL,
        temperature: 0,
        ...(env.LOCAL_REASONING_EFFORT ? { reasoningEffort: env.LOCAL_REASONING_EFFORT } : {}),
      });
    case 'fake':
      return new FakeGrader();
  }
}

@Module({
  providers: [{ provide: GRADER, useFactory: createGrader, inject: [ENV] }, GradingService],
  exports: [GradingService],
})
export class GradingModule {}
