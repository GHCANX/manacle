// Builds dist/ for Cloudflare Pages (advanced mode): static assets from public/ plus the
// Worker bundled to dist/_worker.js. Bindings (DB) and variables are configured on the
// Pages project in the Cloudflare dashboard.
//
// On Cloudflare's production build (CF_PAGES_BRANCH=main) pending D1 migrations are applied
// first, when CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID are set as build variables.
import { execSync } from 'node:child_process';
import { cpSync, rmSync } from 'node:fs';
import { build } from 'esbuild';

const run = (cmd) => execSync(cmd, { stdio: 'inherit' });

if (process.env.CF_PAGES_BRANCH === 'main') {
  if (process.env.CLOUDFLARE_API_TOKEN) {
    run('npx wrangler d1 migrations apply DB --remote');
  } else {
    console.warn('CLOUDFLARE_API_TOKEN not set; skipping remote D1 migrations.');
  }
}

rmSync('dist', { recursive: true, force: true });
cpSync('public', 'dist', { recursive: true });
await build({
  entryPoints: ['src/index.ts'],
  outfile: 'dist/_worker.js',
  bundle: true,
  format: 'esm',
  platform: 'neutral',
  target: 'es2022',
  minify: true,
});
console.log('Built dist/ (static assets + _worker.js)');
