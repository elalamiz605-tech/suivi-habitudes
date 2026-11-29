// Défi avec mise : on s'engage sur une habitude pendant N jours avec une somme en jeu.
// Règle « jamais deux fois » : deux jours prévus ratés de suite = défi perdu. Un joker excuse un jour.
// Tant qu'aucun paiement n'est branché, la mise est « sur l'honneur » : aucun argent ne bouge.
import { store, commit, findHabit, toggleSkip } from './store.js';
import * as L from './logic.js';
import { dateKey, today, parseKey, addDays, uid, daysBetween } from './utils.js';
import { t } from './i18n.js';
import { toast } from './ui.js';
import { PAY_URL } from './pro.js';

export const STAKES = [0, 5, 10, 20];
export const DURATIONS = [14, 21, 30];
export const FEE = 0.1; // part gardée par Momentum si le défi est tenu (10 %)

export const all = () => store.state.challenges || (store.state.challenges = []);
export const active = () => all().filter((c) => c.status === 'active');
export const forHabit = (id) => active().find((c) => c.habitId === id);
export const moneyReal = () => !!PAY_URL;

export function create({ habitId, days = 30, stake = 10, to = 'me' }) {
  const h = findHabit(habitId);
  if (!h || forHabit(habitId)) return null;
  const c = { id: uid(), habitId, days, stake, to, jokers: 1, startedAt: dateKey(today()), status: 'active', endedAt: '', seen: false };
  all().push(c);
  commit();
  return c;
}

/** Jours prévus depuis le début (hors aujourd'hui), avec leur état. */
function history(c, h, tday = today()) {
  const out = [];
  for (let d = parseKey(c.startedAt); d < tday; d = addDays(d, 1)) {
    const k = dateKey(d);
    if (!L.isScheduled(h, d) || L.isOff(h, k)) continue;
    out.push({ k, done: L.isDone(h, k) });
  }
  return out;
}

export function progress(c, tday = today()) {
  const h = findHabit(c.habitId);
  if (!h) return { day: 0, kept: 0, missed: 0, done: false, ratio: 0 };
  const day = Math.min(c.days, daysBetween(parseKey(c.startedAt), tday) + 1);
  const hist = history(c, h, tday);
  const kept = hist.filter((x) => x.done).length, missed = hist.length - kept;
  const k = dateKey(tday);
  return { day, kept, missed, done: L.isDone(h, k), due: L.isScheduled(h, tday) && !L.isOff(h, k), ratio: Math.min(1, (day - 1) / c.days), h };
}

/** Met à jour les défis : perdu après deux ratés de suite, gagné au bout de N jours. Renvoie les changements. */
export function evaluate(tday = today()) {
  const changed = [];
  for (const c of active()) {
    const h = findHabit(c.habitId);
    if (!h || h.archived) { c.status = 'quit'; c.endedAt = dateKey(tday); changed.push(c); continue; }
    const hist = history(c, h, tday);
    for (let i = 1; i < hist.length; i++) {
      if (!hist[i].done && !hist[i - 1].done) { c.status = 'lost'; c.endedAt = hist[i].k; changed.push(c); break; }
    }
    if (c.status === 'active' && daysBetween(parseKey(c.startedAt), tday) >= c.days) { c.status = 'won'; c.endedAt = dateKey(addDays(parseKey(c.startedAt), c.days - 1)); changed.push(c); }
  }
  if (changed.length) commit();
  return changed;
}

/** Joker : le jour donné (hier par défaut, s'il est raté) ne compte pas. */
export function useJoker(c, key = '') {
  if (c.jokers < 1) return false;
  const h = findHabit(c.habitId);
  const k = key || [...history(c, h)].reverse().find((x) => !x.done)?.k || dateKey(today());
  if (L.isDone(h, k) || L.isSkipped(h, k)) return false;
  toggleSkip(h, k);
  c.jokers -= 1;
  commit();
  toast(t('stake.joker_used'));
  return true;
}

export function quit(c) {
  c.status = 'quit'; c.endedAt = dateKey(today());
  commit();
}

export function dismiss(c) { c.seen = true; commit(); }

export const refund = (c) => Math.round(c.stake * (1 - FEE) * 100) / 100;
