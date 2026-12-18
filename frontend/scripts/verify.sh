#!/usr/bin/env bash
set -euo pipefail

if [ ! -f package.json ]; then
  echo "error: run scripts/verify.sh from the frontend/ directory" >&2
  exit 1
fi

echo "==> [frontend] prettier format check"
pnpm format:check

echo "==> [frontend] eslint (zero warnings)"
pnpm lint

echo "==> [frontend] vue-tsc strict typecheck"
pnpm typecheck

echo "==> [frontend] vitest suite + coverage"
if find src/domain -maxdepth 2 -name '*.ts' ! -name '*.test.ts' ! -name '*.d.ts' 2>/dev/null | grep -q .; then
  pnpm test:coverage
else
  pnpm test
fi

echo "==> [frontend] vite production build"
pnpm build

echo "==> [frontend] ALL CHECKS PASSED"
