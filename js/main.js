// Point d'entrée : navigation, actions, récompenses, palette de commandes, réglages.
import { icon } from './icons.js';
import * as S from './store.js';
import * as L from './logic.js';
import * as V from './views.js';
import * as F from './forms.js';
import * as B from './backup.js';
import { toast } from './ui.js';
import { t, tn, onLangChange, locale } from './i18n.js';
import { initPWA, promptInstall, onInstallChange } from './pwa.js';
import { startReminders, requestPermission, permission, notify } from './reminders.js';
import { applySuggestion, reviewWeek } from './insights.js';
import { writeReview } from './coach.js';
import * as C from './cloud.js';
import * as P from './programs.js';
import { linksFor } from './affiliate.js';
import * as Pro from './pro.js';
import * as Ch from './challenges.js';
import * as Imp from './importers.js';
import * as Scratch from './scratch.js';
import * as R from './rules.js';
import { startErrorReports } from './errors.js';
import { weeklyReview } from './insights.js';
import { weakCardData, drawWeakCard, keepPledge } from './weak-card.js';
import { dateKey, today, addDays, norm, esc, prefersReducedMotion, fmtClock, fmtFull, fmtShort } from './utils.js';

const NAV = [
  { id: 'today', key: 'nav.today', ic: 'sun' },
  { id: 'habits', key: 'nav.habits', ic: 'repeat' },
  { id: 'tasks', key: 'nav.tasks', ic: 'list' },
  { id: 'stats', key: 'nav.stats', ic: 'chart' },
  { id: 'year', key: 'nav.year', ic: 'cube' },
  { id: 'settings', key: 'nav.settings', ic: 'sliders' },
];
// Pages hors menu : le bilan de la semaine (bannière du dimanche, page Statistiques, palette).
const VIEWS = { today: V.viewToday, habits: V.viewHabits, habit: V.viewHabit, programs: V.viewPrograms, tasks: V.viewTasks, stats: V.viewStats, year: V.viewYear, review: V.viewReview, settings: V.viewSettings };
const TITLE_KEY = { review: 'review.title', programs: 'prg.title' };

const viewEl = document.getElementById('view');
// Adresse publique de l'app, déduite de la page : suit le domaine sans rien changer au code.
const SITE = new URL('./', location.href).href.split(/[?#]/)[0];
const SITE_LABEL = SITE.replace(/^https?:\/\//, '').replace(/\/$/, '');
const ui = { pushOn: false, buddies: [], groupsBusy: false, groupsAt: 0, speaking: false, inviteCode: '', habitCat: '', taskQ: '', taskPrio: '', taskProj: '', taskSort: 'prio', stamp: '', yearStage: 0, aiBusy: false, aiError: '', obPicks: new Set([0, 1, 10]), obName: '' };
let route = currentRoute();
let entering = true;
let scene = null;
let mood = 'normal';
function setMood(x) { mood = x; scene?.setMood(x); }
let lastLevel = 0;
const st = () => S.store.state;

// ---------- Thème ----------

const darkQuery = matchMedia('(prefers-color-scheme: dark)');
function resolvedTheme() {
  const pref = st().settings.theme;
  return pref === 'auto' ? (darkQuery.matches ? 'dark' : 'light') : pref;
}
function applyTheme() {
  const th = resolvedTheme();
  document.documentElement.dataset.theme = th;
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', th === 'light' ? '#f4f5f7' : '#090a0c');
  try { localStorage.setItem('momentum:theme', th); } catch (_) {}
  scene?.setTheme?.(th);
}
darkQuery.addEventListener('change', () => { if (st().settings.theme === 'auto') applyTheme(); });

// ---------- Fond animé ----------

function startScene() {
  if (scene) return;
  // Fond : vagues par défaut ; « organic » (formes organiques) via ?bg=organic ou le réglage mémorisé.
  const q = new URLSearchParams(location.search).get('bg');
  if (q === 'organic' || q === 'waves') { st().settings.bgStyle = q; S.save(); }
  (st().settings.bgStyle === 'organic' ? import('./organic.js').then((m) => m.createOrganic) : import('./scene.js').then((m) => m.createScene))
    .then((createScene) => {
      scene = createScene(document.getElementById('bg3d'), { motion: st().settings.motion && !prefersReducedMotion(), theme: resolvedTheme() });
      scene.setRoute(route);
      scene.setMood(mood);
      scene.setProgress(L.todayProgress(st().habits.filter((h) => !h.archived)).ratio);
      document.body.classList.add('has-3d');
    })
    .catch((err) => {
      console.warn('Fond animé indisponible :', err);
      document.body.classList.add('no-3d');
    });
}

// ---------- Rendu ----------

function currentRoute() {
  const r = location.hash.replace(/^#\/?/, '');
  const m = r.match(/^habit\/([A-Za-z0-9_-]+)$/);
  if (m) {
    if (ui.habitId !== m[1]) ui.calOffset = 0;
    ui.habitId = m[1];
    return 'habit';
  }
  return VIEWS[r] && r !== 'habit' ? r : 'today';
}

function renderNav() {
  document.getElementById('nav').innerHTML = NAV.map((n, i) => `
    <a href="#/${n.id}" class="${n.id === route || ((route === 'habit' || route === 'programs') && n.id === 'habits') ? 'active' : ''}" ${n.id === route ? 'aria-current="page"' : ''}>
      ${icon(n.ic)}<span>${t(n.key)}</span><kbd>${i + 1}</kbd>
    </a>`).join('');
  document.getElementById('level').innerHTML = V.levelCard(st());
}

function mySummary() {
  const s = st();
  const hs = s.habits.filter((h) => !h.archived);
  const tday = today();
  let done = 0, total = 0, perfect = 0;
  for (let i = 0; i < 7; i++) {
    const d = addDays(tday, -i);
    const x = L.dayStats(hs, d);
    done += x.done; total += x.req; if (x.req && x.done >= x.req) perfect++;
  }
  const streak = Math.max(0, ...hs.map((h) => L.currentStreak(h, tday)));
  return { rate: total ? Math.min(1, done / total) : 0, streak, done, total, perfect };
}

async function refreshGroups(fresh = false) {
  if (!C.isSignedIn()) return;
  ui.groupsAt = Date.now();
  ui.groupsBusy = !C.groupsCached().length;
  try {
    const list = await C.groups({ fresh });
    const sum = mySummary();
    await Promise.all(list.map((g) => C.groupSummary(g.id, sum).catch(() => {})));
    if (list.length) await C.groups({ fresh: true });
  } catch (_) { /* hors ligne */ }
  ui.groupsBusy = false;
  if (route === 'settings') render();
}

function render() {
  const s = st();
  updateBadge();
  { const prog = L.todayProgress(s.habits.filter((h) => !h.archived)); if (prog.total && prog.done === prog.total) Scratch.offer('day', dateKey(today())); }
  R.sweep(Pro.isPro());
  for (const c of Ch.evaluate()) toast(t(c.status === 'won' ? 'stake.won_toast' : c.status === 'lost' ? 'stake.lost_toast' : 'stake.quit_text', { name: S.findHabit(c.habitId)?.name || '' }));
  viewEl.classList.toggle('enter', entering);
  const onboarding = V.needsOnboarding(s);
  document.body.classList.toggle('onboarding', onboarding);
  viewEl.innerHTML = onboarding ? V.viewWelcome(s, ui) : VIEWS[route](s, ui);
  renderNav();
  if (onboarding) { document.title = 'Momentum'; unmountYear(); return; }

  ui.stamp = '';
  entering = false;

  scene?.setProgress(L.todayProgress(s.habits.filter((h) => !h.archived)).ratio);
  document.title = `${route === 'habit' ? (S.findHabit(ui.habitId)?.name || t('nav.habits')) : t(TITLE_KEY[route] || NAV.find((n) => n.id === route)?.key || 'nav.today')} · Momentum`;
  if (route === 'year') mountYear();
  else unmountYear();
  if ((route === 'today' || route === 'settings') && C.isSignedIn()) { refreshBuddies(); C.refreshAccount().then((changed) => { if (changed) render(); }).catch(() => {}); }
  if (route === 'settings' && C.isSignedIn() && Pro.isPro() && Date.now() - ui.groupsAt > 20000) refreshGroups();
  if (route === 'settings' && C.isSignedIn() && !ui.sessions) { refreshSessions(); C.refreshReferral().then((r) => { if (r && route === 'settings') render(); }).catch(() => {}); }
  if (!C.isSignedIn()) ui.sessions = null;
  if (route === 'review' && s.settings.lastReviewWeek !== reviewWeek().key) { s.settings.lastReviewWeek = reviewWeek().key; S.save(); }
  if (route === 'review') { const r = weeklyReview(s); if (!r.week.partial && r.cur !== null && r.cur >= 0.8 && Scratch.offer('week', r.week.key)) toast(t('scratch.offered_week')); }
}

// ---------- Mon année en 3D (vraies données) ----------

let year = null;
function mountYear() {
  const canvas = document.getElementById('year3d');
  if (!canvas) return;
  if (year) year.dispose();
  year = null;
  import('./year.js').then(({ createYear }) => {
    if (route !== 'year' || !document.getElementById('year3d')) return;
    year = createYear(canvas, { motion: st().settings.motion && !prefersReducedMotion(), data: V.yearData(st()), embedded: true });
    year.setStage(ui.yearStage);
    year.setToday(V.yearData(st()).at(-1));
  }).catch((err) => console.warn('Scène 3D indisponible :', err));
}
function unmountYear() {
  if (year) { year.dispose(); year = null; }
}

/** Image à partager : la scène 3D + le titre et les chiffres, au format carré. */
/** Image « story » 1080×1920 du bilan de la semaine, à partager. */
async function shareWeek() {
  const s = st();
  const r = weeklyReview(s);
  const W = 1080, H = 1920;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  const bg = g.createLinearGradient(0, 0, W, H); bg.addColorStop(0, '#1c1530'); bg.addColorStop(0.55, '#090a0c'); bg.addColorStop(1, '#2a1a1a');
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 7; i++) { g.strokeStyle = `rgba(255,91,58,${0.05 + i * 0.015})`; g.lineWidth = 2; g.beginPath(); for (let x = 0; x <= W; x += 8) { const y = 1150 + i * 60 + Math.sin(x / 140 + i) * 40; x ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke(); }
  g.fillStyle = '#9a9cab'; g.font = '500 34px "Martian Mono", ui-monospace, monospace';
  g.fillText(t('review.story_eyebrow', { from: fmtShort(r.week.start), to: fmtShort(r.week.end) }).toUpperCase(), 80, 220);
  const done = r.rows.reduce((n, x) => n + x.ok, 0), req = r.rows.reduce((n, x) => n + x.req, 0);
  g.fillStyle = '#f4f4f8'; g.font = '700 220px "Host Grotesk", system-ui, sans-serif'; g.fillText(String(done), 80, 480);
  const w = g.measureText(String(done)).width;
  g.fillStyle = '#9a9cab'; g.font = '500 80px "Host Grotesk", system-ui, sans-serif'; g.fillText(`/${req}`, 90 + w, 480);
  g.fillStyle = '#f4f4f8'; g.font = '600 64px "Host Grotesk", system-ui, sans-serif'; g.fillText(t('review.story_kept'), 80, 580);
  const best = r.rows.map((x) => x.streak).sort((a, b) => b - a)[0] || 0;
  const lines = [t('review.story_streak', { n: best }), t('review.story_perfect', { n: r.perfect }), r.cur !== null && r.prev !== null ? t('review.story_trend', { n: (r.cur >= r.prev ? '+' : '') + Math.round((r.cur - r.prev) * 100) }) : '', t('review.story_tasks', { n: r.tasksDone })].filter(Boolean);
  g.font = '400 46px "Host Grotesk", system-ui, sans-serif'; g.fillStyle = '#d6d8de';
  lines.forEach((l, i) => g.fillText(l, 80, 720 + i * 78));
  const top = r.rows.slice(0, 4);
  top.forEach((x, i) => {
    const y = 1080 + i * 110;
    g.fillStyle = x.h.color; g.beginPath(); g.arc(104, y - 14, 14, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#f4f4f8'; g.font = '500 44px "Host Grotesk", system-ui, sans-serif'; g.fillText(x.h.name.slice(0, 26), 150, y);
    g.fillStyle = '#9a9cab'; g.textAlign = 'right'; g.fillText(`${x.ok}/${x.req}`, W - 80, y); g.textAlign = 'left';
  });
  g.fillStyle = '#ff7a59'; g.font = '500 34px "Martian Mono", ui-monospace, monospace'; g.fillText('momentum · never miss twice', 80, H - 120);
  g.fillStyle = '#7b6cff'; g.textAlign = 'right'; g.font = '500 30px "Host Grotesk", system-ui, sans-serif'; g.fillText(SITE_LABEL, W - 80, H - 120); g.textAlign = 'left';
  const blob = await new Promise((res) => c.toBlob(res, 'image/png'));
  const file = new File([blob], `momentum-semaine-${r.week.key}.png`, { type: 'image/png' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: 'Momentum' }); return; } catch (_) { /* annulé */ } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  toast(t('review.story_saved'));
}

/** Image « story » 1080×1920 du jour faible et de son défi, à partager depuis les Statistiques. */
async function shareWeakDay() {
  const d = weakCardData(st());
  if (!d) return;
  // Les polices de la carte doivent être prêtes avant de dessiner dans le canvas.
  try { await Promise.all(['700 40px "Host Grotesk"', '500 40px "Martian Mono"'].map((f) => document.fonts.load(f))); } catch (_) { /* polices de secours */ }
  const c = drawWeakCard(document.createElement('canvas'), d, SITE_LABEL);
  const blob = await new Promise((res) => c.toBlob(res, 'image/png'));
  if (!blob) return;
  const file = new File([blob], `momentum-jour-faible-${dateKey(today())}.png`, { type: 'image/png' });
  let shared = false;
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: 'Momentum' }); shared = true; } catch (e) { if (e && e.name === 'AbortError') return; /* partage annulé : rien n'est enregistré */ }
  }
  if (!shared) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    toast(t('weak.saved'));
  }
  keepPledge(st(), d);
  S.commit();
}

// ---------- Mode une main : glisser une habitude pour la cocher (droite) ou la passer (gauche) ----------

let swipe = null;
viewEl.addEventListener('touchstart', (e) => {
  if (!st().settings.oneHand) return;
  const item = e.target.closest('.habit-item'); if (!item || e.touches.length !== 1) return;
  swipe = { item, x: e.touches[0].clientX, y: e.touches[0].clientY, dx: 0 };
}, { passive: true });
viewEl.addEventListener('touchmove', (e) => {
  if (!swipe) return;
  const dx = e.touches[0].clientX - swipe.x, dy = e.touches[0].clientY - swipe.y;
  if (Math.abs(dy) > 30 && Math.abs(dy) > Math.abs(dx)) { swipe.item.style.transform = ''; swipe = null; return; }
  swipe.dx = dx; swipe.item.style.transform = `translateX(${Math.max(-90, Math.min(90, dx))}px)`;
  swipe.item.classList.toggle('swipe-right', dx > 50); swipe.item.classList.toggle('swipe-left', dx < -50);
}, { passive: true });
viewEl.addEventListener('touchend', () => {
  if (!swipe) return;
  const { item, dx } = swipe; swipe = null;
  item.style.transform = ''; item.classList.remove('swipe-right', 'swipe-left');
  const btn = dx > 70 ? item.querySelector('[data-action=check],[data-action=inc]') : dx < -70 ? item.querySelector('[data-action=skip]') : null;
  if (btn) { if (navigator.vibrate) navigator.vibrate(12); btn.click(); }
});

// ---------- Raccourcis d'icône et notifications : ?quick=1 coche la prochaine habitude, ?done=<id> coche celle-ci ----------

function handleLaunchParams() {
  const q = new URLSearchParams(location.search);
  if (q.has('paid')) {
    history.replaceState(null, '', location.pathname + location.hash);
    toast(t('pay.thanks'));
    // Stripe prévient le serveur en quelques secondes : on relit la date Pro jusqu'à ce qu'elle arrive.
    let tries = 0;
    const poll = () => C.refreshReferral().then(() => { if (!Pro.isPro() && ++tries < 6) setTimeout(poll, 2500); else render(); }).catch(() => {});
    poll();
  }
  if (q.has('verify')) {
    const token = q.get('verify');
    history.replaceState(null, '', location.pathname + location.hash);
    C.verifyEmail(token).then(() => { toast(t('verify.done')); render(); }).catch((e) => toast(e.message));
  }
  if (q.has('ref')) { try { localStorage.setItem('momentum:ref', q.get('ref').toUpperCase().slice(0, 8)); } catch (_) {} toast(t('ref.captured')); }
  if (!q.has('quick') && !q.has('done')) { if (q.has('ref')) history.replaceState(null, '', location.pathname + location.hash); return; }
  history.replaceState(null, '', location.pathname + location.hash);
  const k = dateKey(today());
  const h = q.has('done') ? S.findHabit(q.get('done')) : st().habits.filter((x) => !x.archived && L.isDueToday(x) && !L.isDone(x, k)).sort((a, b) => (a.time || '99').localeCompare(b.time || '99'))[0];
  if (!h) { toast(t('quick.nothing')); return; }
  if (!L.isDone(h, k)) { setDay(h, k, h.target); toast(t('quick.done', { name: h.name })); }
}

/** Badge sur l'icône de l'app : nombre d'habitudes restantes aujourd'hui. */
function updateBadge() {
  if (!('setAppBadge' in navigator)) return;
  const left = st().habits.filter((h) => !h.archived && L.isDueToday(h) && !L.isDone(h, dateKey(today()))).length;
  (left ? navigator.setAppBadge(left) : navigator.clearAppBadge()).catch(() => {});
}

async function shareYear() {
  if (!year) return;
  const s = st();
  const stats = V.yearStats(s);
  const img = new Image();
  img.src = year.snapshot();
  await img.decode();
  const W = 1080, H = 1080;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = '#07080c'; g.fillRect(0, 0, W, H);
  // scène centrée, recadrée
  const ratio = img.width / img.height;
  const sw = ratio > 1 ? img.height * 1.15 : img.width, sh = ratio > 1 ? img.height : img.width / 1.15;
  g.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, 0, 180, W, W / 1.15);
  const grad = g.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, 'rgba(7,8,12,0.1)'); grad.addColorStop(0.2, 'rgba(7,8,12,0)'); grad.addColorStop(0.78, 'rgba(7,8,12,0)'); grad.addColorStop(1, 'rgba(7,8,12,0.92)');
  g.fillStyle = grad; g.fillRect(0, 0, W, H);
  g.fillStyle = '#f4f4f8';
  g.font = '600 56px "Host Grotesk", system-ui, sans-serif';
  g.fillText(t('year.share_title', { name: s.settings.name || '' }).trim(), 64, 110);
  g.font = '400 30px "Host Grotesk", system-ui, sans-serif';
  g.fillStyle = '#9a9cab';
  g.fillText(t('year.share_sub', { kept: stats.kept, full: stats.full, best: stats.best }), 64, 160);
  g.font = '500 30px "Martian Mono", ui-monospace, monospace';
  g.fillStyle = '#ff7a59';
  g.fillText('momentum · ' + new Date().toLocaleDateString(), 64, H - 64);
  g.fillStyle = '#7b6cff';
  g.textAlign = 'right';
  g.font = '500 26px "Host Grotesk", system-ui, sans-serif';
  g.fillText(SITE_LABEL, W - 64, H - 64);
  const blob = await new Promise((res) => c.toBlob(res, 'image/png'));
  const file = new File([blob], `momentum-annee-${dateKey(today())}.png`, { type: 'image/png' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: 'Momentum' }); return; } catch (_) { /* annulé */ }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = file.name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  toast(t('year.shared'));
}

function go(r) {
  if (location.hash !== `#/${r}`) location.hash = `#/${r}`;
}

window.addEventListener('hashchange', () => {
  route = currentRoute();
  entering = true;
  render();
  scene?.setRoute(route);
  window.scrollTo({ top: 0 });
});

// ---------- Récompenses ----------

function checkRewards(silent = false) {
  const s = st();
  let changed = false;

  // Journée parfaite
  const prog = L.todayProgress(s.habits.filter((h) => !h.archived));
  const k = dateKey(today());
  if (prog.total && prog.done === prog.total && !s.profile.perfectDays.includes(k)) {
    s.profile.perfectDays.push(k);
    changed = true;
    if (!silent) {
      toast(t('reward.perfect'));
      scene?.burst();
    }
    if (Scratch.offer('day', k) && !silent) setTimeout(() => toast(t('scratch.offered')), 900);
  }

  // Badges
  for (const b of L.BADGES) {
    if (!s.profile.badges.includes(b.id) && b.test(s)) {
      s.profile.badges.push(b.id);
      changed = true;
      if (!silent) setTimeout(() => toast(t('reward.badge', { name: b.name }), {}), 600);
    }
  }

  // Niveau
  const lv = L.levelFor(L.computeXP(s)).level;
  if (!silent && lastLevel && lv > lastLevel) {
    setTimeout(() => toast(t('reward.level', { n: lv })), 300);
    scene?.burst();
  }
  lastLevel = lv;
  if (changed) S.save();
}

S.subscribe(() => {
  checkRewards();
  render();
  B.autoSync('change');
  C.autoCloud('change');
  if (year) year.setData(V.yearData(st()));
});

onLangChange(() => { render(); });
onInstallChange(() => { if (route === 'today' || route === 'settings') render(); });

// ---------- Actions ----------

function setDay(h, key, value) {
  const was = L.isDone(h, key);
  S.setLog(h, key, value);
  if (!was && L.isDone(h, key) && Pro.isPro()) R.onHabitDone(h, key);
  S.commit();
}

const actions = {
  'new-habit': () => F.openHabitModal(),
  'new-task': (el) => F.openTaskModal(null, el.dataset.status ? { status: el.dataset.status } : {}),
  palette: () => openPalette(),
  check(el) {
    const h = S.findHabit(el.dataset.id);
    const k = dateKey(today());
    const done = L.isDone(h, k);
    ui.stamp = done ? '' : h.id;
    setDay(h, k, done ? 0 : h.target);
  },
  inc(el) {
    const h = S.findHabit(el.dataset.id);
    const k = dateKey(today());
    setDay(h, k, L.valueOn(h, k) + 1);
  },
  dec(el) {
    const h = S.findHabit(el.dataset.id);
    const k = dateKey(today());
    setDay(h, k, L.valueOn(h, k) - 1);
  },
  'toggle-day'(el) {
    const h = S.findHabit(el.dataset.id);
    const k = el.dataset.key;
    if (L.isSkipped(h, k)) { S.toggleSkip(h, k); S.commit(); return; }
    setDay(h, k, L.isDone(h, k) ? 0 : h.target);
  },
  skip(el) {
    const h = S.findHabit(el.dataset.id);
    const k = dateKey(today());
    const was = L.isSkipped(h, k);
    S.toggleSkip(h, k);
    S.commit();
    if (!was) toast(`${h.name} · ${t('today.skipped')}`, { action: { label: t('common.undo'), fn: () => { S.toggleSkip(h, k); S.commit(); } } });
  },
  journal: (el) => F.openJournalModal(S.findHabit(el.dataset.id)),
  mini(el) {
    const h = S.findHabit(el.dataset.id);
    const k = dateKey(today());
    S.setMini(h, k);
    ui.stamp = h.id;
    S.commit();
    toast(t('recover.mini_done', { name: h.name }), { action: { label: t('common.undo'), fn: () => { delete h.mini[k]; delete h.log[k]; S.commit(); } } });
  },
  'apply-suggestion': (el) => applySuggestion(el.dataset.id),
  'ob-toggle'(el) {
    const i = Number(el.dataset.i);
    if (ui.obPicks.has(i)) ui.obPicks.delete(i); else ui.obPicks.add(i);
    ui.obName = document.getElementById('ob-name')?.value || ui.obName;
    el.classList.toggle('on', ui.obPicks.has(i));
    el.setAttribute('aria-pressed', ui.obPicks.has(i));
    const btn = viewEl.querySelector('[data-action=ob-start]');
    if (btn) btn.innerHTML = `${icon('check')}${ui.obPicks.size ? tn(ui.obPicks.size, 'ob.start') : t('ob.start_empty')}`;
  },
  'ob-start'() {
    const s = st();
    const name = document.getElementById('ob-name')?.value.trim() || '';
    [...ui.obPicks].sort((a, b) => a - b).forEach((i, idx) => {
      const x = F.TEMPLATES[i];
      if (!x) return;
      s.habits.push(S.newHabit({
        name: t(`tpl.${x.k}`), category: t(x.cat), color: x.color || S.COLORS[idx % S.COLORS.length],
        kind: x.kind || 'check', target: x.kind === 'count' ? x.target : 1, unit: x.kind === 'count' ? t(x.unit) : '',
        schedule: { ...S.newHabit().schedule, type: x.freq || 'daily', perWeek: x.perWeek || 3, every: x.every || 2, days: x.days || [0, 1, 2, 3, 4] },
        time: x.time || '', identity: x.identity ? t(`tpl.id_${x.identity}`) : '', tpl: x.k, links: linksFor(x.k),
      }));
    });
    s.settings.name = name;
    s.settings.onboarded = true;
    delete s.fresh;
    S.commit();
    go('today');
    toast(t('ob.welcome', { name: name ? `, ${name}` : '' }));
  },
  'ob-demo'() {
    const d = S.demoState();
    d.settings.onboarded = true;
    S.replaceState(d);
    go('today');
    toast(t('ob.demo_loaded'));
  },
  async 'ai-review'() {
    if (!Pro.require('ai_review')) return;
    ui.aiBusy = true; ui.aiError = '';
    render();
    try { await writeReview({ force: true }); } catch (e) { ui.aiError = e.message; }
    ui.aiBusy = false;
    render();
  },
  'share-year': () => shareYear(),
  'pro-open': (el) => F.openProModal(el?.dataset?.feature || ''),
  'coach-dismiss'() { st().settings.coachDismissed = dateKey(today()); S.commit(); },
  'rule-new'() { if (!Pro.require('rules')) return; F.openRuleModal(); },
  'rule-toggle'(el) { R.toggle(el.dataset.id); S.commit(); },
  'rule-delete'(el) { R.remove(el.dataset.id); S.commit(); toast(t('rules.deleted')); },
  'verify-resend'() { C.resendVerification().then(() => toast(t('verify.sent'))).catch((e) => toast(e.message)); },
  'group-create'() { if (!Pro.require('groups')) return; if (!C.isVerified()) { toast(t('verify.need')); return; } F.openGroupModal('create', () => refreshGroups(true)); },
  'group-join'() { if (!Pro.require('groups')) return; if (!C.isVerified()) { toast(t('verify.need')); return; } F.openGroupModal('join', () => refreshGroups(true)); },
  async 'group-copy'(el) { try { await navigator.clipboard.writeText(el.dataset.code); toast(t('common.copied')); } catch (_) { toast(el.dataset.code); } },
  async 'group-leave'(el) { if (!confirm(t('groups.leave_confirm'))) return; try { await C.groupLeave(el.dataset.id); toast(t('groups.left')); refreshGroups(true); } catch (e) { toast(e.message); } },
  'review-listen'() {
    if (ui.speaking) { window.speechSynthesis?.cancel(); ui.speaking = false; render(); return; }
    if (!Pro.require('voice_ai')) return;
    if (!('speechSynthesis' in window)) { toast(t('review.voice_unsupported')); return; }
    const s = st();
    const text = s.settings.reviews[reviewWeek().key]?.ai || weeklyReview(s).sentences.join('. ');
    const u = new SpeechSynthesisUtterance(text);
    u.lang = locale(); u.rate = 1;
    u.onend = u.onerror = () => { ui.speaking = false; if (route === 'review') render(); };
    speechSynthesis.cancel(); speechSynthesis.speak(u);
    ui.speaking = true; render();
  },
  'scratch-open': () => F.openScratchModal({ draw: Scratch.draw, claim: Scratch.claim, label: Scratch.label, onDone: () => { scene?.burst(); render(); } }),
  'share-week': () => shareWeek(),
  'share-weak': () => shareWeakDay(),
  'overload-pause'(el) { for (const id of el.dataset.ids.split(',')) { const h = S.findHabit(id); if (h) S.pauseHabit(h); } st().settings.overloadDismissed = dateKey(today()); S.commit(); toast(t('overload.paused')); },
  'overload-dismiss'() { st().settings.overloadDismissed = dateKey(today()); S.commit(); },
  'challenge-new'(el) { if (!Pro.require('stake')) return; F.openChallengeModal(S.findHabit(el.dataset.id)); },
  'challenge-joker'(el) { const c = Ch.all().find((x) => x.id === el.dataset.id); if (c) Ch.useJoker(c); },
  'challenge-quit'(el) { const c = Ch.all().find((x) => x.id === el.dataset.id); if (c && confirm(t('stake.quit_confirm'))) Ch.quit(c); },
  'challenge-dismiss'(el) { const c = Ch.all().find((x) => x.id === el.dataset.id); if (c) Ch.dismiss(c); },
  'pro-trial': () => { F.startProTrial(); },
  'pro-buy'(el) { F.buyPlan(el.dataset.plan); },
  'pro-portal'() { F.manageSubscription(); },
  async 'ref-copy'() { const c = st().settings.referral.code; try { await navigator.clipboard.writeText(c); toast(t('common.copied')); } catch (_) { toast(c); } },
  async 'app-share'() {
    const text = t('about.share_text', { url: SITE });
    if (navigator.share) { try { await navigator.share({ title: 'Momentum', text }); } catch (_) { /* annulé */ } } else { try { await navigator.clipboard.writeText(text); toast(t('common.copied')); } catch (_) { toast(text); } }
  },
  async 'ref-share'() {
    const c = st().settings.referral.code;
    const text = t('ref.share_text', { code: c, url: SITE + '?ref=' + c });
    if (navigator.share) { try { await navigator.share({ title: 'Momentum', text }); } catch (_) { /* annulé */ } } else { try { await navigator.clipboard.writeText(text); toast(t('common.copied')); } catch (_) { toast(text); } }
  },
  'year-stage'(el) {
    ui.yearStage = Number(el.dataset.stage);
    year?.setStage(ui.yearStage);
    viewEl.querySelectorAll('[data-action=year-stage]').forEach((b) => b.classList.toggle('on', b === el));
  },
  timer: (el) => F.openTimerModal(S.findHabit(el.dataset.id)),
  'timer-open': () => F.openTimerModal(F.timer.habit),
  'edit-habit': (el) => F.openHabitModal(S.findHabit(el.dataset.id)),
  'journal-day': (el) => F.openJournalModal(S.findHabit(el.dataset.id), el.dataset.key),
  'cal-prev'() { ui.calOffset = (ui.calOffset || 0) - 1; render(); },
  'cal-next'() { ui.calOffset = Math.min(0, (ui.calOffset || 0) + 1); render(); },
  'program-add'(el) {
    const p = P.programById(el.dataset.id);
    if (!p || !P.isUnlocked(p)) return;
    P.applyProgram(p);
    toast(t('prg.added', { name: P.programName(p) }));
    go('today');
  },
  'program-unlock'(el) {
    const p = P.programById(el.dataset.id);
    if (p) F.openUnlockModal({ ...p, contact: P.buyContact(p), unlock: (code) => P.unlockWithCode(p, code).then((ok) => { if (ok) render(); return ok; }) });
  },
  'new-routine': () => F.openRoutineModal(),
  'edit-routine': (el) => F.openRoutineModal(S.findRoutine(el.dataset.id)),
  'delete-routine': (el) => F.deleteRoutine(S.findRoutine(el.dataset.id)),
  'routine-start': (el) => F.openRoutinePlayer(S.findRoutine(el.dataset.id)),
  'delete-habit': (el) => F.deleteHabit(S.findHabit(el.dataset.id)),
  'archive-habit'(el) {
    const h = S.findHabit(el.dataset.id);
    h.archived = true;
    S.commit();
    toast(t('habits.archived_toast', { name: h.name }), { action: { label: t('common.undo'), fn: () => { h.archived = false; S.commit(); } } });
  },
  'unarchive-habit'(el) {
    S.findHabit(el.dataset.id).archived = false;
    S.commit();
  },
  'pause-habit'(el) {
    const h = S.findHabit(el.dataset.id);
    S.pauseHabit(h);
    S.commit();
    toast(t('habits.paused_toast', { name: h.name }), { action: { label: t('common.undo'), fn: () => { S.resumeHabit(h); S.commit(); } } });
  },
  'resume-habit'(el) {
    const h = S.findHabit(el.dataset.id);
    S.resumeHabit(h);
    S.commit();
    toast(t('habits.resumed_toast', { name: h.name }));
  },
  'vacation-off'() {
    S.setVacation(false);
    S.commit();
    toast(t('settings.vacation_off'));
  },
  'filter-cat'(el) {
    ui.habitCat = el.dataset.cat;
    render();
  },
  'edit-task': (el) => F.openTaskModal(S.findTask(el.dataset.id)),
  'task-done'(el) {
    const x = S.findTask(el.dataset.id);
    const finishing = x.status !== 'done';
    S.setTaskStatus(x, finishing ? 'done' : 'todo');
    S.commit();
    if (finishing) toast(t('tasks.done_toast', { title: x.title }), { action: { label: t('common.undo'), fn: () => { S.setTaskStatus(x, 'todo'); S.commit(); } } });
  },
  'task-move'(el) {
    const x = S.findTask(el.dataset.id);
    const i = L.STATUSES.findIndex((y) => y.id === x.status) + Number(el.dataset.dir);
    if (i < 0 || i >= L.STATUSES.length) return;
    S.setTaskStatus(x, L.STATUSES[i].id);
    S.commit();
  },
  'toggle-heatmap'() {
    S.updateSettings({ heatmap: st().settings.heatmap === 'year' ? 'short' : 'year' });
  },
  export: () => B.exportJSON(),
  'export-csv': () => B.exportCSV(),
  share: () => B.shareBackup(),
  async 'transfer-make'() {
    const code = await B.makeTransferCode();
    const ta = document.getElementById('transfer-code');
    if (ta) { ta.value = code; ta.select(); }
    try { await navigator.clipboard.writeText(code); toast(t('common.copied')); } catch (_) { /* presse-papiers indisponible */ }
  },
  'transfer-apply'() {
    const ta = document.getElementById('transfer-code');
    if (ta?.value.trim()) B.applyTransferCode(ta.value);
  },
  'snapshot-restore': (el) => B.restoreSnapshot(el.dataset.date),
  'sync-push': () => B.pushSync(),
  async 'push-test'() { try { const r = await C.testPush(); toast(t('push.test_sent', { n: r.sent })); } catch (e) { toast(e.message); } },
  async 'buddy-invite'() { try { ui.inviteCode = (await C.buddyInvite()).code; render(); } catch (e) { toast(e.message); } },
  async 'buddy-copy'() { try { await navigator.clipboard.writeText(ui.inviteCode); toast(t('common.copied')); } catch (_) { document.getElementById('invite-code')?.focus(); } },
  async 'buddy-remove'(el) { try { await C.buddyRemove(el.dataset.id); await refreshBuddies(true); render(); } catch (e) { toast(e.message); } },
  async 'cloud-login'() {
    await cloudSubmit(async (email, password, code) => { const fresh = await C.login(email, password, code); if (fresh) setTimeout(() => F.openRecoveryModal(fresh, { fresh: true, e2e: true }), 50); });
  },
  async 'cloud-register'() {
    await cloudSubmit(async (email, password) => { const code = await C.register(email, password); if (code) setTimeout(() => F.openRecoveryModal(code), 50); });
  },
  'cloud-forgot'() {
    const email = document.getElementById('cloud-email')?.value.trim() || '';
    F.openResetModal(email, async (em, code, password) => {
      const fresh = await C.resetPassword(em, code, password);
      ui.pushOn = !!(await C.pushSubscription());
      await refreshBuddies(true);
      render();
      if (fresh) setTimeout(() => F.openRecoveryModal(fresh, { fresh: true }), 50);
    });
  },
  'twofa-enable'() {
    F.openPasswordModal({ title: t('twofa.title'), text: t('twofa.password_prompt') }, async (password) => {
      const setup = await C.twofaSetup(password);
      setTimeout(() => F.openTwoFaSetupModal(setup, async (code) => { await C.twofaEnable(code); ui.sessions = null; toast(t('twofa.enabled_toast')); render(); }), 50);
    });
  },
  'twofa-disable'() {
    F.openCodeModal({ title: t('twofa.disable'), text: t('twofa.disable_text'), password: true, submitLabel: t('twofa.disable') }, async (code, password) => { await C.twofaDisable(password, code); toast(t('twofa.disabled_toast')); render(); });
  },
  async 'cloud-revoke'(el) {
    try { await C.revokeSession(el.dataset.id); ui.sessions = null; toast(t('devices.revoked')); render(); } catch (e) { toast(e.message); }
  },
  async 'cloud-recovery'() {
    if (!confirm(t('recovery.new_confirm'))) return;
    try { F.openRecoveryModal(await C.newRecoveryCode(), { fresh: true }); } catch (e) { toast(e.message); }
  },
  'cloud-push': () => C.push(),
  'cloud-pull': () => C.pull(),
  async 'cloud-logout'() { await C.logout(); ui.buddies = []; ui.inviteCode = ''; ui.sessions = null; render(); },
  async 'cloud-logout-all'() { await C.logout({ everywhere: true }); render(); },
  async 'cloud-delete'() {
    const pw = prompt(t('cloud.delete_confirm'));
    if (!pw) return;
    try { await C.deleteAccount(pw); render(); } catch (err) { toast(err.message); }
  },
  'sync-pull': () => B.pullSync(),
  'test-notify': () => notify(t('settings.notify_test_title'), t('settings.notify_test_body'), { tag: 'test' }),
  install: () => promptInstall(),
  'install-dismiss'() {
    sessionStorage.setItem('ios-banner', '1');
    S.updateSettings({ installDismissed: true });
  },
  'load-demo'() {
    if (confirm(t('settings.demo_confirm'))) {
      const d = S.demoState();
      d.settings.onboarded = true;
      S.replaceState(d);
      toast(t('settings.demo_loaded'));
    }
  },
  reset() {
    if (confirm(t('settings.reset_confirm'))) {
      S.replaceState(S.emptyState());
      toast(t('settings.reset_done'));
    }
  },
};

viewEl.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action]');
  if (el && el.dataset.action === 'cloud-login') return; // géré par l'événement submit du formulaire
  if (el && actions[el.dataset.action]) {
    e.preventDefault();
    actions[el.dataset.action](el, e);
  }
});

// Clavier : Entrée sur une carte de tâche = ouvrir
viewEl.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.matches('.task-card, .task-row')) actions['edit-task'](e.target);
});

// Filtres des tâches : on ne redessine que le tableau (le champ garde le focus)
viewEl.addEventListener('input', (e) => {
  if (e.target.id === 'task-q') {
    ui.taskQ = e.target.value;
    document.getElementById('board').innerHTML = V.boardHTML(st(), ui);
  }
});

// ---------- Réglages ----------

const settingHandlers = {
  name: (el) => { S.updateSettings({ name: el.value.trim() }); C.syncProfile(); },
  reportErrors(el) { S.updateSettings({ reportErrors: el.checked }); },
  oneHand(el) { S.updateSettings({ oneHand: el.checked }); document.body.classList.toggle('one-hand', el.checked); },
  bgStyle(el) { S.updateSettings({ bgStyle: el.value }); if (scene) { scene.setMotion(false); scene = null; } startScene(); },
  motion(el) {
    st().settings.motion = el.checked;
    S.save();
    if (scene) scene.setMotion(el.checked);
    else startScene();
    renderNav();
    if (route === 'year') mountYear();
  },
  theme(el) {
    st().settings.theme = el.value;
    S.save();
    applyTheme();
  },
  lang: (el) => { S.updateSettings({ lang: el.value }); C.syncProfile(); },
  dayStart: (el) => S.updateSettings({ dayStart: Number(el.value) }),
  vacation(el) {
    S.setVacation(el.checked);
    S.commit();
    toast(t(el.checked ? 'settings.vacation_on' : 'settings.vacation_off'));
  },
  vacationUntil(el) {
    const v = S.currentVacation();
    if (v) { v.to = el.value; S.commit(); }
  },
  async notify(el) {
    if (el.checked) {
      const p = await requestPermission();
      if (p !== 'granted') { el.checked = false; render(); return; }
      S.updateSettings({ notify: true });
      toast(t('settings.notify_on'));
    } else {
      S.updateSettings({ notify: false });
      toast(t('settings.notify_off'));
    }
  },
  recapTime: (el) => S.updateSettings({ recapTime: el.value }),
  neverTwice: (el) => S.updateSettings({ neverTwice: el.checked }),
  aiKey(el) {
    st().settings.ai.key = el.value.trim();
    S.save();
  },
  async push(el) {
    try {
      if (el.checked) await C.enablePush(); else await C.disablePush();
      ui.pushOn = !!(await C.pushSubscription());
    } catch (e) { toast(e.message); ui.pushOn = false; }
    render();
  },
  cloudUrl(el) {
    st().settings.cloud.url = el.value.trim();
    S.save();
  },
  cloudAuto(el) {
    st().settings.cloud.auto = el.checked;
    S.save();
    if (el.checked) C.autoCloud('change');
  },
  syncToken(el) {
    st().settings.sync.token = el.value.trim();
    S.save();
  },
  syncAuto(el) {
    st().settings.sync.auto = el.checked;
    S.save();
    if (el.checked) B.autoSync('change');
  },
};

viewEl.addEventListener('change', (e) => {
  const el = e.target;
  if (el.id === 'ob-lang') { ui.obName = document.getElementById('ob-name')?.value || ''; S.updateSettings({ lang: el.value }); return; }
  if (el.id === 'ob-name') { ui.obName = el.value; return; }
  const map = { 'task-prio': 'taskPrio', 'task-proj': 'taskProj', 'task-sort': 'taskSort' };
  if (map[el.id]) {
    ui[map[el.id]] = el.value;
    document.getElementById('board').innerHTML = V.boardHTML(st(), ui);
  } else if (el.dataset.setting && settingHandlers[el.dataset.setting]) {
    settingHandlers[el.dataset.setting](el);
  } else if (el.id === 'import-file') {
    B.importFile(el.files[0]);
    el.value = '';
  } else if (el.id === 'import-other') {
    const f = el.files[0]; el.value = '';
    if (!f) return;
    f.text().then((text) => {
      let parsed; try { parsed = Imp.parse(text, f.name); } catch (_) { parsed = { habits: [] }; }
      if (!parsed.habits.length) { toast(t('import.nothing')); return; }
      if (!confirm(t('import.confirm', { n: parsed.habits.length, app: parsed.app }))) return;
      const r = Imp.apply(parsed);
      toast(t('import.done', { added: r.added, merged: r.merged, days: r.days }));
    });
  }
});

// Glisser-déposer des tâches entre colonnes
viewEl.addEventListener('dragstart', (e) => {
  const card = e.target.closest?.('.task-card');
  if (!card) return;
  e.dataTransfer.setData('text/plain', card.dataset.id);
  e.dataTransfer.effectAllowed = 'move';
  requestAnimationFrame(() => card.classList.add('dragging'));
});
viewEl.addEventListener('dragend', () => {
  viewEl.querySelectorAll('.dragging, .over').forEach((x) => x.classList.remove('dragging', 'over'));
});
viewEl.addEventListener('dragover', (e) => {
  const col = e.target.closest('[data-col]');
  if (!col) return;
  e.preventDefault();
  viewEl.querySelectorAll('.col.over').forEach((c) => c !== col && c.classList.remove('over'));
  col.classList.add('over');
});
viewEl.addEventListener('drop', (e) => {
  const col = e.target.closest('[data-col]');
  if (!col) return;
  e.preventDefault();
  const x = S.findTask(e.dataTransfer.getData('text/plain'));
  if (x && x.status !== col.dataset.col) {
    const finishing = col.dataset.col === 'done';
    S.setTaskStatus(x, col.dataset.col);
    S.commit();
    if (finishing) toast(t('tasks.done_toast', { title: x.title }));
  } else render();
});

// Compte Momentum Cloud : connexion / inscription depuis le formulaire des réglages
async function cloudSubmit(fn) {
  const form = document.getElementById('cloud-form');
  if (!form) return;
  const email = form.querySelector('#cloud-email').value.trim();
  const password = form.querySelector('#cloud-password').value;
  const err = form.querySelector('#cloud-error');
  if (!email || password.length < 8) { err.textContent = t('cloud.err_validation'); err.hidden = false; return; }
  form.querySelectorAll('button').forEach((b) => (b.disabled = true));
  err.hidden = true;
  const done = async () => { ui.pushOn = !!(await C.pushSubscription()); await refreshBuddies(true); render(); };
  try { await fn(email, password); await done(); } catch (e) {
    if (e.code === 'totp_required') {
      // Deuxième facteur : on redemande avec le code à 6 chiffres.
      F.openCodeModal({ title: t('twofa.login_title'), text: t('twofa.required'), submitLabel: t('cloud.sign_in') }, async (code) => { await fn(email, password, code); await done(); });
      form.querySelectorAll('button').forEach((b) => (b.disabled = false));
      return;
    }
    err.textContent = e.message; err.hidden = false; form.querySelectorAll('button').forEach((b) => (b.disabled = false));
  }
}
viewEl.addEventListener('submit', (e) => { if (e.target.id === 'cloud-form') { e.preventDefault(); actions['cloud-login'](); } });
viewEl.addEventListener('submit', async (e) => {
  if (e.target.id !== 'buddy-form') return;
  e.preventDefault();
  const input = document.getElementById('buddy-code'), err = document.getElementById('buddy-error');
  const code = input.value.trim().toUpperCase();
  if (code.length !== 6) { err.textContent = t('buddy.bad_code'); err.hidden = false; return; }
  try { const r = await C.buddyJoin(code); toast(t('buddy.joined', { name: r.buddy.name })); ui.inviteCode = ''; await refreshBuddies(true); render(); }
  catch (ex) { err.textContent = ex.status === 404 ? t('buddy.bad_code') : ex.status === 400 ? t('buddy.own_code') : ex.message; err.hidden = false; }
});

async function refreshSessions() {
  try { ui.sessions = await C.sessions(); if (route === 'settings') render(); } catch (_) { ui.sessions = []; }
}

/** Défi à deux : liste rafraîchie au plus toutes les 20 secondes, sans bloquer le rendu. */
async function refreshBuddies(fresh = false) {
  if (!C.isSignedIn()) { ui.buddies = []; return; }
  try {
    const before = JSON.stringify(ui.buddies);
    ui.buddies = await C.buddies({ fresh });
    if (JSON.stringify(ui.buddies) !== before && (route === 'today' || route === 'settings')) render();
  } catch (_) { /* hors ligne : on garde la dernière liste */ }
}

// Session révoquée ou expirée : l'interface repasse en mode déconnecté
document.addEventListener('pro-needed', (e) => F.openProModal(e.detail?.feature || ''));
document.addEventListener('cloud-signed-out', () => { ui.buddies = []; ui.sessions = null; ui.pushOn = false; render(); });

// Minuteur : la bannière se met à jour sans redessiner la page
document.addEventListener('timer-tick', () => {
  const span = viewEl.querySelector('.timer-banner span');
  if (F.timer.total && span) span.textContent = `${t('timer.running', { t: fmtClock(F.timer.left) })} · ${F.timer.label}`;
  else if (route === 'today' && (!!F.timer.total !== !!span)) render();
});

// ---------- Palette de commandes (Ctrl+K) ----------

function openPalette() {
  const pal = document.getElementById('palette');
  if (pal.open) return;
  const s = st();
  const vacation = S.currentVacation(s);
  const cmds = [
    ...NAV.map((n, i) => ({ label: t('palette.goto', { page: t(n.key) }), ic: n.ic, hint: String(i + 1), run: () => go(n.id) })),
    { label: t('palette.new_habit'), ic: 'plus', hint: 'N', run: () => F.openHabitModal() },
    { label: t('palette.new_task'), ic: 'plus', hint: 'T', run: () => F.openTaskModal() },
    { label: t('review.title'), ic: 'sparkle', run: () => go('review') },
    { label: t('year.share'), ic: 'share', run: () => { go('year'); setTimeout(() => year && shareYear(), 900); } },
    { label: t('palette.timer'), ic: 'timer', run: () => F.openTimerModal(null, 25) },
    { label: t('palette.export'), ic: 'download', run: B.exportJSON },
    { label: t('palette.theme'), ic: 'moon', run: () => { s.settings.theme = resolvedTheme() === 'dark' ? 'light' : 'dark'; S.save(); applyTheme(); if (route === 'settings') render(); } },
    { label: t(vacation ? 'palette.vacation_off' : 'palette.vacation_on'), ic: 'plane', run: () => { S.setVacation(!vacation); S.commit(); toast(t(vacation ? 'settings.vacation_off' : 'settings.vacation_on')); } },
    { label: t(s.settings.motion ? 'palette.motion_off' : 'palette.motion_on'), ic: 'grid', run: () => { s.settings.motion = !s.settings.motion; S.commit(); scene ? scene.setMotion(s.settings.motion) : startScene(); } },
    { label: t('prg.title'), ic: 'gift', run: () => go('programs') },
    ...s.routines.map((r) => ({ label: r.name, group: t('routine.title'), ic: 'play', run: () => F.openRoutinePlayer(r) })),
    ...s.habits.filter((h) => !h.archived).map((h) => ({ label: h.name, group: t('palette.habit'), ic: 'repeat', run: () => go(`habit/${h.id}`) })),
    ...s.tasks.map((x) => ({ label: x.title, group: x.status === 'done' ? t('palette.task_done') : t('palette.task'), ic: 'list', run: () => F.openTaskModal(x) })),
  ];
  pal.innerHTML = `
    <div class="palette-card">
      <label class="pal-input">${icon('search')}<input placeholder="${t('palette.ph')}" aria-label="${t('common.search')}"></label>
      <ul class="pal-list" role="listbox"></ul>
      <footer class="pal-foot"><span><kbd>↑</kbd><kbd>↓</kbd> ${t('palette.nav')}</span><span><kbd>${t('palette.enter')}</kbd> ${t('palette.open')}</span><span><kbd>${t('settings.sc_esc')}</kbd> ${t('palette.close')}</span></footer>
    </div>`;
  const input = pal.querySelector('input');
  const list = pal.querySelector('ul');
  let sel = 0, items = [];
  const draw = () => {
    const q = norm(input.value.trim());
    items = cmds.filter((c) => !q || norm(`${c.label} ${c.group || ''}`).includes(q)).slice(0, 14);
    sel = Math.max(0, Math.min(sel, items.length - 1));
    list.innerHTML = items.map((c, i) => `
      <li class="${i === sel ? 'sel' : ''}" data-i="${i}" role="option" aria-selected="${i === sel}">
        <span class="pal-ic">${icon(c.ic)}</span><span class="pal-label">${esc(c.label)}</span>
        ${c.group ? `<small>${c.group}</small>` : ''}${c.hint ? `<kbd>${c.hint}</kbd>` : ''}
      </li>`).join('') || `<li class="pal-empty">${t('palette.empty')}</li>`;
    list.querySelector('.sel')?.scrollIntoView({ block: 'nearest' });
  };
  const run = (i) => {
    const c = items[i];
    if (!c) return;
    pal.close();
    c.run();
  };
  input.addEventListener('input', () => { sel = 0; draw(); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { sel = (sel + 1) % Math.max(1, items.length); draw(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { sel = (sel - 1 + items.length) % Math.max(1, items.length); draw(); e.preventDefault(); }
    else if (e.key === 'Enter') { e.preventDefault(); run(sel); }
  });
  list.addEventListener('click', (e) => {
    const li = e.target.closest('li[data-i]');
    if (li) run(Number(li.dataset.i));
  });
  pal.onclick = (e) => { if (e.target === pal) pal.close(); };
  draw();
  pal.showModal();
  input.focus();
}

// ---------- Raccourcis clavier ----------

document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    if (!document.body.classList.contains('onboarding')) openPalette();
    return;
  }
  const typing = e.target.closest('input, textarea, select, [contenteditable]');
  const dialogOpen = document.querySelector('dialog[open]');
  if (typing || dialogOpen || e.ctrlKey || e.metaKey || e.altKey || document.body.classList.contains('onboarding')) return;
  const key = e.key.toLowerCase();
  if (key === 'n') { e.preventDefault(); F.openHabitModal(); }
  else if (key === 't') { e.preventDefault(); F.openTaskModal(); }
  else if (key === '/') { e.preventDefault(); openPalette(); }
  else if (/^[1-6]$/.test(key)) go(NAV[Number(key) - 1].id);
});

// Clic sur le fond sombre d'une fenêtre = fermer
document.getElementById('modal').addEventListener('click', (e) => {
  if (e.target.id === 'modal') e.target.close();
});

// ---------- Introduction animée (à chaque ouverture) : une journée qui se valide ----------

function splash() {
  const el = document.getElementById('splash');
  if (!el) return;
  const s = st();
  // Installed apps should open directly to the dashboard, not replay the intro.
  if (V.needsOnboarding(s) || matchMedia('(display-mode: standalone)').matches || navigator.standalone === true) { el.remove(); return; }
  document.body.classList.add('introducing');
  setMood('calm');
  const stage = document.getElementById('splash-stage');
  const skip = document.getElementById('splash-skip');
  document.getElementById('splash-dots')?.remove();
  const active = s.habits.filter((h) => !h.archived);
  const names = (active.length >= 3 ? active : [{ name: t('tpl.water') }, { name: t('tpl.walk') }, { name: t('tpl.read') }]).slice(0, 3).map((h) => h.name);
  const best = active.map((h) => L.currentStreak(h)).sort((a, b) => b - a)[0] || 11;
  const fast = prefersReducedMotion();
  const demoHtml = `
    <div class="demo">
      <h2 class="demo-title"><span class="demo-t1">${t('intro.s1')}</span><span class="demo-t2">${t('intro.vote')}</span></h2>
      <div class="demo-card">
        <div class="demo-head"><b>${t('nav.today')}</b><span class="demo-streak">${icon('flame')}<em id="demo-streak">${best}</em> ${t('intro.days')}</span></div>
        <div class="segbar demo-seg"><i></i><i></i><i></i></div>
        ${names.map((n, i) => `<div class="demo-row" style="--d:${0.9 + i * 0.75}s"><i class="tick" style="--c:${['#6fc3c9', '#8fbf8a', '#b39ddb'][i]}"></i><span>${esc(n)}</span><button class="check" tabindex="-1" aria-hidden="true"><svg class="seal" viewBox="0 0 40 40"><circle cx="20" cy="20" r="18"/></svg>${icon('check')}</button></div>`).join('')}
        <div class="demo-done">${icon('sun')}${t('today.complete')} · +25 XP</div>
      </div>
      <p class="demo-by"><small>${t('intro.by')}</small><b>Ziad El Alami</b></p>
    </div>`;
  // Phase 1 : le logo bat une fois (tracé de l'arc, battement, halo), le nom lettre par lettre.
  stage.innerHTML = `
    <div class="demo-logo" aria-label="Momentum">
      <svg viewBox="0 0 64 64" aria-hidden="true"><circle class="ring" cx="32" cy="32" r="17" fill="none" stroke-width="5"/><circle class="glow" cx="32" cy="32" r="26"/><path class="arc" d="M32 15a17 17 0 1 1-16.2 22.2" fill="none" stroke-width="5" stroke-linecap="round"/></svg>
      <span class="w">${[...'Momentum'].map((c, i) => `<span style="--i:${i}">${c}</span>`).join('')}</span>
    </div>`;
  skip.textContent = t('intro.skip');
  let closed = false;
  const timers = [];
  const close = () => { if (closed) return; closed = true; timers.forEach(clearTimeout); el.classList.add('out'); setMood('normal'); setTimeout(() => { el.remove(); document.body.classList.remove('introducing'); }, 550); };
  skip.addEventListener('click', close);
  stage.addEventListener('click', close);
  if (fast) { el.classList.add('fast'); stage.innerHTML = demoHtml; timers.push(setTimeout(close, 1200)); return; }
  const at = (ms, fn) => timers.push(setTimeout(fn, ms));
  // Phase 2 (après le logo) : la journée se valide.
  const LOGO = 2300;
  at(1300, () => setMood('wake')); // le battement du logo lance l'onde dans la vague
  at(LOGO - 350, () => stage.querySelector('.demo-logo').classList.add('leave'));
  at(LOGO, () => {
    stage.innerHTML = demoHtml;
    const rows = stage.querySelectorAll('.demo-row');
    const segs = stage.querySelectorAll('.demo-seg i');
    rows.forEach((row, i) => at(900 + i * 700, () => { row.classList.add('on'); segs[i].classList.add('on'); }));
    at(3100, () => {
      const n = document.getElementById('demo-streak');
      n.textContent = best + 1;
      n.classList.add('bump');
      stage.querySelector('.demo-card').classList.add('complete');
      stage.querySelector('.demo-title').classList.add('swap');
    });
    at(4300, () => stage.querySelector('.demo').classList.add('signed'));
    at(6200, close);
  });
}

// ---------- Démarrage ----------

// Première visite (rien d'enregistré, pas installée, pas venue de la vitrine) : la présentation d'abord.
if (V.needsOnboarding(st()) && !st().settings.onboarded && !sessionStorage.getItem('momentum:intro')
    && !matchMedia('(display-mode: standalone)').matches && navigator.standalone !== true) {
  sessionStorage.setItem('momentum:intro', '1');
  location.replace('./index.html');
}

applyTheme();
document.body.classList.toggle('one-hand', !!st().settings.oneHand);
handleLaunchParams();
checkRewards(true);
render();
splash();
startScene();
initPWA();
startReminders();
startErrorReports();
B.dailySnapshot();
B.autoSync('start');
C.autoCloud('start');
C.pushSubscription().then((s) => { ui.pushOn = !!s; }).catch(() => {});
if (C.isSignedIn()) C.checkServerCoach().then(() => { if (route === 'review') render(); });
refreshBuddies();
setInterval(() => { if (!document.hidden && C.isSignedIn()) refreshBuddies(); }, 150000);
if (st().settings.notify && permission() !== 'granted') { st().settings.notify = false; S.save(); }

// Mise à jour à minuit (ou à l'heure de début de journée) si la page reste ouverte
let dayKey = dateKey(today());
setInterval(() => {
  if (dateKey(today()) !== dayKey) {
    dayKey = dateKey(today());
    B.dailySnapshot();
    render();
  }
}, 60_000);
