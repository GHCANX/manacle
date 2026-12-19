// Builds dist/ for Cloudflare Pages (advanced mode): static assets from public/ plus the
// Worker bundled to dist/_worker.js. Bindings (DB) and variables are configured on the
// Pages project in the Cloudflare dashboard.
//
// On Cloudflare's production build (CF_PAGES_BRANCH=main) pending D1 migrations are applied
// first, when CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID are set as build variables.
import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { zipSync } from './zip.mjs';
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

// Cache-bust: content hashes for asset URLs, so browsers never pair new HTML with stale JS or
// keep an edited image under its old URL.
const hash = (f) => createHash('sha256').update(readFileSync(f)).digest('hex').slice(0, 10);
const imageVersions = Object.fromEntries(readdirSync('dist/images', { recursive: true, withFileTypes: true })
  .filter((d) => d.isFile())
  .map((d) => {
    const file = `${d.parentPath}/${d.name}`;
    return [`/${file.slice('dist/'.length)}`, hash(file)];
  }));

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
  // Read by versioned() in src/client/player.ts.
  define: { __IMAGE_VERSIONS__: JSON.stringify(imageVersions) },
  plugins: [{
    name: 'player-ts',
    setup(b) {
      b.onResolve({ filter: /^\.\/player\.js$/ }, () => ({ path: resolve('src/client/player.ts') }));
    },
  }],
});

// app.js's own imports are now inside it; don't also ship them as separate files.
rmSync('dist/bandcamp.js');

let html = readFileSync('dist/index.html', 'utf8');
html = html.replaceAll('"/app.js"', `"/app.js?v=${hash('dist/app.js')}"`);
// Image URLs in src="…" and srcset candidates ("<url> 600w"); og:image keeps its plain URL.
html = html.replace(/(?<=src="|srcset="|, )(\/images\/[^"\s,]+)(?=[\s"])/g,
  (url) => (imageVersions[url] ? `${url}?v=${imageVersions[url]}` : url));
// Inline the (small) stylesheet so it doesn't block first render on a separate request.
const css = readFileSync('dist/styles.css', 'utf8');
html = html.replace('<link rel="stylesheet" href="/styles.css">', () => `<style>${css}</style>`);
if (!html.includes('<style>')) throw new Error('styles.css link not found in index.html');
// Press kit: every file in press-kit/ zipped into /downloads/manacle-press-kit.zip, linked from the Gallery.
// Until there are photos, the zip holds a short "coming soon" note so the link already works.
const kit = existsSync('press-kit') ? readdirSync('press-kit').filter((f) => !f.startsWith('.') && f !== 'README.md').sort() : [];
const kitFiles = kit.length
  ? kit.map((f) => ({ name: `MANACLE press kit/${f}`, data: readFileSync(`press-kit/${f}`) }))
  : [{ name: 'MANACLE press kit/README.txt',
    data: Buffer.from('The MANACLE press kit (photos, logo and bio) is coming soon.\r\nFor press and booking, write to manacle@manacle.net.\r\n') }];
mkdirSync('dist/downloads', { recursive: true });
writeFileSync('dist/downloads/manacle-press-kit.zip', zipSync(kitFiles));
if (!html.includes('id="press-kit" href="/downloads/manacle-press-kit.zip"')) throw new Error('press kit link not found in index.html');
html = html.replace('id="press-kit" href="/downloads/manacle-press-kit.zip"',
  `id="press-kit" href="/downloads/manacle-press-kit.zip?v=${hash('dist/downloads/manacle-press-kit.zip')}"`);
console.log(kit.length ? `Press kit: ${kit.length} file(s)` : 'Press kit: no photos yet (zip holds a coming-soon note)');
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
