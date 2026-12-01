// Rapports d'erreurs techniques, anonymes, uniquement pour les comptes Momentum Cloud (désactivable dans les Réglages).
// Envoyé : message, fichier:ligne, pile tronquée, page, version, navigateur. Jamais : données, identité, e-mail, adresse.
import { store, APP_VERSION } from './store.js';
import { isSignedIn, DEFAULT_URL } from './cloud.js';

const MAX_PER_SESSION = 3;
let sent = 0;
const seen = new Set();

/** Retire e-mails, jetons et chaînes longues d'un texte avant envoi. */
export function scrub(text = '') {
  return String(text)
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[e-mail]')
    .replace(/\b[A-Za-z0-9_-]{24,}\b/g, '[jeton]')
    .replace(/(\?|#)[^\s)'"]*/g, '$1…');
}

export const enabled = () => isSignedIn() && store.state.settings.reportErrors !== false;

export function report(err, source = '') {
  try {
    if (!enabled() || sent >= MAX_PER_SESSION) return false;
    const message = scrub(err?.message || String(err)).slice(0, 300);
    if (!message || seen.has(message)) return false;
    seen.add(message); sent++;
    const base = (store.state.settings.cloud.url || DEFAULT_URL).replace(/\/+$/, '');
    fetch(`${base}/errors`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      body: JSON.stringify({
        message,
        source: scrub(source).slice(0, 200),
        stack: scrub(err?.stack || '').slice(0, 1500),
        route: (location.hash.replace(/^#\/?/, '').split(/[?/]/)[0] || '').slice(0, 40),
        version: APP_VERSION,
        agent: navigator.userAgent.slice(0, 160),
      }),
    }).catch(() => {});
    return true;
  } catch (_) { return false; }
}

export function startErrorReports() {
  window.addEventListener('error', (e) => report(e.error || new Error(e.message), `${(e.filename || '').split('/').pop()}:${e.lineno || 0}`));
  window.addEventListener('unhandledrejection', (e) => report(e.reason instanceof Error ? e.reason : new Error(String(e.reason)), 'promise'));
}
