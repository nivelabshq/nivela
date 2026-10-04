import { BadRequestException, type PipeTransform } from '@nestjs/common';
import { LEVELS, WORLDS, type Level, type World } from '@nivela/shared';

/** Validates a `:world` route parameter. */
export class WorldPipe implements PipeTransform<string, World> {
  transform(value: string): World {
    if (!(WORLDS as readonly string[]).includes(value)) throw new BadRequestException({ message: `Mundo desconocido: ${value}` });
    return value as World;
  }
}

/** Validates a `:level` route parameter. */
export class LevelPipe implements PipeTransform<string, Level> {
  transform(value: string): Level {
    const n = Number(value);
    if (!(LEVELS as readonly number[]).includes(n)) throw new BadRequestException({ message: `Nivel inválido: ${value}` });
    return n as Level;
  }
}
