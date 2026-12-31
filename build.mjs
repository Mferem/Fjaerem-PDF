import { build } from 'esbuild'; import fs from 'fs';
const S = 'design/', b64 = f => fs.readFileSync(f).toString('base64'), read = f => fs.readFileSync(f, 'utf8');
const icon = n => read(`node_modules/lucide-static/icons/${n}.svg`).replace(/<!--.*?-->/gs, '').replace(/<svg[^>]*>/s, '<svg class="i" viewBox="0 0 24 24" aria-hidden="true">').replace(/\s*\n\s*/g, '');
const js = read('src/app.js'), used = [...new Set([...js.matchAll(/'([a-z]+(?:-[a-z0-9]+)*)'/g)].map(m => m[1]))].filter(n => fs.existsSync(`node_modules/lucide-static/icons/${n}.svg`));
const sd = 'node_modules/pdfjs-dist/standard_fonts/', plug = { name: 'a', setup(b) {
  b.onResolve({ filter: /\?text$/ }, a => ({ path: a.path, namespace: 't' })); b.onLoad({ filter: /.*/, namespace: 't' }, a => ({ contents: read(a.path.replace('../', '').replace('?text', '')), loader: 'text' }));
  b.onResolve({ filter: /^virtual:/ }, a => ({ path: a.path, namespace: 'v' })); b.onLoad({ filter: /.*/, namespace: 'v' }, () => ({ loader: 'js', contents: `const B=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));export const STD={${fs.readdirSync(sd).filter(f => /pfb|ttf/.test(f)).map(f => `"${f}":B("${b64(sd + f)}")`)}};export const ICON=${JSON.stringify(Object.fromEntries(used.map(n => [n, icon(n)])))};export const UIFONT=B("${b64('node_modules/@fontsource-variable/schibsted-grotesk/files/schibsted-grotesk-latin-wght-normal.woff2')}");` })); } };
const r = await build({ entryPoints: ['src/app.js'], bundle: true, minify: true, format: 'esm', target: ['chrome100', 'safari16'], write: false, plugins: [plug], charset: 'utf8', external: ['canvas', 'fs', 'http', 'https', 'url', 'path', 'module'], logLevel: 'warning' });
const css = read(S + 'fjaerem.css').split('/* Topplinja')[0].replace(/body \{[^}]*\}|h1, h2[^}]*\}|a \{[^}]*\}/g, '') + read('src/app.css');
const V = { VER: JSON.parse(read('desk/package.json')).version, CSS: css, JS: r.outputFiles[0].text.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--').replace(/\ufffd/g, '\\ufffd'), ICON32: 'data:image/png;base64,' + b64(S + 'app-ikon-32.png'), ICON64: 'data:image/png;base64,' + b64(S + 'app-ikon-64.png'), NAVN_L: 'data:image/svg+xml;base64,' + b64(S + 'navn-farge.svg'), NAVN_M: 'data:image/svg+xml;base64,' + b64(S + 'navn-mork-bakgrunn.svg') };
fs.mkdirSync('dist', { recursive: true });
fs.writeFileSync('dist/index.html', read('src/index.html').replace(/%i:([a-z0-9-]+)%/g, (_, n) => icon(n)).replace(/%([A-Z_0-9]+)%/g, (_, k) => V[k]));
console.log((fs.statSync('dist/index.html').size / 1e6).toFixed(2) + ' MB');

const nm = 'node_modules/', js2 = f => JSON.stringify(read(f)).replace(/\ufffd/g, '\\ufffd');
fs.writeFileSync('dist/ocr.js', `window.FJOCR={core:${js2(nm + 'tesseract.js-core/tesseract-core-simd-lstm.wasm.js')},worker:${js2(nm + 'tesseract.js/dist/worker.min.js')},lang:"${b64(nm + '@tesseract.js-data/nor/4.0.0_best_int/nor.traineddata.gz')}"};`);
for (const f of ['index.html', 'ocr.js']) fs.copyFileSync('dist/' + f, 'desk/' + f);

// Nettapp for mobil: dist/web legges ut på GitHub Pages
const { createHash } = await import('crypto'), hash = f => createHash('sha256').update(fs.readFileSync(f)).digest('hex').slice(0, 12);
fs.rmSync('dist/web', { recursive: true, force: true }); fs.cpSync('web', 'dist/web', { recursive: true }); for (const f of ['index.html', 'ocr.js']) fs.copyFileSync('dist/' + f, 'dist/web/' + f);
fs.writeFileSync('dist/web/sw.js', read('web/sw.js').replace('%HASH%', hash('dist/index.html')).replace('%OCR%', hash('dist/ocr.js')));
const libs = ['pdfjs-dist', 'pdf-lib', '@pdf-lib/fontkit', '@pdf-lib/standard-fonts', '@pdf-lib/upng', 'pako', 'tslib', 'fflate', 'tesseract.js', 'tesseract.js-core', '@tesseract.js-data/nor', 'lucide-static', '@fontsource-variable/schibsted-grotesk'];
fs.writeFileSync('dist/web/lisenser.txt', 'Fjærem PDF bruker disse bibliotekene og skriftene.\n\n' + libs.filter(n => fs.existsSync(nm + n)).map(n => { const f = fs.readdirSync(nm + n).find(x => /^(licen[sc]e|copying)/i.test(x)), p = JSON.parse(read(nm + n + '/package.json')); return `===== ${n} ${p.version} (${p.license}) =====\n${f ? read(nm + n + '/' + f) : 'Se ' + (p.homepage || p.repository?.url || 'https://www.npmjs.com/package/' + n)}\n`; }).join('\n') + fs.readdirSync(sd).filter(f => /licen/i.test(f)).map(f => `\n===== ${f} =====\n${read(sd + f)}`).join('\n'));
