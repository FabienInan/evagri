# syntax=docker/dockerfile:1
# Image de production EVAGRI. Trois cibles :
#   runner   : l'application (serveur Next.js standalone), c'est l'image qui tourne en continu ;
#   migrator : prisma migrate deploy et seed, lancés une fois à chaque mise en production ;
#   builder  : étape intermédiaire qui compile l'application.
FROM node:22-bookworm-slim AS base
ENV NEXT_TELEMETRY_DISABLED=1
# OpenSSL : Prisma CLI (migrate) ne détecte pas la version de libssl sans lui.
RUN apt-get update \
 && apt-get install -y --no-install-recommends openssl ca-certificates \
 && rm -rf /var/lib/apt/lists/*

FROM base AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM base AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# Le build Next tient sur 4 Go de RAM avec une limite explicite (le VPS n'a pas de marge).
ENV NODE_OPTIONS=--max-old-space-size=3072
RUN npx prisma generate && npm run build

# Migrations et seed : garde les devDependencies (prisma CLI, tsx) pour exécuter les scripts.
FROM builder AS migrator
ENV NODE_ENV=development
CMD ["npx", "prisma", "migrate", "deploy"]

FROM base AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV HOSTNAME=0.0.0.0
ENV PORT=3000
RUN groupadd --system --gid 1001 nodejs \
 && useradd --system --uid 1001 --gid nodejs nextjs
COPY --from=builder /app/public ./public
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static
# Les PDF d'actes sont écrits sous /app/uploads (process.cwd()) : le dossier doit exister et appartenir
# à nextjs. Le volume nommé monté dessus en hérite au premier usage.
RUN mkdir -p /app/uploads && chown -R nextjs:nodejs /app/uploads
USER nextjs
EXPOSE 3000
CMD ["node", "server.js"]
