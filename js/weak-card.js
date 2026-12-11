// Carte « Mon jour faible » à partager en story (1080×1920).
// Une seule pièce maîtresse : l'anneau de Momentum, en volume, sert de jauge. Dessous, la semaine type en cases de jour,
// puis un défi public (« lundi prochain, je vise 60 % ») que la carte de la semaine suivante vient valider.
import * as L from './logic.js';
import { weekdayProfile } from './insights.js';
import { t, locale } from './i18n.js';
import { dateKey, parseKey, addDays, today, weekday, weekdayLong, weekdaysShort, daysBetween, fmtShort, cap } from './utils.js';

const pc = (x) => Math.round(x * 100);

/**
 * Les chiffres de la carte, ou null tant qu'aucun jour faible ne ressort (même règle que l'analyse de la semaine).
 * Le défi lancé (réglage weakPledge : { day, date, target, shown }) reste affiché tel quel jusqu'à son jour ;
 * ensuite, s'il est tenu, la carte le fête une fois, dans les 6 jours. Sinon, un nouveau défi est proposé.
 */
export function weakCardData(s) {
  const p = weekdayProfile(s);
  if (!p) return null;
  const tday = today(), k = dateKey(tday), base = pc(p.weak.r);
  const out = { ...p, result: null, done: false };
  const saved = s.settings.weakPledge;
  if (saved && saved.day === p.weak.i && /^\d{4}-\d{2}-\d{2}$/.test(saved.date || '') && saved.target > 0) {
    const when = parseKey(saved.date);
    if (saved.date >= k && saved.target > base) return { ...out, target: saved.target, date: when };
    if (saved.date < k && !saved.shown && daysBetween(when, tday) <= 6) {
      const { req, done } = L.dayStats(s.habits.filter((h) => !h.archived), when);
      if (req && pc(done / req) >= saved.target) return { ...out, target: saved.target, date: when, result: done / req, done: true };
    }
  }
  let next = addDays(tday, 1);
  while (weekday(next) !== p.weak.i) next = addDays(next, 1);
  const target = Math.min(100, Math.max(base + 1, Math.min(pc(p.others ?? 1), Math.ceil((base + 15) / 5) * 5)));
  return { ...out, target, date: next };
}

/** Après un partage : retient le défi lancé, ou note que le défi tenu a été fêté. */
export function keepPledge(s, d) {
  if (d.done) { if (s.settings.weakPledge) s.settings.weakPledge.shown = true; }
  else s.settings.weakPledge = { day: d.weak.i, date: dateKey(d.date), target: d.target };
}

/** Dessine la carte dans le canvas. d = weakCardData(s) ; site = adresse affichée en bas. */
export function drawWeakCard(canvas, d, site) {
  const W = 1080, H = 1920, M = 64, CW = W - 2 * M;
  canvas.width = W; canvas.height = H;
  const g = canvas.getContext('2d');
  const rtl = document.documentElement.dir === 'rtl';
  const C = { bg: '#090a0c', line: '#1e2228', line2: '#2b3037', text: '#eceef1', text2: '#a4aab4', text3: '#7f8590', signal: '#ff5b3a', ink: '#1a0803',
    hm: ['#22262c', 'rgba(255, 91, 58, 0.25)', 'rgba(255, 91, 58, 0.48)', 'rgba(255, 91, 58, 0.72)', '#ff5b3a'] };
  const SANS = rtl ? 'system-ui, -apple-system, "Segoe UI", "Noto Sans Arabic", Tahoma, sans-serif' : '"Host Grotesk", "Segoe UI", system-ui, sans-serif';
  const MONO = '"Martian Mono", ui-monospace, monospace';
  // En arabe, la mise en page est en miroir et les lettres restent liées (pas d'interlettrage).
  const mx = (x) => (rtl ? W - x : x);
  const al = (a) => (!rtl || a === 'center' ? a : a === 'left' ? 'right' : 'left');
  const sp = (px, c = g) => { try { c.letterSpacing = `${rtl ? 0 : px}px`; } catch (_) { /* sans gravité */ } };
  const rr = (x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
  // dir 'ltr' : chiffres, pourcentages et adresse, qui se lisent toujours de gauche à droite.
  const text = (s, x, y, font, color, align = 'left', spacing = 0, dir = rtl ? 'rtl' : 'ltr') => {
    g.direction = dir; sp(spacing); g.font = font; g.fillStyle = color; g.textAlign = align; g.fillText(s, x, y); g.textAlign = 'left'; sp(0);
  };
  const fit = (s, weight, size, max, min = 22) => { for (;;) { g.font = `${weight} ${size}px ${SANS}`; sp(-size * 0.02); const w = g.measureText(s).width; sp(0); if (w <= max || size <= min) return size; size -= 2; } };
  const hair = (y) => { g.fillStyle = C.line; g.fillRect(M, y, CW, 2); };
  const level = (r) => (r === null ? 0 : r < 0.2 ? 0 : r < 0.4 ? 1 : r < 0.6 ? 2 : r < 0.8 ? 3 : 4);
  const up = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const { rates, weak, others } = d;
  const dayName = weekdayLong(weak.i), letters = weekdaysShort();

  // ── le fond : graphite, ondes à peine visibles, grain fin
  g.fillStyle = C.bg; g.fillRect(0, 0, W, H);
  g.lineCap = 'round'; g.lineJoin = 'round'; g.textBaseline = 'alphabetic';
  [[1500, 150, 330, 2.1, 'rgba(255, 91, 58, 0.14)'], [1380, 190, 420, 5.0, 'rgba(164, 170, 180, 0.07)'], [250, 120, 300, 1.2, 'rgba(164, 170, 180, 0.06)']].forEach(([y0, amp, len, ph, col]) => {
    g.strokeStyle = col; g.lineWidth = 2; g.beginPath();
    for (let x = -10; x <= W + 10; x += 6) { const y = y0 + amp * Math.sin(x / len + ph) + amp * 0.35 * Math.sin(x / (len * 0.47) + ph * 1.7); x < 0 ? g.moveTo(x, y) : g.lineTo(x, y); }
    g.stroke();
  });
  let seed = 7; const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
  for (let k = 0; k < 30000; k++) { g.fillStyle = k % 2 ? 'rgba(255, 255, 255, 0.028)' : 'rgba(0, 0, 0, 0.12)'; g.fillRect(rnd() * W, rnd() * H, 1.5, 1.5); }

  // ── en-tête : le logo et la période analysée
  const hy = 262;
  g.lineWidth = 7;
  g.strokeStyle = C.line2; g.beginPath(); g.arc(mx(M + 20), hy, 18, 0, Math.PI * 2); g.stroke();
  g.strokeStyle = C.signal; g.beginPath(); g.arc(mx(M + 20), hy, 18, -Math.PI / 2, Math.PI * 0.86); g.stroke();
  g.textBaseline = 'middle';
  text('Momentum', mx(M + 54), hy + 2, '600 38px "Host Grotesk", "Segoe UI", system-ui, sans-serif', C.text, al('left'), -0.9, 'ltr');
  text(`${fmtShort(d.from)} – ${fmtShort(d.to)}`, mx(W - M), hy + 2, `500 22px ${rtl ? SANS : MONO}`, C.text3, al('right'));
  g.textBaseline = 'alphabetic';

  // ── la pièce maîtresse : l'anneau en volume
  const cx = W / 2, cy = 676, R = 268, TH = 86, a0 = -Math.PI / 2, v = Math.min(1, Math.max(0.05, weak.r)), a1 = a0 + Math.PI * 2 * v, capA = TH / 2 / R;
  const ring = (c, r = R, from = 0, to = Math.PI * 2) => { c.beginPath(); c.arc(cx, cy, r, from, to); };
  // halo d'ambiance du côté de l'arc
  const mid = (a0 + a1) / 2, hx = cx + R * Math.cos(mid), hyy = cy + R * Math.sin(mid);
  let gr = g.createRadialGradient(hx, hyy, 0, hx, hyy, 520); gr.addColorStop(0, 'rgba(255, 91, 58, 0.20)'); gr.addColorStop(1, 'rgba(255, 91, 58, 0)');
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
  // ombre portée de l'anneau
  g.save(); g.shadowColor = 'rgba(0, 0, 0, 0.75)'; g.shadowBlur = 90; g.shadowOffsetY = 46; g.lineWidth = TH; g.strokeStyle = '#0c0e12'; ring(g); g.stroke(); g.restore();
  // la gorge : un sillon creusé, plus sombre en haut
  gr = g.createLinearGradient(0, cy - R - TH / 2, 0, cy + R + TH / 2); gr.addColorStop(0, '#0b0d10'); gr.addColorStop(1, '#1b1e25');
  g.lineWidth = TH; g.strokeStyle = gr; ring(g); g.stroke();
  gr = g.createLinearGradient(0, cy - R - TH / 2, 0, cy + R + TH / 2); gr.addColorStop(0, 'rgba(0, 0, 0, 0.7)'); gr.addColorStop(1, 'rgba(255, 255, 255, 0.09)');
  g.lineWidth = 3; g.strokeStyle = gr; ring(g, R + TH / 2 - 1.5); g.stroke();
  gr = g.createLinearGradient(0, cy - R + TH / 2, 0, cy + R - TH / 2); gr.addColorStop(0, 'rgba(255, 255, 255, 0.08)'); gr.addColorStop(1, 'rgba(0, 0, 0, 0.7)');
  g.strokeStyle = gr; ring(g, R - TH / 2 + 1.5); g.stroke();
  // repère des autres jours, gravé dans la gorge
  if (others !== null) {
    const ao = a0 + Math.PI * 2 * others, ox = Math.cos(ao), oy = Math.sin(ao);
    g.strokeStyle = 'rgba(236, 238, 241, 0.8)'; g.lineWidth = 4; g.beginPath(); g.moveTo(cx + (R - TH / 2 + 10) * ox, cy + (R - TH / 2 + 10) * oy); g.lineTo(cx + (R + TH / 2 - 10) * ox, cy + (R + TH / 2 - 10) * oy); g.stroke();
    const lx = cx + (R + TH / 2 + 30) * ox, ly = cy + (R + TH / 2 + 30) * oy, side = ox < -0.3 ? 'right' : ox > 0.3 ? 'left' : 'center';
    text(`${pc(others)} %`, lx, ly - 2, `600 30px ${MONO}`, C.text, side, -1, 'ltr');
    text(t('weak.others'), lx, ly + 28, `400 24px ${SANS}`, C.text3, side);
  }
  // ombre de la tête de l'arc sur la gorge
  const ex = cx + R * Math.cos(a1), ey = cy + R * Math.sin(a1);
  g.save(); g.beginPath(); g.arc(cx, cy, R + TH / 2, 0, Math.PI * 2); g.arc(cx, cy, R - TH / 2, 0, Math.PI * 2, true); g.clip();
  g.shadowColor = 'rgba(0, 0, 0, 0.7)'; g.shadowBlur = 34; g.shadowOffsetX = -Math.sin(a1) * 20; g.shadowOffsetY = Math.cos(a1) * 20;
  g.fillStyle = '#000'; g.beginPath(); g.arc(ex, ey, TH / 2 - 2, 0, Math.PI * 2); g.fill(); g.restore();
  // l'arc : dégradé le long du parcours (couleur unie sur les navigateurs sans dégradé conique), lueur, puis modelé
  const span = (a1 - a0 + 2 * capA) / (Math.PI * 2);
  const paint = (c) => {
    if (!c.createConicGradient) return C.signal;
    const k = c.createConicGradient(a0 - capA, cx, cy); k.addColorStop(0, '#b53016'); k.addColorStop(span * 0.55, '#ff5b3a'); k.addColorStop(Math.min(1, span), '#ff9a70'); return k;
  };
  g.save(); g.shadowColor = 'rgba(255, 91, 58, 0.55)'; g.shadowBlur = 70; g.lineWidth = TH; g.strokeStyle = paint(g); ring(g, R, a0, a1); g.stroke(); g.restore();
  const layer = document.createElement('canvas'); layer.width = W; layer.height = H;
  const l = layer.getContext('2d'); l.lineCap = 'round';
  l.lineWidth = TH; l.strokeStyle = paint(l); ring(l, R, a0, a1); l.stroke();
  l.globalCompositeOperation = 'source-atop';
  // Flou sans ctx.filter (absent de Safari) : le trait est tracé hors champ, seule son ombre floue retombe sur l'arc.
  const OFF = 3000;
  const soft = (blur, dx, dy, color, width, r, from, to) => {
    l.save(); l.shadowColor = color; l.shadowBlur = blur * 2; l.shadowOffsetX = OFF + dx; l.shadowOffsetY = dy;
    l.translate(-OFF, 0); l.lineWidth = width; l.strokeStyle = '#000'; ring(l, r, from, to); l.stroke(); l.restore();
  };
  soft(16, 10, 14, 'rgba(90, 12, 0, 0.40)', TH * 0.55, R, a0, a1); // ombre propre, en bas à droite
  soft(7, 0, 0, 'rgba(90, 12, 0, 0.42)', TH * 0.16, R + TH * 0.47, a0 - capA, a1 + capA); // bords du tube
  soft(7, 0, 0, 'rgba(90, 12, 0, 0.42)', TH * 0.16, R - TH * 0.47, a0 - capA, a1 + capA);
  soft(13, -8, -11, 'rgba(255, 255, 255, 0.24)', TH * 0.32, R, a0, a1); // lumière, en haut à gauche
  soft(2.5, -11, -15, 'rgba(255, 255, 255, 0.5)', TH * 0.05, R, a0 + 0.07, a1 - 0.07); // reflet
  g.drawImage(layer, 0, 0);

  // au centre : le constat
  text(t('weak.label'), cx, cy - 112, `400 31px ${SANS}`, C.text3, 'center');
  const day = cap(dayName);
  let size = 118; for (;;) { sp(-size * 0.03); g.font = `700 ${size}px ${SANS}`; if (g.measureText(day).width <= 390 || size <= 60) break; size -= 4; }
  text(day, cx, cy + 22, `700 ${size}px ${SANS}`, C.text, 'center', -size * 0.03);
  g.direction = 'ltr';
  sp(-2.6); g.font = `600 62px ${MONO}`; const nw = g.measureText(String(pc(weak.r))).width; sp(0); g.font = `500 28px ${MONO}`; const tot = nw + 8 + g.measureText('%').width;
  text(String(pc(weak.r)), cx - tot / 2, cy + 108, `600 62px ${MONO}`, C.signal, 'left', -2.6, 'ltr');
  text('%', cx - tot / 2 + nw + 8, cy + 108, `500 28px ${MONO}`, C.text3, 'left', 0, 'ltr');
  text(t('weak.sub'), cx, cy + 152, `400 26px ${SANS}`, C.text3, 'center');

  // ── la semaine type, en cases de jour
  hair(1052);
  text(t('weak.week'), mx(M), 1114, `600 34px ${SANS}`, C.text, al('left'), -0.5);
  text(t('weak.week_sub'), mx(W - M), 1114, `400 26px ${SANS}`, C.text3, al('right'));
  const s = 108, gap = (CW - 7 * s) / 6, wy = 1150;
  rates.forEach((r, i) => {
    const x = M + (rtl ? 6 - i : i) * (s + gap), lv = level(r), isWeak = i === weak.i;
    g.fillStyle = C.hm[lv]; rr(x, wy, s, s, 14); g.fill();
    if (isWeak) { g.strokeStyle = C.text2; g.lineWidth = 3; rr(x - 8, wy - 8, s + 16, s + 16, 20); g.stroke(); }
    g.textBaseline = 'middle'; text(letters[i], x + s / 2, wy + s / 2 + 2, `600 36px ${rtl ? SANS : MONO}`, lv >= 3 ? C.ink : lv === 2 ? C.text : C.text2, 'center'); g.textBaseline = 'alphabetic';
    text(r === null ? '–' : String(pc(r)), x + s / 2, wy + s + 48, `${isWeak ? 600 : 500} 26px ${MONO}`, isWeak ? C.text : C.text3, 'center', 0, 'ltr');
  });

  // ── le défi : l'anneau de validation de l'appli, vide puis coché
  hair(1348);
  const rx = mx(M + 40), ry = 1424, rad = 38;
  if (d.done) {
    g.fillStyle = C.signal; g.beginPath(); g.arc(rx, ry, rad, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(255, 91, 58, 0.5)'; g.lineWidth = 3; g.beginPath(); g.arc(rx, ry, rad + 10, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = C.ink; g.lineWidth = 7; g.beginPath(); g.moveTo(rx - 16, ry + 2); g.lineTo(rx - 4, ry + 13); g.lineTo(rx + 17, ry - 11); g.stroke();
  } else { g.strokeStyle = C.line2; g.lineWidth = 4; g.beginPath(); g.arc(rx, ry, rad, 0, Math.PI * 2); g.stroke(); }
  text(t(d.done ? 'weak.kept' : 'weak.pledge'), mx(M + 112), ry - 6, `600 36px ${SANS}`, C.text, al('left'), -0.5);
  text(new Intl.DateTimeFormat(locale(), { weekday: 'short', day: 'numeric', month: 'short' }).format(d.date), mx(W - M), ry - 8, `500 22px ${rtl ? SANS : MONO}`, C.text3, al('right'));
  const line = up(d.done ? t('weak.kept_line', { day: dayName, n: pc(d.result), t: d.target }) : t('weak.aim', { day: dayName, n: d.target, r: pc(weak.r) }));
  text(line, mx(M + 112), ry + 36, `400 ${fit(line, 400, 30, CW - 112)}px ${SANS}`, C.text2, al('left'));
  hair(1498);

  // ── la question, puis l'adresse
  const ask = t('weak.ask');
  text(ask, mx(M), 1604, `600 ${fit(ask, 600, 58, CW, 36)}px ${SANS}`, C.text, al('left'), -1.3);
  text(site, mx(M), 1664, `500 27px ${MONO}`, C.signal, al('left'), 0, 'ltr');
  return canvas;
}
