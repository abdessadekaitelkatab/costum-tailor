#!/usr/bin/env bash
# Builds a self-contained copy of the web app (no pnpm workspace) for hosts that
# deploy one folder with npm, e.g. Hostinger "Web App". Output: $1 (default ./hostinger-out)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="${1:-$ROOT/hostinger-out}"
rm -rf "$OUT" && mkdir -p "$OUT"
( cd "$ROOT/apps/web" && tar --exclude=node_modules --exclude=.next --exclude='.env*' --exclude='*.tsbuildinfo' -cf - . ) | ( cd "$OUT" && tar -xf - )
cp "$ROOT/apps/web/.env.example" "$OUT/.env.example"
mkdir -p "$OUT/shared" && cp -r "$ROOT/packages/shared/src" "$OUT/shared/src" && rm -f "$OUT/shared/src/"*.test.ts
node - "$OUT" <<'JS'
const fs = require('fs'), path = require('path'), out = process.argv[2];
const pkgPath = path.join(out, 'package.json'), pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
delete pkg.dependencies['@ct/shared'];
pkg.name = 'costum-tailor-web';
pkg.engines = { node: '>=20' };
pkg.scripts = { 'build:ci': 'next build', build: "node -e \"require('fs').existsSync('.next/BUILD_ID')||process.exit(1)\" && echo 'Using the build made in GitHub Actions'", start: 'next start' };
fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n');
const tsPath = path.join(out, 'tsconfig.json'), ts = JSON.parse(fs.readFileSync(tsPath, 'utf8'));
ts.compilerOptions.paths = { ...(ts.compilerOptions.paths || {}), '@ct/shared': ['./shared/src/index.ts'] };
fs.writeFileSync(tsPath, JSON.stringify(ts, null, 2) + '\n');
fs.writeFileSync(path.join(out, 'README.md'), '# COSTUM TAILOR web (generated)\n\nGenerated from `main` by `scripts/make-hostinger-bundle.sh`. Do not edit here: change `main` instead.\nHostinger: framework Next.js, root `/`, package manager npm, Node 20+, env vars NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, NEXT_PUBLIC_SITE_URL.\n');
fs.writeFileSync(path.join(out, '.gitignore'), '/node_modules\n.next/cache\n.env*\n!.env.example\n*.tsbuildinfo\n');
// Plain-JS config: some hosts (old glibc) cannot load the native SWC binary that compiles next.config.ts.
fs.rmSync(path.join(out, 'next.config.ts'));
fs.writeFileSync(path.join(out, 'next.config.mjs'), `const supabaseHost = process.env.NEXT_PUBLIC_SUPABASE_URL ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname : 'example.supabase.co';
/** @type {import('next').NextConfig} */
const config = {
  output: 'standalone',
  images: { unoptimized: true, remotePatterns: [{ protocol: 'https', hostname: supabaseHost, pathname: '/storage/v1/object/public/**' }] },
  poweredByHeader: false,
  async headers() {
    return [{ source: '/:path*', headers: [
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      { key: 'X-Frame-Options', value: 'DENY' },
      { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
    ] }];
  },
};
export default config;
`);
JS
echo "bundle ready: $OUT"
