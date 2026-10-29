// Builds dist/ for Cloudflare Pages (advanced mode): static assets from public/ plus the
// Worker bundled to dist/_worker.js. Bindings (DB) and variables are configured on the
// Pages project in the Cloudflare dashboard.
//
// On Cloudflare's production build (CF_PAGES_BRANCH=main) pending D1 migrations are applied
// first, when CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID are set as build variables.
import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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
  entryPoints: ['src/client/player.ts'],
  outfile: 'dist/player.js',
  bundle: true,
  format: 'esm',
  target: 'es2022',
  minify: true,
});

// Cache-bust: stamp a content hash on asset URLs so browsers never pair new HTML with stale CSS/JS.
const hash = (f) => createHash('sha256').update(readFileSync(f)).digest('hex').slice(0, 10);
// Modules imported by app.js are stamped first, so app.js's own hash covers them.
let app = readFileSync('dist/app.js', 'utf8');
for (const mod of ['bandcamp.js', 'player.js']) {
  app = app.replaceAll(`'./${mod}'`, `'./${mod}?v=${hash(`dist/${mod}`)}'`);
}
writeFileSync('dist/app.js', app);
let html = readFileSync('dist/index.html', 'utf8');
for (const asset of ['styles.css', 'app.js']) {
  html = html.replaceAll(`"/${asset}"`, `"/${asset}?v=${hash(`dist/${asset}`)}"`);
}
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
