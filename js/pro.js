// Momentum Pro : essai de 7 jours, codes d'activation, abonnement (lien de paiement), parrainage.
// Tout est vérifié sur l'appareil ; le serveur (compte) peut prolonger la date (parrainage, achat).
import { store, save, commit } from './store.js';
import { t } from './i18n.js';
import { toast } from './ui.js';

export const PRO_PRICE = { month: 4.99, year: 29, life: 59 };
/** Lien de paiement (Stripe via WordPress.com). Tant qu'il est vide, le bouton écrit à l'auteur. */
export const PAY_URL = '';
export const CONTACT = 'elalamiz605@gmail.com';
export const LAUNCH_FREE_SYNC_UNTIL = '2027-03-01'; // synchro cloud gratuite pendant le lancement ; comptes créés avant : à vie

/** Fonctionnalités réservées (clé de traduction `pro.f_<id>`). */
export const FEATURES = ['stake', 'groups', 'coach', 'rules', 'sounds', 'voice_ai', 'programs', 'ai_review'];

const CODES = { year: ['ff679e707ed8dcb032bc943bc9ad8e953fb1f26193db8941ce46c7437a1e941a', '66b1439b71afa78121123ce56eaf71137988e4025e2003b2c59fd3897a1dd5ff', 'e86fcba572143c0e37956a97a686383ba1aea3a15dcad8cba5a74a8edf1b9b70', '73c6bf9ed764ea7d02181e196e350e1aae3895171878c7a2530ddbb6ce5f529d', '1eb09c43764abc8cf4d5eefa519786142a542c0730ef8b1d0305ca941f93c95d', '5e2c393fe6010ae71749d272b66d1441fb6bb8c65e120e8a30760616c0625c5a', '6751a090251b519e25516ea24cda6a3829180fd6cee6aee7e90d174896b37128', '24eb3f2ca5f63411e448d39433ebd78ee723d21dbf72aee8a1a8e9432df5efd1', '903a51f3584c5ec010f75abf172c87deb82a15c24a15d062b4fbe29f41c52ea8', '094b3a61f355c7c29b45e4d8650e8dd5b70cbe1759d983a6f00a364b764f1b15'], month: ['2d1f57413decd9387c0b6c471e029d9cc4ac202ecac3ed0ae5c2b28c73fe19e4', 'fa88b523f9cd6b3567b70e4b9a5a653f2711d45ad990c4ce21dbf273086710b6', '065a526327db4b26a8480ab0be4c6102c8c10702149aa8aa2b596b722fe7d693', '647a48fca666ce9d3a609a7192428314219a517c9b34cdb7231f2553d19cff73', '284ecdac2fc01038738a0e32cc4615985d842df9dd2b8728b7c0bb82e8ffe77d', '370bb27242fb13ba0248f993dad0d5fc8951962de5cb0e2d8bad25e4dffe54e3', '934770dc93245f6ac2f84c416a28acd515708a4776bddb7a40e0cd6d685b3aba', '16dc361cdb299e67fea77c55938893590109f73454186ca6f6a76d50fe962fb4', '64d99e339b9b32d813769517650c521ff18cbd1867b5bc10240045ae640e7a29', '5527a9a621082e639d7ce3de3b6ddb038929d2f32152716d96a7c50a6c392ddb'] };

const pro = () => store.state.settings.pro;
const nowIso = () => new Date().toISOString();
const plusDays = (from, n) => new Date(Math.max(Date.now(), new Date(from || 0).getTime()) + n * 864e5).toISOString();

export const isPro = () => !!pro().until && pro().until > nowIso();
export const isTrial = () => isPro() && pro().source === 'trial';
export const daysLeft = () => Math.max(0, Math.ceil((new Date(pro().until).getTime() - Date.now()) / 864e5));
export const canTrial = () => !pro().trialUsed;
/** Synchro cloud : gratuite pendant le lancement, et à vie pour ceux qui ont ouvert un compte avant la fin du lancement. */
export const syncAllowed = () => isPro() || nowIso() < LAUNCH_FREE_SYNC_UNTIL || (store.state.settings.cloud.since && store.state.settings.cloud.since < LAUNCH_FREE_SYNC_UNTIL);

export function startTrial() {
  if (!canTrial()) return false;
  Object.assign(pro(), { until: plusDays(0, 7), trialUsed: true, source: 'trial', since: nowIso() });
  commit();
  toast(t('pro.trial_started'));
  return true;
}

/** Prolonge l'accès Pro de n jours (code, parrainage, serveur). */
export function grant(days, source = 'code') {
  Object.assign(pro(), { until: plusDays(pro().until, days), source, since: pro().since || nowIso() });
  commit();
}

async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Code PRO-XXXX-XXXX-XXXX (1 an) ou PROM-… (1 mois), vérifié par empreinte ; un code ne sert qu'une fois par appareil. */
export async function redeem(code) {
  const clean = String(code || '').toUpperCase().replace(/[^A-Z0-9-]/g, '');
  const hash = await sha256(clean);
  if ((pro().used || []).includes(hash)) return false;
  const days = CODES.year.includes(hash) ? 365 : CODES.month.includes(hash) ? 31 : 0;
  if (!days) return false;
  pro().used = [...(pro().used || []), hash];
  grant(days, 'code');
  toast(t('pro.activated', { days }));
  return true;
}

/** Lien d'achat : page de paiement si configurée, sinon e-mail pré-rempli. */
export const buyLink = (plan = 'month') => PAY_URL ? `${PAY_URL}?plan=${plan}` : `mailto:${CONTACT}?subject=${encodeURIComponent(`Momentum Pro (${plan === 'year' ? PRO_PRICE.year + ' €/an' : plan === 'life' ? PRO_PRICE.life + ' € à vie' : PRO_PRICE.month + ' €/mois'})`)}&body=${encodeURIComponent(t('pro.mail_body'))}`;

/** Vrai si la fonctionnalité est accessible ; sinon ouvre la fenêtre Pro (via l'événement, pour éviter un import circulaire). */
export function require(feature) {
  if (isPro()) return true;
  document.dispatchEvent(new CustomEvent('pro-needed', { detail: { feature } }));
  return false;
}
