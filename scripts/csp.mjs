import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const sha = (s) => "'sha256-" + createHash('sha256').update(s).digest('base64') + "'";
const inlineHashes = (html) => [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => sha(m[1]));
const styleHashes = (html) => [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => sha(m[1]));
const base = (scripts, connect, styles = [], fonts = '') => [
  "default-src 'self'",
  `script-src 'self' ${scripts.join(' ')}`,
  `style-src 'self' ${styles.join(' ')}`.trim(), "style-src-attr 'unsafe-inline'",
  "img-src 'self' data: blob:", `font-src 'self' ${fonts}`.trim(), "media-src 'self' blob:",
  `connect-src 'self' ${connect}`,
  "worker-src 'self'", "manifest-src 'self'", "object-src 'none'", "base-uri 'none'", "form-action 'self'",
].join('; ');
for (const [file, connect] of [
  ['app.html', 'https://momentum-cloud.onrender.com https://api.github.com https://gist.githubusercontent.com https://api.anthropic.com http://localhost:* http://127.0.0.1:*'],
  ['index.html', ''],
]) {
  let html = readFileSync(new URL('../' + file, import.meta.url), 'utf8').replace(/\n\s*<meta http-equiv="Content-Security-Policy"[^>]*>/, '');
  const csp = base(inlineHashes(html), connect, file === 'index.html' ? [...styleHashes(html), 'https://fonts.googleapis.com'] : [], file === 'index.html' ? 'https://fonts.gstatic.com' : '').replace(/ +;/g, ';').replace(/\s+'self'\s*;/g, " 'self';");
  html = html.replace('<meta charset="utf-8">', `<meta charset="utf-8">\n  <meta http-equiv="Content-Security-Policy" content="${csp}">`);
  writeFileSync(new URL('../' + file, import.meta.url), html);
  console.log(file, '→', inlineHashes(html).length, 'inline script hash(es)');
}
