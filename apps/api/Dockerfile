# API image. Build it from the repository root:
#   docker build -f apps/api/Dockerfile -t nivela-api .
#
# The image keeps the workspace layout (`apps/api`, `packages/shared`, `content`) because the
# API reads the exercise bank from `/app/content` and runs `prisma migrate deploy` on start.

FROM node:24-slim AS build
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app
RUN corepack enable

# Dependencies first, so source changes do not reinstall them.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
COPY scripts ./scripts
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
RUN pnpm install --frozen-lockfile --filter @nivela/api...

COPY tsconfig.base.json ./
COPY packages/shared packages/shared
COPY apps/api apps/api
# `prisma generate` reads DATABASE_URL from prisma.config.ts; any well-formed URL works at build time.
RUN DATABASE_URL=postgresql://build:build@localhost:5432/build pnpm --filter @nivela/api build

FROM node:24-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NODE_ENV=production PORT=8080
COPY --from=build /app /app
COPY content content
EXPOSE 8080
WORKDIR /app/apps/api
CMD ["sh", "-c", "node_modules/.bin/prisma migrate deploy && exec node dist/main.js"]
