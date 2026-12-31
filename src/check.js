// Avstandssjekk av sprinklerhoder i ett plan. Mål i meter. Ren geometri, uten hindringer og høyder.
const D = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const inside = (p, g) => { let r = false; for (let i = 0, j = g.length - 1; i < g.length; j = i++) if ((g[i][1] > p[1]) !== (g[j][1] > p[1]) && p[0] < (g[j][0] - g[i][0]) * (p[1] - g[i][1]) / (g[j][1] - g[i][1]) + g[i][0]) r = !r; return r; };
const cross = (a, b, c, d) => { const o = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]); return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0; };
const ray = (p, u, g) => { let best = Infinity; for (let i = 0; i < g.length; i++) { const a = g[i], b = g[(i + 1) % g.length], e = [b[0] - a[0], b[1] - a[1]], den = u[0] * e[1] - u[1] * e[0]; if (Math.abs(den) < 1e-9) continue; const w = [a[0] - p[0], a[1] - p[1]], t = (w[0] * e[1] - w[1] * e[0]) / den, s = (w[0] * u[1] - w[1] * u[0]) / den; if (t > 1e-6 && s >= -1e-6 && s <= 1 + 1e-6) best = Math.min(best, t); } return best; };
const E = .005;
export function check(heads, rooms, req) {
  const lines = [], rows = [], bad = new Set(), add = (a, b, d, k) => { const id = [a, b].map(p => p.map(v => v.toFixed(3))).sort().join() + k; if (bad.has(id)) return; bad.add(id); lines.push({ a, b, d, k }); };
  const parts = rooms.map(r => ({ ...r, h: heads.filter(p => inside(p, r.pts)) })), free = heads.filter(p => !rooms.some(r => inside(p, r.pts))); if (free.length) parts.push({ name: rooms.length ? 'Utenfor oppmålte rom' : 'Hele siden', h: free });
  for (const r of parts) {
    const h = r.h, sees = (a, b) => !r.pts || !r.pts.some((q, i) => cross(a, b, q, r.pts[(i + 1) % r.pts.length]));
    // Rutenettets retning, så også skråstilte bygg virker
    let c = 0, s = 0; for (const p of h) { let n = null, m = Infinity; for (const q of h) if (q !== p && D(p, q) < m) { m = D(p, q); n = q; } if (n) { const t = 4 * Math.atan2(n[1] - p[1], n[0] - p[0]); c += Math.cos(t); s += Math.sin(t); } }
    const th = Math.atan2(s, c) / 4, dirs = [0, 1, 2, 3].map(k => [Math.cos(th + k * Math.PI / 2), Math.sin(th + k * Math.PI / 2)]); let mx = 0, mn = Infinity, wl = 0;
    for (const p of h) {
      for (const q of h) if (q !== p) { const d = D(p, q); if (sees(p, q)) mn = Math.min(mn, d); if (d < req.min - E && sees(p, q)) add(p, q, d, 'min'); }
      for (const u of dirs) { let n = null, m = Infinity; for (const q of h) { if (q === p) continue; const v = [q[0] - p[0], q[1] - p[1]], d = D(p, q), al = v[0] * u[0] + v[1] * u[1]; if (al > d * .85 && d < m && sees(p, q)) { m = d; n = q; } }
        const w = r.pts ? ray(p, u, r.pts) : Infinity;
        if (n && m < w) { if (r.pts || m <= req.max * 1.9) { mx = Math.max(mx, m); if (m > req.max + E) add(p, n, m, 'max'); } } else if (w < Infinity) { wl = Math.max(wl, w); if (w > req.wall + E) add(p, [p[0] + u[0] * w, p[1] + u[1] * w], w, 'wall'); } } }
    rows.push({ name: r.name, id: r.id, n: h.length, area: r.area, per: r.area && h.length ? r.area / h.length : null, over: !!r.area && (!h.length || r.area / h.length > req.area + E), mx, mn: mn === Infinity ? null : mn, wl });
  }
  return { lines, rows };
}
