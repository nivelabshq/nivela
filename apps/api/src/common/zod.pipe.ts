import { BadRequestException, type PipeTransform } from '@nestjs/common';
import type { ApiError } from '@nivela/shared';
import type { z } from 'zod';

/** Validates a request body with a Zod schema and answers 400 with an {@link ApiError}. */
export class ZodPipe<T extends z.ZodType> implements PipeTransform<unknown, z.infer<T>> {
  constructor(private readonly schema: T) {}

  transform(value: unknown): z.infer<T> {
    const parsed = this.schema.safeParse(value);
    if (!parsed.success) {
      const body: ApiError = {
        message: parsed.error.issues[0]?.message ?? 'Datos inválidos',
        errors: parsed.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message })),
      };
      throw new BadRequestException(body);
    }
    return parsed.data;
  }
}
