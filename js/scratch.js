// Carte à gratter : une par journée parfaite (toutes les habitudes cochées), plus une bonus
// pour une semaine à 80 % ou plus. Jamais d'argent : joker, XP, jours de Pro.
import { store, commit } from './store.js';
import { dateKey, today } from './utils.js';
import { grant as grantPro } from './pro.js';
import * as Ch from './challenges.js';
import { t } from './i18n.js';

const REWARDS = [
  { id: 'joker', p: 40 }, { id: 'xp50', p: 35 }, { id: 'pro1', p: 18 }, { id: 'xp150', p: 5 }, { id: 'pro7', p: 2 },
];

const box = () => (store.state.settings.scratch ||= { pending: '', given: [], history: [] });

/** Une journée parfaite ou une bonne semaine donne droit à une carte (une seule par jour). */
export function offer(kind, key) {
  const b = box();
  const id = `${kind}:${key}`;
  if (b.given.includes(id) || b.pending) return false;
  if (kind === 'day' && b.history.some((h) => h.date === dateKey(today()))) return false;
  b.pending = id; b.given.push(id);
  if (b.given.length > 120) b.given = b.given.slice(-120);
  commit();
  return true;
}

export const pending = () => box().pending;

/** Tire la récompense (déterministe par carte, pour qu'un rechargement ne change pas le lot). */
export function draw() {
  const b = box();
  if (!b.pending) return null;
  let h = 0; for (const c of b.pending + store.state.updatedAt) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  let r = h % 100; let pick = REWARDS[REWARDS.length - 1];
  for (const x of REWARDS) { if (r < x.p) { pick = x; break; } r -= x.p; }
  // Joker sans défi en cours : des points à la place.
  if (pick.id === 'joker' && !Ch.active().length) pick = REWARDS[1];
  return pick.id;
}

/** Applique la récompense et clôt la carte. Renvoie le texte à afficher. */
export function claim(id) {
  const b = box();
  const s = store.state;
  s.profile.bonusXP = (s.profile.bonusXP || 0);
  let text = '';
  if (id === 'joker') { const c = Ch.active()[0]; c.jokers += 1; text = t('scratch.r_joker', { name: s.habits.find((h) => h.id === c.habitId)?.name || '' }); }
  else if (id === 'xp50') { s.profile.bonusXP += 50; text = t('scratch.r_xp', { n: 50 }); }
  else if (id === 'xp150') { s.profile.bonusXP += 150; text = t('scratch.r_xp', { n: 150 }); }
  else if (id === 'pro1') { grantPro(1, 'scratch'); text = t('scratch.r_pro', { n: 1 }); }
  else if (id === 'pro7') { grantPro(7, 'scratch'); text = t('scratch.r_pro', { n: 7 }); }
  b.history.push({ date: dateKey(today()), id, card: b.pending });
  if (b.history.length > 60) b.history = b.history.slice(-60);
  b.pending = '';
  commit();
  return text;
}

export const label = (id) => t(`scratch.l_${id}`);
