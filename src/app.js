import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import workerSrc from '../node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs?text';
import { STD, ICON, UIFONT } from 'virtual:assets';
import * as core from './core.js';
import fontkit from '@pdf-lib/fontkit';
import { zipSync } from 'fflate';
import Tess from 'tesseract.js/dist/tesseract.esm.min.js';
const { createWorker } = Tess;
import { check } from './check.js';
const { ap, inv } = core, $ = i => document.getElementById(i), FJ = window.fj, AND = window.FjAndroid, isTouch = matchMedia('(pointer:coarse)').matches;
pdfjs.GlobalWorkerOptions.workerSrc = URL.createObjectURL(new Blob([workerSrc], { type: 'text/javascript' }));
class StdFonts { async fetch({ filename }) { if (!STD[filename]) throw Error(filename); return STD[filename].slice(); } }
const openPdf = b => pdfjs.getDocument({ data: b.slice(), StandardFontDataFactory: StdFonts, useSystemFonts: false, isEvalSupported: false, fontExtraProperties: true }).promise;
const FONTS = { n: STD['LiberationSans-Regular.ttf'], b: STD['LiberationSans-Bold.ttf'], i: STD['LiberationSans-Italic.ttf'], bi: STD['LiberationSans-BoldItalic.ttf'] };
const fontsReady = Promise.all([new FontFace('FjSans', FONTS.n), new FontFace('FjSans', FONTS.b, { weight: 700 }), new FontFace('FjSans', FONTS.i, { style: 'italic' }), new FontFace('FjSans', FONTS.bi, { weight: 700, style: 'italic' }), new FontFace('Schibsted Grotesk', UIFONT, { weight: '400 900' })].map(f => f.load().then(x => document.fonts.add(x)))).catch(() => {});
const mc = document.createElement('canvas').getContext('2d');
const tw = (t, s, b) => { mc.font = (b ? '700 ' : '') + '100px FjSans'; mc.fontKerning = 'none'; return mc.measureText(t).width * s / 100; };
// Bredde av tekst i et tekstelement, også når det bruker en skrift hentet fra PDF-en eller PC-en.
function twO(o, t) { const f = o.font && S.fonts[o.font]; let w;
  if (f?.kind === 'pdf') w = [...t].reduce((a, c) => a + (f.map[c]?.[2] ?? .28), 0) * o.size;
  else { mc.font = `${o.it && !f ? 'italic ' : ''}${o.bold && !f ? '700 ' : ''}100px ${f ? '"FjF_' + o.font + '"' : 'FjSans'}`; mc.fontKerning = 'none'; w = mc.measureText(t).width * o.size / 100; }
  return w * (o.hs || 1); }
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`), ic = n => ICON[n];
const nf = (v, d) => v.toLocaleString('nb-NO', { minimumFractionDigits: d, maximumFractionDigits: d });
const fmtL = mm => mm >= 1000 ? nf(mm / 1000, 2) + ' m' : nf(mm, 0) + ' mm', fmtA = m2 => nf(m2, 2) + ' m²';

// ---------- Tilstand ----------
// Startverdier for takhoder i standard rutenett (NS-EN 12845 tabell 19, 12.3 og 12.4.1). Kan endres i programmet.
const REQ = { LH: { area: 21, max: 4.6, min: 2, wall: 2 }, OH: { area: 12, max: 4, min: 2, wall: 2 }, HH: { area: 9, max: 3.7, min: 2, wall: 2 } };
let S = null; // {name, bytes, pdf, objs, scales, pages:[{W,H,T,el,...}]}
let tool = 'select', sel = null, draft = null, zoom = 1, hist = [], fut = [], dirty = false, ver = 0, ortho = false, nid = 1, busy = false;
const opt = { color: '#d62828', cat: { len: '', area: '' }, count: 'Sprinklerhode', cc: '#0b766f' };
const COLORS = ['#d62828', '#0b766f', '#1d4ed8', '#e07a00', '#7b2cbf', '#111111'];
const MM = 25.4 / 72, len = p => p.slice(1).reduce((s, q, i) => s + Math.hypot(q[0] - p[i][0], q[1] - p[i][1]), 0);
const area = p => Math.abs(p.reduce((s, q, i) => { const n = p[(i + 1) % p.length]; return s + q[0] * n[1] - n[0] * q[1]; }, 0)) / 2;
const val = o => { const k = S.scales[o.page]; return k ? o.type === 'len' ? len(o.pts) * MM * k : area(o.pts) * (MM * k / 1000) ** 2 : null; };
const valTxt = o => { const v = val(o); return v == null ? '?' : o.type === 'len' ? fmtL(v) : fmtA(v); };
const baseSize = i => { const p = S.pages[i]; return Math.round(12 * Math.sqrt(Math.sqrt(p.W * p.H) / 708)); };

// ---------- Tegneelementer (samme oppskrift på skjerm og i lagret PDF) ----------
const clean = t => t.replace(/\r/g, '').replace(/\t/g, '  ').replace(/[^\n\u0020-\u024f\u0370-\u04ff\u2010-\u2027\u20ac\u2122\u2190-\u2195\u2200-\u22ff\u25a0-\u25cf]/gu, '?');
function wrap(t, s, b, w) {
  const out = [];
  for (const para of t.split('\n')) { let l = '';
    for (let word of para.split(' ')) {
      if (l && tw(l + ' ' + word, s, b) > w) { out.push(l); l = ''; } else if (l) { l += ' ' + word; continue; }
      while (tw(word, s, b) > w && word.length > 1) { let n = word.length - 1; while (n > 1 && tw(word.slice(0, n), s, b) > w) n--; out.push(word.slice(0, n)); word = word.slice(n); }
      l = word; }
    out.push(l); }
  return out;
}
const f1 = v => +v.toFixed(2), P = (p, z) => p.map((q, i) => (i ? 'L' : 'M') + f1(q[0]) + ' ' + f1(q[1])).join(' ') + (z ? ' Z' : '');
const rectP = (x, y, w, h) => P([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], 1);
const boxH = o => { const pad = o.size * .6; return wrap(o.text, o.size, false, o.w - 2 * pad).length * o.size * 1.25 + 2 * pad; };
function boxPath(o, h) {
  const { x, y, w } = o, r = Math.min(o.size * .5, h / 2), cx = x + w / 2, cy = y + h / 2, inside = o.px == null || (o.px >= x && o.px <= x + w && o.py >= y && o.py <= y + h);
  const dx = (o.px - cx) / w, dy = (o.py - cy) / h, side = inside ? -1 : Math.abs(dy) > Math.abs(dx) ? (dy < 0 ? 0 : 2) : (dx > 0 ? 1 : 3), g = o.size * .55;
  const cl = (v, a, b) => a > b ? (a + b) / 2 : Math.min(b, Math.max(a, v)), tx = cl(o.px, x + r + g, x + w - r - g), ty = cl(o.py, y + r + g, y + h - r - g), L = (...a) => 'L' + a.map(f1).join(' ') + ' ', Q = (...a) => 'Q' + a.map(f1).join(' ') + ' ', t = (a, b, c, d) => L(a, b) + L(o.px, o.py) + L(c, d);
  return 'M' + f1(x + r) + ' ' + f1(y) + ' ' + (side === 0 ? t(tx - g, y, tx + g, y) : '') + L(x + w - r, y) + Q(x + w, y, x + w, y + r) + (side === 1 ? t(x + w, ty - g, x + w, ty + g) : '') + L(x + w, y + h - r) + Q(x + w, y + h, x + w - r, y + h)
    + (side === 2 ? t(tx + g, y + h, tx - g, y + h) : '') + L(x + r, y + h) + Q(x, y + h, x, y + h - r) + (side === 3 ? t(x, ty + g, x, ty - g) : '') + L(x, y + r) + Q(x, y, x + r, y) + 'Z';
}
function label(t, cx, cy, s, c) { const w = tw(t, s, true); return [{ path: rectP(cx - w / 2 - s * .3, cy - s * .7, w + s * .6, s * 1.4), fill: '#ffffff', op: .88 }, { text: t, x: cx - w / 2, y: cy + s * .35, size: s, bold: true, color: c }]; }
const circ = (x, y, r) => { const k = r * .5523, C = (...a) => 'C' + a.map(f1).join(' '); return `M${f1(x + r)} ${f1(y)} ${C(x + r, y + k, x + k, y + r, x, y + r)} ${C(x - k, y + r, x - r, y + k, x - r, y)} ${C(x - r, y - k, x - k, y - r, x, y - r)} ${C(x + k, y - r, x + r, y - k, x + r, y)} Z`; };
const stampSz = o => [Math.max(tw(o.text, o.size, true), o.sub ? tw(o.sub, o.size * .5) : 0) + o.size * 1.4, o.size * (o.sub ? 2.45 : 1.85)];
function cloudP({ x, y, w, h, size: s }) { // revisjonssky: buer utover langs rammen
  let d = 'M' + f1(x) + ' ' + f1(y); for (const [ax, ay, L, ux, uy, nx, ny] of [[x, y, w, 1, 0, 0, -1], [x + w, y, h, 0, 1, 1, 0], [x + w, y + h, w, -1, 0, 0, 1], [x, y + h, h, 0, -1, -1, 0]]) { const n = Math.max(1, Math.round(L / (s * 1.7))), t = L / n, b = t * .55; for (let i = 0; i < n; i++) { const p = [ax + ux * t * i, ay + uy * t * i], q = [p[0] + ux * t, p[1] + uy * t]; d += ' C' + [p[0] + nx * b, p[1] + ny * b, q[0] + nx * b, q[1] + ny * b, q[0], q[1]].map(f1).join(' '); } } return d + ' Z';
}
const SYM = { head: 'Sprinklerhode', valve: 'Stengeventil', pump: 'Pumpe', flow: 'Strømningsvakt', gauge: 'Manometer', alarm: 'Alarmventil' };
function symP(o) {
  const { x, y, size: s, color: c } = o, r = s * .6, w = s / 9, L = (...p) => ({ path: P(p.map(([a, b]) => [x + a * r, y + b * r])), stroke: c, w }), O = [{ path: circ(x, y, r), fill: '#ffffff' }, { path: circ(x, y, r), stroke: c, w }], k = S.scales[o.page];
  switch (o.sym) {
    case 'head': { const R = o.r && k && S.cov !== false ? o.r * 1000 / (MM * k) : 0; return [...(R ? [{ path: circ(x, y, R), fill: c, op: .09 }, { path: circ(x, y, R), stroke: c, w: w * .5, op: .7 }] : []), ...O, L([-1, 0], [1, 0]), L([0, -1], [0, 1])]; }
    case 'valve': return [{ path: P([[x - r * 1.3, y - r * .8], [x + r * 1.3, y + r * .8], [x + r * 1.3, y - r * .8], [x - r * 1.3, y + r * .8]], 1), fill: '#ffffff' }, { path: P([[x - r * 1.3, y - r * .8], [x + r * 1.3, y + r * .8], [x + r * 1.3, y - r * .8], [x - r * 1.3, y + r * .8]], 1), stroke: c, w }];
    case 'pump': return [...O, { path: P([[x - r * .5, y - r * .8], [x + r * .95, y], [x - r * .5, y + r * .8]], 1), fill: c }];
    case 'flow': return [...O, L([-.6, 0], [.5, 0]), L([.1, -.4], [.6, 0], [.1, .4])];
    case 'gauge': return [...O, L([0, .3], [.45, -.5]), L([-.6, .3], [.6, .3])];
    default: return [...O, { text: 'A', x: x - tw('A', s, true) / 2, y: y + s * .36, size: s, bold: true, color: c }];
  }
}
function prims(o) {
  const s = o.size, c = o.color, lw = s / 8;
  switch (o.type) {
    case 'text': { const a = (o.rot || 0) * Math.PI / 180; return o.text.split('\n').map((t, i) => ({ text: t, x: o.x - Math.sin(a) * i * s * 1.2, y: o.y + Math.cos(a) * i * s * 1.2, size: s, bold: o.bold, it: o.it, hs: o.hs, font: o.font, color: c, rot: o.rot })); }
    case 'note': case 'bubble': { const pad = s * .6, h = boxH(o);
      let lead = [];
      if (o.lead) { const cx = o.x + o.w / 2, cy = o.y + h / 2, dx = o.px - cx, dy = o.py - cy, k = Math.max(Math.abs(dx) / (o.w / 2), Math.abs(dy) / (h / 2)); if (k > 1) lead = prims({ type: 'arrow', size: s * .85, color: c, pts: [[cx + dx / k, cy + dy / k], [o.px, o.py]] }); }
      return [...lead, { path: boxPath(o.lead ? { ...o, px: null } : o, h), fill: o.type === 'note' ? '#fff3b0' : '#ffffff', stroke: c, w: lw }, ...wrap(o.text, s, false, o.w - 2 * pad).map((t, i) => ({ text: t, x: o.x + pad, y: o.y + pad + s * (.95 + i * 1.25), size: s, color: '#111111' }))]; }
    case 'img': return [{ src: o.src, x: o.x, y: o.y, wd: o.w, h: o.h }];
    case 'pen': return [{ path: P(o.pts), stroke: c, w: lw }];
    case 'marker': return [{ path: P(o.pts), stroke: c, w: s * 1.1, op: .4, mul: 1 }];
    case 'arrow': { const [a, b] = o.pts, t = Math.atan2(b[1] - a[1], b[0] - a[0]), k = s * .9, q = d => [b[0] - k * Math.cos(t + d), b[1] - k * Math.sin(t + d)], m = [b[0] - k * .7 * Math.cos(t), b[1] - k * .7 * Math.sin(t)]; return [{ path: P([a, m]), stroke: c, w: lw * 1.3 }, { path: P([b, q(.42), q(-.42)], 1), fill: c }]; }
    case 'rect': return [{ path: rectP(o.x, o.y, o.w, o.h), stroke: c, w: lw * 1.3 }];
    case 'cover': return [{ path: rectP(o.x, o.y, o.w, o.h), fill: o.fill || '#ffffff' }];
    case 'cloud': return [{ path: cloudP(o), stroke: c, w: lw * 1.2 }, ...(o.label ? label(o.label, o.x + o.w / 2, o.y - s * .2, s, c) : [])];
    case 'stamp': { const [w, h] = stampSz(o), t = o.text, W1 = tw(t, s, true), W2 = o.sub ? tw(o.sub, s * .5) : 0; return [{ path: rectP(o.x, o.y, w, h), fill: '#ffffff', op: .85 }, { path: rectP(o.x, o.y, w, h), stroke: c, w: s * .1 }, { path: rectP(o.x + s * .16, o.y + s * .16, w - s * .32, h - s * .32), stroke: c, w: s * .04 }, { text: t, x: o.x + (w - W1) / 2, y: o.y + s * 1.3, size: s, bold: true, color: c }, ...(o.sub ? [{ text: o.sub, x: o.x + (w - W2) / 2, y: o.y + s * 2, size: s * .5, color: c }] : [])]; }
    case 'avvik': { const n = String(o.nr), k = s * .95, z = n.length > 2 ? s * .8 : s * 1.05; return [{ path: circ(o.x, o.y, k), fill: o.status === 'Lukket' ? '#2e7d32' : '#c62828' }, { path: circ(o.x, o.y, k), stroke: '#ffffff', w: lw }, { text: n, x: o.x - tw(n, z, true) / 2, y: o.y + z * .35, size: z, bold: true, color: '#ffffff' }]; }
    case 'len': { const p = o.pts, L = len(p); let d = L / 2, i = 0, m = p[0]; for (; i < p.length - 1; i++) { const q = len([p[i], p[i + 1]]); if (d <= q || i === p.length - 2) { const k = q ? d / q : 0; m = [p[i][0] + (p[i + 1][0] - p[i][0]) * k, p[i][1] + (p[i + 1][1] - p[i][1]) * k]; break; } d -= q; }
      const tick = (a, b) => { const t = Math.atan2(b[1] - a[1], b[0] - a[0]) + Math.PI / 2, k = s * .4; return { path: P([[a[0] - k * Math.cos(t), a[1] - k * Math.sin(t)], [a[0] + k * Math.cos(t), a[1] + k * Math.sin(t)]]), stroke: c, w: lw }; };
      return [{ path: P(p), stroke: c, w: lw }, ...(p.length > 1 ? [tick(p[0], p[1]), tick(p.at(-1), p.at(-2))] : []), ...label((o.cat ? o.cat + ': ' : '') + valTxt(o), m[0], m[1] - s * 1.05, s, c)]; }
    case 'area': { const p = o.pts, A = p.reduce((r, q, i) => { const n = p[(i + 1) % p.length], k = q[0] * n[1] - n[0] * q[1]; return [r[0] + k, r[1] + (q[0] + n[0]) * k, r[2] + (q[1] + n[1]) * k]; }, [0, 0, 0]), m = Math.abs(A[0]) > 1e-3 ? [A[1] / 3 / A[0], A[2] / 3 / A[0]] : p[0];
      return [{ path: P(p, 1), fill: c, op: .16 }, { path: P(p, 1), stroke: c, w: lw }, ...(p.length > 2 ? label((o.cat ? o.cat + ': ' : '') + valTxt(o), m[0], m[1], s, c) : [])]; }
    case 'count': if (o.sym) return symP(o); { const r = s * .6, k = r * .5523, { x, y } = o, C = (...a) => 'C' + a.map(f1).join(' '); return [{ path: `M${f1(x + r)} ${f1(y)} ${C(x + r, y + k, x + k, y + r, x, y + r)} ${C(x - k, y + r, x - r, y + k, x - r, y)} ${C(x - r, y - k, x - k, y - r, x, y - r)} ${C(x + k, y - r, x + r, y - k, x + r, y)} Z`, fill: c, op: .75 }, { path: P([[x - r * .5, y], [x - r * .1, y + r * .4], [x + r * .5, y - r * .4]]), stroke: '#ffffff', w: lw }]; }
  }
  return [];
}
function svgOf(p) {
  if (p.path) return `<path d="${p.path}" fill="${p.fill || 'none'}" stroke="${p.stroke || 'none'}" stroke-width="${p.w || 0}" stroke-linecap="round" opacity="${p.op ?? 1}"${p.mul ? ' style="mix-blend-mode:multiply"' : ''}/>`;
  if (p.text != null && (p.font || p.hs || p.it)) { const f = S.fonts[p.font]; let x = 0, xs = '', t = p.text;
    if (f?.kind === 'pdf') { xs = ` x="${[...t].map(c => { const v = x; x += (f.map[c]?.[2] ?? .28) * p.size; return +v.toFixed(3); }).join(' ')}"`; t = [...t].map(c => f.map[c] ? String.fromCodePoint(f.map[c][1]) : '\u00a0').join(''); }
    return `<text transform="translate(${p.x} ${p.y}) rotate(${p.rot || 0}) scale(${p.hs || 1} 1)"${xs} font-family="${f ? 'FjF_' + p.font : 'FjSans'}" font-size="${p.size}" font-kerning="none" font-weight="${p.bold && !f ? 700 : 400}" font-style="${p.it && !f ? 'italic' : 'normal'}" fill="${p.color}">${esc(t)}</text>`; }
  if (p.text != null) return `<text x="${p.x}" y="${p.y}" font-family="FjSans" font-size="${p.size}" font-kerning="none" font-weight="${p.bold ? 700 : 400}" fill="${p.color}"${p.rot ? ` transform="rotate(${p.rot} ${p.x} ${p.y})"` : ''}>${esc(p.text)}</text>`;
  return `<image href="${p.src}" x="${p.x}" y="${p.y}" width="${p.wd}" height="${p.h}" preserveAspectRatio="none"/>`;
}
function bbox(o) {
  if (o.pts) { const x = o.pts.map(p => p[0]), y = o.pts.map(p => p[1]); return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)]; }
  if (o.type === 'avvik') return [o.x - o.size, o.y - o.size, o.x + o.size, o.y + o.size]; if (o.type === 'stamp') { const [w, h] = stampSz(o); return [o.x, o.y, o.x + w, o.y + h]; }
  if (o.type === 'count') return [o.x - o.size * .6, o.y - o.size * .6, o.x + o.size * .6, o.y + o.size * .6];
  if (o.type === 'text') { const L = o.text.split('\n'), w = Math.max(...L.map(l => twO(o, l))), a = (o.rot || 0) * Math.PI / 180, co = Math.cos(a), si = Math.sin(a), q = [[0, -o.size * .85], [w, -o.size * .85], [0, o.size * (1.2 * L.length - .95)], [w, o.size * (1.2 * L.length - .95)]].map(([x, y]) => [o.x + x * co - y * si, o.y + x * si + y * co]); return [Math.min(...q.map(p => p[0])), Math.min(...q.map(p => p[1])), Math.max(...q.map(p => p[0])), Math.max(...q.map(p => p[1]))]; }
  return [o.x, o.y, o.x + o.w, o.y + (o.h ?? boxH(o))];
}
function handles(o) {
  if (o.pts && !['pen', 'marker'].includes(o.type)) return o.pts.map((p, i) => ['p' + i, ...p]);
  if (['img', 'rect', 'cover', 'cloud'].includes(o.type)) return [['br', o.x + o.w, o.y + o.h]];
  if (['note', 'bubble'].includes(o.type)) return [['w', o.x + o.w, o.y + boxH(o) / 2], ...(o.px != null ? [['tip', o.px, o.py]] : [])];
  return [];
}
function drawLayer(i) {
  const p = S.pages[i]; if (!p?.svg) return;
  let h = ''; const fat = 14 / zoom;
  for (const o of S.objs) if (o.page === i) {
    const [a, b, c, d] = bbox(o), hit = o.pts ? `<path d="${P(o.pts, o.type === 'area')}" fill="none" stroke="#000" stroke-opacity="0" stroke-width="${fat}" pointer-events="stroke"/>` : `<rect x="${a}" y="${b}" width="${c - a}" height="${d - b}" fill="#000" fill-opacity="0" pointer-events="all"/>`;
    h += `<g data-id="${o.id}">${prims(o).map(svgOf).join('')}${hit}</g>`;
  }
  if (draft?.page === i) { h += prims(draft).map(svgOf).join(''); if (draft.pts) h += draft.pts.map(q => `<circle cx="${q[0]}" cy="${q[1]}" r="${3 / zoom}" fill="${draft.color}"/>`).join(''); }
  if (textTool() && p.items) h += p.items.map((t, k) => `<polygon class="treff" data-t="${k}" points="${t.quad.map(q => q.join(',')).join(' ')}"/>`).join('');
  if (tool === 'editimg' && p.imgs) h += p.imgs.map((t, k) => `<polygon class="treff" data-im="${k}" points="${t.quad.map(q => q.join(',')).join(' ')}"/>`).join('');
  if (S.hits) S.hits.forEach((t, k) => { if (t.page === i) h += t.quads.map(q => `<polygon points="${q.map(v => v.join(',')).join(' ')}" fill="${k === S.hit ? '#ff7a00' : '#ffd400'}" fill-opacity=".45" pointer-events="none"/>`).join(''); });
  if (S.chk?.page === i) h += S.chk.lines.map(l => { const c = l.k === 'min' ? '#c62828' : '#e07a00', z = baseSize(i) * .8; return [{ path: P([l.a, l.b]), stroke: c, w: z / 5 }, ...label(nf(l.d, 2) + ' m', (l.a[0] + l.b[0]) / 2, (l.a[1] + l.b[1]) / 2, z, c)].map(svgOf).join(''); }).join('');
  if (tool === 'align' && alignP?.page === i) h += `<circle cx="${alignP.q[0]}" cy="${alignP.q[1]}" r="${5 / zoom}" fill="none" stroke="#ff0000" stroke-width="${2 / zoom}"/>`;
  const o = sel && S.objs.find(x => x.id === sel);
  if (o?.page === i) { const [a, b, c, d] = bbox(o), g = 4 / zoom, r = (isTouch ? 10 : 6) / zoom;
    h += `<rect x="${a - g}" y="${b - g}" width="${c - a + 2 * g}" height="${d - b + 2 * g}" fill="none" stroke="#12a096" stroke-dasharray="${5 / zoom} ${3 / zoom}" stroke-width="${1.5 / zoom}" pointer-events="none"/>` + handles(o).map(([k, x, y]) => `<circle data-h="${k}" cx="${x}" cy="${y}" r="${r}" fill="#fff" stroke="#0b766f" stroke-width="${2 / zoom}" style="cursor:pointer"/>`).join(''); }
  p.svg.innerHTML = h;
}
const drawAll = () => S?.pages.forEach((p, i) => drawLayer(i));

// ---------- Visning ----------
const view = $('view'), MAXB = isTouch ? 4e6 : 9e6, MAXD = isTouch ? 6e6 : 16e6;
async function loadPages() {
  const pages = [];
  for (let i = 1; i <= S.pdf.numPages; i++) { const pg = await S.pdf.getPage(i), v = pg.getViewport({ scale: 1 }); pages.push({ pg, W: v.width, H: v.height, T: v.transform }); }
  if (S.pages?.length === pages.length) pages.forEach((p, i) => S.pages[i] = Object.assign(S.pages[i], p, { items: null, imgs: null, txt: null }));
  else { S.pages = pages; $('pages').innerHTML = ''; pages.forEach((p, i) => { p.el = document.createElement('div'); p.el.className = 'page'; p.el.dataset.i = i; p.el.innerHTML = '<svg class="lag"></svg>'; p.svg = p.el.firstChild; $('pages').append(p.el); }); }
  ver++;
}
function sizePages() { for (const p of S.pages) { p.el.style.width = p.W * zoom + 'px'; p.el.style.height = p.H * zoom + 'px'; p.svg.setAttribute('viewBox', `0 0 ${p.W} ${p.H}`); } $('zTxt').textContent = Math.round(zoom * 100) + ' %'; }
function setZoom(z, cx, cy) {
  const r = view.getBoundingClientRect(); cx ??= r.left + r.width / 2; cy ??= r.top + r.height / 2;
  z = Math.min(40, Math.max(.05, z));
  let best = null, bd = 1e9; for (const p of S.pages) { const q = p.el.getBoundingClientRect(), d = Math.max(q.top - cy, cy - q.bottom, 0); if (d < bd) { bd = d; best = p; } }
  const q = best.el.getBoundingClientRect(), u = (cx - q.left) / zoom, v = (cy - q.top) / zoom;
  zoom = z; sizePages();
  const n = best.el.getBoundingClientRect(); view.scrollLeft += n.left + u * zoom - cx; view.scrollTop += n.top + v * zoom - cy; soon();
}
const curPage = () => { const r = view.getBoundingClientRect(), y = r.top + r.height / 2; let b = 0, bd = 1e9; S.pages.forEach((p, i) => { const q = p.el.getBoundingClientRect(), d = Math.max(q.top - y, y - q.bottom, 0); if (d < bd) { bd = d; b = i; } }); return b; };
function fit(whole) { const p = S.pages[curPage()], w = (view.clientWidth - 30) / p.W; setZoom(whole ? Math.min(w, (view.clientHeight - 30) / p.H) : w); p.el.scrollIntoView({ block: whole ? 'center' : 'start', inline: 'center' }); if (!whole) view.scrollTop -= 14; }
let tmr; const soon = () => { clearTimeout(tmr); tmr = setTimeout(render, 130); };
async function paint(p, key, slot, scale, x, y, w, h) {
  if (p[slot + 'Key'] === key) return; p[slot + 'Key'] = key; p[slot + 'Task']?.cancel();
  const c = document.createElement('canvas'); c.width = Math.ceil(w * scale); c.height = Math.ceil(h * scale);
  const t = p[slot + 'Task'] = p.pg.render({ canvasContext: c.getContext('2d'), viewport: p.pg.getViewport({ scale, offsetX: -x * scale, offsetY: -y * scale }) });
  try { await t.promise; if (S.cmp) await overlay(c, +p.el.dataset.i, scale, x, y); } catch (e) { if (e?.name !== 'RenderingCancelledException') console.error(e); if (p[slot + 'Key'] === key) p[slot + 'Key'] = ''; return; }
  if (p[slot + 'Key'] !== key) return;
  Object.assign(c.style, { left: x / p.W * 100 + '%', top: y / p.H * 100 + '%', width: w / p.W * 100 + '%', height: h / p.H * 100 + '%' });
  p[slot]?.remove(); p[slot] = c; c.r = { x, y, scale }; if (slot === 'base') p.el.prepend(c); else p.el.insertBefore(c, p.svg);
}
const drop = (p, s) => { p[s + 'Task']?.cancel(); p[s]?.remove(); if (p[s]) p[s].width = 0; p[s] = null; p[s + 'Key'] = ''; };
function render() {
  if (!S) return; const vr = view.getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, 2.5);
  S.pages.forEach((p, i) => {
    const r = p.el.getBoundingClientRect(), m = vr.height;
    if (r.bottom < vr.top - m || r.top > vr.bottom + m) { drop(p, 'base'); drop(p, 'det'); return; }
    const want = zoom * dpr, bs = Math.min(want, Math.sqrt(MAXB / (p.W * p.H))), old = p.base?.r.scale;
    const bk = old && p.baseKey.startsWith(ver + '|') && (Math.abs(old / bs - 1) < .02 || (bs < old && bs > old * .4)) ? p.baseKey : ver + '|' + bs.toFixed(3);
    paint(p, bk, 'base', bs, 0, 0, p.W, p.H);
    if (want > bs * 1.05 && r.bottom > vr.top && r.top < vr.bottom) {
      const x0 = Math.max(0, (vr.left - r.left) / zoom), y0 = Math.max(0, (vr.top - r.top) / zoom), x1 = Math.min(p.W, (vr.right - r.left) / zoom), y1 = Math.min(p.H, (vr.bottom - r.top) / zoom), w = x1 - x0, h = y1 - y0;
      if (w > 1 && h > 1) paint(p, [ver, zoom.toFixed(3), x0.toFixed(1), y0.toFixed(1), w.toFixed(1), h.toFixed(1)].join('|'), 'det', Math.min(want, Math.sqrt(MAXD / (w * h))), x0, y0, w, h);
    } else drop(p, 'det');
    if ((textTool() && !p.items) || (tool === 'editimg' && !p.imgs)) scan(i);
  });
  drawAll(); if (S.cmp) cmpBar(); const c = curPage(); $('pg').textContent = `Side ${c + 1} av ${S.pages.length}`; showScale();
}
view.addEventListener('scroll', soon); new ResizeObserver(() => S && soon()).observe(view);

// ---------- Tekst og bilder som finnes i PDF-en ----------
const ocrQuad = o => { const a = (o.rot || 0) * Math.PI / 180, c = Math.cos(a), n = Math.sin(a); return [[0, o.size * .22], [o.w, o.size * .22], [o.w, -o.size * .85], [0, -o.size * .85]].map(([x, y]) => [o.x + x * c - y * n, o.y + x * n + y * c]); };
const itemsOf = (p, tc) => tc.items.filter(t => t.str?.trim() && t.width > 0).map(t => { const m = t.transform, fs = Math.hypot(m[2], m[3]) || 1, n = Math.hypot(m[0], m[1]) || 1, u = [m[0] / n, m[1] / n], v = [m[2] / fs, m[3] / fs], w = t.width, o = [m[4], m[5]];
      const at = (a, b) => ap(p.T, o[0] + u[0] * a + v[0] * b, o[1] + u[1] * a + v[1] * b), A = at(0, 0), B = at(w, 0), C = at(0, fs);
      return { str: t.str, fn: t.fontName, hs: Math.abs(n / fs - 1) > .01 ? +(n / fs).toFixed(4) : undefined, o, u, v, w, fs, quad: [at(0, -.22 * fs), at(w, -.22 * fs), at(w, .85 * fs), at(0, .85 * fs)], x: A[0], y: A[1], rot: Math.round(Math.atan2(B[1] - A[1], B[0] - A[0]) * 1800 / Math.PI) / 10, size: Math.hypot(C[0] - A[0], C[1] - A[1]) }; });
async function scan(i) {
  const p = S.pages[i];
  if (tool !== 'editimg') { p.items = [];
    const tc = await p.pg.getTextContent({ disableNormalization: true });
    p.items = [...itemsOf(p, tc), ...(S.ocr[i] || []).map((o, k) => ({ ...o, ocr: k, quad: ocrQuad(o) }))];
    if (!p.items.length && !busy && i === curPage() && !S.objs.some(o => o.page === i && o.text != null)) toast('Ingen redigerbar tekst på denne siden. Den er trolig skannet eller tegnet som streker. Bruk «Les skannet», eller «Dekk til» og «Tekst».');
  } else { p.imgs = [];
    try { p.imgs = (await core.listImages(S.bytes, i)).map(m => ({ n: m.i, quad: [[0, 0], [1, 0], [1, 1], [0, 1]].map(q => ap(p.T, ...ap(m.m, ...q))) })); } catch (e) { return toast(lockedMsg(e)); }
    if (!p.imgs.length && !busy && i === curPage()) toast('Fant ingen bilder på denne siden.'); }
  drawLayer(i);
}
const lockedMsg = e => /encrypt/i.test(e?.message + e?.name) ? 'PDF-en er beskyttet, så innholdet kan ikke endres eller lagres. Du kan fortsatt måle og eksportere målelisten.' : 'Fikk ikke til dette i denne PDF-en.';
async function setBytes(b) { S.bytes = b; const old = S.pdf; S.pdf = await openPdf(b); await loadPages(); sizePages(); S.hits = null; S.chk = null; old?.destroy(); render(); }
const textTool = () => tool === 'edittext' || tool === 'copyfont';
const hitOf = t => (x, y) => { const dx = x - t.o[0], dy = y - t.o[1], a = dx * t.u[0] + dy * t.u[1], b = dx * t.v[0] + dy * t.v[1]; return a > -.05 * t.fs && a < t.w + .05 * t.fs && b > -.1 * t.fs && b < .7 * t.fs; };
const stdW = (c, b) => tw(c, 1000, b), hexCol = c => '#' + (c || [0, 0, 0]).map(v => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0')).join('');

// ---------- Skrifttyper fra PDF-en og PC-en ----------
const plain = n => (n || '').replace(/^\//, '').replace(/^[A-Z]{6}\+/, ''), norm = n => plain(n).toLowerCase().replace(/regular|[^a-z0-9]/g, '');
const pretty = n => plain(n).replace(/PSMT|PS(?=-|$)|MT$/g, '').replace(/[-,_]/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').trim() || 'ukjent';
const toB64 = b => { let r = ''; for (let i = 0; i < b.length; i += 8190) r += btoa(String.fromCharCode.apply(null, b.subarray(i, i + 8190))); return r; }, unB64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
async function regFont(id, f) { f.id = id; S.fonts[id] = f; const face = new FontFace('FjF_' + id, unB64(f.data)); await face.load(); document.fonts.add(face); }
const newFontId = () => { let i = 1; while (S.fonts['f' + i]) i++; return 'f' + i; };
// Lager en skrift av den som ligger i PDF-en: hvilke tegn den har, og hvilken kode hvert tegn har i filen.
async function pdfFont(p, t, pr) {
  if (!pr?.ok || !pr.ref) return null; const old = Object.values(S.fonts).find(f => f.kind === 'pdf' && f.ref.join() === pr.ref.join()); if (old) return old;
  if (!p.pg.commonObjs.has(t.fn)) await p.pg.getOperatorList(); if (!p.pg.commonObjs.has(t.fn)) return null;
  const fo = p.pg.commonObjs.get(t.fn), d = fo.data; if (!d || fo.isType3Font || !!fo.composite !== pr.two) return null;
  try {
    const bytes = new Uint8Array(d), fk = fontkit.create(bytes), map = {}, tu = fo.toUnicode || {}, un = tu._map || [], max = tu._map ? un.length : pr.two ? 0 : 256;
    for (let c = 0; c < max; c++) { let u = un[c] ?? (tu._map ? null : c); if (typeof u === 'number') u = String.fromCodePoint(u); if (!u || [...u].length !== 1 || map[u]) continue;
      const cp = fo.toFontChar?.[c] || c, g = fk.hasGlyphForCodePoint(cp) && fk.glyphForCodePoint(cp); if (!g || !g.id || (u.trim() && !g.path.commands.length)) continue;
      map[u] = [c, cp, (fo.widths?.[c] ?? fo.defaultWidth ?? g.advanceWidth / fk.unitsPerEm * 1000) / 1000]; }
    if (!Object.keys(map).length) return null;
    const f = { kind: 'pdf', name: plain(pr.font), ref: pr.ref, two: pr.two, map, data: toB64(bytes) }; await regFont(newFontId(), f); return f;
  } catch (e) { console.warn('skrift', e); return null; }
}
let localList; // Skrifter installert på PC-en (Windows-programmet og Chrome/Edge)
async function pcFont(name) {
  const n = norm(name); if (!n) return null; const old = Object.values(S.fonts).find(f => f.kind === 'file' && norm(f.name) === n); if (old) return old;
  try { localList ||= await window.queryLocalFonts?.() || []; const l = localList.find(f => norm(f.postscriptName) === n || norm(f.fullName) === n || norm(f.postscriptName) === n.replace(/mt$/, '')); if (!l) return null;
    const b = new Uint8Array(await (await l.blob()).arrayBuffer()), fk = fontkit.create(b); if (!fk.glyphForCodePoint || fk['OS/2']?.fsType?.noEmbedding) return null;
    const f = { kind: 'file', name: plain(name), data: toB64(b) }; await regFont(newFontId(), f); return f; } catch (e) { console.warn('pc-skrift', e?.message); return null; }
}
const fkc = new Map(), lacks = (f, t) => [...new Set(t.replace(/\s/g, ''))].filter(c => { if (f.kind === 'pdf') return !f.map[c]; if (!fkc.has(f.data)) fkc.set(f.data, fontkit.create(unB64(f.data))); return !fkc.get(f.data).hasGlyphForCodePoint(c.codePointAt(0)); });
// Skriften i området, samme skrift fra andre steder på siden, og til slut samme skrift fra PC-en.
async function fontsAt(i, t, pr) {
  const p = S.pages[i], out = [], put = f => f && !out.includes(f) && out.push(f), n = norm(pr?.font); put(await pdfFont(p, t, pr));
  const seen = new Set([t.fn]); for (const x of p.items) { if (seen.has(x.fn) || seen.size > 12) continue; seen.add(x.fn); if (!p.pg.commonObjs.has(x.fn) || norm(p.pg.commonObjs.get(x.fn).name) !== n) continue; const q = await core.probeText(S.bytes, i, hitOf(x), stdW); if (norm(q?.font) === n) put(await pdfFont(p, x, q)); }
  put(await pcFont(pr?.font)); return out;
}
const styleOf = n => ({ bold: /bold|black|heavy/i.test(n || ''), it: /italic|oblique|kursiv/i.test(n || '') });
// Tekstdialog som viser hvilken skrift som blir brukt mens du skriver.
async function askStyled(h, v, btn, note, name, cands) {
  const pickF = (t, on) => on && cands.find(f => !lacks(f, t).length), nm = esc(pretty(name));
  const a = await ask(`<h2>${h}</h2>${note && `<p>${note}</p>`}<textarea id="ta">${esc(v)}</textarea>${cands.length ? `<label><input type="checkbox" id="of" checked>Bruk skriften fra PDF-en: <b>${nm}</b></label>` : ''}<p id="fi" role="status"></p><div class="row end"><button class="knapp sekundaer" value="">Avbryt</button><button class="knapp" value="ok">${btn}</button></div>`,
    d => { const t = clean(d.querySelector('#ta').value); return { t, f: pickF(t, d.querySelector('#of')?.checked) }; }, d => { const ta = d.querySelector('#ta'), of = d.querySelector('#of'), up = () => { const t = clean(ta.value), on = of?.checked, f = pickF(t, on), i = d.querySelector('#fi');
      i.textContent = !cands.length ? `${pretty(name)} kan ikke hentes ut her. Teksten får en Arial-lignende skrift.` : !on ? 'Teksten får en Arial-lignende skrift.' : f ? (f.kind === 'file' ? 'Hentet fra skriftene på denne PC-en.' : 'Samme skrift som i PDF-en.') : `Skriften i PDF-en mangler ${lacks(cands[0], t).slice(0, 12).join(' ')}. Teksten får en Arial-lignende skrift.`; };
      ta.oninput = up; if (of) of.onchange = up; up(); setTimeout(() => { ta.focus(); ta.setSelectionRange(v.length, v.length); }); ta.onkeydown = e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) d.querySelector('[value=ok]').click(); }; });
  return a && a.data;
}
async function areaFont(i, k) { let r; await work(async () => { const t = S.pages[i].items[k], pr = await core.probeText(S.bytes, i, hitOf(t), stdW); r = { t, pr, cands: pr ? await fontsAt(i, t, pr) : [] }; }, 'Henter skriften …'); return r; }
async function copyFont(i, k) {
  const ot = S.pages[i].items[k]; if (ot.ocr != null) { opt.txt = null; return toast('Skannet tekst har ingen skrift å kopiere.'); }
  const r = await areaFont(i, k); if (!r) return; const { t, pr, cands } = r;
  opt.txt = { size: +t.size.toFixed(2), hs: t.hs, color: hexCol(pr?.col), name: pr?.font || '', cands, ...styleOf(pr?.font) }; setTool('text'); if (!cands.length) toast(pretty(pr?.font) + ' kan ikke hentes ut. Ny tekst får samme størrelse og farge, men Arial-lignende skrift.');
}
async function editText(i, k) {
  const ot = S.pages[i].items[k]; if (ot.ocr != null) { const t = await askText('Endre skannet tekst', ot.str, 'Lagre', 'Den gamle teksten dekkes til, og ny tekst skrives over.'); if (t == null || t === ot.str) return; snap();
    const x = ot.quad.map(q => q[0]), y = ot.quad.map(q => q[1]), e = ot.size * .12, b = { x: Math.min(...x) - e, y: Math.min(...y) - e, w: Math.max(...x) - Math.min(...x) + 2 * e, h: Math.max(...y) - Math.min(...y) + 2 * e };
    add({ type: 'cover', page: i, ...b, fill: sample(i, b), size: 12, color: '#ffffff' }); if (t.trim()) add({ type: 'text', page: i, x: ot.x, y: ot.y, text: t, size: ot.size, hs: ot.hs, rot: ot.rot, color: '#111111' }); S.ocr = { ...S.ocr, [i]: S.ocr[i].filter((_, n) => n !== ot.ocr) }; S.pages[i].items = null; S.pages[i].txt = null; S.hits = null; changed(); return render(); }
  const r = await areaFont(i, k); if (!r) return; const { t, pr, cands } = r, a = await askStyled('Endre tekst', t.str, 'Lagre', 'Tøm feltet for å fjerne teksten.', pr?.font, cands), txt = a?.t; if (!a || txt === t.str) return;
  await work(async () => {
    const r = await core.removeText(S.bytes, i, hitOf(t), stdW);
    snap();
    if (!r.bytes) { const x = t.quad.map(q => q[0]), y = t.quad.map(q => q[1]); add({ type: 'cover', page: i, x: Math.min(...x), y: Math.min(...y), w: Math.max(...x) - Math.min(...x), h: Math.max(...y) - Math.min(...y), size: 12, color: '#ffffff' }); toast('Teksten ble dekket til, men ligger fortsatt i filen.'); }
    if (txt.trim()) add({ type: 'text', page: i, x: t.x, y: t.y, text: txt, size: +t.size.toFixed(2), hs: t.hs, rot: t.rot, font: a.f?.id, fname: pr?.font, ...styleOf(pr?.font), color: hexCol(r.col) });
    if (r.bytes) await setBytes(r.bytes); changed();
  });
}
async function editImg(i, k) {
  const p = S.pages[i], im = p.imgs[k], a = await ask(`<h2>Bilde i PDF-en</h2><div class="stack"><button class="knapp" value="move">Flytt eller endre størrelse</button><button class="knapp sekundaer" value="swap">Bytt ut med et annet</button><button class="knapp sekundaer" value="del">Slett bildet</button><button class="lenke" value="">Avbryt</button></div>`);
  if (!a) return; let file; if (a === 'swap') { file = await pick('fImg'); if (!file) return; }
  await work(async () => {
    const x = im.quad.map(q => q[0]), y = im.quad.map(q => q[1]), box = { x: Math.min(...x), y: Math.min(...y), w: Math.max(...x) - Math.min(...x), h: Math.max(...y) - Math.min(...y) }; let o = null;
    if (a === 'move') { const e = await core.imagePdf(S.bytes, i, im.n, p.T), d = await openPdf(e.bytes), g = await d.getPage(1), sc = Math.min(2400, Math.max(200, e.px || 800)) / Math.max(e.w, e.h), v = g.getViewport({ scale: sc }), c = document.createElement('canvas'); c.width = v.width; c.height = v.height; await g.render({ canvasContext: c.getContext('2d'), viewport: v, background: e.alpha ? 'rgba(0,0,0,0)' : '#fff' }).promise; o = { ...box, src: e.alpha ? c.toDataURL() : c.toDataURL('image/jpeg', .92) }; d.destroy(); }
    if (a === 'swap') { const n = await readImg(file), s = Math.min(box.w / n.w, box.h / n.h); o = { src: n.src, w: n.w * s, h: n.h * s, x: box.x + (box.w - n.w * s) / 2, y: box.y + (box.h - n.h * s) / 2 }; }
    const b = await core.removeImage(S.bytes, i, im.n); if (!b) return toast('Fikk ikke fjernet bildet.');
    snap(); await setBytes(b); if (o) { const id = add({ type: 'img', page: i, size: baseSize(i), color: opt.color, ...o }); setTool('select'); sel = id; } changed();
  });
}

// ---------- Endringer, angre, autolagring ----------
const state = () => ({ bytes: S.bytes, scales: [...S.scales], lock: S.lock, ocr: S.ocr, objs: S.objs.map(o => ({ ...o, ...(o.pts && { pts: o.pts.map(p => [...p]) }) })) });
function snap(s) { hist.push(s || state()); if (hist.length > 60) hist.shift(); fut = []; }
function add(o) { o.id = nid++; S.objs.push(o); return o.id; }
let sv; function changed() { dirty = true; $('bUndo').disabled = !hist.length; $('bRedo').disabled = !fut.length; drawAll(); showOpts(); showPanel(); showScale(); clearTimeout(sv); sv = setTimeout(autosave, 1500); }
async function travel(a, b) { if (!a.length || busy) return; await work(async () => { b.push(state()); const s = a.pop(), nb = s.bytes !== S.bytes; Object.assign(S, { objs: s.objs, scales: s.scales, lock: s.lock, ocr: s.ocr }); S.pages.forEach(p => { p.items = null; p.txt = null; }); sel = null; draft = null; if (nb) await setBytes(s.bytes); changed(); }); }
const undo = () => draft?.pts?.length ? (draft.pts.length > 2 ? draft.pts.splice(-2, 1) : draft = null, drawAll(), showOpts()) : travel(hist, fut), redo = () => travel(fut, hist);
const idb = () => new Promise((r, j) => { const q = indexedDB.open('fjaerem-pdf', 1); q.onupgradeneeded = () => q.result.createObjectStore('s'); q.onsuccess = () => r(q.result); q.onerror = () => j(q.error); });
async function store(v, key = 'last') { try { const d = await idb(); return await new Promise(r => { const q = v ? d.transaction('s', 'readwrite').objectStore('s').put(v, key) : d.transaction('s').objectStore('s').get(key); q.onsuccess = () => r(q.result); q.onerror = () => r(null); }); } catch { return null; } }
const autosave = () => S && store({ name: S.name, bytes: S.bytes, data: pack() });
const pack = () => ({ v: 1, fonts: Object.fromEntries(Object.entries(S.fonts).filter(([id]) => S.objs.some(o => o.font === id))), objs: S.objs, scales: S.scales, lock: S.lock, ocr: S.ocr, req: S.req, cov: S.cov });

// ---------- Åpne og lagre ----------
async function openBytes(name, bytes, data) {
  if (dirty && !await confirmBox('Du har endringer som ikke er lagret til fil. Vil du åpne en annen PDF likevel?', 'Åpne likevel')) return;
  await work(async () => {
    await fontsReady; let pdf;
    try { pdf = await openPdf(bytes); } catch (e) { return toast(e?.name === 'PasswordException' ? 'PDF-en krever passord og kan ikke åpnes her.' : 'Klarte ikke å åpne filen. Er det en PDF?'); }
    if (!data) { const inf = (await pdf.getMetadata().catch(() => null))?.info; if (inf?.Custom?.FjaeremPDF) { const u = await core.unpack(bytes).catch(() => null); if (u) { data = u.data; data.objs.forEach(safeObj); Object.values(data.ocr || {}).flat().forEach(o => { for (const k of ['x', 'y', 'w', 'size', 'hs', 'rot']) if (o[k] != null) o[k] = +o[k] || 0; o.str = String(o.str); }); bytes = u.bytes; pdf.destroy(); pdf = await openPdf(bytes); } } }
    S?.pdf.destroy(); for (const f of [...document.fonts]) if (/^"?FjF_/.test(f.family)) document.fonts.delete(f); fkc.clear(); opt.txt = null; sigP = null; S?.cmp?.pdf.destroy(); alignP = null; $('cmp').hidden = true; S = { name, bytes, pdf, fonts: {}, ocr: data?.ocr || {}, req: data?.req || { ...REQ.OH, cls: 'OH' }, cov: data?.cov ?? true, objs: data?.objs || [], scales: data?.scales || [], lock: data?.lock || false };
    for (const [id, f] of Object.entries(data?.fonts || {})) await regFont(id, f).catch(() => {}); nid = Math.max(0, ...S.objs.map(o => o.id)) + 1; hist = []; fut = []; sel = draft = null; dirty = false;
    await loadPages(); $('start').hidden = true; view.hidden = $('tools').hidden = $('nav').hidden = false; $('fname').textContent = name; document.title = name + ' – Fjærem PDF';
    for (const b of ['bSave', 'bScale', 'bList', 'bPrint', 'bPages', 'bFind', 'bCmp']) $(b).disabled = false; sizePages(); view.scrollTop = 0; fit(S.pages[0].W > S.pages[0].H); setTool('select'); changed(); dirty = false; render();
  }, 'Åpner …');
}
const openFile = async f => f && openBytes(f.name, new Uint8Array(await f.arrayBuffer()));
let pickR; function pick(id) { const e = $(id); e.value = ''; return new Promise(r => { pickR?.(null); pickR = r; e.onchange = () => { pickR = null; r(e.multiple ? [...e.files] : e.files[0]); }; e.oncancel = () => { pickR = null; r(null); }; e.click(); }); }
async function readImg(f, max = 2400) {
  const u = URL.createObjectURL(f), im = new Image(); im.src = u; try { await im.decode(); } catch { URL.revokeObjectURL(u); throw Error('bilde'); }
  const k = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas'); c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(u);
  return { src: /png|gif|webp|svg/.test(f.type) ? c.toDataURL() : c.toDataURL('image/jpeg', .88), w: c.width, h: c.height };
}
let dl; window.claude?.use?.('downloads').then(d => dl = d).catch(() => {});
// Android-appen: filen sendes i biter, og Android viser sin egen lagre- eller skriverdialog
async function toAndroid(bytes, go) { if (!AND.start()) return false; for (let i = 0; i < bytes.length; i += 786432) { if (!AND.del(toB64(bytes.subarray(i, i + 786432)))) return false; await new Promise(r => setTimeout(r)); } return new Promise(r => { window.__fjFerdig = ok => { window.__fjFerdig = null; r(ok); }; go(); }); }
async function deliver(bytes, name, type) {
  if (AND) return toAndroid(bytes, () => AND.lagre(name, type));
  if (FJ) return FJ.save(bytes, name);
  if (window.claude?.use) { dl ||= await window.claude.use('downloads'); if (!dl) { toast('Nedlasting er ikke tilgjengelig i denne visningen.'); return false; } await dl.save({ filename: name, data: new Blob([bytes], { type }) }); return true; }
  if (/iPhone|iPad|Mac/.test(navigator.userAgent) && isTouch && navigator.canShare) { const f = new File([bytes], name, { type }); if (navigator.canShare({ files: [f] })) try { await navigator.share({ files: [f] }); return true; } catch (e) { if (e.name === 'AbortError') return false; } } // iPhone: «Arkiver i Filer»
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([bytes], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 6e4); return true;
}
// Hele dokumentet med tegnelaget. keep: kan endres videre her.
const flat = (keep, objs = S.objs) => core.exportPdf(S.bytes, S.pages, S.pages.map((_, i) => [...(S.ocr[i] || []).map(o => ({ text: o.str, x: o.x, y: o.y, size: o.size, hs: o.hs, rot: o.rot, color: '#000000', key: 'n', hid: 1 })), ...objs.filter(o => o.page === i).flatMap(prims).map(q => { if (q.text == null) return q; const f = S.fonts[q.font]; return { ...q, pf: f?.kind === 'pdf' ? f : null, key: f ? q.font : (q.bold ? 'b' : '') + (q.it ? 'i' : '') || 'n' }; })]), keep && pack(), { ...FONTS, ...Object.fromEntries(Object.entries(S.fonts).filter(([, f]) => f.kind === 'file').map(([id, f]) => [id, unB64(f.data)])) });
async function save() {
  if (!S || busy) return; finish();
  const a = await ask(`<h2>Lagre PDF</h2><label>Filnavn<input type="text" id="sn" value="${esc(S.name.replace(/\.pdf$/i, ''))}"></label><div class="stack"><button class="knapp" value="edit">Lagre – kan endres videre</button><p>Notater og mål kan flyttes og endres når du åpner filen her igjen.</p><button class="knapp sekundaer" value="final">Lagre låst kopi</button><p>For deling. Alt er synlig, men kan ikke endres videre her.</p><button class="lenke" value="">Avbryt</button></div>`, d => d.querySelector('#sn').value.trim());
  if (!a) return; const name = (a.data || 'dokument').replace(/[\\/:*?"<>|]/g, '-') + '.pdf', keep = a.v === 'edit';
  await work(async () => {
    try { const out = await flat(keep);
      if (await deliver(out, name, 'application/pdf')) { if (keep) { dirty = false; S.name = name; $('fname').textContent = name; } toast('Lagret: ' + name); }
    } catch (e) { console.error(e); toast(/encrypt/i.test(e?.message + e?.name) ? lockedMsg(e) : 'Filen ble ikke lagret.'); }
  }, 'Lagrer …');
}
async function work(fn, msg) { if (busy) return; busy = true; const t = setTimeout(() => toast(msg || 'Arbeider …', 1), 250); try { await fn(); } catch (e) { console.error(e); toast(e.message === 'bilde' ? 'Klarte ikke å lese bildet. Bruk JPG eller PNG.' : lockedMsg(e)); } finally { clearTimeout(t); busy = false; if ($('toast').dataset.w) $('toast').hidden = true; } }
let tt; function toast(m, w) { const t = $('toast'); t.textContent = m; t.hidden = false; t.dataset.w = w ? 1 : ''; clearTimeout(tt); if (!w) tt = setTimeout(() => t.hidden = true, 5000); }

// ---------- Dialoger ----------
function ask(html, get, init) { return new Promise(r => { const d = $('dlg'); d.innerHTML = `<form method="dialog">${html}</form>`; d.returnValue = ''; d.oninput = null; d.classList.remove('bred'); init?.(d); d.onclose = () => { const v = d.returnValue; r(v ? get ? { v, data: get(d) } : v : null); }; d.showModal(); }); }
const askText = async (h, v = '', b = 'Sett inn', note = '') => { const a = await ask(`<h2>${h}</h2>${note && `<p>${note}</p>`}<textarea id="ta">${esc(v)}</textarea><div class="row end"><button class="knapp sekundaer" value="" formnovalidate>Avbryt</button><button class="knapp" value="ok">${b}</button></div>`, d => clean(d.querySelector('#ta').value), d => { const t = d.querySelector('#ta'); setTimeout(() => { t.focus(); t.setSelectionRange(v.length, v.length); }); t.onkeydown = e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) d.querySelector('[value=ok]').click(); }; }); return a ? a.data : null; };
const confirmBox = (t, y) => ask(`<h2>Er du sikker?</h2><p>${t}</p><div class="row end"><button class="knapp sekundaer" value="">Avbryt</button><button class="knapp" value="ok">${y}</button></div>`);
async function scaleDlg() {
  const i = curPage(), cur = S.scales[i];
  if (S.lock && !await ask(`<h2>Målestokken er låst</h2><p>${scaleTxt(i)}. Lås opp for å endre den.</p><div class="row end"><button class="knapp sekundaer" value="">Avbryt</button><button class="knapp" value="ok">Lås opp</button></div>`)) return; 
  const a = await ask(`<h2>Målestokk</h2><p>Nå: ${scaleTxt(i)}</p><div class="row chips">${[1, 5, 10, 20, 25, 50, 100, 200, 500].map(n => `<button type="button" data-n="${n}">1:${n}</button>`).join('')}</div>
  <label>Egen målestokk, 1:<input type="text" inputmode="decimal" id="sc" value="${cur ? +cur.toFixed(2) : ''}" placeholder="50"></label>
  <label><input type="checkbox" id="all" ${S.pages.length > 1 ? 'checked' : ''}>Gjelder alle sidene</label><label><input type="checkbox" id="lk" checked>Lås målestokken</label>
  <p>Valgt målestokk stemmer bare hvis PDF-en har riktig papirstørrelse. Er du usikker, kalibrer mot et kjent mål.</p>
  <div class="stack"><button class="knapp" value="set">Bruk målestokken</button><button class="knapp sekundaer" value="cal">Kalibrer mot mål på tegningen</button><button class="lenke" value="">Avbryt</button></div>`,
    d => ({ n: parseFloat(d.querySelector('#sc').value.replace(/^1:/, '').replace(',', '.')), all: d.querySelector('#all').checked, lk: d.querySelector('#lk').checked }), d => d.querySelectorAll('[data-n]').forEach(b => b.onclick = () => d.querySelector('#sc').value = b.dataset.n));
  if (!a) return; if (a.v === 'cal') { calOpt = a.data; return setTool('calib'); }
  if (!(a.data.n > 0)) return toast('Skriv et tall større enn 0.'); applyScale(i, a.data.n, a.data);
}
let calOpt = {};
function applyScale(i, n, o) { snap(); if (o.all) S.pages.forEach((_, k) => S.scales[k] = n); else S.scales[i] = n; S.lock = !!o.lk; changed(); toast('Målestokk satt til ' + scaleTxt(i)); }
const scaleTxt = i => S.scales[i] ? '1:' + (Math.abs(S.scales[i] - Math.round(S.scales[i])) < .005 ? Math.round(S.scales[i]) : nf(S.scales[i], 2)) : 'ikke satt';
function showScale() { if (S) { const i = curPage(), k = S.scales[i]; $('scaleTxt').textContent = k ? scaleTxt(i) + (S.lock ? ' (låst)' : '') : 'Målestokk'; } }
async function calibrate(d) {
  const px = len(d.pts); if (px < 1) return;
  const a = await ask(`<h2>Hvor langt er dette?</h2><p>Skriv det virkelige målet mellom punktene.</p><div class="row"><input type="text" inputmode="decimal" id="cv" style="flex:1" autofocus placeholder="f.eks. 5400"><select id="cu"><option value="1">mm</option><option value="10">cm</option><option value="1000">m</option></select></div><div class="row end"><button class="knapp sekundaer" value="">Avbryt</button><button class="knapp" value="ok">Kalibrer</button></div>`, d => parseFloat(d.querySelector('#cv').value.replace(/\s/g, '').replace(',', '.')) * d.querySelector('#cu').value, d => d.querySelector('#cv').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); d.querySelector('[value=ok]').click(); } });
  if (!a) return; if (!(a.data > 0)) return toast('Skriv et mål større enn 0.');
  applyScale(d.page, a.data / (px * MM), calOpt); setTool('len');
}

// ---------- Verktøy ----------
const TOOLS = [['', [['select', 'mouse-pointer-2', 'Velg / flytt']]],
  ['Mål', [['len', 'ruler', 'Lengde'], ['poly', 'waypoints', 'Rørstrekk'], ['area', 'pentagon', 'Areal'], ['count', 'map-pin', 'Tell']]],
  ['Merk', [['note', 'sticky-note', 'Notat'], ['callout', 'move-down-left', 'Pil + tekst'], ['bubble', 'message-square', 'Boble'], ['text', 'type', 'Tekst'], ['cloud', 'cloud', 'Revisjonssky'], ['stamp', 'stamp', 'Stempel'], ['arrow', 'arrow-up-right', 'Pil'], ['rect', 'square', 'Ramme'], ['pen', 'pen-line', 'Penn'], ['marker', 'highlighter', 'Marker']]],
  ['Sett inn', [['image', 'image', 'Bilde'], ['sign', 'signature', 'Signer'], ['box', 'toolbox', 'Verktøykasse']]],
  ['Sprinkler', [['head', 'circle-dot', 'Hode'], ['chk', 'radar', 'Avstandssjekk'], ['avvik', 'flag', 'Avvik']]],
  ['Endre', [['edittext', 'text-cursor-input', 'Endre tekst'], ['copyfont', 'pipette', 'Kopier skrift'], ['editimg', 'image-up', 'Endre bilde'], ['cover', 'eraser', 'Dekk til'], ['ocr', 'scan-text', 'Les skannet']]]];
$('tools').innerHTML = `<div class="cats">${TOOLS.slice(1).map(([n], i) => `<button data-cat="${i + 1}" class="${i ? '' : 'on'}">${n}</button>`).join('')}</div><div class="secs">` + TOOLS.map(([n, l], i) => `<section data-sec="${i}" class="${i < 2 ? 'show' : ''}">${n && `<h2>${n}</h2>`}${l.map(t => `<button data-tool="${t[0]}">${ic(t[1])}<span>${t[2]}</span></button>`).join('')}</section>`).join('') + '</div>';
$('tools').onclick = e => { const c = e.target.closest('[data-cat]'); if (c) { document.querySelectorAll('[data-cat]').forEach(b => b.classList.toggle('on', b === c)); document.querySelectorAll('[data-sec]').forEach(b => b.classList.toggle('show', b.dataset.sec === '0' || b.dataset.sec === c.dataset.cat)); return; } const b = e.target.closest('[data-tool]'); if (b) { finish(); setTool(b.dataset.tool); } };
const HINT = { cloud: 'Dra opp en sky rundt endringen', stamp: 'Klikk der stempelet skal stå', head: 'Klikk der hodet skal stå', avvik: 'Klikk der avviket er', put: 'Klikk der symbolet skal stå', align: 'Klikk på et punkt i den røde tegningen, og så på samme punkt i den blå', note: 'Klikk der notatet skal stå', callout: 'Klikk på det pilen skal peke på', bubble: 'Klikk på det boblen skal peke på', text: 'Klikk der teksten skal stå', arrow: 'Dra fra start til spiss', rect: 'Dra opp en ramme', cover: 'Dra over det som skal dekkes', pen: 'Tegn fritt', marker: 'Dra over det du vil markere', edittext: 'Klikk på teksten du vil endre', copyfont: 'Klikk på teksten du vil hente skriften fra', sign: 'Klikk der signaturen skal stå', editimg: 'Klikk på bildet du vil endre', calib: 'Klikk på start og slutt av et kjent mål', len: 'Klikk på start og slutt', poly: 'Klikk punkt for punkt langs røret', area: 'Klikk på hvert hjørne' };
async function setTool(t) {
  if (t === 'image') { const f = await pick('fImg'); if (!f || !S) return; return work(async () => { const n = await readImg(f), i = curPage(), p = S.pages[i], r = p.el.getBoundingClientRect(), v = view.getBoundingClientRect(), vw = Math.min(v.width, r.width) / zoom, vh = Math.min(v.height, r.height) / zoom, k = Math.min(vw * .45 / n.w, vh * .45 / n.h), w = n.w * k, h = n.h * k, cx = Math.min(p.W - w / 2, Math.max(w / 2, (v.left + v.width / 2 - r.left) / zoom)), cy = Math.min(p.H - h / 2, Math.max(h / 2, (v.top + v.height / 2 - r.top) / zoom)); snap(); const id = add({ type: 'img', page: i, src: n.src, x: cx - w / 2, y: cy - h / 2, w, h, size: baseSize(i), color: opt.color }); setTool('select'); sel = id; changed(); }); }
  if (t === 'box') return openPanel('box'); if (t === 'chk') return checkDlg(); if (t === 'ocr') return ocrDlg();
  if (t === 'stamp') { stampP = await stampDlg(); if (!stampP) return; }
  if (t === 'sign') { sigP = await signDlg(); if (!sigP) return tool === 'sign' && setTool('select'); }
  if (['len', 'poly', 'area', 'head'].includes(t) && !S.scales[curPage()]) { toast('Sett målestokken først.'); return scaleDlg(); }
  tool = t; draft = null; if (t !== 'select') sel = null;
  document.querySelectorAll('[data-tool]').forEach(b => b.classList.toggle('on', b.dataset.tool === t)); view.classList.toggle('draw', !['select', 'edittext', 'copyfont', 'editimg'].includes(t)); showOpts(); render();
}
function showOpts() {
  const el = $('opts'); if (!S) return; if (el.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return;
  const o = S.objs.find(x => x.id === sel), k = o?.type || (tool === 'poly' ? 'len' : tool), c = o ? o.color : tool === 'count' ? opt.cc : tool === 'text' && opt.txt ? opt.txt.color : opt.color; let h = '';
  const meas = ['len', 'area', 'count'].includes(k), hint = o ? '' : tool === 'count' ? `Klikk på hvert symbol. Antall: ${S.objs.filter(x => x.type === 'count' && x.cat === opt.count).length}` : tool === 'text' && opt.txt ? `Klikk der teksten skal stå. Skrift: ${pretty(opt.txt.name)}` : HINT[tool] || '';
  if (hint) h += `<span class="hint">${esc(hint)}</span>`;
  if (['len', 'area', 'calib'].includes(tool === 'poly' ? 'len' : tool) && !o) h += `<button data-a="ortho" class="${ortho ? 'on' : ''}" title="Lås til 0, 45 og 90 grader (Shift)">Rett linje</button>`;
  if (draft?.pts && ['poly', 'area'].includes(tool)) h += `<button data-a="finish" class="on">${ic('check')}Ferdig</button>`;
  if (tool === 'text' && opt.txt && !o) h += '<button data-a="nofont">Vanlig skrift</button>';
  if (tool === 'head' && !o) h += `<button data-a="req">Krav: ${S.req.cls}, maks ${nf(S.req.max, 1)} m</button><button data-a="cov" class="${S.cov ? 'on' : ''}">Vis dekning</button>`;
  if (meas) h += `<input id="cat" aria-label="Navn eller gruppe" placeholder="${k === 'area' ? 'Navn, f.eks. Lager' : 'Navn, f.eks. DN50'}" value="${esc(o ? o.cat || '' : tool === 'count' ? opt.count : opt.cat[k])}">`;
  if (o ? !['img', 'cover', 'avvik'].includes(k) : ['len', 'area', 'count', 'note', 'bubble', 'callout', 'text', 'arrow', 'rect', 'pen', 'marker', 'cloud', 'stamp', 'head'].includes(k) && k !== 'avvik') h += COLORS.map(x => `<button class="sw ${x === c ? 'on' : ''}" data-c="${x}" aria-label="Farge"><i style="background:${x}"></i></button>`).join('');
  if (o) { if (!['img', 'cover'].includes(k)) h += `<button data-a="small" aria-label="Mindre">${ic('minus')}</button><button data-a="big" aria-label="Større">${ic('plus')}</button>`;
    if (['text', 'note', 'bubble', 'avvik', 'stamp', 'cloud'].includes(k)) h += `<button data-a="edit">${ic('pencil')}Endre</button>`;
    if (k === 'img') h += `<button data-a="bub">${ic('message-square-plus')}Legg til boble</button>`; h += `<button data-a="keep" title="Legg i verktøykassen" aria-label="Legg i verktøykassen">${ic('toolbox')}</button><button data-a="del" aria-label="Slett">${ic('trash-2')}</button>`; }
  el.innerHTML = h; el.hidden = !h;
}
$('opts').onclick = async e => { const b = e.target.closest('button'); if (!b) return; const o = S.objs.find(x => x.id === sel), a = b.dataset.a;
  if (b.dataset.c) { if (o) { snap(); if (o.type === 'count') S.objs.forEach(x => x.type === 'count' && x.cat === o.cat && (x.color = b.dataset.c)); o.color = b.dataset.c; changed(); } else { opt[tool === 'count' ? 'cc' : 'color'] = b.dataset.c; if (tool === 'text' && opt.txt) opt.txt.color = b.dataset.c; if (draft) draft.color = b.dataset.c; showOpts(); drawAll(); } }
  if (a === 'req') reqDlg(); if (a === 'cov') { S.cov = !S.cov; dirty = true; showOpts(); drawAll(); } if (a === 'keep') keepObj(o); if (a === 'nofont') { opt.txt = null; showOpts(); } if (a === 'ortho') { ortho = !ortho; showOpts(); } if (a === 'finish') finish(); if (a === 'del') del();
  if (a === 'small' || a === 'big') { snap(); const k = a === 'big' ? 1.2 : 1 / 1.2; o.size = Math.max(2, o.size * k); if (o.type === 'note' || o.type === 'bubble') o.w *= k; changed(); }
  if (a === 'edit') editObj(o); if (a === 'bub') { const s = o.size, t = await askText('Tekst i boblen'); if (!t?.trim()) return; snap(); const p = S.pages[o.page], w = s * 14; const right = o.x + o.w + w + s * 2 < p.W; sel = add({ type: 'bubble', parent: o.id, page: o.page, text: t, size: s, color: opt.color, w, px: o.x + o.w / 2, py: o.y + o.h / 2, x: right ? o.x + o.w + s * 1.5 : Math.max(0, o.x - w - s * 1.5), y: o.y }); changed(); } };
$('opts').addEventListener('change', e => { if (e.target.id !== 'cat') return; const v = clean(e.target.value.trim()), o = S.objs.find(x => x.id === sel); e.target.blur(); if (o) { snap(); o.cat = v; changed(); } else { if (tool === 'count') { opt.count = v || 'Symbol'; const x = S.objs.find(q => q.type === 'count' && q.cat === opt.count); opt.cc = x ? x.color : COLORS.find(c => !S.objs.some(q => q.type === 'count' && q.color === c)) || opt.cc; } else { opt.cat[tool === 'area' ? 'area' : 'len'] = v; if (draft) draft.cat = v; } showOpts(); drawAll(); } });
$('opts').addEventListener('keydown', e => { if (e.key === 'Enter') e.target.blur(); });
const del = () => { if (!sel) return; snap(); S.objs = S.objs.filter(o => o.id !== sel && o.parent !== sel); sel = null; changed(); };
async function editObj(o) { let t, f;
  if (o.type === 'avvik') return avvikDlg(o); if (o.type === 'cloud') { const v = await askText('Tekst på skyen', o.label || '', 'Lagre', 'F.eks. Rev. B'); if (v == null) return; snap(); o.label = v.replace(/\n/g, ' ').trim(); return changed(); }
  if (o.fname) { const n = norm(o.fname), c = Object.values(S.fonts).filter(x => norm(x.name) === n), q = await pcFont(o.fname); if (q && !c.includes(q)) c.push(q); c.sort((a, b) => (b.id === o.font) - (a.id === o.font)); const a = await askStyled('Endre tekst', o.text, 'Lagre', '', o.fname, c); if (!a) return; t = a.t; f = a.f?.id; } else t = await askText('Endre tekst', o.text, 'Lagre');
  if (t == null || (t === o.text && f === o.font)) return; snap(); if (t.trim()) { o.text = t; if (o.fname) o.font = f; } else { S.objs = S.objs.filter(x => x !== o); sel = null; } changed(); }
function finish(all) {
  const d = draft; if (!d?.pts || !['len', 'area'].includes(d.type) || tool === 'calib') return; draft = null; const p = (all ? d.pts : tool === 'len' ? [] : d.pts.slice(0, -1)).filter((q, i, a) => !i || Math.hypot(q[0] - a[i - 1][0], q[1] - a[i - 1][1]) > 1 / zoom);
  if (p.length >= (d.type === 'area' ? 3 : 2)) { snap(); add({ ...d, pts: p }); changed(); } else { drawAll(); showOpts(); }
}
const snapA = (a, b, on) => { if (!on || !a) return b; const t = Math.round(Math.atan2(b[1] - a[1], b[0] - a[0]) / (Math.PI / 4)) * Math.PI / 4, l = (b[0] - a[0]) * Math.cos(t) + (b[1] - a[1]) * Math.sin(t); return [a[0] + l * Math.cos(t), a[1] + l * Math.sin(t)]; };

// ---------- Signatur ----------
let sigP = null;
function trimSig(c) { const x = c.getContext('2d'), { width: W, height: H } = c, d = x.getImageData(0, 0, W, H).data; let a = W, b = H, e = -1, f = -1; for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) if (d[(j * W + i) * 4 + 3] > 30) { if (i < a) a = i; if (i > e) e = i; if (j < b) b = j; if (j > f) f = j; }
  if (e < a) return null; const o = document.createElement('canvas'), m = 6; o.width = e - a + 1 + 2 * m; o.height = f - b + 1 + 2 * m; o.getContext('2d').drawImage(c, m - a, m - b); return { src: o.toDataURL(), w: o.width, h: o.height }; }
// Fjerner papirbakgrunnen på et bilde av en underskrift.
async function sigFromFile(f) { const n = await readImg(f), im = new Image(); im.src = n.src; await im.decode(); const k = Math.min(1, 1200 / n.w), c = document.createElement('canvas'); c.width = n.w * k; c.height = n.h * k; const x = c.getContext('2d'); x.drawImage(im, 0, 0, c.width, c.height); const g = x.getImageData(0, 0, c.width, c.height), d = g.data; let clear = 0; for (let i = 3; i < d.length; i += 4) if (d[i] < 20) clear++;
  if (clear < d.length / 4 * .05) { const lum = i => .3 * d[i] + .59 * d[i + 1] + .11 * d[i + 2], h = []; for (let i = 0; i < d.length; i += 400) h.push(lum(i)); h.sort((a, b) => a - b); const bg = h[Math.floor(h.length * .6)] || 255; for (let i = 0; i < d.length; i += 4) d[i + 3] = 255 * Math.min(1, Math.max(0, (bg * .82 - lum(i)) / (bg * .3))); x.putImageData(g, 0, 0); }
  return trimSig(c); }
async function signDlg() {
  const old = await store(null, 'sig'), date = new Date().toLocaleDateString('nb-NO', { day: '2-digit', month: '2-digit', year: 'numeric' }); let cur = old?.src ? { src: old.src, w: old.w, h: old.h } : null, drawn = false, cv;
  const a = await ask(`<h2>Signer</h2><p id="sgi"></p><div class="pad"><canvas id="sg" width="1160" height="460" aria-label="Tegn signaturen her"></canvas><img id="sgp" alt="Signaturen din" hidden></div>
  <div class="row chips"><button type="button" id="sgc">Tegn ny</button><button type="button" id="sgf">Last opp bilde</button></div>
  <label>Navn under signaturen<input type="text" id="sgn" value="${esc(old?.name || '')}" autocomplete="name"></label><label><input type="checkbox" id="sgd" checked>Ta med dato (${date})</label><label><input type="checkbox" id="sgk" ${old ? 'checked' : ''}>Husk signaturen på denne enheten</label>
  <div class="row end"><button class="knapp sekundaer" value="">Avbryt</button><button class="knapp" value="ok">Plasser</button></div>`,
    d => ({ name: clean(d.querySelector('#sgn').value.trim()), date: d.querySelector('#sgd').checked, keep: d.querySelector('#sgk').checked }), d => {
      cv = d.querySelector('#sg'); const x = cv.getContext('2d'), im = d.querySelector('#sgp'), info = d.querySelector('#sgi'); x.lineWidth = 9; x.lineCap = x.lineJoin = 'round'; x.strokeStyle = '#10204d'; let l = null, m = null;
      const show = () => { im.hidden = !cur; cv.hidden = !!cur; if (cur) im.src = cur.src; info.textContent = cur ? 'Denne signaturen blir brukt.' : 'Tegn signaturen med finger, penn eller mus.'; }, at = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * cv.width / r.width, (e.clientY - r.top) * cv.height / r.height]; };
      cv.onpointerdown = e => { cv.setPointerCapture(e.pointerId); l = m = at(e); drawn = true; x.beginPath(); x.moveTo(...l); x.lineTo(l[0] + .1, l[1]); x.stroke(); };
      cv.onpointermove = e => { if (!l) return; for (const v of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) { const q = at(v), n = [(l[0] + q[0]) / 2, (l[1] + q[1]) / 2]; x.beginPath(); x.moveTo(...m); x.quadraticCurveTo(...l, ...n); x.stroke(); l = q; m = n; } };
      cv.onpointerup = cv.onpointercancel = () => l = null;
      d.querySelector('#sgc').onclick = () => { cur = null; drawn = false; x.clearRect(0, 0, cv.width, cv.height); show(); };
      d.querySelector('#sgf').onclick = async () => { const f = await pick('fImg'); if (!f) return; try { cur = await sigFromFile(f); if (!cur) info.textContent = 'Fant ingen signatur i bildet.'; else show(); } catch { info.textContent = 'Klarte ikke å lese bildet. Bruk JPG eller PNG.'; } }; show(); });
  if (!a) return null; const g = cur || (drawn && trimSig(cv)); if (!g) { toast('Tegn eller last opp en signatur først.'); return null; }
  if (a.data.keep) await store({ ...g, name: a.data.name }, 'sig'); else if (old) await store({}, 'sig');
  return { ...g, text: [a.data.name, a.data.date && date].filter(Boolean).join(', ') };
}

// ---------- Peker, berøring og zoom ----------
const pts = new Map(); let act = null, pinch = null, glide, lastTap = 0, lastXY = [0, 0];
const loc = (e, i) => { const r = S.pages[i].el.getBoundingClientRect(); return [(e.clientX - r.left) / zoom, (e.clientY - r.top) / zoom]; };
view.addEventListener('pointerdown', e => {
  if (!S || busy) return; cancelAnimationFrame(glide); if (document.activeElement?.id === 'cat') document.activeElement.blur();
  if (e.pointerType === 'mouse' && (e.offsetX > view.clientWidth && e.target === view)) return;
  pts.set(e.pointerId, e); try { view.setPointerCapture(e.pointerId); } catch {}
  if (pts.size === 2) { if (act?.undo) act.undo(); act = null; $('loupe').hidden = true; const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), z: zoom, x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 }; drawAll(); return; }
  if (pts.size > 2) return;
  const el = e.target.closest?.('.page'), i = el ? +el.dataset.i : -1, pan = () => { act = { k: 'pan', x: e.clientX, y: e.clientY, l: view.scrollLeft, t: view.scrollTop, v: [0, 0], tm: e.timeStamp }; view.classList.add('pan'); };
  if (e.button === 1 || i < 0) { e.preventDefault(); return pan(); } if (e.button === 2) return;
  const q = loc(e, i), h = e.target.closest('[data-h]'), g = e.target.closest('[data-id]');
  if (h) { const o = S.objs.find(x => x.id === sel); act = { k: 'h', h: h.dataset.h, o, i, s: state(), a: o.h ? o.w / o.h : 1 }; return; }
  if (tool === 'select' || textTool() || tool === 'editimg') {
    const t = e.target.closest('.treff'); if (t) { act = { k: 'treff', t, i, x: e.clientX, y: e.clientY, l: view.scrollLeft, tp: view.scrollTop }; return; }
    if (g && tool === 'edittext') { const o = S.objs.find(x => x.id === +g.dataset.id); if (o.text != null) { pts.clear(); setTimeout(() => editObj(o)); return; } }
    if (g && tool === 'select') { const id = +g.dataset.id, o = S.objs.find(x => x.id === id), dbl = sel === id && e.timeStamp - lastTap < 400; lastTap = e.timeStamp; sel = id; if (dbl && (o.text != null || o.type === 'avvik')) { act = null; pts.clear(); setTimeout(() => editObj(o)); return; } act = { k: 'move', o, i, q, s: state(), kids: S.objs.filter(x => x.parent === id) }; drawAll(); showOpts(); return; }
    if (sel) { sel = null; drawAll(); showOpts(); } return pan();
  }
  if (draft && draft.page !== i) return toast('Fullfør målingen på samme side.');
  const base = { page: i, size: baseSize(i), color: opt.color };
  if (['pen', 'marker'].includes(tool)) { draft = { ...base, type: tool, pts: [q] }; act = { k: 'free', i, undo: () => draft = null }; }
  else if (['rect', 'cover', 'cloud'].includes(tool)) { draft = { ...base, type: tool, x: q[0], y: q[1], w: 0, h: 0 }; act = { k: 'box', i, q, undo: () => draft = null }; }
  else if (tool === 'arrow') { draft = { ...base, type: 'arrow', pts: [q, q] }; act = { k: 'arrow', i, undo: () => draft = null }; }
  else if (['len', 'poly', 'area', 'calib'].includes(tool)) {
    if (['len', 'poly', 'area'].includes(tool) && !S.scales[i]) return toast('Denne siden mangler målestokk.');
    const p = draft ? snapA(draft.pts.at(-2), q, ortho || e.shiftKey) : q; const first = !draft;
    if (first) draft = { ...base, type: tool === 'area' ? 'area' : 'len', cat: tool === 'calib' ? '' : opt.cat[tool === 'area' ? 'area' : 'len'], pts: [p, p] }; else draft.pts[draft.pts.length - 1] = p;
    act = { k: 'pt', i, first, touch: e.pointerType !== 'mouse', dbl: e.timeStamp - lastTap < 400 && Math.hypot(e.clientX - lastXY[0], e.clientY - lastXY[1]) < 12, undo: () => { if (first) draft = null; } }; lastTap = e.timeStamp; lastXY = [e.clientX, e.clientY]; loupe(e, i); drawLayer(i); showOpts();
  } else act = { k: 'click', i, q, x: e.clientX, y: e.clientY };
});
view.addEventListener('pointermove', e => {
  if (!S) return; if (pts.has(e.pointerId)) pts.set(e.pointerId, e);
  if (pinch && pts.size >= 2) { const [a, b] = [...pts.values()], x = (a.clientX + b.clientX) / 2, y = (a.clientY + b.clientY) / 2; view.scrollLeft -= x - pinch.x; view.scrollTop -= y - pinch.y; pinch.x = x; pinch.y = y; setZoom(pinch.z * Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) / pinch.d, x, y); return; }
  if (!act) { if (draft?.pts && e.pointerType === 'mouse' && ['len', 'area'].includes(draft.type)) { draft.pts[draft.pts.length - 1] = snapA(draft.pts.at(-2), loc(e, draft.page), ortho || e.shiftKey); drawLayer(draft.page); } return; }
  const { i } = act, q = i >= 0 ? loc(e, i) : null;
  switch (act.k) {
    case 'pan': { const dt = Math.max(1, e.timeStamp - act.tm), x = act.l - (e.clientX - act.x), y = act.t - (e.clientY - act.y); act.v = [(x - view.scrollLeft) / dt, (y - view.scrollTop) / dt]; act.tm = e.timeStamp; view.scrollLeft = x; view.scrollTop = y; break; }
    case 'treff': if (Math.hypot(e.clientX - act.x, e.clientY - act.y) > 6) act = { k: 'pan', x: act.x, y: act.y, l: act.l, t: act.tp, v: [0, 0], tm: e.timeStamp }; break;
    case 'move': { const dx = q[0] - act.q[0], dy = q[1] - act.q[1]; if (!act.on && Math.hypot(dx, dy) * zoom < 4) break; act.on = 1; act.q = q; for (const o of [act.o, ...act.kids]) { if (o.pts) o.pts = o.pts.map(p => [p[0] + dx, p[1] + dy]); else { o.x += dx; o.y += dy; if (o !== act.o && o.px != null) { o.px += dx; o.py += dy; } } } drawLayer(i); break; }
    case 'h': { const o = act.o; act.on = 1; if (act.h[0] === 'p') { const k = +act.h.slice(1); o.pts[k] = snapA(o.pts[k ? k - 1 : 1], q, ortho || e.shiftKey); loupe(e, i); } else if (act.h === 'tip') [o.px, o.py] = q; else if (act.h === 'w') o.w = Math.max(o.size * 4, q[0] - o.x); else { o.w = Math.max(4, q[0] - o.x); o.h = o.type === 'img' ? o.w / act.a : Math.max(4, q[1] - o.y); } drawLayer(i); break; }
    case 'free': { const l = draft.pts.at(-1); if (Math.hypot(q[0] - l[0], q[1] - l[1]) * zoom > 2) { draft.pts.push(q); drawLayer(i); } break; }
    case 'box': Object.assign(draft, { x: Math.min(q[0], act.q[0]), y: Math.min(q[1], act.q[1]), w: Math.abs(q[0] - act.q[0]), h: Math.abs(q[1] - act.q[1]) }); drawLayer(i); break;
    case 'arrow': draft.pts[1] = q; drawLayer(i); break;
    case 'pt': { const p = act.first && !act.touch ? q : q; if (act.touch) { if (act.first) draft.pts = [p, p]; else draft.pts[draft.pts.length - 1] = snapA(draft.pts.at(-2), p, ortho); loupe(e, i); drawLayer(i); } break; }
  }
});
function up(e) {
  if (!pts.delete(e.pointerId)) return; view.classList.remove('pan'); $('loupe').hidden = true;
  if (pinch) { if (pts.size < 2) { pinch = null; soon(); } act = null; return; }
  const a = act; act = null; if (!a || !S) return; if (e.type === 'pointercancel') { a.undo?.(); return drawAll(); }
  switch (a.k) {
    case 'pan': if (e.pointerType !== 'mouse' && e.timeStamp - a.tm < 60) { let [x, y] = a.v, t0 = performance.now(); const go = t => { const d = t - t0; t0 = t; view.scrollLeft += x * d; view.scrollTop += y * d; const k = Math.exp(-d / 260); x *= k; y *= k; if (Math.hypot(x, y) > .02) glide = requestAnimationFrame(go); }; glide = requestAnimationFrame(go); } break;
    case 'treff': a.t.dataset.t != null ? (tool === 'copyfont' ? copyFont : editText)(a.i, +a.t.dataset.t) : editImg(a.i, +a.t.dataset.im); break;
    case 'move': case 'h': if (a.on) { snap(a.s); changed(); } break;
    case 'free': case 'box': case 'arrow': { const d = draft; draft = null; if (d.pts ? len(d.pts) * zoom > 3 : d.w * zoom > 3 && d.h * zoom > 3) { snap(); add(d); } changed(); break; }
    case 'pt': if (tool === 'len' || tool === 'calib') { if (!a.first) { if (tool === 'calib') { const d = draft; draft = null; calibrate(d); drawAll(); } else finish(true); } }
      else if (a.dbl && !a.first) finish(); else if (!a.first) { draft.pts.push([...draft.pts.at(-1)]); } showOpts(); break;
    case 'click': if (Math.hypot(e.clientX - a.x, e.clientY - a.y) < 60) place(a); break;
  }
}
view.addEventListener('pointerup', up); view.addEventListener('pointercancel', up); view.addEventListener('contextmenu', e => { if (draft) { e.preventDefault(); finish(); } });
async function place({ i, q }) {
  const s = baseSize(i), p = S.pages[i], b = { page: i, size: s, color: opt.color };
  if (tool === 'head') { snap(); add({ ...b, type: 'count', sym: 'head', x: q[0], y: q[1], cat: SYM.head, r: S.req.max / 2, color: opt.color }); return changed(); }
  if (tool === 'avvik') return avvikDlg(null, { ...b, x: q[0], y: q[1] });
  if (tool === 'align') { if (!alignP || alignP.page !== i) { alignP = { page: i, q }; return drawLayer(i); } S.cmp.dx += q[0] - alignP.q[0]; S.cmp.dy += q[1] - alignP.q[1]; alignP = null; ver++; setTool('select'); return; }
  if (tool === 'stamp') { const o = { ...b, ...stampP, size: s * 1.5, type: 'stamp' }, [w, h] = stampSz(o); o.x = q[0] - w / 2; o.y = q[1] - h / 2; snap(); const id = add(o); setTool('select'); sel = id; return changed(); }
  if (tool === 'put') { snap(); const ids = new Map(), root = putP.objs[0]; for (const src of putP.objs) { const o = { ...structuredClone(src), page: i }; delete o.id; if (o.pts) o.pts = o.pts.map(p => [p[0] + q[0], p[1] + q[1]]); else { o.x += q[0]; o.y += q[1]; if (o.px != null) { o.px += q[0]; o.py += q[1]; } } if (putP.auto) o.size = s; if (src !== root) o.parent = ids.get(0); const id = add(o); if (src === root) ids.set(0, id); } return changed(); }
  if (tool === 'count') { snap(); add({ ...b, type: 'count', x: q[0], y: q[1], cat: opt.count, color: opt.cc }); return changed(); }
  if (tool === 'sign') { if (!sigP) return; const g = sigP; sigP = null; let h = s * 3.4, w = h * g.w / g.h; if (w > s * 15) { h *= s * 15 / w; w = s * 15; } const x = Math.max(0, Math.min(q[0], p.W - w)); snap(); const id = add({ ...b, type: 'img', src: g.src, x, y: q[1] - h, w, h }); if (g.text) add({ ...b, type: 'text', parent: id, text: g.text, x, y: q[1] + s, size: s * .75, color: '#111111' }); setTool('select'); sel = id; changed(); return toast('Signert. Velg «Lagre låst kopi» før du sender den.'); }
  if (tool === 'text' && opt.txt) { const x = opt.txt, a = await askStyled('Ny tekst', '', 'Sett inn', '', x.name, x.cands); if (!a?.t.trim()) return; snap(); const id = add({ type: 'text', page: i, x: q[0], y: q[1] + x.size * .3, text: a.t, size: x.size, hs: x.hs, color: x.color, bold: x.bold, it: x.it, font: a.f?.id, fname: x.name }); setTool('select'); sel = id; return changed(); }
  const k = tool, t = await askText({ note: 'Nytt notat', bubble: 'Tekst i boblen', callout: 'Kommentar', text: 'Ny tekst' }[k]); if (!t?.trim()) return; snap(); let id;
  if (k === 'text') id = add({ ...b, type: 'text', x: q[0], y: q[1] + s * .3, text: t });
  else { const w = Math.min(s * 15, Math.max(s * 5, Math.max(...t.split('\n').map(l => tw(l, s))) + s * 1.4)), o = { ...b, type: k === 'callout' ? 'bubble' : k, lead: k === 'callout' || undefined, text: t, w, x: q[0], y: q[1] };
    if (k !== 'note') { o.px = q[0]; o.py = q[1]; const h = boxH(o), g = s * (o.lead ? 3.5 : 2); o.x = q[0] + g + w < p.W ? q[0] + g : Math.max(0, q[0] - g - w); o.y = q[1] - g - h > 0 ? q[1] - g - h : q[1] + g; } else { o.x = Math.max(0, Math.min(o.x, p.W - w)); } id = add(o); }
  setTool('select'); sel = id; changed();
}
function loupe(e, i) { if (e.pointerType === 'mouse') return; const c = $('loupe'), x = c.getContext('2d'), p = S.pages[i], q = loc(e, i), R = 65 / 2 / zoom; c.hidden = false; c.style.left = e.clientX < innerWidth / 2 && e.clientY < 320 ? 'calc(100% - 140px)' : '10px'; x.fillStyle = '#fff'; x.fillRect(0, 0, 260, 260);
  for (const s of [p.base, p.det]) if (s?.width) { const k = s.r.scale; x.drawImage(s, (q[0] - R - s.r.x) * k, (q[1] - R - s.r.y) * k, 2 * R * k, 2 * R * k, 0, 0, 260, 260); }
  x.strokeStyle = '#d62828'; x.lineWidth = 2; x.beginPath(); x.moveTo(130, 100); x.lineTo(130, 160); x.moveTo(100, 130); x.lineTo(160, 130); x.stroke(); }
view.addEventListener('wheel', e => { if (!S || !(e.ctrlKey || e.metaKey)) return; e.preventDefault(); setZoom(zoom * Math.exp(-Math.max(-60, Math.min(60, e.deltaY)) * (Math.abs(e.deltaY) < 40 ? .01 : .0035)), e.clientX, e.clientY); }, { passive: false });
view.addEventListener('mousedown', e => e.button === 1 && e.preventDefault());

// ---------- Måleliste ----------
const measures = () => { const g = new Map(); for (const o of S.objs) if (['len', 'area', 'count'].includes(o.type)) { const k = o.type + '|' + (o.cat || ''); if (!g.has(k)) g.set(k, { type: o.type, cat: o.cat || '', l: [] }); g.get(k).l.push(o); } return [...g.values()].sort((a, b) => a.type.localeCompare(b.type) || a.cat.localeCompare(b.cat, 'nb')); };
const TN = { len: 'Lengde', area: 'Areal', count: 'Antall' }, sum = g => g.type === 'count' ? g.l.length + ' stk' : (g.type === 'len' ? fmtL : fmtA)(g.l.reduce((s, o) => s + (val(o) || 0), 0));
let pmode = 'list';
function openPanel(m) { pmode = m; $('panel').hidden = false; showPanel(true); }
const PTABS = [['list', 'Mål'], ['notes', 'Notater'], ['search', 'Søk'], ['avvik', 'Avvik'], ['box', 'Kasse']];
const phead = () => `<div class="hd"><div class="tabs">${PTABS.map(([k, n]) => `<button data-p="${k}" class="${k === pmode ? 'on' : ''}">${n}</button>`).join('')}</div><button class="tb" data-x aria-label="Lukk">${ic('x')}</button></div>`;
function showPanel(force) {
  const el = $('panel'); if (el.hidden || !S) return; if (pmode === 'search') return searchPanel(force); if (pmode === 'avvik') return avvikPanel(); if (pmode === 'box') return boxPanel(); const g = measures(), n = S.objs.filter(o => ['note', 'bubble', 'text'].includes(o.type));
  if (pmode === 'notes') { el.innerHTML = phead() + '<h2>Notater</h2>' + (n.length ? n.map(o => `<button class="r" data-go="${o.id}"><span>${esc(o.text)}</span><b>s. ${o.page + 1}</b></button>`).join('') : '<p>Ingen notater ennå.</p>'); return; }
  el.innerHTML = phead() + chkHtml() + '<h2>Måleliste</h2>' + (g.length ? g.map(g => `<h3>${TN[g.type]}${g.cat ? ': ' + esc(g.cat) : ''}</h3>${g.type === 'count' ? [...new Set(g.l.map(o => o.page))].sort((a, b) => a - b).map(p => `<button class="r" data-go="${g.l.find(o => o.page === p).id}"><span>Side ${p + 1}</span><b>${g.l.filter(o => o.page === p).length} stk</b></button>`).join('') : g.l.map((o, k) => `<button class="r" data-go="${o.id}"><span>Nr. ${k + 1}, side ${o.page + 1}</span><b>${valTxt(o)}</b></button>`).join('')}<div class="r"><b>Sum</b><b>${sum(g)}</b></div>`).join('') + '<button class="knapp" data-csv>Eksporter til Excel</button>' : '<p>Ingen mål ennå. Bruk Lengde, Rørstrekk, Areal eller Tell.</p>');
}
$('panel').onclick = e => { const pt = e.target.closest('[data-p]'); if (pt) return openPanel(pt.dataset.p); if (panelClick(e)) return; if (e.target.closest('[data-x]')) return $('panel').hidden = true; if (e.target.closest('[data-csv]')) return csv(); const b = e.target.closest('[data-go]'); if (!b) return; const o = S.objs.find(x => x.id == b.dataset.go); if (!o) return; setTool('select'); sel = o.id; const [x0, y0, x1, y1] = bbox(o); goTo(o.page, (x0 + x1) / 2, (y0 + y1) / 2); drawAll(); showOpts(); };
function goTo(pg, x, y) { const r = S.pages[pg].el.getBoundingClientRect(), v = view.getBoundingClientRect(); view.scrollLeft += r.left + x * zoom - v.left - v.width / 2; view.scrollTop += r.top + y * zoom - v.top - v.height * (innerWidth < 760 ? .2 : .5); }
function csv() { const q = s => `"${String(s).replace(/^([=+@-])/, "'$1").replace(/"/g, '""')}"`, d = (v, n) => v == null ? '' : v.toFixed(n).replace('.', ','), R = [['Type', 'Navn', 'Side', 'Målestokk', 'Verdi', 'Enhet'].map(q).join(';')];
  for (const g of measures()) { if (g.type === 'count') for (const p of [...new Set(g.l.map(o => o.page))]) R.push([q('Antall'), q(g.cat), p + 1, '', g.l.filter(o => o.page === p).length, 'stk'].join(';')); else for (const o of g.l) R.push([q(TN[g.type]), q(g.cat), o.page + 1, q(scaleTxt(o.page)), g.type === 'len' ? d(val(o) / 1000, 3) : d(val(o), 3), g.type === 'len' ? 'm' : 'm²'].join(';'));
    const t = g.l.reduce((s, o) => s + (g.type === 'count' ? 1 : val(o) || 0), 0); R.push([q('Sum ' + TN[g.type].toLowerCase()), q(g.cat), '', '', g.type === 'count' ? t : d(g.type === 'len' ? t / 1000 : t, 3), { len: 'm', area: 'm²', count: 'stk' }[g.type]].join(';')); }
  work(async () => { try { if (await deliver(new TextEncoder().encode('\ufeff' + R.join('\r\n')), S.name.replace(/\.pdf$/i, '') + ' - måleliste.csv', 'text/csv')) toast('Målelisten er lagret. Åpne den i Excel.'); } catch { toast('Målelisten ble ikke lagret.'); } }); }

// ---------- Sidevalg ----------
// "144", "123-156, 160", "10-" -> sidenumre fra 0. null hvis noe er feil.
function parsePages(t, n) { const r = []; for (const x of t.split(/[,;\s]+(?=\d|-)/).map(v => v.replace(/\s/g, '')).filter(Boolean)) { const m = x.replace(/[–—]/g, '-').match(/^(\d+)?(-)?(\d+)?$/); if (!m || (!m[1] && !m[3])) return null; const a = m[1] ? +m[1] : 1, b = m[2] ? (m[3] ? +m[3] : n) : a; if (a < 1 || b < 1 || a > n || b > n) return null; for (let i = a; a <= b ? i <= b : i >= b; i += a <= b ? 1 : -1) r.push(i - 1); } return r.length ? r : null; }
const shortR = a => { const r = []; for (let i = 0; i < a.length;) { let j = i; while (a[j + 1] === a[j] + 1) j++; r.push(i === j ? `${a[i] + 1}` : `${a[i] + 1}-${a[j] + 1}`); i = j + 1; } return r.join(', '); };
const baseName = () => S.name.replace(/\.pdf$/i, '');
async function deliverMany(files, zip) { if (files.length === 1) return deliver(files[0].bytes, files[0].name, 'application/pdf'); if (FJ) return FJ.saveMany(files); return deliver(zipSync(Object.fromEntries(files.map(f => [f.name, [f.bytes, { level: 0 }]]))), zip + '.zip', 'application/zip'); }
const encMsg = (e, f) => /encrypt/i.test(e?.message + e?.name) ? `${f || 'PDF-en'} er beskyttet og kan ikke slås sammen, deles eller endres.` : `Klarte ikke å lese ${f || 'filen'}.`;

// ---------- Sideverktøy ----------
let org = new Set(), orgLast = -1, orgIO;
function turnObj(o, H) { const f = (x, y) => [H - y, x]; o = { ...o }; // 90 grader med klokka, H = gammel sidehøyde
  if (o.pts) o.pts = o.pts.map(p => f(...p)); else if (o.type === 'text' || o.type === 'count' || o.type === 'avvik') { [o.x, o.y] = f(o.x, o.y); if (o.type === 'text') o.rot = ((o.rot || 0) + 90) % 360; }
  else { const [a, b, c, d] = bbox(o), m = f((a + c) / 2, (b + d) / 2); if (['rect', 'cover', 'cloud', 'img'].includes(o.type)) [o.w, o.h] = [d - b, c - a]; const w = ['rect', 'cover', 'cloud', 'img'].includes(o.type) ? o.w : c - a, h = ['rect', 'cover', 'cloud', 'img'].includes(o.type) ? o.h : d - b; o.x = m[0] - w / 2; o.y = m[1] - h / 2; if (o.px != null) [o.px, o.py] = f(o.px, o.py); }
  return o; }
async function turnImg(src) { const im = new Image(); im.src = src; await im.decode(); const c = document.createElement('canvas'); c.width = im.naturalHeight; c.height = im.naturalWidth; const x = c.getContext('2d'); x.translate(c.width, 0); x.rotate(Math.PI / 2); x.drawImage(im, 0, 0); return src.startsWith('data:image/png') ? c.toDataURL() : c.toDataURL('image/jpeg', .92); }
// list: ny rekkefølge [{i, rot}]
async function applyPages(list, bytes) {
  const b = bytes || await core.arrange(S.bytes, list); snap(); const objs = [], ocr = {}, sc = [], keep = new Set();
  for (const [k, { i, rot = 0 }] of list.entries()) { sc[k] = S.scales[i]; if (i < 0) continue; const n = ((rot % 360) + 360) % 360 / 90, p = S.pages[i];
    for (let o of S.objs) if (o.page === i) { let H = p.H, W = p.W; o = { ...o }; for (let q = 0; q < n; q++) { if (o.type === 'img') o.src = await turnImg(o.src); o = turnObj(o, H); [H, W] = [W, H]; } objs.push({ ...o, page: k }); keep.add(o.id); }
    if (S.ocr[i]) ocr[k] = S.ocr[i].map(t => { let H = p.H, W = p.W; for (let q = 0; q < n; q++) { t = { ...t, x: H - t.y, y: t.x, rot: ((t.rot || 0) + 90) % 360 }; [H, W] = [W, H]; } return t; }); }
  Object.assign(S, { objs, ocr, scales: sc }); sel = null; await setBytes(b); changed();
}
function openOrg() { if (!S) return; org = new Set([curPage()]); $('org').hidden = false; drawOrg(); $('orgG').children[curPage()]?.scrollIntoView({ block: 'center' }); }
function drawOrg() {
  const g = $('orgG'), top = g.scrollTop; orgIO?.disconnect(); orgIO = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { orgIO.unobserve(e.target); thumb(e.target); } }), { root: g, rootMargin: '300px' });
  g.innerHTML = S.pages.map((p, i) => `<button class="th ${org.has(i) ? 'on' : ''}" data-i="${i}" draggable="true" aria-pressed="${org.has(i)}"><span class="im" style="aspect-ratio:${p.W}/${p.H};${p.W > p.H ? 'width:100%' : 'height:100%'}"><canvas></canvas><svg viewBox="0 0 ${p.W} ${p.H}">${S.objs.filter(o => o.page === i).flatMap(prims).map(svgOf).join('')}</svg></span><span>${i + 1}</span></button>`).join('');
  [...g.children].forEach(c => orgIO.observe(c)); g.scrollTop = top; orgInfo();
}
const orgInfo = () => { const a = [...org].sort((x, y) => x - y); $('orgS').value = shortR(a); $('orgN').textContent = `${a.length} av ${S.pages.length} valgt`; document.querySelectorAll('.th').forEach(t => { const on = org.has(+t.dataset.i); t.classList.toggle('on', on); t.setAttribute('aria-pressed', on); }); };
async function thumb(el) { const p = S?.pages[+el.dataset.i], c = el.querySelector('canvas'); if (!p) return; const v = p.pg.getViewport({ scale: 260 / Math.max(p.W, p.H) }); c.width = v.width; c.height = v.height; try { await p.pg.render({ canvasContext: c.getContext('2d'), viewport: v }).promise; } catch {} }
$('orgG').onclick = e => { const t = e.target.closest('.th'); if (!t) return; const i = +t.dataset.i; if (e.shiftKey && orgLast >= 0) { for (let k = Math.min(i, orgLast); k <= Math.max(i, orgLast); k++) org.add(k); } else if (org.has(i)) org.delete(i); else org.add(i); orgLast = i; orgInfo(); };
$('orgG').ondblclick = e => { const t = e.target.closest('.th'); if (t) { $('org').hidden = true; S.pages[+t.dataset.i].el.scrollIntoView(); soon(); } };
let dragI = -1; $('orgG').ondragstart = e => { const t = e.target.closest?.('.th'); if (!t) return; dragI = +t.dataset.i; e.dataTransfer.setData('text/plain', dragI); e.dataTransfer.effectAllowed = 'move'; if (!org.has(dragI)) { org = new Set([dragI]); orgInfo(); } };
$('orgG').ondragover = e => { if (dragI >= 0) { e.preventDefault(); document.querySelectorAll('.th.mark').forEach(t => t.classList.remove('mark')); e.target.closest?.('.th')?.classList.add('mark'); } };
$('orgG').ondrop = e => { if (dragI < 0) return; e.preventDefault(); e.stopPropagation(); const t = e.target.closest?.('.th'); dragI = -1; if (t) moveTo(+t.dataset.i); };
$('orgG').ondragend = () => { dragI = -1; document.querySelectorAll('.th.mark').forEach(t => t.classList.remove('mark')); };
const orgSel = () => [...org].sort((a, b) => a - b);
async function orgRun(list, nsel) { await work(async () => { await applyPages(list); org = new Set(nsel); drawOrg(); }, 'Endrer sidene …'); }
function moveTo(at) { const a = orgSel(), rest = S.pages.map((_, i) => i).filter(i => !org.has(i)); if (!a.length || org.has(at)) return; let k = rest.indexOf(at); if (at > a[0]) k++; const l = [...rest.slice(0, k), ...a, ...rest.slice(k)]; return orgRun(l.map(i => ({ i })), a.map((_, n) => k + n)); }
$('orgS').onchange = () => { const v = $('orgS').value.trim(), a = v ? parsePages(v, S.pages.length) : []; if (!a) return toast('Skriv sidene slik: 144 eller 123-156, 160.'); org = new Set(a); orgInfo(); $('orgG').children[a[0]]?.scrollIntoView({ block: 'center' }); };
$('orgA').onclick = async e => {
  const k = e.target.closest('[data-o]')?.dataset.o, a = orgSel(), n = S.pages.length; if (!k || busy) return;
  if (k === 'close') { $('org').hidden = true; return render(); } if (k === 'all') { org = org.size === n ? new Set() : new Set(S.pages.keys()); return orgInfo(); } if (k === 'split') return splitDlg();
  if (k === 'ins') { const f = await pick('fPdfM'); if (!f?.length) return; const at = a.length ? a.at(-1) + 1 : n; return work(async () => { let b = S.bytes, c = 0; for (const x of f) { try { const r = await core.insertPdf(b, new Uint8Array(await x.arrayBuffer()), at + c); b = r.bytes; c += r.n; } catch (er) { return toast(encMsg(er, x.name)); } } await applyPages([...Array(at).keys(), ...Array(c).fill(-1), ...Array(n - at).keys()].map((v, q) => ({ i: q < at ? v : q < at + c ? -1 : v + at })), b); org = new Set(Array.from({ length: c }, (_, q) => at + q)); drawOrg(); toast(`${c} sider satt inn.`); }, 'Setter inn …'); }
  if (!a.length) return toast('Velg sider først.');
  if (k === 'rl' || k === 'rr') return orgRun(S.pages.map((_, i) => ({ i, rot: org.has(i) ? (k === 'rr' ? 90 : 270) : 0 })), a);
  if (k === 'del') { if (a.length === n) return toast('Du kan ikke slette alle sidene.'); if (await confirmBox(`Slette side ${shortR(a)} fra dokumentet? Du kan angre til du lukker filen.`, 'Slett')) return orgRun(S.pages.map((_, i) => ({ i })).filter(x => !org.has(x.i)), [Math.min(a[0], n - a.length - 1)]); return; }
  if (k === 'mv') { const r = await ask(`<h2>Flytt side ${shortR(a)}</h2><label>Flytt til før side (skriv ${n + 1} for å legge sist)<input type="text" inputmode="numeric" id="mv"></label><div class="row end"><button class="knapp sekundaer" value="">Avbryt</button><button class="knapp" value="ok">Flytt</button></div>`, d => +d.querySelector('#mv').value); if (!r) return; if (!(r.data >= 1 && r.data <= n + 1)) return toast(`Skriv et tall fra 1 til ${n + 1}.`); const t = r.data - 1, rest = S.pages.map((_, i) => i).filter(i => !org.has(i)), c = rest.filter(i => i < t).length; return orgRun([...rest.slice(0, c), ...a, ...rest.slice(c)].map(i => ({ i })), a.map((_, q) => c + q)); }
  if (k === 'ext') return work(async () => { const [b] = await core.subsets(await flat(), [a]); if (await deliver(b, `${baseName()} side ${shortR(a).replace(/, /g, '_')}.pdf`.slice(0, 180), 'application/pdf')) toast('Ny PDF lagret med ' + a.length + ' sider.'); }, 'Henter ut …');
};
async function splitDlg() {
  const n = S.pages.length, r = await ask(`<h2>Del opp PDF-en</h2><p>${n} sider. Originalen endres ikke.</p>
  <label><input type="radio" name="sm" value="n" checked>Fast antall sider i hver fil <input type="text" inputmode="numeric" id="sn1" value="${n > 20 ? 10 : 1}" class="kort"></label>
  <label><input type="radio" name="sm" value="r">Egne deler, skilt med semikolon<input type="text" id="sr" placeholder="1-10; 11-25; 26-"></label><p id="si" role="status"></p>
  <div class="row end"><button class="knapp sekundaer" value="">Avbryt</button><button class="knapp" value="ok">Del opp</button></div>`, d => d.g, d => {
    const up = () => { const m = d.querySelector('[name=sm]:checked').value; let g = null; if (m === 'n') { const k = Math.floor(+d.querySelector('#sn1').value); if (k > 0) g = Array.from({ length: Math.ceil(n / k) }, (_, i) => Array.from({ length: Math.min(k, n - i * k) }, (_, j) => i * k + j)); } else { g = d.querySelector('#sr').value.split(';').filter(x => x.trim()).map(x => parsePages(x, n)); if (!g.length || g.includes(null)) g = null; } d.g = g; d.querySelector('#si').textContent = g ? `Blir ${g.length} ${g.length === 1 ? 'fil' : 'filer'}${FJ || g.length < 2 ? '' : ' i en zip-fil'}.` : 'Skriv delene slik: 1-10; 11-25; 26-'; d.querySelector('[value=ok]').disabled = !g; };
    d.querySelector('#sr').onfocus = () => { d.querySelector('[value=r]').checked = true; up(); }; d.oninput = up; up(); });
  if (r?.data) work(async () => { const p = await core.subsets(await flat(), r.data), w = String(n).length, z = a => { const v = a.map(x => String(x + 1).padStart(w, '0')); return v.length > 1 ? v[0] + '-' + v.at(-1) : v[0]; }; if (await deliverMany(p.map((bytes, i) => ({ bytes, name: `${baseName()} side ${z(r.data[i])}.pdf` })).map((f, i, all) => all.findIndex(x => x.name === f.name) === i ? f : { ...f, name: f.name.replace('.pdf', ` (${i + 1}).pdf`) }), baseName() + ' delt')) toast(`${p.length} filer lagret.`); }, 'Deler opp …');
}
async function mergeDlg() {
  let fs = S ? [{ name: S.name + ' (åpen nå)', cur: 1, n: S.pages.length, r: '' }] : [];
  const r = await ask(`<h2>Slå sammen PDF-er</h2><p>Filene settes sammen i denne rekkefølgen. Skriv sidetall for å ta med bare noen sider.</p><div id="ml" class="stack"></div><p id="mi" role="status"></p><button type="button" class="knapp sekundaer" id="ma">Legg til PDF-er</button><div class="row end"><button class="knapp sekundaer" value="">Avbryt</button><button class="knapp" value="ok">Slå sammen</button></div>`, () => fs, d => {
    const L = d.querySelector('#ml'), ok = () => { const bad = fs.some(f => f.r.trim() && !parsePages(f.r, f.n)), n = bad ? 0 : fs.reduce((s, f) => s + (f.r.trim() ? parsePages(f.r, f.n).length : f.n), 0); d.querySelector('#mi').textContent = bad ? 'Et av sidevalgene er ugyldig. Skriv for eksempel 1-4, 8.' : fs.length ? `${n} sider til sammen.` : ''; d.querySelector('[value=ok]').disabled = bad || fs.length < 2; };
    const up = () => { L.innerHTML = fs.map((f, i) => `<div class="mf"><span><b>${esc(f.name)}</b><small>${f.n} ${f.n === 1 ? 'side' : 'sider'}</small></span><input type="text" data-r="${i}" value="${esc(f.r)}" placeholder="alle" aria-label="Sider fra ${esc(f.name)}"><button type="button" data-u="${i}" aria-label="Flytt opp" ${i ? '' : 'disabled'}>${ic('arrow-up')}</button><button type="button" data-w="${i}" aria-label="Flytt ned" ${i < fs.length - 1 ? '' : 'disabled'}>${ic('arrow-down')}</button><button type="button" data-d="${i}" aria-label="Fjern">${ic('x')}</button></div>`).join(''); ok(); };
    L.oninput = e => { fs[+e.target.dataset.r].r = e.target.value; ok(); }; L.onclick = e => { const b = e.target.closest('button'); if (!b) return; const { u, w, d: x } = b.dataset; if (x != null) fs.splice(+x, 1); else { const i = +(u ?? w), j = u != null ? i - 1 : i + 1; [fs[i], fs[j]] = [fs[j], fs[i]]; } up(); };
    d.querySelector('#ma').onclick = async () => { for (const f of await pick('fPdfM') || []) { try { const b = new Uint8Array(await f.arrayBuffer()); fs.push({ name: f.name, bytes: b, n: await core.pageCount(b), r: '' }); } catch (e) { d.querySelector('#mi').textContent = encMsg(e, f.name); continue; } up(); } }; up(); });
  if (!r) return; let b; await work(async () => { b = await core.merge(await Promise.all(fs.map(async f => ({ name: f.name, bytes: f.cur ? await flat() : f.bytes, idx: f.r.trim() ? parsePages(f.r, f.n) : null })))); }, 'Slår sammen …');
  if (b) { const cur = fs.some(f => f.cur); if (cur) dirty = false; await openBytes('Sammenslått.pdf', b); dirty = true; $('org').hidden = true; toast(`Slått sammen: ${S.pages.length} sider. Husk å lagre.`); }
}

// ---------- Utskrift ----------
const PAPER = { A4: [210, 297], A3: [297, 420], A2: [420, 594], A1: [594, 841], A0: [841, 1189], Letter: [215.9, 279.4] }, PT = 72 / 25.4;
// Regner ut arkene. o: {paper:[b,h] mm | null, ori, mode, pct, target, margin mm, tile, overlap mm}
function layout(W, H, k, o) {
  const m = o.margin * PT, one = land => {
    let [a, b] = (o.paper || [Math.min(W, H) / PT, Math.max(W, H) / PT]).map(v => v * PT); const sw = land ? b : a, sh = land ? a : b;
    const mm = o.paper ? m : 0, sc = o.mode === 'fit' ? Math.min((sw - 2 * mm) / W, (sh - 2 * mm) / H) : o.mode === 'scale' ? (k ? k / o.target : NaN) : o.mode === 'pct' ? o.pct / 100 : 1, w = W * sc, h = H * sc;
    if (o.tile && (w > sw + .5 || h > sh + .5)) { const ov = o.overlap * PT, iw = sw - 2 * m, ih = sh - 2 * m, nx = Math.max(1, Math.ceil((w - ov - .5) / (iw - ov))), ny = Math.max(1, Math.ceil((h - ov - .5) / (ih - ov))), l = []; for (let r = 0; r < ny; r++) for (let c = 0; c < nx; c++) l.push({ w: sw, h: sh, sc, x: m - c * (iw - ov), y: sh - m - h + r * (ih - ov), clip: [m, m, iw, ih], t: [r, c, ny, nx] }); return { l, sc, cut: false }; }
    return { l: [{ w: sw, h: sh, sc, x: (sw - w) / 2, y: (sh - h) / 2, clip: [0, 0, sw, sh] }], sc, cut: w > sw + .5 || h > sh + .5 }; };
  if (o.ori === 'p') return one(false); if (o.ori === 'l') return one(true); const a = one(W > H), b = one(W <= H); return b.l.length < a.l.length || (a.cut && !b.cut) ? b : a;
}
const near = (a, b) => Math.abs(a - b) < .004;
async function printDlg() {
  if (!S || busy) return; finish(); const n = S.pages.length, c0 = curPage(), prn = FJ ? await FJ.printers().catch(() => []) : [], old = await store(null, 'print') || {};
  const q = (id, l, s) => `<label>${l}<select id="${id}">${s.map(([v, t]) => `<option value="${esc(v)}" ${String(old[id] ?? '') === String(v) ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;
  const r = await ask(`<h2>Skriv ut</h2><div class="pr"><div>
   <fieldset><legend>Sider</legend><label><input type="radio" name="pp" value="all" ${n === 1 ? 'checked' : ''}>Alle (${n})</label><label><input type="radio" name="pp" value="cur" ${n > 1 ? 'checked' : ''}>Denne siden (${c0 + 1})</label><label><input type="radio" name="pp" value="sel">Utvalg<input type="text" id="ps" placeholder="144 eller 123-156, 160"></label>${q('oe', 'Fra utvalget', [['', 'Alle sidene'], ['1', 'Bare oddetall'], ['0', 'Bare partall']])}</fieldset>
   <fieldset><legend>Størrelse</legend>${q('paper', 'Papir', [['A4', 'A4'], ['A3', 'A3'], ['A2', 'A2'], ['A1', 'A1'], ['A0', 'A0'], ['Letter', 'Letter'], ['same', 'Samme som PDF-siden'], ['own', 'Egen størrelse']])}<div id="own" class="row"><input type="text" id="ow" inputmode="decimal" class="kort" value="${old.ow || 297}" aria-label="Bredde i mm"> × <input type="text" id="oh" inputmode="decimal" class="kort" value="${old.oh || 420}" aria-label="Høyde i mm"> mm</div>
   ${q('ori', 'Retning', [['auto', 'Automatisk'], ['p', 'Stående'], ['l', 'Liggende']])}${q('mode', 'Skalering', [['fit', 'Tilpass til arket'], ['act', 'Faktisk størrelse (100 %)'], ['pct', 'Egen prosent'], ['scale', 'Bestemt målestokk']])}
   <label id="lp">Prosent<input type="text" id="pct" inputmode="decimal" value="${old.pct || 50}"></label><label id="lt">Skriv ut i målestokk 1:<input type="text" id="tgt" inputmode="decimal" value="${old.tgt || 100}"></label><label id="lm">Marg i mm<input type="text" id="mar" inputmode="decimal" value="${old.mar ?? 5}"></label>
   <label><input type="checkbox" id="tile" ${old.tile ? 'checked' : ''}>Fordel på flere ark når siden er større enn arket</label></fieldset>
   <fieldset><legend>Innhold</legend><label><input type="checkbox" id="nt" ${old.nt === false ? '' : 'checked'}>Ta med notater og mål</label><label><input type="checkbox" id="ct" ${old.ct ? 'checked' : ''}>Skriv et kontrollmål på 100 mm nederst</label></fieldset>
   ${FJ ? `<fieldset><legend>Skriver</legend>${q('dev', 'Skriver', [...prn.map(p => [p.name, p.displayName || p.name]), ['', 'Velg i Windows sin dialog']])}<label>Antall<input type="text" id="cop" inputmode="numeric" value="1"></label>${q('dup', 'Tosidig', [['simplex', 'Nei'], ['longEdge', 'Vend på langsiden'], ['shortEdge', 'Vend på kortsiden']])}<label><input type="checkbox" id="col" ${old.col === false ? '' : 'checked'}>Farger</label></fieldset>` : ''}
   </div><div class="pv"><div id="pv"></div><p id="pi" role="status"></p></div></div>
   <div class="row end"><button class="knapp sekundaer" value="">Avbryt</button><button class="knapp ${FJ || AND ? 'sekundaer' : ''}" value="pdf">${FJ || AND ? 'Lagre som PDF' : 'Lag utskriftsfil (PDF)'}</button>${FJ || AND ? '<button class="knapp" value="print">Skriv ut</button>' : ''}</div>${FJ || AND ? '' : '<p>Nettsiden kan ikke skrive ut selv. Åpne utskriftsfilen og velg «Faktisk størrelse» i skriverdialogen.</p>'}`, d => d.res, d => {
    d.classList.add('bred'); const g = i => d.querySelector('#' + i), v = i => parseFloat(String(g(i)?.value).replace(',', '.')); let th = {};
    const up = async () => {
      const pp = d.querySelector('[name=pp]:checked').value, ps = pp === 'all' ? [...S.pages.keys()] : pp === 'cur' ? [c0] : parsePages(g('ps').value, n), oe = g('oe').value, pg = ps?.filter(i => oe === '' || (i + 1) % 2 === +oe), mode = g('mode').value, pa = g('paper').value; g('own').hidden = pa !== 'own'; g('lp').hidden = mode !== 'pct'; g('lt').hidden = mode !== 'scale'; g('lm').hidden = pa === 'same';
      const o = { paper: pa === 'same' ? null : pa === 'own' ? [v('ow'), v('oh')].sort((a, b) => a - b) : PAPER[pa], ori: g('ori').value, mode, pct: v('pct'), target: v('tgt'), margin: Math.max(0, v('mar') || 0), tile: g('tile').checked, overlap: 10 }; let err = '';
      if (!pg?.length) err = pp === 'sel' ? `Skriv sidene slik: 144 eller 123-156, 160 (1–${n}).` : 'Ingen sider i utvalget.'; else if (o.paper && !o.paper.every(x => x > 20 && x < 5000)) err = 'Skriv papirstørrelsen i mm.'; else if (mode === 'pct' && !(o.pct > 0 && o.pct <= 1000)) err = 'Skriv en prosent mellom 1 og 1000.'; else if (mode === 'scale' && !(o.target > 0)) err = 'Skriv målestokken, for eksempel 100.'; else if (mode === 'scale' && pg.some(i => !S.scales[i])) err = `Side ${shortR(pg.filter(i => !S.scales[i]).slice(0, 20))} mangler målestokk. Sett den med «Målestokk» først.`;
      const sh = err ? [] : pg.flatMap(i => { const L = layout(S.pages[i].W, S.pages[i].H, S.scales[i], o); return L.l.map(x => ({ ...x, page: i, cut: L.cut })); }); if (!err && (sh.length > 2000 || sh.some(x => !(x.sc > 0)))) err = 'Dette blir for mange ark. Velg større papir eller mindre skalering.';
      d.querySelector('[value=pdf]').disabled = !!err; const pb = d.querySelector('[value=print]'); if (pb) pb.disabled = !!err; if (err) { d.res = null; g('pi').textContent = err; g('pv').innerHTML = ''; return; }
      const f = sh[0], i = f.page, p = S.pages[i], k = S.scales[i], cut = sh.filter(x => x.cut).length, set = {}; for (const id of ['oe', 'paper', 'ow', 'oh', 'ori', 'mode', 'pct', 'tgt', 'mar', 'dev', 'dup']) if (g(id)) set[id] = g(id).value; for (const id of ['tile', 'nt', 'ct', 'col']) if (g(id)) set[id] = g(id).checked;
      d.res = { sheets: sh, set, notes: g('nt').checked, ctrl: g('ct').checked, dev: g('dev')?.value, copies: Math.max(1, Math.min(99, Math.floor(v('cop')) || 1)), dup: g('dup')?.value, color: g('col')?.checked };
      g('pi').textContent = `${sh.length} ark. Side ${i + 1} blir ${nf(f.sc * 100, 1).replace(',0', '')} %${k ? `, målestokk 1:${nf(k / f.sc, near(k / f.sc, Math.round(k / f.sc)) ? 0 : 1)}` : ''}.${cut ? ` ${cut} ${cut === 1 ? 'side er' : 'sider er'} større enn arket og blir kuttet.` : ''}`;
      if (!th[i]) { const c = document.createElement('canvas'), vp = p.pg.getViewport({ scale: 500 / Math.max(p.W, p.H) }); c.width = vp.width; c.height = vp.height; th[i] = c; await p.pg.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise.catch(() => {}); th[i] = c.toDataURL('image/jpeg', .8); }
      if (typeof th[i] !== 'string') return; const show = sh.filter(x => x.page === i).slice(0, 12); g('pv').innerHTML = show.map(x => `<svg viewBox="0 0 ${x.w} ${x.h}" style="width:${show.length === 1 ? '100%' : show[0].t ? `calc((100% - ${(show[0].t[3] - 1) * 6 + 1}px) / ${show[0].t[3]})` : '48%'}"><rect width="${x.w}" height="${x.h}" fill="#fff"/><svg x="${x.clip[0]}" y="${x.clip[1]}" width="${x.clip[2]}" height="${x.clip[3]}" viewBox="${x.clip.join(' ')}"><g transform="translate(${x.x} ${x.h - x.y - p.H * x.sc}) scale(${x.sc})"><image href="${th[i]}" width="${p.W}" height="${p.H}" preserveAspectRatio="none"/>${g('nt').checked ? S.objs.filter(q => q.page === i).flatMap(prims).map(svgOf).join('') : ''}</g></svg></svg>`).join(''); };
    g('ps').onfocus = () => { d.querySelector('[value=sel]').checked = true; up(); }; d.oninput = up; up(); d.querySelector('form').onkeydown = e => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') e.preventDefault(); }; });
  $('dlg').classList.remove('bred'); if (!r?.data) return; const o = r.data; store(o.set, 'print');
  await work(async () => {
    const info = S.pages.map(p => ({ T: p.T, H: p.H, view: p.pg.view })), pdf = await core.printPdf(o.notes ? await flat() : S.bytes, o.sheets.map(s => ({ ...s, ctrl: o.ctrl, label: s.t ? `Side ${s.page + 1}, ark ${s.t[0] * s.t[3] + s.t[1] + 1} av ${s.t[2] * s.t[3]} (rad ${s.t[0] + 1}, kolonne ${s.t[1] + 1}). Arkene overlapper 10 mm.` : '' })), info);
    if (r.v === 'pdf') { if (await deliver(pdf, baseName() + ' - utskrift.pdf', 'application/pdf')) toast('Utskriftsfilen er lagret. Skriv den ut i «Faktisk størrelse».'); return; }
    if (AND) { const f = o.sheets[0], k = [Math.min(f.w, f.h) / PT, Math.max(f.w, f.h) / PT]; if (!await toAndroid(pdf, () => AND.skrivUt(baseName(), k[0], k[1], true))) toast('Utskriften ble ikke startet.'); return; }
    const d = await openPdf(pdf); try { // Arkene tegnes i trykkoppløsning og sendes til skriveren i nøyaktig størrelse
      const jobs = []; o.sheets.forEach((s, i) => { const k = [Math.min(s.w, s.h), Math.max(s.w, s.h)].map(v => Math.round(v / PT * 10) / 10), l = jobs.at(-1); if (l && l.k.join() === k.join()) l.i.push(i); else jobs.push({ k, i: [i] }); });
      for (const j of jobs) { await FJ.printBegin(); const dpi = j.k[1] <= 432 ? 300 : j.k[1] <= 850 ? 200 : 150;
        for (const [c, i] of j.i.entries()) { toast(`Klargjør ark ${i + 1} av ${o.sheets.length} …`, 1); const pg = await d.getPage(i + 1), land = pg.view[2] > pg.view[3], v = pg.getViewport({ scale: dpi / 72, rotation: land ? 90 : 0 }), cv = document.createElement('canvas'); cv.width = Math.round(v.width); cv.height = Math.round(v.height); await pg.render({ canvasContext: cv.getContext('2d'), viewport: v, intent: 'print' }).promise; const bl = await new Promise(q => cv.toBlob(q)); cv.width = 0; await FJ.printPage(new Uint8Array(await bl.arrayBuffer())); pg.cleanup(); }
        const e = await FJ.printGo({ w: j.k[0], h: j.k[1], dev: o.dev, copies: o.copies, dup: o.dup, color: o.color }); if (e) return toast(e === 'cancelled' ? 'Utskriften ble avbrutt.' : 'Utskriften feilet: ' + e); }
      toast('Sendt til skriveren.'); } finally { d.destroy(); }
  }, 'Klargjør utskrift …');
}

// ---------- Sammenlign revisjoner ----------
let alignP = null; const RED = '#ff0000', BLUE = '#0070ff';
const tint = (c, col) => { const x = c.getContext('2d'); for (const [op, f] of [['saturation', '#808080'], ['screen', col]]) { x.globalCompositeOperation = op; x.fillStyle = f; x.fillRect(0, 0, c.width, c.height); } x.globalCompositeOperation = 'source-over'; };
async function oldPage(i, scale, x, y, w, h) { const c = document.createElement('canvas'), C = S.cmp, n = i + C.off; c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); if (n >= 0 && n < C.pdf.numPages) { const pg = await C.pdf.getPage(n + 1); await pg.render({ canvasContext: g, viewport: pg.getViewport({ scale, offsetX: (C.dx - x) * scale, offsetY: (C.dy - y) * scale }) }).promise; } return c; }
async function overlay(c, i, scale, x, y) { const o = await oldPage(i, scale, x, y, c.width, c.height); tint(o, RED); tint(c, BLUE); const g = c.getContext('2d'); g.globalCompositeOperation = 'multiply'; g.drawImage(o, 0, 0); g.globalCompositeOperation = 'source-over'; }
async function cmpDlg() { if (S.cmp) return; const f = await pick('fPdf'); if (!f) return; await work(async () => { let pdf; try { pdf = await openPdf(new Uint8Array(await f.arrayBuffer())); } catch { return toast('Klarte ikke å åpne filen.'); } S.cmp = { name: f.name, pdf, dx: 0, dy: 0, off: 0 }; ver++; cmpBar(); render(); }); }
function cmpBar() { const b = $('cmp'), C = S.cmp; b.hidden = !C; if (!C) return; const i = curPage(); b.innerHTML = `<span><i style="background:${RED}"></i>Bare i ${esc(C.name)}</span><span><i style="background:${BLUE}"></i>Bare i åpen fil</span><span><i style="background:#000"></i>Likt</span><div class="row"><button data-c="p" aria-label="Forrige side i den andre">${ic('minus')}</button><span>Side ${i + 1 + C.off} av ${C.pdf.numPages}</span><button data-c="n" aria-label="Neste side i den andre">${ic('plus')}</button><button data-c="al">Flytt på plass</button><button data-c="mk">Marker endringer</button><button data-c="x">Avslutt</button></div>`; }
$('cmp').onclick = e => { const k = e.target.closest('[data-c]')?.dataset.c; if (!k) return; const C = S.cmp; if (k === 'p') C.off--; if (k === 'n') C.off++; if (k === 'p' || k === 'n') { ver++; cmpBar(); render(); } if (k === 'al') { alignP = null; setTool('align'); } if (k === 'x') { C.pdf.destroy(); S.cmp = null; $('cmp').hidden = true; ver++; if (tool === 'align') setTool('select'); render(); } if (k === 'mk') markDiff(curPage()); };
async function markDiff(i) { await work(async () => {
  const p = S.pages[i], sc = Math.min(3, 2200 / Math.max(p.W, p.H)), a = document.createElement('canvas'); a.width = Math.ceil(p.W * sc); a.height = Math.ceil(p.H * sc); await p.pg.render({ canvasContext: a.getContext('2d'), viewport: p.pg.getViewport({ scale: sc }) }).promise; const b = await oldPage(i, sc, 0, 0, a.width, a.height), W = a.width, H = a.height;
  const ink = c => { const d = c.getContext('2d').getImageData(0, 0, W, H).data, r = new Uint8Array(W * H); for (let k = 0; k < r.length; k++) r[k] = d[k * 4] + d[k * 4 + 1] + d[k * 4 + 2] < 560 ? 1 : 0; return r; }, fat = (m, n) => { let s = m; for (let q = 0; q < n; q++) { const r = s.slice(); for (let k = W; k < r.length - W; k++) if (!s[k] && (s[k - 1] || s[k + 1] || s[k - W] || s[k + W])) r[k] = 1; s = r; } return s; };
  const A = ink(a), B = ink(b), FA = fat(A, 3), FB = fat(B, 3), G = Math.round(Math.max(W, H) / 110), gw = Math.ceil(W / G), gh = Math.ceil(H / G), cell = new Uint16Array(gw * gh); for (let k = 0; k < A.length; k++) if ((A[k] && !FB[k]) || (B[k] && !FA[k])) cell[Math.floor((k / W | 0) / G) * gw + Math.floor((k % W) / G)]++;
  const seen = new Uint8Array(cell.length), box = []; for (let s = 0; s < cell.length; s++) { if (seen[s] || cell[s] < 3) continue; const st = [s]; seen[s] = 1; let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1, n = 0; while (st.length) { const c = st.pop(), x = c % gw, y = c / gw | 0; n += cell[c]; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const u = x + dx, v = y + dy, t = v * gw + u; if (u >= 0 && v >= 0 && u < gw && v < gh && !seen[t] && cell[t] >= 3) { seen[t] = 1; st.push(t); } } } if (n > 8) box.push([x0, y0, x1 + 1, y1 + 1].map(v => v * G / sc)); }
  if (!box.length) return toast('Fant ingen forskjeller på denne siden.'); if (box.length > 150) return toast('Nesten alt er ulikt. Sjekk at det er samme side, og bruk «Flytt på plass».');
  snap(); const s = baseSize(i); box.forEach(([a, b, c, d]) => add({ type: 'cloud', page: i, x: a, y: b, w: c - a, h: d - b, size: s, color: '#d62828' })); changed(); toast(`${box.length} ${box.length === 1 ? 'endring' : 'endringer'} merket med revisjonssky.`); }, 'Sammenligner …'); }

// ---------- Søk ----------
let sq = '', stm;
async function pageText(i) { const p = S.pages[i]; if (p.txt) return p.txt; const it = [...itemsOf(p, await p.pg.getTextContent({ disableNormalization: true })), ...(S.ocr[i] || []).map(o => ({ ...o, quad: ocrQuad(o) }))]; let s = '', m = []; it.forEach((t, k) => { for (let c = 0; c < t.str.length; c++) m.push([k, c]); s += t.str; const n = it[k + 1]; if (n && (Math.hypot(n.x - (t.quad[0][0] + t.quad[1][0]) / 2, n.y - t.y) > 0)) { const e = t.quad[1], b = n.quad[0]; if (Math.hypot(b[0] - e[0], b[1] - e[1]) > t.size * .15 && !/\s$/.test(s)) { s += ' '; m.push(null); } } }); return p.txt = { s, m, it }; }
async function runSearch(q) { const id = sq = q.trim().toLowerCase(), hits = []; if (!id) { S.hits = null; drawAll(); return searchPanel(); } let any = false;
  for (let i = 0; i < S.pages.length; i++) { const T = await pageText(i); if (sq !== id) return; if (T.s) any = true; const L = T.s.toLowerCase(); if (L.length !== T.s.length) continue; for (let k = L.indexOf(id); k >= 0 && hits.length < 3000; k = L.indexOf(id, k + id.length)) { const by = new Map(); for (let c = k; c < k + id.length; c++) { const m = T.m[c]; if (m) { const r = by.get(m[0]) || [m[1], m[1]]; r[1] = m[1]; by.set(m[0], r); } } if (!by.size) continue; hits.push({ page: i, snip: [T.s.slice(Math.max(0, k - 18), k), T.s.slice(k, k + id.length), T.s.slice(k + id.length, k + id.length + 26)], quads: [...by].map(([n, [a, b]]) => { const t = T.it[n], u = a / t.str.length, v = (b + 1) / t.str.length, l = (p, q, f) => [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f], [A, B, C, E] = t.quad; return [l(A, B, u), l(A, B, v), l(E, C, v), l(E, C, u)]; }) }); } }
  S.hits = hits; S.hit = 0; S.any = any; searchPanel(); drawAll(); if (hits.length) hitGo(Math.max(0, hits.findIndex(h => h.page >= curPage()))); }
const mid = q => [(q[0][0] + q[2][0]) / 2, (q[0][1] + q[2][1]) / 2];
function hitGo(k) { S.hit = (k + S.hits.length) % S.hits.length; const h = S.hits[S.hit]; goTo(h.page, ...mid(h.quads[0])); drawAll(); soon(); document.querySelectorAll('[data-hit]').forEach(b => b.classList.toggle('on', +b.dataset.hit === S.hit)); document.querySelector('[data-hit].on')?.scrollIntoView({ block: 'nearest' }); const c = $('sc0'); if (c) c.textContent = `${S.hit + 1} av ${S.hits.length} treff`; }
function searchPanel(force) { const el = $('panel'); if (force || !$('sq0')) { el.innerHTML = phead() + `<h2>Søk i teksten</h2><div class="row"><input id="sq0" type="search" placeholder="f.eks. DN50" value="${esc(sq)}" style="flex:1" aria-label="Søk"><button class="tb" data-hp aria-label="Forrige">${ic('arrow-up')}</button><button class="tb" data-hn aria-label="Neste">${ic('arrow-down')}</button></div><p id="sc0" role="status"></p><div id="sl0"></div>`; $('sq0').oninput = e => { clearTimeout(stm); stm = setTimeout(() => runSearch(e.target.value), 250); }; $('sq0').onkeydown = e => { if (e.key === 'Enter' && S.hits?.length) hitGo(S.hit + (e.shiftKey ? -1 : 1)); }; if (force) $('sq0').focus(); }
  const h = S.hits; $('sc0').textContent = !h ? '' : h.length ? `${S.hit + 1} av ${h.length} treff` : S.any ? 'Ingen treff.' : 'PDF-en har ingen søkbar tekst. Kjør «Les skannet» først.';
  $('sl0').innerHTML = !h?.length ? '' : `<button class="knapp sekundaer" data-hc>Tell treffene som symboler</button>` + h.slice(0, 400).map((x, k) => `${!k || h[k - 1].page !== x.page ? `<h3>Side ${x.page + 1}</h3>` : ''}<button class="r ${k === S.hit ? 'on' : ''}" data-hit="${k}"><span>${esc(x.snip[0])}<mark>${esc(x.snip[1])}</mark>${esc(x.snip[2])}</span></button>`).join('') + (h.length > 400 ? '<p>Viser de 400 første.</p>' : ''); }

// ---------- Tekstgjenkjenning ----------
let ocrLoad; const loadOcr = () => ocrLoad ||= new Promise((r, j) => { const s = document.createElement('script'); s.src = 'ocr.js'; s.onload = () => r(window.FJOCR); s.onerror = () => { ocrLoad = null; j(Error('ocr')); }; document.head.append(s); });
async function ocrDlg() {
  const n = S.pages.length, c = curPage(), a = await ask(`<h2>Tekstgjenkjenning</h2><p>Gjør skannet tekst søkbar og mulig å endre. Leser norsk og vannrett tekst. Alt skjer på enheten din.</p><label>Sider<input type="text" id="op" value="${c + 1}"></label><p>Skriv for eksempel 1-5. Dokumentet har ${n} sider. Regn med noen sekunder per A4-side og lenger på store tegninger.</p><div class="row end"><button class="knapp sekundaer" value="">Avbryt</button><button class="knapp" value="ok">Start</button></div>`, d => parsePages(d.querySelector('#op').value, n)); if (!a) return; if (!a.data) return toast('Skriv sidene slik: 3 eller 1-5.');
  await work(async () => { let w; try {
    toast('Laster tekstgjenkjenning …', 1); const A = await loadOcr(), u = URL.createObjectURL(new Blob([A.core + '\n;self.TesseractCore=TesseractCore;self.fetch=async()=>new Response(Uint8Array.from(atob("' + A.lang + '"),c=>c.charCodeAt(0)));\n' + A.worker], { type: 'text/javascript' })); let bad; const fail = new Promise((_, j) => bad = j); fail.catch(() => {}); w = await Promise.race([fail, createWorker('nor', 1, { workerPath: u, workerBlobURL: false, corePath: 'inn.js', langPath: 'https://innebygd.invalid', gzip: true, cacheMethod: 'none', errorHandler: e => bad(Error(String(e))) })]);
    let tot = 0; const res = { ...S.ocr }; for (const [k, i] of a.data.entries()) { const p = S.pages[i], big = p.W * p.H > 1.1e6, sc = Math.min(300 / 72, big ? 250 / 72 : 9), T = big ? 2600 : 1e5, ov = big ? 260 : 0, W = Math.ceil(p.W * sc), H = Math.ceil(p.H * sc), words = []; await w.setParameters({ tessedit_pageseg_mode: big ? '11' : '3' }); const nx = Math.ceil(W / T), ny = Math.ceil(H / T);
      const have = (await pageText(i)).it.filter(t => t.fn); // tekst som allerede er ekte, skal ikke dobles
      for (let ty = 0; ty < ny; ty++) for (let tx = 0; tx < nx; tx++) { toast(`Leser side ${i + 1} (${k + 1} av ${a.data.length})${nx * ny > 1 ? `, del ${ty * nx + tx + 1} av ${nx * ny}` : ''} …`, 1); const x0 = Math.max(0, tx * T - ov), y0 = Math.max(0, ty * T - ov), cw = Math.min(W, (tx + 1) * T + ov) - x0, ch = Math.min(H, (ty + 1) * T + ov) - y0, cv = document.createElement('canvas'); cv.width = cw; cv.height = ch; await p.pg.render({ canvasContext: cv.getContext('2d'), viewport: p.pg.getViewport({ scale: sc, offsetX: -x0, offsetY: -y0 }) }).promise;
        const { data } = await w.recognize(cv, {}, { blocks: true, text: false }); cv.width = 0;
        for (const b of data.blocks || []) for (const q of b.paragraphs) for (const l of q.lines) { const ws = l.words.filter(v => v.confidence > (l.confidence > 60 ? -1 : 45) && /[\p{L}\p{N}]/u.test(v.text)); let g = []; const push = () => { if (!g.length) return; const X0 = g[0].bbox.x0 + x0, X1 = g.at(-1).bbox.x1 + x0, cx = (X0 + X1) / 2, cy = (l.bbox.y0 + l.bbox.y1) / 2 + y0; if (Math.min(nx - 1, Math.floor(cx / T)) === tx && Math.min(ny - 1, Math.floor(cy / T)) === ty) { const str = clean(g.map(v => v.text).join(' ')), hh = Math.max(...g.map(v => v.bbox.y1 - v.bbox.y0)) / sc, desc = /[gjpqy,;]/.test(str), size = +(hh / (desc ? .93 : .73)).toFixed(2), y = +((Math.max(...g.map(v => v.bbox.y1)) + y0) / sc - (desc ? size * .2 : 0)).toFixed(2), wd = (X1 - X0) / sc, o = { str, x: +(X0 / sc).toFixed(2), y, w: +wd.toFixed(2), size, hs: +(wd / Math.max(.1, tw(str, size))).toFixed(3) }; if (!have.some(t => { const m = mid(t.quad); return m[0] > o.x - 2 && m[0] < o.x + o.w + 2 && m[1] > o.y - o.size * 1.2 && m[1] < o.y + o.size * .4; })) words.push(o); } g = []; };
          for (const v of ws) { if (g.length && v.bbox.x0 - g.at(-1).bbox.x1 > (l.bbox.y1 - l.bbox.y0) * 1.6) push(); g.push(v); } push(); } }
      res[i] = words; tot += words.length; }
    snap(); S.ocr = res; S.pages.forEach(p => { p.txt = null; p.items = null; }); S.hits = null; changed(); toast(tot ? `Fant ${tot} tekstlinjer. Søk med Ctrl+F, eller bruk «Endre tekst».` : 'Fant ingen ny tekst på sidene.'); } catch (e) { console.error(e); toast('Tekstgjenkjenning virket ikke her. Prøv igjen, eller bruk Windows-programmet.'); } finally { await w?.terminate(); } }, 'Leser …');
}
function sample(i, b) { try { const c = S.pages[i].base, k = c.r.scale, x = c.getContext('2d'), n = []; for (let q = 0; q <= 20; q++) for (const y of [b.y + 1 / k, b.y + b.h - 1 / k]) { const d = x.getImageData(Math.max(0, Math.min(c.width - 1, (b.x + b.w * q / 20) * k)), Math.max(0, Math.min(c.height - 1, y * k)), 1, 1).data; n.push([d[0] + d[1] + d[2], d]); } n.sort((a, b) => a[0] - b[0]); const m = n[Math.floor(n.length * .6)][1]; return '#' + [m[0], m[1], m[2]].map(v => v.toString(16).padStart(2, '0')).join(''); } catch { return '#ffffff'; } }

// ---------- Stempel ----------
let stampP = null;
async function stampDlg() { const old = await store(null, 'stamp') || {}, dt = new Date().toLocaleDateString('nb-NO', { day: '2-digit', month: '2-digit', year: 'numeric' }), L = [['KONTROLLERT', '#0b766f'], ['GODKJENT', '#2e7d32'], ['IKKE GODKJENT', '#c62828'], ['FORELØPIG', '#e07a00'], ['SOM BYGGET', '#1d4ed8'], ['UTGÅTT', '#c62828'], ['KOPI', '#111111']]; let col = old.color || L[0][1];
  const a = await ask(`<h2>Stempel</h2><div class="row chips">${L.map(([t, c]) => `<button type="button" data-s="${t}" data-k="${c}">${t}</button>`).join('')}</div><label>Tekst<input type="text" id="st" value="${esc(old.text || L[0][0])}"></label><label>Navn eller signatur<input type="text" id="sn2" value="${esc(old.name || '')}"></label><label><input type="checkbox" id="sd" checked>Ta med dato (${dt})</label><div class="row end"><button class="knapp sekundaer" value="">Avbryt</button><button class="knapp" value="ok">Plasser</button></div>`, d => ({ text: clean(d.querySelector('#st').value.trim()), name: clean(d.querySelector('#sn2').value.trim()), date: d.querySelector('#sd').checked }), d => d.querySelectorAll('[data-s]').forEach(b => b.onclick = () => { d.querySelector('#st').value = b.dataset.s; col = b.dataset.k; }));
  if (!a?.data.text) return null; store({ text: a.data.text, name: a.data.name, color: col }, 'stamp'); return { text: a.data.text, sub: [a.data.name, a.data.date && dt].filter(Boolean).join(', '), color: col }; }

// ---------- Verktøykasse ----------
let boxL = null, putP = null; const BUILT = Object.entries(SYM).map(([k, n]) => ({ name: n, auto: 1, objs: [{ type: 'count', sym: k, cat: n, x: 0, y: 0, size: 16, color: '#0b766f' }] }));
const getBox = async () => boxL ||= (await store(null, 'box')) || [];
async function keepObj(o) { const nm = await ask(`<h2>Legg i verktøykassen</h2><label>Navn<input type="text" id="kn" value="${esc((o.cat || o.text || TOOLN[o.type] || 'Symbol').split('\n')[0].slice(0, 40))}"></label><div class="row end"><button class="knapp sekundaer" value="">Avbryt</button><button class="knapp" value="ok">Legg til</button></div>`, d => d.querySelector('#kn').value.trim()); if (!nm) return; const [a, b, c, d] = bbox(o), x = o.pts || o.type === 'img' ? (a + c) / 2 : o.x, y = o.pts || o.type === 'img' ? (b + d) / 2 : o.y; const rel = [o, ...S.objs.filter(q => q.parent === o.id)].map(q => { q = structuredClone(q); delete q.id; delete q.parent; delete q.font; if (q.pts) q.pts = q.pts.map(p => [p[0] - x, p[1] - y]); else { q.x -= x; q.y -= y; if (q.px != null) { q.px -= x; q.py -= y; } } return q; }); await getBox(); boxL.push({ name: nm.data || 'Symbol', objs: rel }); await store(boxL, 'box'); openPanel('box'); }
const TOOLN = { img: 'Bilde', cloud: 'Revisjonssky', arrow: 'Pil', rect: 'Ramme', pen: 'Tegning', marker: 'Marker', len: 'Lengde', area: 'Areal', cover: 'Dekkfelt' };
const pre = it => { const o = it.objs.map(q => ({ ...q, page: -1 })), b = o.map(bbox), a = Math.min(...b.map(v => v[0])), c = Math.min(...b.map(v => v[1])), d = Math.max(...b.map(v => v[2])), e = Math.max(...b.map(v => v[3])), m = Math.max(d - a, e - c) * .12 + 1; return `<svg viewBox="${a - m} ${c - m} ${d - a + 2 * m} ${e - c + 2 * m}">${o.flatMap(prims).map(svgOf).join('')}</svg>`; };
async function boxPanel() { await getBox(); const el = $('panel'); if (pmode !== 'box') return; const g = (l, u) => `<div class="kasse">${l.map((it, i) => `<div><button data-b="${u}${i}" class="${putP === it && tool === 'put' ? 'on' : ''}">${pre(it)}<span>${esc(it.name)}</span></button>${u === 'e' ? `<button class="fj" data-bx="${i}" aria-label="Fjern ${esc(it.name)}">${ic('x')}</button>` : ''}</div>`).join('')}</div>`; el.innerHTML = phead() + `<h2>Verktøykasse</h2><p>Trykk på et symbol, og så på tegningen. Symbolene telles i målelisten.</p>${g(BUILT, 'i')}<h3>Mine</h3>${boxL.length ? g(boxL, 'e') : `<p>Merk noe på tegningen og trykk på verktøykassen øverst for å lagre det her.</p>`}<div class="row"><button class="knapp sekundaer" data-bi>Hent fra fil</button>${boxL.length ? '<button class="knapp sekundaer" data-be>Lagre til fil</button>' : ''}</div>`; }

// ---------- Sprinkler: krav og avstandssjekk ----------
async function reqDlg() { const q = S.req, F = [['area', 'Maks areal per hode (m²)'], ['max', 'Maks avstand mellom hoder (m)'], ['min', 'Min avstand mellom hoder (m)'], ['wall', 'Maks avstand til vegg (m)']]; const a = await ask(`<h2>Krav til hodene</h2><p>Startverdier for takhoder i standard rutenett, NS-EN 12845 tabell 19, 12.3 og 12.4.1. Kontroller mot prosjektet, og endre ved behov.</p><div class="row chips">${Object.keys(REQ).map(k => `<button type="button" data-q="${k}" class="${k === q.cls ? 'on' : ''}">${k}</button>`).join('')}</div>${F.map(([k, l]) => `<label>${l}<input type="text" inputmode="decimal" id="q${k}" value="${String(q[k]).replace('.', ',')}"></label>`).join('')}<label><input type="checkbox" id="qa" checked>Oppdater dekningssirkler som alt er satt ut</label><p>Sirkelen har radius lik halve maks avstand. To hoder ved siden av hverandre står for langt fra hverandre når sirklene ikke møtes.</p><div class="row end"><button class="knapp sekundaer" value="">Avbryt</button><button class="knapp" value="ok">Lagre</button></div>`, d => ({ cls: d.querySelector('[data-q].on')?.dataset.q || 'Egne', all: d.querySelector('#qa').checked, ...Object.fromEntries(F.map(([k]) => [k, parseFloat(d.querySelector('#q' + k).value.replace(',', '.'))])) }), d => { d.querySelectorAll('[data-q]').forEach(b => b.onclick = () => { d.querySelectorAll('[data-q]').forEach(x => x.classList.toggle('on', x === b)); for (const [k] of F) d.querySelector('#q' + k).value = String(REQ[b.dataset.q][k]).replace('.', ','); }); d.oninput = e => { if (e.target.type === 'text') d.querySelectorAll('[data-q]').forEach(x => x.classList.remove('on')); }; }); if (!a) return; const { all, ...v } = a.data; if (!F.every(([k]) => v[k] > 0)) return toast('Alle kravene må være tall større enn 0.'); snap(); S.req = v; if (all) S.objs.forEach(o => { if (o.r) o.r = v.max / 2; }); S.chk = null; changed(); return true; }
async function checkDlg() {
  const i = curPage(), k = S.scales[i]; if (!k) { toast('Sett målestokken først.'); return scaleDlg(); } const cats = [...new Set(S.objs.filter(o => o.page === i && o.type === 'count').map(o => o.cat || ''))]; if (!cats.length) return toast('Sett ut hoder med «Hode» eller «Tell» først.'); const rooms = S.objs.filter(o => o.page === i && o.type === 'area'), q = S.req, a = await ask(`<h2>Avstandssjekk, side ${i + 1}</h2><label>Hodene er telt som<select id="hc">${cats.map(c => `<option ${c === SYM.head ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label><p>Krav (${esc(q.cls)}): maks ${nf(q.area, 1)} m² per hode, ${nf(q.min, 1)}–${nf(q.max, 1)} m mellom hoder, maks ${nf(q.wall, 1)} m til vegg.</p><p>${rooms.length ? `${rooms.length} rom målt med «Areal» brukes til areal og veggavstand.` : 'Mål rommene med «Areal» for å sjekke areal per hode og veggavstand også.'}</p><p>Sjekken ser bare på plan og avstander. Hindringer, bjelker, høyder og hodetype må du vurdere selv.</p><div class="row end"><button class="knapp sekundaer" value="">Avbryt</button><button class="knapp sekundaer" value="req">Endre krav</button><button class="knapp" value="ok">Sjekk</button></div>`, d => d.querySelector('#hc').value); if (!a) return; if (a.v === 'req') { await reqDlg(); return checkDlg(); }
  const f = MM * k / 1000, r = check(S.objs.filter(o => o.page === i && o.type === 'count' && (o.cat || '') === a.data).map(o => [o.x * f, o.y * f]), rooms.map((o, n) => ({ id: o.id, name: o.cat || 'Rom ' + (n + 1), pts: o.pts.map(p => [p[0] * f, p[1] * f]), area: val(o) })), S.req); S.chk = { page: i, rows: r.rows, lines: r.lines.map(l => ({ ...l, a: l.a.map(v => v / f), b: l.b.map(v => v / f) })) }; drawAll(); openPanel('list'); const n = r.lines.length + r.rows.filter(x => x.over).length; toast(n ? `${n} forhold bør ses på.` : 'Ingen avstander utenfor kravene.');
}
const KN = { min: 'For tett', max: 'For langt mellom hoder', wall: 'For langt til vegg' };
function chkHtml() { const c = S.chk; if (!c) return ''; const m = v => v ? nf(v, 2) + ' m' : '–'; return `<h2>Avstandssjekk, side ${c.page + 1}</h2>${c.rows.map(r => `<h3>${esc(r.name)}</h3><div class="r"><span>Hoder</span><b>${r.n}</b></div>${r.area ? `<div class="r ${r.over ? 'feil' : ''}"><span>Areal per hode</span><b>${r.n ? nf(r.per, 1) + ' m²' : 'ingen hoder'}</b></div>` : ''}<div class="r ${r.mn && r.mn < S.req.min - .005 ? 'feil' : ''}"><span>Korteste avstand</span><b>${m(r.mn)}</b></div><div class="r ${r.mx > S.req.max + .005 ? 'feil' : ''}"><span>Lengste avstand</span><b>${m(r.mx)}</b></div>${r.area ? `<div class="r ${r.wl > S.req.wall + .005 ? 'feil' : ''}"><span>Lengst til vegg</span><b>${m(r.wl)}</b></div>` : ''}`).join('')}${c.lines.length ? `<h3>Må ses på</h3>${c.lines.map((l, k) => `<button class="r feil" data-ck="${k}"><span>${KN[l.k]}</span><b>${nf(l.d, 2)} m</b></button>`).join('')}` : '<p>Ingen avstander utenfor kravene.</p>'}<div class="row">${c.lines.length ? '<button class="knapp sekundaer" data-cl>Tegn dem inn</button>' : ''}<button class="knapp sekundaer" data-cx>Fjern sjekken</button></div><p>Gjelder bare avstander i plan. Hindringer og høyder er ikke vurdert.</p>`; }

// ---------- Avvik ----------
const avv = () => S.objs.filter(o => o.type === 'avvik').sort((a, b) => a.nr - b.nr);
async function avvikDlg(o, at) {
  const v = o || { nr: Math.max(0, ...avv().map(a => a.nr)) + 1, status: 'Åpent', photos: [] }; let ph = [...(v.photos || [])];
  const a = await ask(`<h2>Avvik ${v.nr}</h2><label>Hva er feil?<input type="text" id="at" value="${esc(v.title || '')}" placeholder="Kort beskrivelse"></label><label>Mer om avviket<textarea id="ad" style="min-height:80px">${esc(v.desc || '')}</textarea></label><div class="to"><label>Alvorlighet<select id="as">${['Ikke vurdert', 'Lav', 'Middels', 'Høy'].map(x => `<option ${x === v.sev ? 'selected' : ''}>${x}</option>`).join('')}</select></label><label>Status<select id="au">${['Åpent', 'Lukket'].map(x => `<option ${x === v.status ? 'selected' : ''}>${x}</option>`).join('')}</select></label><label>Ansvarlig<input type="text" id="aw" value="${esc(v.who || '')}"></label><label>Frist<input type="date" id="af" value="${esc(v.due || '')}"></label></div><div id="ap" class="foto"></div><button type="button" class="knapp sekundaer" id="aa">Legg til bilde</button><p id="ai" role="status"></p><div class="row end">${o ? '<button class="lenke" value="del">Slett</button>' : ''}<button class="knapp sekundaer" value="">Avbryt</button><button class="knapp" value="ok">Lagre</button></div>`,
    d => ({ title: clean(d.querySelector('#at').value.trim()) || 'Uten tittel', desc: clean(d.querySelector('#ad').value.trim()), sev: d.querySelector('#as').value, status: d.querySelector('#au').value, who: clean(d.querySelector('#aw').value.trim()), due: d.querySelector('#af').value }), d => { const up = () => { d.querySelector('#ap').innerHTML = ph.map((s, i) => `<button type="button" data-f="${i}" aria-label="Fjern bildet"><img src="${s}" alt="">${ic('x')}</button>`).join(''); }; up(); d.querySelector('#ap').onclick = e => { const b = e.target.closest('[data-f]'); if (b) { ph.splice(+b.dataset.f, 1); up(); } }; d.querySelector('#aa').onclick = async () => { const f = await pick('fImg'); if (!f) return; try { ph.push((await readImg(f, 1600)).src); up(); } catch { d.querySelector('#ai').textContent = 'Klarte ikke å lese bildet. Bruk JPG eller PNG.'; } }; });
  if (!a) return; if (a.v === 'del') { sel = o.id; return del(); } snap(); if (o) Object.assign(S.objs.find(q => q.id === o.id), a.data, { photos: ph }); else add({ ...at, ...a.data, type: 'avvik', nr: v.nr, photos: ph }); changed();
}
const dnb = s => s ? s.split('-').reverse().join('.') : '';
function avvikPanel() { const l = avv(); $('panel').innerHTML = phead() + `<h2>Avvik</h2>` + (l.length ? `<p>${l.filter(a => a.status !== 'Lukket').length} åpne av ${l.length}</p>` + l.map(a => `<button class="r" data-av="${a.id}"><b class="nr ${a.status === 'Lukket' ? 'ok' : ''}">${a.nr}</b><span>${esc(a.title)}<small>${[`Side ${a.page + 1}`, a.sev !== 'Ikke vurdert' && a.sev, a.who, a.due && 'frist ' + dnb(a.due), a.status].filter(Boolean).map(esc).join(', ')}</small></span></button>`).join('') + '<button class="knapp" data-ar>Lag rapport (PDF)</button><button class="knapp sekundaer" data-ac>Eksporter til Excel</button>' : '<p>Ingen avvik ennå. Velg «Avvik» og klikk på tegningen.</p>'); }
async function avvikReport() { await work(async () => { const L = [], l = avv(); for (const [n, a] of l.entries()) { toast(`Lager rapport, ${n + 1} av ${l.length} …`, 1); const p = S.pages[a.page], R = a.size * 11, sc = 700 / (2 * R), cv = document.createElement('canvas'); cv.width = 700; cv.height = 500; const x0 = a.x - R, y0 = a.y - R * 5 / 7; await p.pg.render({ canvasContext: cv.getContext('2d'), viewport: p.pg.getViewport({ scale: sc, offsetX: -x0 * sc, offsetY: -y0 * sc }) }).promise; const g = cv.getContext('2d'), [X, Y] = [(a.x - x0) * sc, (a.y - y0) * sc]; g.beginPath(); g.arc(X, Y, 24, 0, 7); g.fillStyle = a.status === 'Lukket' ? '#2e7d32' : '#c62828'; g.fill(); g.fillStyle = '#fff'; g.font = '700 26px FjSans'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(a.nr, X, Y + 1); L.push({ nr: a.nr, title: a.title, desc: a.desc, photos: a.photos || [], crop: cv.toDataURL('image/jpeg', .88), meta: [`Side ${a.page + 1}`, 'Alvorlighet: ' + a.sev, 'Status: ' + a.status, a.who && 'Ansvarlig: ' + a.who, a.due && 'Frist: ' + dnb(a.due)].filter(Boolean).join('   ') }); }
  const b = await core.report('Avviksliste', `${clean(S.name)}\n${new Date().toLocaleDateString('nb-NO', { day: 'numeric', month: 'long', year: 'numeric' })}. ${l.length} avvik, ${l.filter(a => a.status !== 'Lukket').length} åpne.`, L, FONTS); if (await deliver(b, baseName() + ' - avviksliste.pdf', 'application/pdf')) toast('Rapporten er lagret.'); }, 'Lager rapport …'); }
function avvikCsv() { const q = s => `"${String(s ?? '').replace(/^([=+@-])/, "'$1").replace(/"/g, '""')}"`, R = [['Nr', 'Side', 'Avvik', 'Beskrivelse', 'Alvorlighet', 'Status', 'Ansvarlig', 'Frist', 'Bilder'], ...avv().map(a => [a.nr, a.page + 1, a.title, a.desc, a.sev, a.status, a.who, dnb(a.due), (a.photos || []).length])]; work(async () => { if (await deliver(new TextEncoder().encode('\ufeff' + R.map(r => r.map(q).join(';')).join('\r\n')), baseName() + ' - avvik.csv', 'text/csv')) toast('Avvikslisten er lagret. Åpne den i Excel.'); }); }

function panelClick(e) { const t = s => e.target.closest(`[data-${s}]`)?.dataset[s]; let v;
  if ((v = t('hit')) != null) hitGo(+v); else if (t('hn') != null) S.hits?.length && hitGo(S.hit + 1); else if (t('hp') != null) S.hits?.length && hitGo(S.hit - 1);
  else if (t('hc') != null) { snap(); const c = COLORS.find(c => !S.objs.some(q => q.type === 'count' && q.color === c)) || opt.cc; S.hits.forEach(h => { const m = mid(h.quads[0]); add({ type: 'count', page: h.page, x: m[0], y: m[1], size: baseSize(h.page), cat: clean(h.snip[1]), color: c }); }); changed(); toast(`${S.hits.length} treff er telt i målelisten.`); }
  else if ((v = t('bx')) != null) { boxL.splice(+v, 1); store(boxL, 'box'); boxPanel(); } else if ((v = t('b')) != null) { putP = v[0] === 'i' ? BUILT[+v.slice(1)] : boxL[+v.slice(1)]; setTool('put'); boxPanel(); if (innerWidth < 760) $('panel').hidden = true; }
  else if (t('be') != null) deliver(new TextEncoder().encode(JSON.stringify({ fjaeremKasse: 1, items: boxL })), 'Verktøykasse.json', 'application/json').catch(() => {});
  else if (t('bi') != null) pick('fBox').then(async f => { if (!f) return; try { const d = JSON.parse(await f.text()); if (!d.fjaeremKasse || !d.items.every(i => typeof i.name === 'string' && Array.isArray(i.objs))) throw 0; d.items.forEach(i => i.objs.forEach(safeObj)); boxL.push(...d.items); await store(boxL, 'box'); boxPanel(); } catch { toast('Dette er ikke en verktøykasse-fil.'); } });
  else if ((v = t('ck')) != null) { const l = S.chk.lines[+v]; goTo(S.chk.page, (l.a[0] + l.b[0]) / 2, (l.a[1] + l.b[1]) / 2); soon(); } else if (t('cx') != null) { S.chk = null; drawAll(); showPanel(); }
  else if (t('cl') != null) { snap(); const s = baseSize(S.chk.page) * .8; S.chk.lines.forEach(l => add({ type: 'len', page: S.chk.page, pts: [l.a, l.b], size: s, color: l.k === 'min' ? '#c62828' : '#e07a00', cat: KN[l.k] })); S.chk = null; changed(); }
  else if ((v = t('av')) != null) { const o = S.objs.find(q => q.id === +v); goTo(o.page, o.x, o.y); setTool('select'); sel = o.id; drawAll(); showOpts(); avvikDlg(o); } else if (t('ar') != null) avvikReport(); else if (t('ac') != null) avvikCsv(); else return false; return true; }
// Verdier fra filer settes inn i SVG, så typer og farger kontrolleres først
function safeObj(o) { for (const [k, v] of Object.entries(o)) { if (['color', 'fill'].includes(k) && !/^#[0-9a-f]{6}$/i.test(v)) o[k] = '#111111'; else if (k === 'src' && !/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(v)) throw Error('src'); else if (k === 'photos') { if (!Array.isArray(v) || !v.every(s => /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(s))) o[k] = []; } else if (['x', 'y', 'w', 'h', 'px', 'py', 'size', 'rot', 'hs', 'r', 'id', 'page', 'parent', 'nr'].includes(k) && v != null) { o[k] = +v; if (!isFinite(o[k])) throw Error(k); } else if (k === 'pts') o.pts = v.map(p => p.map(Number)); else if (k === 'font' && v != null && !/^f\d+$/.test(v)) delete o[k]; } if (typeof o.type !== 'string' || !/^[a-z]+$/.test(o.type)) throw Error('type'); return o; }
$('bPrint').onclick = printDlg; $('bPages').onclick = openOrg; $('bFind').onclick = () => openPanel('search'); $('bCmp').onclick = cmpDlg; $('bMerge').onclick = $('bMerge2').onclick = mergeDlg;

// ---------- Knapper og tastatur ----------
$('bOpen').onclick = $('bOpen2').onclick = async () => openFile(await pick('fPdf')); $('bSave').onclick = save; $('bUndo').onclick = undo; $('bRedo').onclick = redo; $('bScale').onclick = scaleDlg;
$('bList').onclick = () => { if ($('panel').hidden) openPanel('list'); else $('panel').hidden = true; };
$('zIn').onclick = () => setZoom(zoom * 1.25); $('zOut').onclick = () => setZoom(zoom / 1.25); $('zTxt').onclick = () => fit(false); $('zFit').onclick = () => fit(true);
addEventListener('keydown', e => { if ($('dlg').open || !$('org').hidden || !S && e.key !== 'o') return; const c = e.ctrlKey || e.metaKey, k = e.key.toLowerCase(); if (e.target.tagName === 'INPUT') return;
  if (c && k === 'f') { e.preventDefault(); openPanel('search'); } else if (c && k === 'p') { e.preventDefault(); printDlg(); } else if (c && k === 'o') { e.preventDefault(); $('bOpen').click(); } else if (c && k === 's') { e.preventDefault(); save(); } else if (c && (k === 'y' || k === 'z' && e.shiftKey)) { e.preventDefault(); redo(); } else if (c && k === 'z') { e.preventDefault(); undo(); }
  else if (c && (k === '+' || k === '=')) { e.preventDefault(); setZoom(zoom * 1.25); } else if (c && k === '-') { e.preventDefault(); setZoom(zoom / 1.25); } else if (c && k === '0') { e.preventDefault(); fit(true); }
  else if (k === 'delete' || k === 'backspace') del(); else if (k === 'enter') finish(); else if (k === 'escape') { if (draft) { draft = null; drawAll(); showOpts(); } else if (sel) { sel = null; drawAll(); showOpts(); } else setTool('select'); } });
addEventListener('dragover', e => e.preventDefault()); addEventListener('drop', e => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f && (/pdf$/i.test(f.type) || /\.pdf$/i.test(f.name))) openFile(f); });
addEventListener('beforeunload', e => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });
if (FJ) { // Oppdatering finnes bare i Windows-programmet; nettsiden er alltid siste versjon.
  const u = $('upd'), b = $('bUpd'), [go, later] = u.querySelectorAll('button'); b.hidden = false; FJ.version().then(v => $('verT').textContent = 'Versjon ' + v);
  const show = x => { if (x.s === 'ready') { u.firstChild.textContent = `Versjon ${x.v} er klar.`; u.hidden = false; } b.textContent = x.s === 'loading' ? `Laster ned ${x.v} … ${x.p} %` : x.s === 'ready' ? `Versjon ${x.v} er klar` : 'Se etter oppdatering'; b.disabled = x.s === 'loading'; };
  FJ.onUpdate(show); b.onclick = async () => { b.disabled = true; b.textContent = 'Ser etter …'; const r = await FJ.check(); show(r); if (r.s === 'latest') toast('Du har siste versjon.'); if (r.s === 'error') toast('Fikk ikke sjekket for oppdatering. Kontroller nettet, eller prøv igjen senere.'); };
  go.onclick = async () => { if (dirty && !await confirmBox('Du har endringer som ikke er lagret til fil. Vil du oppdatere likevel?', 'Oppdater likevel')) return; dirty = false; FJ.restart(); }; later.onclick = () => u.hidden = true;
}
if (AND) {
  $('verT').textContent = 'Versjon ' + AND.versjon(); window.__fjMelding = m => toast(m);
  window.__fjInn = async () => { const s = AND.neste(); if (!s) return; const f = JSON.parse(s), b = new Uint8Array(await (await fetch('/_inn/' + f.id)).arrayBuffer()); if ($('dlg').open) $('dlg').close(); $('org').hidden = true; openBytes(f.navn, b); };
  window.__fjNy = v => { const u = $('upd'), [go, later] = u.querySelectorAll('button'); u.firstChild.textContent = `Versjon ${v} er ute.`; go.textContent = 'Last ned'; u.hidden = false; go.onclick = () => AND.nyVersjon(); later.onclick = () => u.hidden = true; };
  window.__fjTilbake = () => { if ($('dlg').open) { $('dlg').close(); return true; } if (!$('org').hidden) { $('org').hidden = true; render(); return true; } if (!$('panel').hidden) { $('panel').hidden = true; return true; } if (S && (draft || sel || tool !== 'select')) { draft = null; sel = null; setTool('select'); drawAll(); return true; } return false; };
  window.__fjInn();
}
FJ?.onOpen(f => openBytes(f.name, new Uint8Array(f.bytes)));
store().then(v => { if (v && !S) { const b = $('bResume'); b.hidden = false; b.textContent = 'Fortsett med ' + v.name; b.onclick = () => openBytes(v.name, v.bytes, v.data).then(() => dirty = true); } });
$('bDemo').onclick = async () => { const { demo } = await import('./demo.js'); openBytes('Eksempeltegning.pdf', await demo()); };
if (!FJ && !window.claude && location.protocol !== 'file:') { $('lis').hidden = false; if (!AND && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  if (location.hash === '#delt') (async () => { history.replaceState(null, '', './'); const c = await caches.open('delt'), r = await c.match('delt.pdf'); if (!r) return; const b = new Uint8Array(await r.arrayBuffer()); await c.delete('delt.pdf'); openBytes(decodeURIComponent(r.headers.get('x-navn')), b); })().catch(console.error); }
fontsReady.then(() => S && drawAll());
if (location.hash === '#test') window.__t = { flat, applyPages, layout, get S() { return S; }, core, setTool, get zoom() { return zoom; }, prims, openBytes };
