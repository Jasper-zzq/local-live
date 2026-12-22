#!/bin/sh
# Prepare an offline Docker context on a Mac or Linux development machine.
set -eu
cd "$(dirname "$0")/.."
pnpm build
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
cp package.json pnpm-lock.yaml pnpm-workspace.yaml "$stage/"
pnpm --dir "$stage" install --prod --frozen-lockfile --ignore-scripts --prefer-offline
if find "$stage/node_modules" -name '*.node' -print -quit | grep -q .; then
  echo "Native dependencies detected. Build these dependencies for the container platform first." >&2
  exit 1
fi
pnpm exec tsc --target ES2022 --module ESNext --moduleResolution Bundler --strict \
  --esModuleInterop --skipLibCheck --types node --rootDir . --outDir "$stage" server/start.ts
cp scripts/setup-login.mjs "$stage/server/"
cp -R dist vendor "$stage/"
COPYFILE_DISABLE=1 tar -czf deploy/music-runtime.tar.gz -C "$stage" \
  --no-xattrs --exclude=.DS_Store --exclude=.package-map.json --exclude=.modules.yaml --exclude=.pnpm-workspace-state-v1.json \
  package.json server shared dist vendor node_modules
