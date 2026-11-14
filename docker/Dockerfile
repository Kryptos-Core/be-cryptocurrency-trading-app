# ============================================================
# Single Dockerfile cho cả development và staging.
#
# Multi-stage build:
#   stage 1: build TypeScript -> dist/ (cài đủ dev deps)
#   stage 2: lean runtime (chỉ prod deps + dist + non-root user)
#
# NODE_ENV runtime truyền qua compose `environment:` (development bật Swagger UI
# + auto-migration; production thì không).
# KHÔNG bake secrets vào image — tất cả qua env_file.
# ============================================================

# ── stage 1: build ────────────────────────────────────────
FROM node:24.15.0-alpine AS builder
WORKDIR /app

# Build tools cho native deps
RUN apk add --no-cache python3 make g++

# Cache layer cho npm ci
COPY package*.json tsconfig*.json ./
RUN npm ci --legacy-peer-deps

COPY src ./src
COPY scripts ./scripts
RUN npm run build && npx tsc-alias -p tsconfig.build.json

# ── stage 2: runtime (lean) ──────────────────────────────
FROM node:24.15.0-alpine
WORKDIR /app

# Upgrade npm to 12 (node:24.15.0 ships with npm 11).
RUN npm install -g npm@12.0.2

# wget cho healthcheck
RUN apk add --no-cache wget

# Chỉ copy prod deps
COPY package*.json ./
RUN npm ci --omit=dev --legacy-peer-deps && npm cache clean --force

# Copy dist từ builder
COPY --from=builder /app/dist ./dist

# Migration SQL + drizzle-kit metadata (meta/_journal.json, snapshots).
# Runner đọc MIGRATIONS_FOLDER = path.resolve(__dirname, '../../drizzle')
# → với __dirname = /app/dist/seed thì trỏ đúng vào /app/drizzle.
COPY drizzle ./drizzle

# Non-root user (uid 1001) cho security baseline
RUN mkdir -p logs seed && \
    addgroup -g 1001 nodejs && \
    adduser -S -u 1001 -G nodejs nestjs && \
    chown -R nestjs:nodejs /app
USER nestjs

ENV PORT=3000 HOST=0.0.0.0
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=10s --start-period=90s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider http://127.0.0.1:3000/api/v1/health/ready || exit 1

CMD ["node", "dist/main.js"]
