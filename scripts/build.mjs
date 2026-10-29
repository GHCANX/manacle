// Builds dist/ for Cloudflare Pages (advanced mode): static assets from public/ plus the
// Worker bundled to dist/_worker.js. Bindings (DB) and variables are configured on the
// Pages project in the Cloudflare dashboard.
//
// On Cloudflare's production build (CF_PAGES_BRANCH=main) pending D1 migrations are applied
// first, when CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID are set as build variables.
import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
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

// Bundle app.js with its imports into one file, so the browser has no module chain to walk.
// './player.js' resolves to the TypeScript source.
await build({
  entryPoints: ['public/app.js'],
  outfile: 'dist/app.js',
  allowOverwrite: true,
  bundle: true,
  format: 'esm',
  target: 'es2022',
  minify: true,
  plugins: [{
    name: 'player-ts',
    setup(b) {
      b.onResolve({ filter: /^\.\/player\.js$/ }, () => ({ path: resolve('src/client/player.ts') }));
    },
  }],
});

// Cache-bust: stamp a content hash on asset URLs so browsers never pair new HTML with stale JS.
const hash = (f) => createHash('sha256').update(readFileSync(f)).digest('hex').slice(0, 10);
let html = readFileSync('dist/index.html', 'utf8');
html = html.replaceAll('"/app.js"', `"/app.js?v=${hash('dist/app.js')}"`);
// Inline the (small) stylesheet so it doesn't block first render on a separate request.
const css = readFileSync('dist/styles.css', 'utf8');
html = html.replace('<link rel="stylesheet" href="/styles.css">', () => `<style>${css}</style>`);
if (!html.includes('<style>')) throw new Error('styles.css link not found in index.html');
writeFileSync('dist/index.html', html);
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
