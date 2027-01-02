#!/bin/sh
# Rebuilds ../glass.js. Needs Node: npx esbuild (no other package).
cd "$(dirname "$0")" && npx --yes esbuild@0.28.2 index.tsx --bundle --minify --target=es2020 --format=iife --alias:react=./react.ts --jsx=transform --jsx-factory=h --jsx-fragment=Fragment --inject:./react.ts --legal-comments=none \
  --banner:js="/* Liquid Glass UI (c) 2026 Bilal Abdullah Gürşen, MIT: https://github.com/bilalgursen/liquid-glass - licence: Assets/site/glass-src/kit/LICENSE */" --outfile=../glass.js
