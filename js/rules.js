// Règles « si… alors » (Pro) : si je fais / rate X, ou si la série atteint N, alors créer une tâche,
// m'envoyer un message ou cocher une autre habitude. Chaque règle se déclenche au plus une fois par jour.
import { store, save, newTask, findHabit, setLog } from './store.js';
import * as L from './logic.js';
import { today, dateKey, addDays, uid } from './utils.js';
import { t } from './i18n.js';
import { toast } from './ui.js';
import { notify, permission } from './reminders.js';

export const TRIGGERS = ['done', 'missed', 'streak'];
export const ACTIONS = ['task', 'notify', 'check'];

const rules = () => (store.state.settings.rules ||= []);
const log = () => (store.state.settings.ruleLog ||= {});

export const all = () => rules();

export function add({ on, habitId, n = 7, do: action, target = '', text = '' }) {
  const r = { id: uid(), on, habitId, n: Math.max(2, Math.min(365, Number(n) || 7)), do: action, target, text: String(text || '').trim().slice(0, 80), enabled: true, createdAt: dateKey(today()) };
  rules().push(r); save(); return r;
}
export function remove(id) { const i = rules().findIndex((r) => r.id === id); if (i >= 0) rules().splice(i, 1); save(); }
export function toggle(id) { const r = rules().find((x) => x.id === id); if (r) { r.enabled = !r.enabled; save(); } }

/** Phrase lisible d'une règle. */
export function sentence(r) {
  const h = findHabit(r.habitId);
  const name = h ? h.name : '?';
  const when = r.on === 'done' ? t('rules.on_done', { name }) : r.on === 'missed' ? t('rules.on_missed', { name }) : t('rules.on_streak', { name, n: r.n });
  const target = r.do === 'check' ? (findHabit(r.target)?.name || '?') : (r.text || defaultText(r));
  const then = r.do === 'task' ? t('rules.do_task', { text: target }) : r.do === 'notify' ? t('rules.do_notify', { text: target }) : t('rules.do_check', { name: target });
  return `${when} → ${then}`;
}

function defaultText(r) {
  const h = findHabit(r.habitId);
  return r.do === 'task' ? t('rules.default_task', { name: h?.name || '' }) : t('rules.default_notify', { name: h?.name || '' });
}

function fire(r, key, depth) {
  const id = `${key}|${r.id}`;
  if (log()[id]) return false;
  log()[id] = 1;
  const h = findHabit(r.habitId);
  if (r.do === 'task') {
    const title = (r.text || defaultText(r)).trim();
    if (!store.state.tasks.some((x) => x.title === title && x.status !== 'done')) store.state.tasks.push(newTask({ title, due: key, priority: 2 }));
    toast(t('rules.fired_task', { title }));
  } else if (r.do === 'notify') {
    const text = r.text || defaultText(r);
    toast(text);
    if (permission() === 'granted') notify(h?.name || 'Momentum', text, { tag: `rule-${r.id}` });
  } else if (r.do === 'check') {
    const target = findHabit(r.target);
    if (target && !target.archived && !L.isDone(target, key)) {
      setLog(target, key, target.target || 1);
      toast(t('rules.fired_check', { name: target.name }));
      if (depth < 1) onHabitDone(target, key, depth + 1);
    }
  }
  save();
  return true;
}

/** À appeler quand une habitude vient d'être cochée. */
export function onHabitDone(h, key = dateKey(today()), depth = 0) {
  if (!store.state.settings.pro?.until) return [];
  const fired = [];
  for (const r of rules()) {
    if (!r.enabled || r.habitId !== h.id) continue;
    if (r.on === 'done' && fire(r, key, depth)) fired.push(r);
    if (r.on === 'streak' && L.currentStreak(h, today()) === r.n && fire(r, key, depth)) fired.push(r);
  }
  return fired;
}

/** À chaque rendu : les ratés d'hier (une fois par jour) et le ménage du journal. */
export function sweep(isPro) {
  if (!isPro) return;
  const tday = today(), k = dateKey(tday);
  const y = addDays(tday, -1), yk = dateKey(y);
  for (const r of rules()) {
    if (!r.enabled || r.on !== 'missed') continue;
    const h = findHabit(r.habitId);
    if (!h || h.archived || yk < h.createdAt) continue;
    if (L.isRequired(h, y) && !L.isOff(h, yk) && !L.isDone(h, yk)) fire(r, k, 0);
  }
  const old = dateKey(addDays(tday, -60));
  for (const id of Object.keys(log())) if (id.slice(0, 10) < old) delete log()[id];
}
