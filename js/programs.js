// Programmes : des packs prêts à l'emploi (habitudes + routines + bilan de fin) à ajouter en un clic.
// Les gratuits attirent, les payants sont débloqués par un code que l'auteur vend lui-même
// (WhatsApp, virement…) : le code est vérifié hors ligne (empreinte SHA-256 dans l'app).
import { store, commit, newHabit, newRoutine, newTask, COLORS } from './store.js';
import { TEMPLATES } from './forms.js';
import { linksFor } from './affiliate.js';
import { dateKey, today, addDays } from './utils.js';
import { t } from './i18n.js';
import { isPro } from './pro.js';

/** Où obtenir un code : e-mail pré-rempli à l'auteur (objet = nom du programme). */
export const CONTACT_EMAIL = 'elalamiz605@gmail.com';
export const buyContact = (p) => `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(`Momentum · ${t(`prg.${p.id}.name`)} (${p.price} €)`)}&body=${encodeURIComponent(t('prg.mail_body', { name: t(`prg.${p.id}.name`), price: p.price }))}`;

const T = (k, o = {}) => ({ tpl: k, ...o }); // habitude issue d'un modèle, avec surcharges
const H = (k, o) => ({ key: k, ...o }); // habitude propre au programme (nom traduit : prg.<id>.<k>)

export const PROGRAMS = [
  { id: 'start', icon: '🌱', days: 14, price: 0, cat: 'cat.health',
    habits: [T('water'), T('walk'), T('sleep')],
    routines: [{ k: 'morning', when: 'morning', habits: ['water', 'walk'] }] },
  { id: 'morning', icon: '🌅', days: 21, price: 0, cat: 'cat.mind',
    habits: [T('bed'), T('water'), T('stretch'), T('meditate', { time: '07:10' })],
    routines: [{ k: 'morning', when: 'morning', habits: ['bed', 'water', 'stretch', 'meditate'] }] },
  { id: 'sleep', icon: '😴', days: 21, price: 0, cat: 'cat.health',
    habits: [T('noscreen'), H('nocoffee', { kind: 'quit', color: '#ff5b3a', identity: 'rested' }), T('journal'), T('sleep')],
    routines: [{ k: 'evening', when: 'evening', habits: ['journal', 'noscreen', 'sleep'] }] },
  { id: 'sugar30', icon: '🍬', days: 30, price: 5, cat: 'cat.health', unlock: ['9d367dd3807d1c8fb1bbadd2444b0848d2e75e8a26fdf3ef04e90847b0dbe033'],
    habits: [T('nosugar'), T('fruits'), T('water'), H('dessert', { color: '#8fbf8a', identity: 'body', time: '20:30' }), H('labels', { color: '#d9b36c', identity: 'body' })],
    routines: [{ k: 'evening', when: 'evening', habits: ['dessert', 'nosugar'] }] },
  { id: 'ramadan', icon: '🌙', days: 30, price: 5, cat: 'cat.mind', unlock: ['0ef393ac8fec74e37d5837dbb812460e8e69577c66d7153d0965a94fa538942e'],
    habits: [H('suhoor', { kind: 'count', target: 2, unit: 'tpl.u_glasses', time: '04:30', color: '#6fc3c9', identity: 'body' }), H('quran', { kind: 'count', target: 10, unit: 'tpl.u_minutes', time: '05:00', color: '#8fbf8a', identity: 'calm' }), H('iftar', { time: '19:30', color: '#d9b36c', identity: 'body' }), H('iftarwalk', { kind: 'count', target: 20, unit: 'tpl.u_minutes', time: '21:00', color: '#8fbf8a', identity: 'body' }), H('tarawih', { time: '21:30', color: '#b39ddb', identity: 'calm' }), H('nosnack', { kind: 'quit', color: '#ff5b3a', identity: 'body' })],
    routines: [{ k: 'suhoor', when: 'morning', habits: ['suhoor', 'quran'] }, { k: 'iftar', when: 'evening', habits: ['iftar', 'iftarwalk', 'tarawih'] }] },
  { id: 'exams', icon: '🎓', days: 42, price: 7, cat: 'cat.learning', unlock: ['7f5883a7e73e1ca4769ef26fd9a88daa64e5bd5ecfc636e8c47110a097ab635f'],
    habits: [H('pomodoro', { kind: 'count', target: 2, unit: 'tpl.u_sessions', color: '#d9b36c', identity: 'focused' }), H('flashcards', { kind: 'count', target: 15, unit: 'tpl.u_minutes', color: '#b39ddb', identity: 'learner' }), H('sleep7', { time: '23:00', color: '#7ea6e0', identity: 'rested' }), H('nophone', { kind: 'quit', color: '#ff5b3a', identity: 'focused' }), T('plan', { freq: 'daily', days: undefined }), T('sport', { perWeek: 3 })],
    routines: [{ k: 'study', when: 'any', habits: ['pomodoro', 'flashcards', 'plan'] }] },
  { id: 'fit8', icon: '💪', days: 56, price: 9, cat: 'cat.health', unlock: ['c466c57eb298261504260e8c123d067bd68adb58773841236a9cd849fb232099'],
    habits: [T('sport', { perWeek: 3 }), T('walk'), T('stretch'), H('protein', { color: '#d9b36c', identity: 'athlete' }), T('water'), H('weigh', { freq: 'weekly', perWeek: 1, color: '#7ea6e0', identity: 'athlete' })],
    routines: [{ k: 'morning', when: 'morning', habits: ['stretch', 'water'] }, { k: 'session', when: 'any', habits: ['sport'] }] },
  { id: 'digital21', icon: '📵', days: 21, price: 5, cat: 'cat.mind', unlock: ['cdab7280aa0fa2e352fcc2c243c2555069568e54de86580314579b3443fcf131'],
    habits: [T('noscreen'), H('phoneout', { time: '22:30', color: '#7ea6e0', identity: 'rested' }), H('social1h', { color: '#e08a9a', identity: 'calm' }), H('nophonemorning', { kind: 'count', target: 30, unit: 'tpl.u_minutes', time: '07:00', color: '#8fbf8a', identity: 'calm' }), T('nature'), T('read')],
    routines: [{ k: 'morning', when: 'morning', habits: ['nophonemorning', 'read'] }] },
  { id: 'sideproject', icon: '🚀', days: 60, price: 7, cat: 'cat.career', unlock: ['62aa78b584195fec0df044e68ee4d4ffc5a09279bb0031599f3f72c4541f149b'],
    habits: [T('deepwork', { target: 60 }), H('ship', { freq: 'weekly', perWeek: 1, color: '#ff5b3a', identity: 'builder' }), H('talkuser', { freq: 'weekly', perWeek: 1, color: '#6fc3c9', identity: 'builder' }), T('plan'), T('project')],
    routines: [{ k: 'build', when: 'any', habits: ['deepwork', 'project'] }] },
];

export const programById = (id) => PROGRAMS.find((p) => p.id === id);
export const isFree = (p) => !p.price;
export const isUnlocked = (p) => isFree(p) || isPro() || (store.state.settings.unlocked || []).includes(p.id);
export const startedAt = (p) => (store.state.settings.programs || {})[p.id];

async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Code d'achat (ex. SUGAR-86X8-A737-3SA9) : comparé à l'empreinte stockée dans l'app. */
export async function unlockWithCode(p, code) {
  const clean = String(code || '').toUpperCase().replace(/[^A-Z0-9-]/g, '');
  const hash = await sha256(clean);
  if (!(p.unlock || []).includes(hash)) return false;
  const s = store.state.settings;
  s.unlocked = [...new Set([...(s.unlocked || []), p.id])];
  commit();
  return true;
}

/** Nom et description traduits ; nom d'une habitude propre au programme. */
export const programName = (p) => t(`prg.${p.id}.name`);
export const programDesc = (p) => t(`prg.${p.id}.desc`);
const habitName = (p, h) => (h.tpl ? t(`tpl.${h.tpl}`) : t(`prg.${p.id}.${h.key}`));

function buildHabit(p, h, i) {
  const x = h.tpl ? TEMPLATES.find((z) => z.k === h.tpl) : null;
  const o = { ...(x || {}), ...h };
  const kind = o.kind || 'check';
  const habit = newHabit({
    name: habitName(p, h), category: t(o.cat || p.cat), color: o.color || COLORS[i % COLORS.length],
    kind, target: kind === 'count' ? o.target : 1, unit: kind === 'count' ? t(o.unit) : '',
    schedule: { ...newHabit().schedule, type: o.freq || 'daily', perWeek: o.perWeek || 3, every: o.every || 2, days: o.days || [0, 1, 2, 3, 4] },
    time: o.time || '', identity: o.identity ? t(`tpl.id_${o.identity}`) : '', program: p.id,
    links: h.tpl ? linksFor(h.tpl) : [], tpl: h.tpl || '',
  });
  return habit;
}

/** Ajoute le programme : habitudes (sans doublon de nom), routines, tâche « bilan » à la fin. */
export function applyProgram(p) {
  const s = store.state;
  const ids = {};
  p.habits.forEach((h, i) => {
    const name = habitName(p, h);
    let habit = s.habits.find((x) => !x.archived && x.name === name);
    if (!habit) { habit = buildHabit(p, h, i); s.habits.push(habit); }
    ids[h.tpl || h.key] = habit.id;
  });
  for (const r of p.routines || []) {
    const name = `${programName(p)} · ${t(`prg.r_${r.k}`)}`;
    if (!s.routines.some((x) => x.name === name)) s.routines.push(newRoutine({ name, when: r.when, habitIds: r.habits.map((k) => ids[k]).filter(Boolean) }));
  }
  const due = dateKey(addDays(today(), p.days));
  s.tasks.push(newTask({ title: t('prg.review_task', { name: programName(p) }), due, priority: 2, project: 'Momentum', notes: t('prg.review_notes', { days: p.days }) }));
  s.settings.programs = { ...(s.settings.programs || {}), [p.id]: dateKey(today()) };
  commit();
}
