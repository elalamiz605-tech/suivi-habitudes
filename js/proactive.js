// Coach proactif (Pro) : des conseils du jour calculés localement, sans IA ni réseau.
import { store } from './store.js';
import * as L from './logic.js';
import { today, dateKey, addDays, weekdayLong, pct } from './utils.js';
import { t } from './i18n.js';

/** Taux de réussite de l'habitude pour ce jour de semaine sur 8 semaines (null si < 3 occurrences). */
export function weekdayRate(h, d, tday = today()) {
  let done = 0, total = 0;
  for (let w = 1; w <= 8; w++) {
    const day = addDays(tday, -7 * w);
    const k = dateKey(day);
    if (k < h.createdAt) break;
    if (!L.isRequired(h, day) || L.isOff(h, k)) continue;
    total++; if (L.isDone(h, k)) done++;
  }
  return total >= 3 ? done / total : null;
}

/** Conseils du jour, 3 au plus, un par habitude. */
export function nudges(s = store.state, tday = today()) {
  const k = dateKey(tday);
  const active = s.habits.filter((h) => !h.archived);
  const due = active.filter((h) => L.isDueToday(h, tday) && !L.isOff(h, k));
  const notDone = due.filter((h) => !L.isDone(h, k));
  const hour = new Date().getHours();
  const out = [];
  const seen = new Set();
  const add = (n) => { if (n.habitId && seen.has(n.habitId)) return; if (n.habitId) seen.add(n.habitId); out.push(n); };
  for (const h of notDone) if (L.missedLastTime(h, tday)) add({ id: `twice-${h.id}`, kind: 'twice', habitId: h.id, action: 'check', text: t('coachp.twice', { name: h.name }) });
  const wd = (tday.getDay() + 6) % 7;
  for (const h of notDone) {
    const r = weekdayRate(h, tday);
    if (r !== null && r < 0.4) add({ id: `weekday-${h.id}`, kind: 'weekday', habitId: h.id, action: 'check', text: t('coachp.weekday', { name: h.name, day: weekdayLong(wd), p: pct(r) }) });
  }
  if (due.length >= 2 && notDone.length === 1) add({ id: 'last', kind: 'last', habitId: notDone[0].id, action: 'check', text: t('coachp.last', { name: notDone[0].name }) });
  for (const h of active) {
    const st = L.currentStreak(h, tday);
    if ([6, 13, 29, 99].includes(st) && L.streakUnit(h) === 'day') add({ id: `milestone-${h.id}`, kind: 'milestone', habitId: h.id, action: L.isDone(h, k) ? '' : 'check', text: t('coachp.milestone', { name: h.name, n: st + 1 }) });
  }
  if (hour >= 19 && notDone.length >= 2 && !out.some((n) => n.kind === 'twice')) add({ id: 'evening', kind: 'evening', text: t('coachp.evening', { n: notDone.length, names: notDone.map((h) => h.name).join(', ') }) });
  return out.slice(0, 3);
}

/** Les conseils qui méritent une notification (reprise après un raté). */
export const urgent = (s = store.state) => nudges(s).filter((n) => n.kind === 'twice');
