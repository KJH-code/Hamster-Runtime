/** 파일 하나짜리 HTML: 코드·스타일·그림을 모두 안에 넣는다 → dist-single/HamsterRuntime.html */
import { build } from 'vite';
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';

const OUT = 'dist-single';
rmSync(OUT, { recursive: true, force: true });
await build({
  logLevel: 'warn',
  base: './',
  build: { outDir: join(OUT, 'tmp'), copyPublicDir: false, cssCodeSplit: false, modulePreload: false, rollupOptions: { output: { inlineDynamicImports: true } } },
});
const tmp = join(OUT, 'tmp');
const files = readdirSync(join(tmp, 'assets'));
const text = (end) => files.filter((f) => f.endsWith(end)).map((f) => readFileSync(join(tmp, 'assets', f), 'utf8')).join('\n');
const MIME = { '.webp': 'image/webp', '.json': 'application/json' };
const art = {};
for (const f of readdirSync('public/art')) art[`art/${f}`] = `data:${MIME[extname(f)]};base64,${readFileSync(join('public/art', f)).toString('base64')}`;
let html = readFileSync(join(tmp, 'index.html'), 'utf8');
html = html.replace(/<script type="module"[^>]*><\/script>\s*/g, '').replace(/<link rel="stylesheet"[^>]*href="\.\/assets[^>]*>\s*/g, '');
const safe = (s) => s.replaceAll('</script', '<\\/script');
html = html.replace('</head>', () => `<style>${text('.css')}</style>\n</head>`);
html = html.replace('</body>', () => `<script>globalThis.__ART=${JSON.stringify(art)}</script>\n<script type="module">${safe(text('.js'))}</script>\n</body>`);
mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, 'HamsterRuntime.html'), html);
rmSync(tmp, { recursive: true, force: true });
console.log(`${OUT}/HamsterRuntime.html ${(html.length / 1024 / 1024).toFixed(1)}MB`);
