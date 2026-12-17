#!/usr/bin/env bash
set -euo pipefail

echo "==> [frontend] prettier format check"
pnpm format:check

echo "==> [frontend] eslint (zero warnings)"
pnpm lint

echo "==> [frontend] vue-tsc strict typecheck"
pnpm typecheck

echo "==> [frontend] vitest suite + coverage"
if find src/domain -maxdepth 2 -name '*.ts' ! -name '*.test.ts' 2>/dev/null | grep -q .; then
  pnpm test:coverage
else
  pnpm test
fi

echo "==> [frontend] vite production build"
pnpm build

echo "==> [frontend] ALL CHECKS PASSED"
