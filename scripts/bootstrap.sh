#!/usr/bin/env bash
# Tuckaway Town bootstrap. Creates the project scaffold from nothing.
# Usage: bash bootstrap.sh [target-dir]   (default: ./tuckaway-town)
set -euo pipefail

DIR="${1:-tuckaway-town}"
command -v node >/dev/null || { echo "Node 20+ is required"; exit 1; }
command -v pnpm >/dev/null || { echo "pnpm is required: npm i -g pnpm"; exit 1; }

mkdir -p "$DIR"/{src,tests,scripts,public}
cd "$DIR"

cat > package.json <<'JSON'
{
  "name": "tuckaway-town",
  "private": true,
  "version": "0.1.0",
  "type": "module",
  "engines": { "node": ">=20" },
  "scripts": {
    "dev": "vite",
    "typecheck": "tsc --noEmit",
    "test": "vitest run",
    "build": "tsc --noEmit && vite build",
    "build:single": "tsc --noEmit && SINGLE=1 vite build --outDir dist-single",
    "preview": "vite preview",
    "start": "vite preview --host 0.0.0.0 --port ${PORT:-4173}",
    "e2e": "node scripts/e2e.mjs"
  }
}
JSON

cat > tsconfig.json <<'JSON'
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "strict": true,
    "noUncheckedIndexedAccess": false,
    "noImplicitOverride": true,
    "noFallthroughCasesInSwitch": true,
    "isolatedModules": true,
    "skipLibCheck": true,
    "noEmit": true,
    "types": ["vite/client", "node"]
  },
  "include": ["src", "tests", "vite.config.ts"]
}
JSON

cat > vite.config.ts <<'TS'
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// SINGLE=1 inlines all JS and CSS into one index.html (for sharing as one file).
export default defineConfig({
  plugins: process.env.SINGLE ? [viteSingleFile()] : [],
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
  preview: { allowedHosts: true },
});
TS

cat > .gitignore <<'EOF'
node_modules
dist
dist-single
.env
.env.local
.DS_Store
*.log
shots
EOF

cat > .env.example <<'EOF'
# No secrets are needed. The game runs fully in the browser.
# PORT is read by `pnpm start` (Railway sets it for you).
PORT=4173
EOF

cat > railway.json <<'JSON'
{
  "$schema": "https://railway.com/railway.schema.json",
  "build": { "builder": "NIXPACKS", "buildCommand": "pnpm install --frozen-lockfile && pnpm build" },
  "deploy": { "startCommand": "pnpm start", "restartPolicyType": "ON_FAILURE" }
}
JSON

[ -f .env ] || cp .env.example .env

pnpm add three @fontsource/baloo-2 @fontsource/nunito
pnpm add -D typescript vite vite-plugin-singlefile vitest @types/three @types/node playwright-core

echo
echo "Scaffold ready in $DIR. Next: add the src/ files, then run: pnpm dev"
