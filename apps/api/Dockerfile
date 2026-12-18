# Pitchside API. Build from the repository root:
#   docker build -f apps/api/Dockerfile -t pitchside-api .
# Full Debian image: it already has OpenSSL, which Prisma's engine needs.
FROM node:22-bookworm AS build
RUN corepack enable
WORKDIR /app
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json tsconfig.base.json ./
COPY packages/core/package.json packages/core/
COPY apps/api/package.json apps/api/
COPY apps/api/prisma apps/api/prisma
RUN pnpm install --frozen-lockfile --filter @pitchside/api... --config.node-linker=hoisted
COPY packages/core packages/core
COPY apps/api apps/api
RUN pnpm --filter @pitchside/core build && pnpm --filter @pitchside/api build \
 && pnpm --filter @pitchside/api deploy --prod --legacy /out \
 && cp -r apps/api/dist apps/api/prisma /out/ \
 && cd /out && npx prisma generate

FROM node:22-bookworm
WORKDIR /app
ENV NODE_ENV=production PORT=4000
COPY --from=build /out ./
USER node
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s CMD node -e "fetch('http://127.0.0.1:4000/v1/config').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
# Apply pending migrations, then start. Run with `docker run --init` (or compose `init: true`) so signals reach Node.
# Run one replica with INGEST_ENABLED=true and the rest with false.
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/main.js"]
