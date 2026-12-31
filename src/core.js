// PDF-kjerne: fjerner ekte tekst/bilder fra PDF-innholdet og skriver tegnelaget til fil.
import { degrees, PDFDocument, PDFName, PDFArray, PDFDict, PDFRawStream, PDFStream, PDFRef, PDFNumber, PDFBool, PDFObjectCopier, PDFHexString,
  decodePDFRawStream, rgb, pushGraphicsState, popGraphicsState, concatTransformationMatrix, LineCapStyle, BlendMode, PDFOperator } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { Font, Encodings } from '@pdf-lib/standard-fonts';
const N = s => PDFName.of(s);
export const mul = (m, n) => [m[0]*n[0]+m[1]*n[2], m[0]*n[1]+m[1]*n[3], m[2]*n[0]+m[3]*n[2], m[2]*n[1]+m[3]*n[3], m[4]*n[0]+m[5]*n[2]+n[4], m[4]*n[1]+m[5]*n[3]+n[5]];
export const inv = m => { const d = m[0]*m[3]-m[1]*m[2]; return [m[3]/d, -m[1]/d, -m[2]/d, m[0]/d, (m[2]*m[5]-m[3]*m[4])/d, (m[1]*m[4]-m[0]*m[5])/d]; };
export const ap = (m, x, y) => [m[0]*x+m[2]*y+m[4], m[1]*x+m[3]*y+m[5]];
const b2s = b => { let r = ''; for (let i = 0; i < b.length; i += 8192) r += String.fromCharCode.apply(null, b.subarray(i, i+8192)); return r; };
const s2b = s => { const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b; };
const load = b => PDFDocument.load(b, { updateMetadata: false, throwOnInvalidObject: false });

const WS = /[\0\t\n\f\r ]/, DEL = /[\0\t\n\f\r ()<>[\]{}/%]/;
function lexer(s) {
  let p = 0;
  return { get p() { return p; }, set p(v) { p = v; }, next() {
    for (;;) { while (p < s.length && WS.test(s[p])) p++; if (s[p] === '%') { while (p < s.length && s[p] !== '\n' && s[p] !== '\r') p++; } else break; }
    if (p >= s.length) return null;
    const a = p, c = s[p];
    if (c === '(') { let d = 1, o = ''; p++;
      while (p < s.length) { const ch = s[p++];
        if (ch === '\\') { const e = s[p++];
          if (e >= '0' && e <= '7') { let v = e; while (v.length < 3 && s[p] >= '0' && s[p] <= '7') v += s[p++]; o += String.fromCharCode(parseInt(v, 8) & 255); }
          else if (e === '\r') { if (s[p] === '\n') p++; } else if (e !== '\n') o += ({ n: '\n', r: '\r', t: '\t', b: '\b', f: '\f' })[e] ?? e; }
        else if (ch === '(') { d++; o += ch; } else if (ch === ')') { if (!--d) break; o += ch; } else o += ch; }
      return { t: 's', v: o, a, b: p }; }
    if (c === '<' && s[p+1] !== '<') { const e = s.indexOf('>', p); let h = s.slice(p+1, e).replace(/[^0-9a-f]/gi, ''); if (h.length % 2) h += '0'; p = e+1; return { t: 's', v: h.replace(/../g, x => String.fromCharCode(parseInt(x, 16))), a, b: p }; }
    if (c === '<' || (c === '>' && s[p+1] === '>')) { p += 2; return { t: c + c, a, b: p }; }
    if ('[]{}>)'.includes(c)) { p++; return { t: c, a, b: p }; }
    p++; while (p < s.length && !DEL.test(s[p])) p++;
    const w = s.slice(a, p);
    if (c === '/') return { t: 'n', v: w.slice(1).replace(/#([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))), a, b: p };
    if (/^[+-]?[\d.]/.test(w) || /^-/.test(w)) return { t: 'd', v: parseFloat(w.replace(/^--/, '-')) || 0, a, b: p };
    return { t: 'o', v: w, a, b: p };
  } };
}
// Bredder for standardskriftene, som ofte mangler breddetabell i PDF-en.
function stdWidth(base) {
  const b = /bold/i.test(base), i = /ital|obl/i.test(base), n = /times|serif|roman/i.test(base) ? 'Times-' + (b ? i ? 'BoldItalic' : 'Bold' : i ? 'Italic' : 'Roman') : /helv|arial/i.test(base) ? 'Helvetica' + (b || i ? '-' + (b ? 'Bold' : '') + (i ? 'Oblique' : '') : '') : null;
  if (!n) return null; const f = Font.load(n), dec = new TextDecoder('windows-1252');
  return c => { try { return f.getWidthOfGlyph(Encodings.WinAnsi.encodeUnicodeCodePoint(dec.decode(new Uint8Array([c])).codePointAt(0)).name) || 0; } catch { return 0; } };
}
const num = o => o instanceof PDFNumber ? o.asNumber() : undefined;
function fontInfo(doc, res, name, cache, fallback) {
  const ctx = doc.context, fref = ctx.lookup(res?.get(N('Font')))?.get(N(name)), fd = ctx.lookup(fref);
  if (!fd) return { two: false, w: () => 500, name: '' };
  if (cache.has(fd)) return cache.get(fd);
  const get = (d, k) => ctx.lookup(d?.get(N(k))), sub = get(fd, 'Subtype')?.asString?.(), base = (get(fd, 'BaseFont')?.asString?.() || '').replace(/#([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));
  let f;
  if (sub === '/Type0') {
    const de = ctx.lookup(get(fd, 'DescendantFonts')?.get(0)), dw = num(get(de, 'DW')) ?? 1000, W = get(de, 'W'), m = new Map();
    if (W) for (let i = 0; i < W.size();) { const c = num(W.lookup(i)), x = W.lookup(i+1);
      if (x instanceof PDFArray) { for (let k = 0; k < x.size(); k++) m.set(c+k, num(x.lookup(k))); i += 2; }
      else { const e = num(x), v = num(W.lookup(i+2)); for (let k = c; k <= e && k - c < 70000; k++) m.set(k, v); i += 3; } }
    f = { two: true, w: c => m.get(c) ?? dw, name: base };
  } else {
    const wd = get(fd, 'Widths'), fc = num(get(fd, 'FirstChar')) ?? 0, fm = sub === '/Type3' ? (num(get(fd, 'FontMatrix')?.lookup(0)) ?? .001) * 1000 : 1, mw = num(get(get(fd, 'FontDescriptor'), 'MissingWidth')) ?? 0;
    f = { two: false, w: wd ? c => (c >= fc && c - fc < wd.size() ? num(wd.lookup(c - fc)) ?? mw : mw) * fm : /cour/i.test(base) ? () => 600 : stdWidth(base) || (c => fallback(String.fromCharCode(c), /bold/i.test(base))), name: base };
  }
  f.ref = fref instanceof PDFRef ? [fref.objectNumber, fref.generationNumber] : null; f.ok = sub !== '/Type3' && (!f.two || get(fd, 'Encoding')?.asString?.() === '/Identity-H');
  cache.set(fd, f); return f;
}
const hex = s => '<' + [...s].map(c => c.charCodeAt(0).toString(16).padStart(2, '0')).join('') + '>';
const cmyk = (c, m, y, k) => [(1-c)*(1-k), (1-m)*(1-k), (1-y)*(1-k)];
// Går gjennom innholdet. opt.hit(x,y): fjern tegn her. opt.dropImage: nr på bildet som skal bort. Fyller opt.images og opt.found.
function run(doc, str, res, ctm, opt, depth = 0) {
  const ctx = doc.context, lx = lexer(str), edits = [], stack = [];
  let g = { m: ctm, tc: 0, tw: 0, tz: 1, tl: 0, ts: 0, f: null, fs: 1, col: [0, 0, 0] }, tm = [1,0,0,1,0,0], lm = tm, args = [], nest = [], start = -1, tk;
  const nl = (x, y) => { lm = mul([1,0,0,1,x,y], lm); tm = lm; };
  const show = (els, pre, a, b) => {
    const f = g.f || { two: false, w: () => 500, name: '' }, out = []; let any = false, keep = '';
    const flush = () => { if (keep) out.push(hex(keep)); keep = ''; };
    for (const e of els) {
      if (e.t === 'd') { flush(); out.push(e.v); tm = mul([1,0,0,1,-e.v/1000*g.fs*g.tz,0], tm); continue; }
      if (e.t !== 's') continue;
      const st = f.two ? 2 : 1;
      for (let i = 0; i < e.v.length; i += st) {
        const ch = e.v.substr(i, st), code = f.two ? (ch.charCodeAt(0) << 8) + (ch.charCodeAt(1) || 0) : ch.charCodeAt(0), w = f.w(code) / 1000 * g.fs;
        const adv = w + g.tc + (!f.two && code === 32 ? g.tw : 0);
        if (opt.hit) { const p = ap(mul(tm, g.m), w/2*g.tz, g.ts + .25*g.fs);
          if (opt.hit(p[0], p[1])) { any = true; if (!opt.found) opt.found = { col: g.col, font: f.name, ref: f.ref, two: f.two, ok: f.ok }; flush(); out.push(+(-adv*1000/g.fs).toFixed(3)); } else keep += ch; }
        tm = mul([1,0,0,1,adv*g.tz,0], tm);
      }
    }
    flush();
    if (any) edits.push([a, b, `${pre}[${out.join(' ')}] TJ`]);
  };
  while ((tk = lx.next())) {
    if (start < 0) start = tk.a;
    if (tk.t !== 'o') {
      if (tk.t === '[' || tk.t === '<<') { nest.push(args); args = []; }
      else if (tk.t === ']' || tk.t === '>>') { const inner = args; args = nest.pop() || []; args.push({ t: 'a', v: inner }); }
      else args.push(tk);
      continue;
    }
    if (nest.length) { args.push(tk); continue; }
    const v = args.map(x => x.v), a = start, b = tk.b;
    switch (tk.v) {
      case 'q': stack.push({ ...g }); break;
      case 'Q': if (stack.length) g = stack.pop(); break;
      case 'cm': if (v.length >= 6) g.m = mul(v, g.m); break;
      case 'BT': tm = lm = [1,0,0,1,0,0]; break;
      case 'Tc': g.tc = v[0]; break; case 'Tw': g.tw = v[0]; break; case 'Tz': g.tz = v[0]/100; break;
      case 'TL': g.tl = v[0]; break; case 'Ts': g.ts = v[0]; break;
      case 'Tf': g.f = fontInfo(doc, res, v[0], opt.cache, opt.fallback); g.fs = v[1] || 1e-6; break;
      case 'Td': nl(v[0], v[1]); break; case 'TD': g.tl = -v[1]; nl(v[0], v[1]); break;
      case 'Tm': tm = lm = v.slice(0, 6); break; case 'T*': nl(0, -g.tl); break;
      case 'Tj': show(args, '', a, b); break; case 'TJ': show(v[0] || [], '', a, b); break;
      case "'": nl(0, -g.tl); show(args, 'T* ', a, b); break;
      case '"': g.tw = v[0]; g.tc = v[1]; nl(0, -g.tl); show([args[2]], `${v[0]} Tw ${v[1]} Tc T* `, a, b); break;
      case 'g': g.col = [v[0], v[0], v[0]]; break; case 'rg': g.col = v.slice(0, 3); break; case 'k': g.col = cmyk(...v); break;
      case 'cs': g.col = [0, 0, 0]; break;
      case 'sc': case 'scn': { const n = v.filter(x => typeof x === 'number'); if (n.length === 3) g.col = n; else if (n.length === 4) g.col = cmyk(...n); else if (n.length === 1) g.col = [n[0], n[0], n[0]]; break; }
      case 'BI': { const id = str.slice(lx.p).search(/[\0\t\n\f\r ]ID[\0\t\n\f\r ]/); if (id >= 0) { const st = lx.p + id + 4, e = str.slice(st).search(/[\0\t\n\f\r ]EI(?=[\0\t\n\f\r ]|$)/); lx.p = e < 0 ? str.length : st + e + 3; } break; }
      case 'Do': {
        const xd = ctx.lookup(res?.get(N('XObject'))), ref = xd?.get(N(v[0])), xo = ctx.lookup(ref), sub = xo?.dict?.get(N('Subtype'))?.asString?.();
        if (sub === '/Image') { const i = opt.count++;
          opt.images?.push({ i, m: g.m, ref, w: num(ctx.lookup(xo.dict.get(N('Width')))), alpha: ['SMask', 'Mask', 'ImageMask'].some(k => xo.dict.get(N(k))), col: g.col });
          if (opt.dropImage === i) edits.push([a, b, '']); }
        else if (sub === '/Form' && depth < 6 && xo instanceof PDFRawStream) {
          const mt = ctx.lookup(xo.dict.get(N('Matrix'))), fr = ctx.lookup(xo.dict.get(N('Resources'))) || res;
          const src = b2s(decodePDFRawStream(xo).decode()), r = run(doc, src, fr, mt ? mul(mt.asArray().map(num), g.m) : g.m, opt, depth + 1);
          if (r !== src) { const ns = ctx.flateStream(s2b(r)); for (const [k, val] of xo.dict.entries()) if (!['/Length', '/Filter', '/DecodeParms'].includes(k.asString())) ns.dict.set(k, val);
            let nm, q = 0; do nm = 'FjX' + q++; while (xd.has(N(nm))); xd.set(N(nm), ctx.register(ns)); edits.push([a, b, `/${nm} Do`]); } }
        break; }
    }
    args = []; start = -1;
  }
  if (!edits.length) return str;
  let o = '', p = 0; for (const [a, b, t] of edits) { o += str.slice(p, a) + t + ' '; p = b; } return o + str.slice(p);
}
const contentRefs = page => { const c = page.node.get(N('Contents')), l = page.doc.context.lookup(c); return l instanceof PDFArray ? l.asArray() : c ? [c] : []; };
function content(page) { return contentRefs(page).map(r => { const s = page.doc.context.lookup(r); return s instanceof PDFRawStream ? b2s(decodePDFRawStream(s).decode()) : ''; }).join('\n'); }
function process(doc, i, opt) {
  const page = doc.getPage(i), src = content(page);
  Object.assign(opt, { count: 0, cache: new Map() }); opt.fallback ||= () => 500;
  return [page, src, run(doc, src, page.node.Resources(), [1,0,0,1,0,0], opt)];
}
async function change(bytes, i, opt) {
  const doc = await load(bytes), [page, src, out] = process(doc, i, opt);
  if (out === src) return null;
  const old = contentRefs(page);
  page.node.set(N('Contents'), doc.context.register(doc.context.flateStream(s2b(out))));
  sweep(doc);
  return new Uint8Array(await doc.save({ updateFieldAppearances: false }));
}
// Fjerner objekter ingen lenger viser til, så slettet tekst ikke blir liggende skjult i filen.
function sweep(doc) {
  const ctx = doc.context, seen = new Set(), st = Object.values(ctx.trailerInfo).filter(Boolean);
  while (st.length) { const o = st.pop();
    if (o instanceof PDFRef) { if (!seen.has(o)) { seen.add(o); const t = ctx.lookup(o); if (t) st.push(t); } }
    else if (o instanceof PDFArray) st.push(...o.asArray());
    else if (o instanceof PDFDict) for (const [, v] of o.entries()) st.push(v);
    else if (o instanceof PDFStream) for (const [, v] of o.dict.entries()) st.push(v); }
  for (const [r] of ctx.enumerateIndirectObjects()) if (!seen.has(r)) ctx.delete(r);
}
export async function removeText(bytes, i, hit, fallback) { const opt = { hit, fallback }, out = await change(bytes, i, opt); return { bytes: out, ...opt.found }; }
// Finner skrift og farge uten å endre noe.
export async function probeText(bytes, i, hit, fallback) { const opt = { hit, fallback }; process(await load(bytes), i, opt); return opt.found || null; }
export const removeImage = (bytes, i, n) => change(bytes, i, { dropImage: n });
export async function listImages(bytes, i) { const doc = await load(bytes), opt = { images: [] }; process(doc, i, opt); return opt.images; }
// Lager en liten PDF med bare det ene bildet, sett slik det står på siden (T = side til visning).
export async function imagePdf(bytes, i, n, T) {
  const doc = await load(bytes), opt = { images: [] }; process(doc, i, opt); const im = opt.images[n], m = mul(im.m, T);
  const ps = [[0,0],[1,0],[0,1],[1,1]].map(p => ap(m, ...p)), xs = ps.map(p => p[0]), ys = ps.map(p => p[1]), x = Math.min(...xs), y = Math.min(...ys), w = Math.max(...xs) - x, h = Math.max(...ys) - y;
  const d = await PDFDocument.create(), pg = d.addPage([w, h]), r = PDFObjectCopier.for(doc.context, d.context).copy(im.ref);
  pg.node.set(N('Resources'), d.context.obj({ XObject: { X: r } }));
  const c = mul(m, [1, 0, 0, -1, -x, y + h]);
  pg.node.set(N('Contents'), d.context.register(d.context.flateStream(`${im.col.join(' ')} rg q ${c.map(v => v.toFixed(5)).join(' ')} cm /X Do Q`)));
  return { bytes: new Uint8Array(await d.save()), x, y, w, h, px: im.w, alpha: im.alpha };
}
const col = h => rgb(...[1, 3, 5].map(k => parseInt(h.substr(k, 2), 16) / 255));
export async function exportPdf(bytes, pages, prims, data, fonts) {
  const doc = await load(bytes); doc.registerFontkit(fontkit);
  const F = {}, imgs = new Map(), names = new Map();
  const font = async b => F[b] ||= await doc.embedFont(fonts[b], { subset: true, features: { liga: false, kern: false } });
  const n5 = v => PDFNumber.of(+v.toFixed(5)), op = (n, ...a) => PDFOperator.of(n, a);
  async function text(page, p, H) {
    let ref, arr = doc.context.obj([]);
    if (p.pf) { ref = PDFRef.of(...p.pf.ref); let hx = ''; const fl = () => { if (hx) arr.push(PDFHexString.of(hx)); hx = ''; };
      for (const ch of p.text) { const m = p.pf.map[ch]; if (m) hx += m[0].toString(16).padStart(p.pf.two ? 4 : 2, '0'); else { fl(); arr.push(n5(-280)); } } fl(); }
    else { const f = await font(p.key); ref = f.ref; arr.push(f.encodeText(p.text)); }
    const a = -(p.rot || 0) * Math.PI / 180, h = p.hs || 1, co = Math.cos(a), si = Math.sin(a), c = [1, 3, 5].map(k => n5(parseInt(p.color.substr(k, 2), 16) / 255));
    const fk = page.ref + '|' + ref, fn = names.get(fk) || page.node.newFontDictionary('FjF', ref); names.set(fk, fn);
    page.pushOperators(op('q'), op('BT'), op('Tr', n5(p.hid ? 3 : 0)), op('rg', ...c), op('Tf', fn, n5(p.size)), op('Tm', ...[h * co, h * si, -si, co, p.x, H - p.y].map(n5)), op('TJ', arr), op('ET'), op('Q'));
  }
  for (let i = 0; i < pages.length; i++) {
    const list = prims[i]; if (!list?.length) continue;
    const page = doc.getPage(i), { T, H } = pages[i], M = mul([1, 0, 0, -1, 0, H], inv(T));
    page.pushOperators(pushGraphicsState(), concatTransformationMatrix(...M));
    for (const p of list) {
      if (p.path) { const q = { x: 0, y: H, opacity: p.op ?? 1, borderOpacity: p.op ?? 1, borderLineCap: LineCapStyle.Round };
        if (p.fill) q.color = col(p.fill); if (p.stroke) { q.borderColor = col(p.stroke); q.borderWidth = p.w; } if (p.mul) q.blendMode = BlendMode.Multiply;
        page.drawSvgPath(p.path, q); }
      else if (p.text != null) { if (p.text.trim()) await text(page, p, H); }
      else if (p.src) { if (!imgs.has(p.src)) imgs.set(p.src, await (p.src.startsWith('data:image/png') ? doc.embedPng(p.src) : doc.embedJpg(p.src)));
        page.drawImage(imgs.get(p.src), { x: p.x, y: H - p.y - p.h, width: p.wd, height: p.h }); }
    }
    page.pushOperators(popGraphicsState());
    const c = contentRefs(page), last = doc.context.lookup(c[c.length - 1]); last.dict.set(N('FjaeremLag'), PDFBool.True);
  }
  const info = doc.context.lookup(doc.context.trailerInfo.Info) || (() => { const d = doc.context.obj({}); doc.context.trailerInfo.Info = doc.context.register(d); return d; })();
  if (data) { info.set(N('FjaeremPDF'), PDFHexString.fromText('1')); doc.catalog.set(N('FjaeremPDF'), doc.context.register(doc.context.flateStream(new TextEncoder().encode(JSON.stringify(data))))); }
  else info.delete(N('FjaeremPDF'));
  return new Uint8Array(await doc.save({ updateFieldAppearances: false }));
}
// Åpner en fil lagret fra appen: tar tegnelaget av igjen og gir tilbake notater og mål som kan endres.
export async function unpack(bytes) {
  const doc = await load(bytes), s = doc.context.lookup(doc.catalog.get(N('FjaeremPDF'))); if (!(s instanceof PDFRawStream)) return null;
  const data = JSON.parse(new TextDecoder().decode(decodePDFRawStream(s).decode()));
  doc.catalog.delete(N('FjaeremPDF')); const info = doc.context.lookup(doc.context.trailerInfo.Info); info?.delete(N('FjaeremPDF'));
  for (const page of doc.getPages()) { const c = contentRefs(page), k = c.filter(r => !doc.context.lookup(r)?.dict?.has(N('FjaeremLag'))); if (k.length !== c.length) page.node.set(N('Contents'), doc.context.obj(k)); }
  sweep(doc);
  return { data, bytes: new Uint8Array(await doc.save({ updateFieldAppearances: false })) };
}

// ---------- Sider: flytt, roter, slett, sett inn, del og slå sammen ----------
const INH = ['Resources', 'MediaBox', 'CropBox', 'Rotate'];
const opts = { updateFieldAppearances: false }, out = async d => new Uint8Array(await d.save(opts));
const unmark = page => contentRefs(page).forEach(r => page.doc.context.lookup(r)?.dict?.delete(N('FjaeremLag')));
// list: [{i, rot}] – ny rekkefølge av sidene som finnes
export async function arrange(bytes, list) {
  const d = await load(bytes), all = d.getPages();
  for (const p of all) for (const k of INH) { const v = p.node.getInheritableAttribute(N(k)); if (v) p.node.set(N(k), v); }
  for (let i = all.length - 1; i >= 0; i--) d.removePage(i);
  list.forEach(({ i, rot }, k) => { d.insertPage(k, all[i]); if (rot) all[i].setRotation(degrees((((all[i].getRotation().angle + rot) % 360) + 360) % 360)); });
  sweep(d); return out(d);
}
export async function insertPdf(bytes, other, at) { const d = await load(bytes), o = await load(other), c = await d.copyPages(o, o.getPageIndices()); c.forEach((p, k) => { unmark(p); d.insertPage(at + k, p); }); return { bytes: await out(d), n: c.length }; }
export async function subsets(bytes, groups) { const s = await load(bytes), r = []; for (const g of groups) { const d = await PDFDocument.create(); (await d.copyPages(s, g)).forEach(p => { unmark(p); d.addPage(p); }); r.push(await out(d)); } return r; }
export async function merge(list) { const d = await PDFDocument.create(); for (const { bytes, idx, name } of list) { let s; try { s = await load(bytes); } catch (e) { e.file = name; throw e; } (await d.copyPages(s, idx || s.getPageIndices())).forEach(p => { unmark(p); d.addPage(p); }); } return out(d); }
export async function pageCount(bytes) { return (await load(bytes)).getPageCount(); }

// ---------- Utskrift ----------
// Legger PDF-ens egne kommentarer og skjemafelt inn i sideinnholdet, så de kommer med på papiret.
function flattenAnnots(d, page) {
  const ctx = d.context, an = ctx.lookup(page.node.get(N('Annots'))); if (!(an instanceof PDFArray)) return; const ops = [];
  for (const r of an.asArray()) { const a = ctx.lookup(r); if (!(a instanceof PDFDict)) continue; const fl = num(ctx.lookup(a.get(N('F')))) || 0; if (fl & 2 || fl & 32 || a.get(N('Subtype'))?.asString?.() === '/Popup') continue;
    let ref = ctx.lookup(a.get(N('AP')))?.get(N('N')), ap = ctx.lookup(ref); if (ap instanceof PDFDict && !(ap instanceof PDFStream)) { ref = ap.get(a.get(N('AS')) || N('Off')); ap = ctx.lookup(ref); } if (!(ap instanceof PDFStream) || !(ref instanceof PDFRef)) continue;
    const R = ctx.lookup(a.get(N('Rect')))?.asArray().map(x => num(ctx.lookup(x))), B = ctx.lookup(ap.dict.get(N('BBox')))?.asArray().map(x => num(ctx.lookup(x))), m = ctx.lookup(ap.dict.get(N('Matrix')))?.asArray().map(x => num(ctx.lookup(x))) || [1, 0, 0, 1, 0, 0]; if (!R || !B) continue;
    const q = [[B[0], B[1]], [B[2], B[1]], [B[0], B[3]], [B[2], B[3]]].map(p => ap2(m, p)), x = q.map(p => p[0]), y = q.map(p => p[1]), x0 = Math.min(...x), y0 = Math.min(...y), w = Math.max(...x) - x0, h = Math.max(...y) - y0; if (!w || !h) continue;
    const sx = Math.abs(R[2] - R[0]) / w, sy = Math.abs(R[3] - R[1]) / h; ops.push([page.node.newXObject('FjA', ref), [sx, 0, 0, sy, Math.min(R[0], R[2]) - x0 * sx, Math.min(R[1], R[3]) - y0 * sy]]); }
  for (const [n, m] of ops) page.pushOperators(pushGraphicsState(), concatTransformationMatrix(...m), PDFOperator.of('Do', [n]), popGraphicsState());
}
const ap2 = (m, p) => ap(m, p[0], p[1]);
// sheets: [{page, w, h, sc, x, y, clip:[x,y,w,h], label, ctrl}] i pt, y opp. info[page] = {T, H, view}
export async function printPdf(bytes, sheets, info) {
  const s = await load(bytes), d = await PDFDocument.create(), f = await d.embedFont('Helvetica'), em = new Map(), n5 = v => PDFNumber.of(+v.toFixed(5));
  for (const i of new Set(sheets.map(q => q.page))) { const p = s.getPage(i), { T, H, view: v } = info[i]; flattenAnnots(s, p); }
  const s2 = await load(await out(s));
  for (const q of sheets) {
    if (!em.has(q.page)) { const { T, H, view: v } = info[q.page]; em.set(q.page, await d.embedPage(s2.getPage(q.page), { left: v[0], bottom: v[1], right: v[2], top: v[3] }, mul(T, [1, 0, 0, -1, 0, H]))); }
    const pg = d.addPage([q.w, q.h]), nm = pg.node.newXObject('P', em.get(q.page).ref), c = q.clip;
    pg.pushOperators(pushGraphicsState(), PDFOperator.of('re', c.map(n5)), PDFOperator.of('W'), PDFOperator.of('n'), concatTransformationMatrix(q.sc, 0, 0, q.sc, q.x, q.y), PDFOperator.of('Do', [nm]), popGraphicsState());
    if (q.label) pg.drawText(q.label, { x: c[0] + 2, y: Math.max(4, c[1] - 9), size: 7, font: f });
    if (q.ctrl) { const L = 100 * 72 / 25.4, x = q.w - L - 28, y = 20; pg.drawRectangle({ x: x - 6, y: y - 7, width: L + 12, height: 24, color: rgb(1, 1, 1) }); for (const [a, b, e, g] of [[x, y, x + L, y], [x, y - 4, x, y + 4], [x + L, y - 4, x + L, y + 4]]) pg.drawLine({ start: { x: a, y: b }, end: { x: e, y: g }, thickness: .8 }); pg.drawText('Kontrollmål: 100 mm', { x: x + 90, y: y + 5, size: 8, font: f }); }
  }
  return out(d);
}

// ---------- Avviksrapport ----------
export async function report(title, sub, items, fonts) {
  const d = await PDFDocument.create(); d.registerFontkit(fontkit); const o = { subset: true, features: { liga: false } }, F = await d.embedFont(fonts.n, o), B = await d.embedFont(fonts.b, o), W = 595.28, H = 841.89, M = 48, ink = rgb(.05, .15, .19), mut = rgb(.35, .42, .45);
  let pg, y; const np = () => { pg = d.addPage([W, H]); y = H - M; }, wrap = (t, f, s, w) => t.split('\n').flatMap(l => { const r = []; let c = ''; for (const x of l.split(' ')) { if (c && f.widthOfTextAtSize(c + ' ' + x, s) > w) { r.push(c); c = x; } else c = c ? c + ' ' + x : x; } r.push(c); return r; });
  const text = (t, f, s, c = ink, x = M, w = W - 2 * M) => { for (const l of wrap(t, f, s, w)) { if (y < M + s) np(); y -= s * 1.35; pg.drawText(l, { x, y, size: s, font: f, color: c }); } };
  np(); text(title, B, 20); text(sub, F, 10.5, mut); y -= 14;
  for (const a of items) {
    const im = []; for (const p of [a.crop, ...a.photos].filter(Boolean)) im.push(await (p.startsWith('data:image/png') ? d.embedPng(p) : d.embedJpg(p)));
    if (y < 300) np(); pg.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: .8, color: rgb(.79, .85, .85) }); y -= 6;
    text(`${a.nr}. ${a.title}`, B, 13); text(a.meta, F, 10, mut); if (a.desc) { y -= 3; text(a.desc, F, 11); } y -= 8;
    const cw = (W - 2 * M - 12) / 2; for (let k = 0; k < im.length; k += 2) { const row = im.slice(k, k + 2).map(q => { const s = Math.min(cw / q.width, 190 / q.height); return [q, q.width * s, q.height * s]; }), h = Math.max(...row.map(r => r[2])); if (y - h < M) np(); row.forEach(([q, w, hh], j) => pg.drawImage(q, { x: M + j * (cw + 12), y: y - hh, width: w, height: hh })); y -= h + 10; } y -= 8;
  }
  const n = d.getPageCount(); d.getPages().forEach((p, i) => p.drawText(`Side ${i + 1} av ${n}`, { x: W - M - 60, y: 26, size: 9, font: F, color: mut })); return out(d);
}
