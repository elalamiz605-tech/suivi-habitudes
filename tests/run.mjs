// Contrôles automatiques de l'app (aucun build) : syntaxe, traductions, pages sans erreur, accessibilité.
// Lancement : npm test   (nécessite Chromium : npx playwright install chromium)
import { readFileSync, readdirSync, createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { execFileSync } from 'node:child_process';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = join(fileURLToPath(import.meta.url), '..', '..');
const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const AXE = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');

let failed = 0;
const ok = (msg) => console.log(`  ✓ ${msg}`);
const fail = (msg) => { failed++; console.log(`  ✗ ${msg}`); };
const section = (t) => console.log(`\n${t}`);

// ---------- 1. Syntaxe ----------
section('Syntaxe des modules');
const jsFiles = readdirSync(join(ROOT, 'js')).filter((f) => f.endsWith('.js')).map((f) => join(ROOT, 'js', f)).concat(join(ROOT, 'sw.js'));
for (const f of jsFiles) {
  try { execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' }); } catch (e) { fail(`${f.replace(ROOT, '')} : ${String(e.stderr).split('\n').slice(0, 3).join(' ')}`); }
}
if (!failed) ok(`${jsFiles.length} fichiers`);

// ---------- Mini serveur statique ----------
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.txt': 'text/plain' };
const server = createServer((req, res) => {
  let p = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
  let file = join(ROOT, p);
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
  if (!file.startsWith(ROOT) || !existsSync(file)) { res.writeHead(404); res.end('not found'); return; }
  res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream' });
  createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM, args: ['--no-sandbox'] } : {});

async function newPage(opts = {}) {
  const ctx = await browser.newContext({ ...devices['iPhone 13'], locale: 'fr-FR', serviceWorkers: 'block', ...opts });
  ctx.setDefaultTimeout(10000);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR|favicon/.test(m.text())) errors.push('console: ' + m.text().slice(0, 160)); });
  return { page, ctx, errors };
}

async function startApp(page, lang = 'fr') {
  await page.goto(`${BASE}/app.html`, { waitUntil: 'load' });
  await page.evaluate(() => { localStorage.clear(); sessionStorage.setItem('momentum:intro', '1'); });
  await page.goto(`${BASE}/app.html#/today`, { waitUntil: 'load' });
  await page.waitForTimeout(400);
  await page.selectOption('#ob-lang', lang);
  await page.fill('#ob-name', 'Test');
  await page.click('[data-action=ob-start]');
  await page.waitForTimeout(400);
  await page.click('#splash-skip').catch(() => {});
}

// ---------- 2. Traductions ----------
section('Traductions (fr, es, en, ar)');
{
  const { page, ctx, errors } = await newPage();
  await startApp(page);
  const used = new Set();
  for (const f of jsFiles) for (const m of readFileSync(f, 'utf8').matchAll(/\bt\(\s*'([a-z0-9_.]+)'/g)) used.add(m[1]);
  const missing = await page.evaluate(async (keys) => {
    const i18n = await import('./js/i18n.js');
    const out = {};
    for (const l of ['fr', 'es', 'en', 'ar']) { i18n.setLang(l); out[l] = keys.filter((k) => { const v = i18n.t(k); return !v || v === k; }); }
    return out;
  }, [...used]);
  for (const [l, keys] of Object.entries(missing)) keys.length ? fail(`${l} : ${keys.length} clés manquantes, ex. ${keys.slice(0, 5).join(', ')}`) : ok(`${l} : ${used.size} clés présentes`);
  errors.length && fail('erreurs : ' + errors.join(' | '));
  await ctx.close();
}

// ---------- 3 + 4. Pages et accessibilité ----------
const AXE_OPTS = { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } };
const report = (label, violations) => {
  const bad = violations.filter((v) => ['critical', 'serious'].includes(v.impact));
  if (!bad.length) { ok(label); return; }
  fail(`${label} : ${bad.length} problème(s)`);
  for (const v of bad.slice(0, 6)) console.log(`      - [${v.impact}] ${v.id} : ${v.help} (${v.nodes.length}) ex. ${v.nodes[0].target.join(' ')}`);
};
const runAxe = async (page) => { await page.evaluate(AXE); return (await page.evaluate((o) => window.axe.run(document, o), AXE_OPTS)).violations; };

for (const theme of ['dark', 'light']) {
  section(`Pages de l'app, thème ${theme}`);
  const { page, ctx, errors } = await newPage({ colorScheme: theme });
  await startApp(page);
  await page.evaluate(async (th) => {
    const S = await import('./js/store.js');
    const demo = S.demoState();
    S.replaceState(demo, { silent: true });
    S.store.state.settings.theme = th; S.store.state.settings.onboarded = true; S.store.state.settings.motion = false; S.save();
  }, theme);
  await page.reload({ waitUntil: 'load' }); await page.click('#splash-skip').catch(() => {});
  for (const route of ['today', 'habits', 'tasks', 'stats', 'year', 'review', 'settings']) {
    errors.length = 0;
    await page.goto(`${BASE}/app.html#/${route}`, { waitUntil: 'load' });
    await page.click('#splash-skip').catch(() => {});
    await page.waitForTimeout(900);
    const h = await page.locator('h1').count();
    if (!h) fail(`#/${route} : aucune page affichée`);
    if (errors.length) fail(`#/${route} : erreurs JS ${errors.join(' | ')}`);
    report(`#/${route}`, await runAxe(page));
  }
  // fenêtres
  for (const [label, js] of [
    ['fenêtre Pro', "(await import('./js/forms.js')).openProModal()"],
    ['fenêtre nouvelle habitude', "(await import('./js/forms.js')).openHabitModal()"],
    ['fenêtre nouvelle tâche', "(await import('./js/forms.js')).openTaskModal()"],
    ['fenêtre règle si/alors', "(await import('./js/forms.js')).openRuleModal()"],
  ]) {
    await page.goto(`${BASE}/app.html#/settings`, { waitUntil: 'load' }); await page.click('#splash-skip').catch(() => {}); await page.waitForTimeout(500);
    await page.evaluate(`(async () => { ${js}; })()`); await page.waitForTimeout(400);
    report(label, await runAxe(page));
    await page.keyboard.press('Escape');
  }
  await ctx.close();
}

// ---------- 5. Carte « Mon jour faible » ----------
section('Carte « Mon jour faible »');
{
  const { page, ctx, errors } = await newPage();
  await startApp(page);
  const out = await page.evaluate(async () => {
    const S = await import('./js/store.js');
    const U = await import('./js/utils.js');
    const i18n = await import('./js/i18n.js');
    const K = await import('./js/weak-card.js');
    // Une habitude quotidienne, tenue tous les jours sauf le jour de la semaine d'hier : 4 fois sur 8, dont hier.
    const tday = U.today(), wd = U.weekday(U.addDays(tday, -1)), log = {};
    for (let i = 1; i <= 56; i++) { const d = U.addDays(tday, -i); if (U.weekday(d) !== wd || Math.ceil(i / 7) % 2 === 1) log[U.dateKey(d)] = 1; }
    const s = S.emptyState();
    s.habits = [S.newHabit({ name: 'Test', createdAt: U.dateKey(U.addDays(tday, -70)), log })];
    s.settings.onboarded = true;
    S.replaceState(s, { silent: true });
    const st = S.store.state, r = {};
    const d = K.weakCardData(st);
    r.found = !!d && d.weak.i === wd && Math.round(d.weak.r * 100) === 50 && Math.round(d.others * 100) === 100;
    r.pledge = !!d && !d.done && d.target === 65 && U.weekday(d.date) === wd && d.date > tday;
    K.keepPledge(st, d);
    const again = K.weakCardData(st);
    r.kept = st.settings.weakPledge.target === 65 && U.dateKey(again.date) === st.settings.weakPledge.date;
    // Le défi d'hier, tenu : la carte le fête une fois, puis repropose un défi.
    st.settings.weakPledge = { day: wd, date: U.dateKey(U.addDays(tday, -1)), target: 60 };
    const done = K.weakCardData(st);
    r.done = done.done && Math.round(done.result * 100) === 100;
    K.keepPledge(st, done);
    r.once = !K.weakCardData(st).done;
    // Le dessin, dans les quatre langues : l'arc orange est bien là, le fond reste graphite.
    r.draw = {};
    for (const l of ['fr', 'es', 'en', 'ar']) {
      i18n.setLang(l);
      const c = K.drawWeakCard(document.createElement('canvas'), done, 'momentum-habits.com');
      const px = (x, y) => [...c.getContext('2d').getImageData(x, y, 1, 1).data];
      const arc = px(808, 676), bg = px(540, 1850);
      r.draw[l] = c.width === 1080 && c.height === 1920 && arc[0] > 180 && arc[2] < 140 && bg[0] < 40 && bg[1] < 40;
    }
    return r;
  });
  for (const [k, label] of [['found', 'jour faible et chiffres'], ['pledge', 'défi proposé'], ['kept', 'défi retenu après partage'], ['done', 'défi tenu reconnu'], ['once', 'défi tenu fêté une seule fois']]) out[k] ? ok(label) : fail(label);
  for (const [l, good] of Object.entries(out.draw)) good ? ok(`dessin ${l}`) : fail(`dessin ${l}`);
  // Le bouton de partage apparaît dans l'analyse de la semaine.
  await page.evaluate(async () => { (await import('./js/i18n.js')).setLang('fr'); });
  await page.goto(`${BASE}/app.html#/stats`, { waitUntil: 'load' }); await page.click('#splash-skip').catch(() => {}); await page.waitForTimeout(600);
  (await page.locator('[data-action=share-weak]').count()) === 1 ? ok('bouton de partage sur les statistiques') : fail('bouton de partage absent des statistiques');
  errors.length && fail('erreurs : ' + errors.join(' | '));
  await ctx.close();
}

section('Page d\'accueil');
{
  const { page, ctx, errors } = await newPage({ viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false, userAgent: undefined });
  await page.goto(`${BASE}/index.html`, { waitUntil: 'load' });
  await page.waitForTimeout(1500);
  errors.length ? fail('erreurs : ' + errors.join(' | ')) : ok('chargement sans erreur');
  report('accessibilité', await runAxe(page));
  await ctx.close();
}

await browser.close();
server.close();
console.log(failed ? `\n${failed} échec(s)` : '\nTout est vert');
process.exit(failed ? 1 : 0);
