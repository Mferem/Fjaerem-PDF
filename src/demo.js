import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
// Eksempeltegning: A3 liggende i 1:50. Bygget er 16,8 x 10,8 m.
export async function demo() {
  const d = await PDFDocument.create(), p = d.addPage([1190.55, 841.89]), f = await d.embedFont(StandardFonts.Helvetica), b = await d.embedFont(StandardFonts.HelveticaBold), k = 72 / 25.4 / 50, X = v => 110 + v * k, Y = v => 150 + v * k, c = rgb(.1, .15, .18), bl = rgb(.75, .1, .1);
  const L = (x, y, u, v, w = 1, col = c, dash) => p.drawLine({ start: { x: X(x), y: Y(y) }, end: { x: X(u), y: Y(v) }, thickness: w, color: col, dashArray: dash }), T = (t, x, y, s = 10, ft = f) => p.drawText(t, { x: X(x), y: Y(y), size: s, font: ft, color: c });
  for (const [a, w] of [[0, 4], [200, 1]]) p.drawRectangle({ x: X(a), y: Y(a), width: (16800 - 2 * a) * k, height: (10800 - 2 * a) * k, borderWidth: w, borderColor: c });
  L(7200, 200, 7200, 10600, 3); L(7200, 5400, 16600, 5400, 3); T('Lager', 1200, 9700, 16, b); T('Kontor', 8000, 9700, 16, b); T('Verksted', 8000, 4500, 16, b);
  for (const y of [2700, 8100]) { L(600, y, 16200, y, 2, bl); T('DN50', 5000, y + 150, 9); for (const x of [1800, 5400, 9000, 12600, 15600]) { p.drawCircle({ x: X(x), y: Y(y), size: 5, borderColor: bl, borderWidth: 1.5, color: rgb(1, 1, 1) }); } } L(600, 2700, 600, 8100, 3, bl);
  L(0, -900, 16800, -900, .7); for (const x of [0, 7200, 16800]) L(x, -1050, x, -750, .7); T('7200', 3300, -800); T('9600', 11600, -800);
  T('EKSEMPELTEGNING – SPRINKLER PLAN 1', 0, 11700, 18, b); T('Målestokk 1:50 (A3)', 13600, 11700, 12); return new Uint8Array(await d.save());
}
