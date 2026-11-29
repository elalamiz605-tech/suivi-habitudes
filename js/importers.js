// Import depuis d'autres applications : Streaks (CSV), Loop Habit Tracker (CSV), Habitica (JSON), Notion / Google Sheets (CSV).
// Chaque habitude trouvée devient une habitude Momentum, l'historique est conservé, les séries recalculées.
import { store, commit, newHabit } from './store.js';
import { dateKey } from './utils.js';

function parseCSV(text) {
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
    else if (c === '"') q = true;
    else if (c === ',' || c === ';' || c === '\t') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (cell !== '' || row.length) { row.push(cell); rows.push(row); } row = []; cell = ''; if (c === '\r' && text[i + 1] === '\n') i++; }
    else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim()));
}

const toKey = (v) => {
  const s = String(v || '').trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})/); if (m) return `${m[3]}-${m[2]}-${m[1]}`;
  m = s.match(/^(\d{4})(\d{2})(\d{2})$/); if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  const d = new Date(s); return isNaN(d) ? '' : dateKey(d);
};
const truthy = (v) => { const s = String(v ?? '').trim().toLowerCase(); return s !== '' && s !== '0' && s !== 'no' && s !== 'false' && s !== 'non' && s !== '-1' && s !== 'skip'; };

/** Détecte le format et renvoie { app, habits: [{ name, log: {key: n}, kind, target, unit }] }. */
export function parse(text, filename = '') {
  const t = text.trim();
  if (t.startsWith('{') || t.startsWith('[')) return parseHabitica(JSON.parse(t));
  const rows = parseCSV(t);
  if (!rows.length) return { app: '?', habits: [] };
  const head = rows[0].map((x) => x.trim().toLowerCase());
  // Loop : Checkmarks.csv → Date, puis une colonne par habitude (2 = fait, 1 = sauté, 0/-1 = non)
  const numeric = (v) => /^(-?\d+(\.\d+)?|true|false|yes|no|x|✓|)$/i.test(String(v).trim());
  const wide = rows.length > 1 && rows.slice(1).every((r) => toKey(r[0]) && r.slice(1).every(numeric));
  if (head[0] === 'date' && head.length > 2 && wide) return parseWide(rows, 'Loop');
  // Streaks / Notion / Sheets : colonnes date + habit/name + value/done
  const di = head.findIndex((h) => /date|day|jour|fecha/.test(h)), ni = head.findIndex((h) => /habit|name|nom|task|titre|title/.test(h)), vi = head.findIndex((h) => /value|done|completed|count|fait|status|valeur|quantity/.test(h));
  if (di >= 0 && ni >= 0) return parseLong(rows.slice(1), di, ni, vi, /streak/i.test(filename) ? 'Streaks' : 'CSV');
  if (head.length > 1 && wide) return parseWide(rows, 'CSV');
  return { app: '?', habits: [] };
}

function parseWide(rows, app) {
  const names = rows[0].slice(1);
  const habits = names.map((name) => ({ name: name.trim(), log: {}, kind: 'check', target: 1, unit: '' }));
  for (const r of rows.slice(1)) {
    const k = toKey(r[0]); if (!k) continue;
    names.forEach((_, i) => { const v = String(r[i + 1] ?? '').trim(); if (app === 'Loop' ? v === '2' || v === '3' : truthy(v)) habits[i].log[k] = Math.max(1, Number(v) > 3 ? Number(v) : 1); });
  }
  return { app, habits: habits.filter((h) => h.name && Object.keys(h.log).length) };
}

function parseLong(rows, di, ni, vi, app) {
  const map = new Map();
  for (const r of rows) {
    const k = toKey(r[di]), name = String(r[ni] || '').trim(); if (!k || !name) continue;
    const raw = vi >= 0 ? r[vi] : '1'; if (!truthy(raw)) continue;
    if (!map.has(name)) map.set(name, { name, log: {}, kind: 'check', target: 1, unit: '' });
    const n = Number(raw); map.get(name).log[k] = Number.isFinite(n) && n > 1 ? n : 1;
  }
  return { app, habits: [...map.values()] };
}

function parseHabitica(json) {
  const list = Array.isArray(json) ? json : json.dailys || json.data?.dailys || json.habits || json.data?.habits || [];
  const habits = list.filter((x) => x && (x.text || x.name)).map((x) => {
    const log = {};
    for (const h of x.history || []) { const k = toKey(h.date ? new Date(h.date) : ''); if (k && (h.completed || (h.value ?? 0) > 0)) log[k] = 1; }
    return { name: String(x.text || x.name).trim(), log, kind: 'check', target: 1, unit: '' };
  });
  return { app: 'Habitica', habits };
}

/** Ajoute les habitudes à l'état (sans doublon : même nom → historique fusionné). Renvoie { added, merged, days }. */
export function apply(parsed) {
  let added = 0, merged = 0, days = 0;
  for (const ih of parsed.habits) {
    const keys = Object.keys(ih.log); if (!keys.length) continue;
    days += keys.length;
    const first = keys.sort()[0];
    const ex = store.state.habits.find((h) => h.name.toLowerCase() === ih.name.toLowerCase());
    if (ex) { Object.assign(ex.log, { ...ih.log, ...ex.log }); if (ex.createdAt > first) ex.createdAt = first; merged++; continue; }
    const h = newHabit({ name: ih.name.slice(0, 120), kind: ih.kind, target: ih.target, unit: ih.unit, log: ih.log, createdAt: first });
    store.state.habits.push(h); added++;
  }
  commit();
  return { added, merged, days };
}
