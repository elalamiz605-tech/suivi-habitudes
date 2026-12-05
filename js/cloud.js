// Momentum Cloud (optionnel) : compte, synchronisation entre appareils.
// Le serveur : Momentum Cloud (https://momentum-cloud.onrender.com), dépôt privé.
import { store, save, replaceState, normalize } from './store.js';
import * as L from './logic.js';
import * as X from './crypto.js';
import { dateKey, today, addDays } from './utils.js';
import { t } from './i18n.js';
import { toast } from './ui.js';
import { grant as grantPro } from './pro.js';

export const DEFAULT_URL = 'https://momentum-cloud.onrender.com';
const cloud = () => store.state.settings.cloud;
export const isSignedIn = () => !!cloud().token;
export const cloudApi = (path, opts) => api(path, opts);

let wakingToast = 0;

/** Appel HTTP vers le serveur. Le plan gratuit s'endort : on prévient si ça prend du temps. */
async function api(path, { method = 'GET', body, auth = true } = {}) {
  const c = cloud();
  const base = (c.url || DEFAULT_URL).replace(/\/+$/, '');
  const headers = { 'Content-Type': 'application/json' };
  if (auth && c.token) headers.Authorization = `Bearer ${c.token}`;
  const slow = setTimeout(() => { wakingToast = Date.now(); toast(t('cloud.waking'), { timeout: 40000 }); }, 2500);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 70000);
  try {
    const r = await fetch(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: ctrl.signal });
    let data = null;
    try { data = r.status === 204 ? null : await r.json(); } catch (_) { /* pas de JSON */ }
    // Seule une session inconnue ou expirée déconnecte ; un mauvais mot de passe ou code n'y touche pas.
    if (r.status === 401 && auth && c.token && data?.error === 'unauthorized') {
      c.token = ''; c.key = ''; save(); // session expirée ou révoquée
      document.dispatchEvent(new CustomEvent('cloud-signed-out'));
      throw new Error(t('cloud.signed_out'));
    }
    if (!r.ok) {
      const err = new Error(messageFor(data?.error, r.status, data));
      err.status = r.status; err.data = data; err.code = data?.error;
      throw err;
    }
    return data;
  } catch (e) {
    if (e.name === 'AbortError') throw new Error(t('cloud.timeout'));
    if (e instanceof TypeError) throw new Error(t('cloud.unreachable'));
    throw e;
  } finally { clearTimeout(slow); clearTimeout(timer); }
}

function messageFor(code, status, data) {
  const known = { billing_unavailable: 'pay.unavailable', already_lifetime: 'pay.lifetime', stripe_error: 'pay.error', no_customer: 'pay.no_sub', bad_signature: 'pay.error', resend_wait: 'verify.wait', mail_unavailable: 'verify.mail_down', email_not_verified: 'verify.need', invalid_token: 'verify.invalid', invalid_code: 'groups.invalid', group_full: 'groups.full', too_many_groups: 'groups.too_many', email_taken: 'cloud.err_taken', invalid_credentials: 'cloud.err_credentials', invalid_recovery: 'recovery.err_code', validation_error: 'cloud.err_validation', version_conflict: 'cloud.err_conflict', payload_too_large: 'cloud.err_large', totp_required: 'twofa.required', totp_invalid: 'twofa.invalid', pro_required: 'pro.required', trial_used: 'pro.trial_used', bad_code: 'pro.bad_code', code_used: 'pro.bad_code' };
  if (code === 'too_many_attempts') return t('cloud.err_locked', { min: Math.max(1, Math.ceil((data?.details?.retryAfter || 60) / 60)) });
  return known[code] ? t(known[code]) : `${t('cloud.err_server')} (${status})`;
}

// ---------- Compte ----------

export async function register(email, password) {
  const s = store.state.settings;
  let ref = '';
  try { ref = localStorage.getItem('momentum:ref') || ''; } catch (_) {}
  const res = await api('/auth/register', { method: 'POST', body: { email, password, name: s.name, lang: s.lang, ...(ref ? { ref } : {}) }, auth: false });
  if (res.referred) { try { localStorage.removeItem('momentum:ref'); } catch (_) {} }
  await startSession({ token: res.token, email: res.user.email, totp: false, since: new Date().toISOString() }, async () => {
    try { await createKeys(password, res.recoveryCode); } catch (e) { console.warn('Chiffrement non activé :', e); toast(t('e2e.setup_failed')); }
  });
  return res.recoveryCode || '';
}

/** Ouvre la session localement, puis prépare les clés et fait la première synchro. Si l'une des deux échoue,
 *  l'état d'avant est rétabli : jamais de compte « à moitié connecté » (jeton sans clé, ou clé sans données). */
async function startSession(fields, prepare) {
  const before = { ...cloud() };
  Object.assign(cloud(), { token: '', email: '', version: 0, lastAt: '', key: '', totp: false, verified: false, ...fields });
  save();
  try {
    const out = await prepare();
    await afterSignIn();
    return out;
  } catch (e) {
    Object.assign(cloud(), before);
    save();
    throw e;
  }
}

/** Mot de passe oublié : e-mail + code de secours → nouveau mot de passe, puis connexion. Renvoie le nouveau code. */
export async function resetPassword(email, code, password) {
  const res = await api('/auth/reset', { method: 'POST', body: { email, code, password }, auth: false });
  await startSession({ token: res.token, email: res.user.email, totp: !!res.user.totp }, async () => {
    // La clé de données est enveloppée par l'ancien code : on l'ouvre avec, puis on la ré-enveloppe
    // avec le nouveau mot de passe et le nouveau code. Un compte sans clés (ancien) en reçoit.
    const keys = await fetchKeys();
    if (keys) {
      const raw = await X.unwrapDataKey(keys.rcWrap, await X.deriveWrappingKey(X.normalizeRecovery(code), keys.salt, keys.kdf));
      await storeKeys(raw, password, res.recoveryCode, keys.salt);
    } else await createKeys(password, res.recoveryCode);
  });
  return res.recoveryCode || '';
}

// ---------- Chiffrement de bout en bout ----------

export const e2eOn = () => !!cloud().key;
const e2eSupported = () => X.supported();

async function fetchKeys() {
  try { return await api('/me/keys'); } catch (e) { if (e.status === 404) return null; throw e; }
}

/** Enveloppe la clé `raw` avec le mot de passe et le code de secours, l'envoie, la garde localement. */
async function storeKeys(raw, password, recoveryCode, salt = X.newSalt()) {
  const [pwKey, rcKey] = await Promise.all([X.deriveWrappingKey(password, salt), X.deriveWrappingKey(X.normalizeRecovery(recoveryCode), salt)]);
  const [pwWrap, rcWrap] = await Promise.all([X.wrapDataKey(raw, pwKey), X.wrapDataKey(raw, rcKey)]);
  await api('/me/keys', { method: 'PUT', body: { salt, kdf: X.KDF, pwWrap, rcWrap } });
  cloud().key = raw;
  save();
}

async function createKeys(password, recoveryCode) {
  if (!e2eSupported() || !recoveryCode) return;
  await storeKeys(X.newDataKey(), password, recoveryCode);
}

/** À la connexion : ouvre l'enveloppe avec le mot de passe. Un compte créé avant le chiffrement n'a pas de clés :
 *  on en crée, ce qui demande un nouveau code de secours (renvoyé pour être montré une fois). */
async function openKeys(password) {
  if (!e2eSupported()) return '';
  const keys = await fetchKeys();
  if (keys) {
    const wk = await X.deriveWrappingKey(password, keys.salt, keys.kdf);
    cloud().key = await X.unwrapDataKey(keys.pwWrap, wk);
    save();
    return '';
  }
  const { recoveryCode } = await api('/auth/recovery', { method: 'POST' });
  await storeKeys(X.newDataKey(), password, recoveryCode);
  return recoveryCode;
}

/** Nouveau code de secours : l'enveloppe correspondante est refaite (le mot de passe ne change pas). */
export async function newRecoveryCode() {
  const keys = await fetchKeys();
  if (keys && !cloud().key) throw new Error(t('e2e.no_key'));
  if (!keys) return (await api('/auth/recovery', { method: 'POST' })).recoveryCode;
  // Le code est tiré ici : son empreinte et la nouvelle enveloppe partent dans la même requête,
  // donc jamais de code affiché qui n'ouvrirait pas la clé.
  const code = X.newRecoveryCode();
  const rcWrap = await X.wrapDataKey(cloud().key, await X.deriveWrappingKey(X.normalizeRecovery(code), keys.salt, keys.kdf));
  const res = await api('/auth/recovery', { method: 'POST', body: { code, rcWrap } });
  return res.recoveryCode || code;
}

/** Ce que le serveur voit en clair : juste de quoi envoyer les rappels et afficher le défi entre amis. */
function digest() {
  const s = store.state;
  const habits = s.habits.filter((h) => !h.archived);
  const tday = today(), k = dateKey(tday);
  const prog = L.todayProgress(habits);
  const plan = {};
  for (let i = 0; i < 8; i++) {
    const d = addDays(tday, i), dk = dateKey(d);
    const due = habits.filter((h) => L.isDueToday(h, d));
    plan[dk] = { due: due.map((h) => h.name.slice(0, 80)), reminders: due.flatMap((h) => (h.reminders || []).map((time) => ({ name: h.name.slice(0, 80), time }))) };
  }
  const best = habits.reduce((m, h) => Math.max(m, L.currentStreak(h)), 0);
  return {
    updatedAt: s.updatedAt, lang: s.settings.lang, dayStart: s.settings.dayStart || 0, recapTime: s.settings.recapTime || '',
    today: { date: k, done: prog.done, total: prog.total, perfect: prog.total > 0 && prog.done === prog.total, left: prog.due.filter((h) => !L.isDone(h, k)).map((h) => h.name.slice(0, 80)) },
    plan, bestStreak: best,
  };
}

/** L'état tel qu'il part : sans les secrets locaux ni le compte lui-même. */
function exportable() {
  const s = structuredClone(store.state);
  delete s.settings.cloud;
  s.settings.sync = { ...s.settings.sync, token: '' };
  s.settings.ai = { ...s.settings.ai, key: '' };
  delete s.fresh;
  return s;
}

async function outbound() {
  if (!e2eOn()) return exportable();
  return { enc: await X.encryptJSON(exportable(), cloud().key), meta: digest() };
}

/** Lit une réponse /data : déchiffre si besoin. Renvoie { data, version, updatedAt }. */
async function inbound(remote) {
  if (remote.data && remote.data.enc) {
    if (!cloud().key) throw new Error(t('e2e.no_key'));
    let data;
    try { data = await X.decryptJSON(remote.data.enc, cloud().key); } catch (e) { throw new Error(e.code === 'no_decompress' ? t('cloud.err_browser') : t('e2e.bad_key')); }
    return { data, version: remote.version, updatedAt: data.updatedAt || remote.data.meta?.updatedAt || '' };
  }
  return { data: remote.data, version: remote.version, updatedAt: remote.data?.updatedAt || '' };
}

// ---------- Double authentification (TOTP) ----------

export const twofaOn = () => !!cloud().totp;
export const twofaSetup = (password) => api('/me/2fa/setup', { method: 'POST', body: { password } });
export async function twofaEnable(code) { await api('/me/2fa/enable', { method: 'POST', body: { code } }); cloud().totp = true; save(); }
export async function twofaDisable(password, code) { await api('/me/2fa/disable', { method: 'POST', body: { password, code } }); cloud().totp = false; save(); }

/** Appareils connectés (sessions) et déconnexion d'un seul appareil. */
export const sessions = async () => (await api('/me/sessions')).sessions;
export const revokeSession = (id) => api(`/me/sessions/${encodeURIComponent(id)}`, { method: 'DELETE' });

/** Libellé lisible d'un user-agent : navigateur · système. */
export function deviceLabel(ua = '') {
  const os = /iPhone|iPad/.test(ua) ? 'iOS' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : '';
  const br = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : '';
  return [br, os].filter(Boolean).join(' · ') || '?';
}


/** Connexion. Renvoie un nouveau code de secours si le compte vient de recevoir ses clés de chiffrement. */
export async function login(email, password, code = '') {
  const res = await api('/auth/login', { method: 'POST', body: code ? { email, password, code } : { email, password }, auth: false });
  return startSession({ token: res.token, email: res.user.email, totp: !!res.user.totp, verified: !!res.user.emailVerified }, () => openKeys(password));
}

/** Première synchro après connexion : on prend la version la plus récente des deux côtés. */
async function afterSignIn() {
  let remote = null;
  try { remote = await inbound(await api('/data')); } catch (e) { if (e.status !== 404) throw e; }
  const local = store.state;
  // Des données locales « qui comptent » : au moins une validation ou une tâche.
  const localHasWork = local.habits.some((h) => Object.keys(h.log || {}).length) || local.tasks.length > 0;
  refreshReferral().catch(() => {});
  if (remote && (!localHasWork || confirm(t('cloud.use_remote_confirm')))) applyRemote(remote);
  else {
    if (remote) { cloud().version = remote.version; save(); } // on écrase en connaissance de cause, à partir de la bonne version
    if (!(await push({ quiet: true, strict: true }))) throw new Error(t('cloud.first_sync_failed'));
  }
  toast(t('cloud.signed_in', { email: cloud().email }));
}

export async function logout({ everywhere = false } = {}) {
  try { await api(everywhere ? '/auth/logout-all' : '/auth/logout', { method: 'POST' }); } catch (_) { /* déjà déconnecté */ }
  Object.assign(cloud(), { token: '', email: '', version: 0, lastAt: '', key: '' });
  save();
  toast(t('cloud.signed_out'));
}

export async function deleteAccount(password) {
  await api('/me', { method: 'DELETE', body: { password } });
  Object.assign(cloud(), { token: '', email: '', version: 0, lastAt: '', key: '' });
  save();
  toast(t('cloud.deleted'));
}

// ---------- Synchronisation ----------

let skipNextPush = false;
function applyRemote(remote) {
  skipNextPush = true; // le commit qui suit vient du serveur : inutile de le renvoyer
  const keep = { ...cloud(), version: remote.version, lastAt: new Date().toISOString() };
  const data = normalize(remote.data);
  data.settings.cloud = keep;
  // Les clés locales (gist, coach) ne sont jamais sur le serveur : on garde les nôtres.
  data.settings.sync = store.state.settings.sync;
  data.settings.ai = store.state.settings.ai;
  replaceState(data);
}

export async function push({ quiet = false, strict = false, retry = true } = {}) {
  if (!isSignedIn()) return false;
  const c = cloud();
  try {
    const res = await api('/data', { method: 'PUT', body: { data: await outbound(), baseVersion: c.version || undefined } });
    c.version = res.version; c.lastAt = new Date().toISOString();
    save();
    if (!quiet) toast(t('cloud.pushed'));
    return true;
  } catch (e) {
    try {
      if (e.status === 409 && retry) {
        // Un autre appareil a écrit entre-temps : le plus récent gagne, puis on renvoie (une seule fois).
        const remote = await inbound(await api('/data'));
        if (remote.updatedAt > store.state.updatedAt) { applyRemote(remote); if (!quiet) toast(t('cloud.pulled')); return true; }
        c.version = remote.version; save();
        return push({ quiet, strict, retry: false });
      }
    } catch (e2) { e = e2; }
    if (strict) throw e;
    if (!quiet) toast(e.message);
    return false;
  }
}

export async function pull({ quiet = false } = {}) {
  if (!isSignedIn()) return false;
  try {
    const remote = await inbound(await api('/data'));
    if (remote.version === cloud().version && !quiet) { toast(t('settings.sync_same')); return false; }
    if (!quiet && remote.updatedAt < store.state.updatedAt && !confirm(t('settings.sync_conflict'))) return false;
    applyRemote(remote);
    if (!quiet) toast(t('cloud.pulled'));
    return true;
  } catch (e) {
    if (e.status === 404) { if (!quiet) toast(t('cloud.nothing_yet')); return false; }
    if (!quiet) toast(e.message);
    return false;
  }
}

let pushTimer = 0;
/** Automatique : récupère au lancement si le serveur a plus récent, envoie 4 s après chaque changement. */
export function autoCloud(event) {
  const c = cloud();
  if (!c.token || c.auto === false || !navigator.onLine) return;
  if (event === 'start') {
    api('/data').then(inbound).then((remote) => {
      if (remote.version !== c.version && remote.updatedAt > store.state.updatedAt) { applyRemote(remote); toast(t('cloud.pulled')); }
    }).catch(() => {});
  } else {
    if (skipNextPush) { skipNextPush = false; return; }
    clearTimeout(pushTimer);
    pushTimer = setTimeout(() => push({ quiet: true }), 4000);
  }
}

// ---------- Notifications push (appareil courant) ----------

const b64ToBytes = (s) => { const b = atob((s + '='.repeat((4 - s.length % 4) % 4)).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(b, (c) => c.charCodeAt(0)); };
export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

export async function pushSubscription() {
  if (!pushSupported()) return null;
  const reg = await navigator.serviceWorker.getRegistration();
  return reg ? reg.pushManager.getSubscription() : null;
}

export async function enablePush() {
  if (!pushSupported()) throw new Error(t('push.unsupported'));
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error(t('settings.notify_denied'));
  const reg = await navigator.serviceWorker.ready;
  const { publicKey } = await api('/push/key', { auth: false });
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(publicKey) });
  await api('/push/subscribe', { method: 'POST', body: { subscription: sub.toJSON(), tz: Intl.DateTimeFormat().resolvedOptions().timeZone } });
  toast(t('push.enabled'));
}

export async function disablePush() {
  const sub = await pushSubscription();
  if (sub) {
    try { await api('/push/subscribe', { method: 'DELETE', body: { endpoint: sub.endpoint } }); } catch (_) { /* déjà parti */ }
    await sub.unsubscribe();
  }
  toast(t('push.disabled'));
}

export const testPush = () => api('/push/test', { method: 'POST' });

// ---------- Défi à deux ----------

let buddyCache = { at: 0, list: [] };
export const buddyInvite = () => api('/buddies/invite', { method: 'POST' });
export const buddyJoin = (code) => api('/buddies/join', { method: 'POST', body: { code } }).then((r) => { buddyCache.at = 0; return r; });
export const buddyRemove = (id) => api(`/buddies/${id}`, { method: 'DELETE' }).then(() => { buddyCache.at = 0; });
export async function buddies({ fresh = false } = {}) {
  if (!isSignedIn()) return [];
  if (!fresh && Date.now() - buddyCache.at < 20000) return buddyCache.list;
  const r = await api(`/buddies?tz=${encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone)}`);
  buddyCache = { at: Date.now(), list: r.buddies };
  return r.buddies;
}
export const buddiesCached = () => buddyCache.list;

// ---------- Coach côté serveur ----------

let coachState = { enabled: false, checked: false };
export const serverCoach = () => isSignedIn() && coachState.enabled;
export async function checkServerCoach() {
  if (coachState.checked) return coachState.enabled;
  try { coachState = { enabled: !!(await api('/coach/status', { auth: false })).enabled, checked: true }; } catch (_) { coachState = { enabled: false, checked: true }; }
  return coachState.enabled;
}
export const serverReview = (summary, lang, name) => api('/coach/review', { method: 'POST', body: { summary, lang, name } }).then((r) => r.text);

// ---------- Profil ----------

let profileTimer = 0;
/** Prénom et langue changés dans les réglages : le compte suit (sert aux rappels et au défi entre amis). */
export function syncProfile() {
  if (!isSignedIn()) return;
  clearTimeout(profileTimer);
  profileTimer = setTimeout(() => {
    const { name, lang } = store.state.settings;
    api('/me', { method: 'PATCH', body: { name: String(name || '').slice(0, 30), lang } }).catch(() => {});
  }, 1500);
}

// ---------- Parrainage et droits Pro (le serveur fait foi pour les jours gagnés) ----------

export async function refreshReferral() {
  if (!isSignedIn()) return null;
  const r = await api('/me/referral');
  const ref = store.state.settings.referral;
  const changed = ref.code !== r.code || ref.count !== r.count;
  Object.assign(ref, { code: r.code, count: r.count });
  applyServerPro(r.proUntil);
  // Essai commencé sur l'appareil avant d'avoir un compte : on l'enregistre sur le compte pour les groupes et le coach.
  const pro = store.state.settings.pro;
  if (!r.proUntil && pro.source === 'trial' && pro.until > new Date().toISOString() && isVerified()) serverTrial().catch(() => {});
  if (changed) save();
  return r;
}

/** Si le serveur connaît une date Pro plus lointaine (parrainage, achat, essai, code), on l'adopte. */
function applyServerPro(proUntil, source = 'referral', quiet = false) {
  if (!proUntil) return;
  const pro = store.state.settings.pro;
  if (!pro.until || proUntil > pro.until) {
    const days = Math.ceil((new Date(proUntil).getTime() - Math.max(Date.now(), new Date(pro.until || 0).getTime())) / 864e5);
    if (days > 0) { grantPro(days, source); if (!quiet) toast(t('pro.granted', { days })); }
  }
}

/** Essai de 7 jours enregistré sur le compte (le serveur ne l'accorde qu'une fois). */
export async function serverTrial() {
  const r = await api('/me/pro/trial', { method: 'POST' });
  store.state.settings.pro.trialUsed = true;
  applyServerPro(r.proUntil, 'trial', true);
  save();
  return r;
}

/** Code d'activation vérifié par le serveur : chaque code ne sert qu'une fois, tous comptes confondus. */
export async function serverRedeem(code) {
  const r = await api('/me/pro/redeem', { method: 'POST', body: { code } });
  applyServerPro(r.proUntil, 'code', true);
  return r;
}

// ---------- Groupes (Pro) ----------
let groupCache = { at: 0, list: [] };
export const groupsCached = () => groupCache.list;
export async function groups({ fresh = false } = {}) {
  if (!isSignedIn()) return [];
  if (!fresh && Date.now() - groupCache.at < 20000) return groupCache.list;
  const r = await api('/groups');
  groupCache = { at: Date.now(), list: r.groups };
  return r.groups;
}
export const groupCreate = (name) => api('/groups', { method: 'POST', body: { name } }).then((r) => { groupCache.at = 0; return r.group; });
export const groupJoin = (code) => api('/groups/join', { method: 'POST', body: { code } }).then((r) => { groupCache.at = 0; return r.group; });
export const groupLeave = (id) => api(`/groups/${encodeURIComponent(id)}`, { method: 'DELETE' }).then(() => { groupCache.at = 0; });
export const groupSummary = (id, summary) => api(`/groups/${encodeURIComponent(id)}/summary`, { method: 'POST', body: summary });

// ---------- Confirmation de l'adresse e-mail ----------
export const isVerified = () => !!cloud().verified;

/** Lien reçu par e-mail : confirme le compte (pas besoin d'être connecté sur cet appareil). */
export async function verifyEmail(token) {
  const res = await api('/auth/verify', { method: 'POST', body: { token }, auth: false });
  if (isSignedIn()) { cloud().verified = true; save(); }
  return res.user;
}

export const resendVerification = () => api('/auth/resend', { method: 'POST' });

/** Relit l'état du compte (ex. confirmé depuis un autre appareil). Retourne true si l'état a changé. */
export async function refreshAccount() {
  if (!isSignedIn()) return false;
  const { user } = await api('/me');
  const was = isVerified();
  cloud().verified = !!user.emailVerified;
  if (was !== cloud().verified) { save(); return true; }
  return false;
}

// ---------- Paiement du Pro (Stripe) ----------
export const checkout = (plan) => api('/billing/checkout', { method: 'POST', body: { plan } });
export const billingPortal = () => api('/billing/portal', { method: 'POST' });
