// Copies static assets into dist/. Pages Functions in /functions are bundled by Wrangler at deploy.
import { cpSync, rmSync } from 'node:fs';

rmSync('dist', { recursive: true, force: true });
cpSync('public', 'dist', { recursive: true });
console.log('Built static assets -> dist/');
