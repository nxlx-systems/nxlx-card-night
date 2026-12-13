// Static checks: versions match, every listed file exists, the storage prefix and cache name are in place,
// every script parses, and each game on the shelf has a file and a test. Run with: node tests/static.mjs
import { readFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => readFileSync(join(root, f), 'utf8');
const problems = [];
const check = (ok, message) => { if (!ok) problems.push(message); };

const info = JSON.parse(read('version.json'));
const app = read('app.js');
const appVersion = Number((app.match(/APP_VERSION = (\d+)/) || [])[1]);
check(Number.isInteger(info.version) && info.version > 0, 'version.json needs a whole version number');
check(appVersion === info.version, `APP_VERSION in app.js (${appVersion}) must equal version.json (${info.version})`);
check(typeof info.notes === 'string' && info.notes.length > 0, 'version.json needs a notes line');
check(Array.isArray(info.files) && info.files.includes('index.html'), 'version.json files must list index.html');
for (const f of info.files || []) check(existsSync(join(root, f)), `listed file is missing: ${f}`);
check(!(info.files || []).includes('sw.js'), 'sw.js must not be in the file list');
for (const id of info.games || []) {
  check((info.files || []).includes(`games/${id}.js`), `game ${id} is on the shelf but games/${id}.js is not in the file list`);
  check(existsSync(join(root, 'tests', `${id}.test.mjs`)), `game ${id} has no scoring test`);
}
check(app.includes("PREFIX = 'nxcn.'"), "the storage prefix 'nxcn.' must stay in app.js");
check(!/phase10/i.test(app), 'app.js must never touch Phase 10 Scorekeeper keys');
const sw = read('sw.js');
check(sw.includes("CACHE = 'nxcn-app'"), "sw.js must keep the cache name 'nxcn-app'");
check(!/caches\.delete|caches\.keys/.test(sw), 'sw.js must not remove caches (other NXLX apps share this address)');
const manifest = JSON.parse(read('manifest.webmanifest'));
check(manifest.name && manifest.start_url && Array.isArray(manifest.icons) && manifest.icons.length >= 2, 'manifest needs a name, start_url and icons');
for (const icon of manifest.icons || []) check(existsSync(join(root, icon.src)), `manifest icon is missing: ${icon.src}`);
const changelog = read('CHANGELOG.md');
check(changelog.includes(`## Version ${info.version}`), `CHANGELOG.md needs a "## Version ${info.version}" heading`);
for (const f of ['app.js', 'sw.js', ...(info.files || []).filter((x) => x.endsWith('.js'))]) {
  try { execFileSync(process.execPath, ['--check', join(root, f)], { stdio: 'pipe' }); }
  catch (err) { problems.push(`${f} does not parse: ${String(err.stderr).split('\n')[0]}`); }
}
const scripts = ['app.js', 'sw.js', ...(info.files || []).filter((x) => x.endsWith('.js'))];
for (const f of new Set(scripts)) {
  const src = read(f);
  check(!/innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\(|new Function/.test(src), `${f} must build the page with textContent only`);
  if (f !== 'app.js') check(!/localStorage|sessionStorage|indexedDB/.test(src), `${f} must not touch storage; saving goes through the shell`);
  if (f !== 'sw.js' && f !== 'app.js') check(!/\bcaches\b/.test(src), `${f} must not touch caches`);
  check(!/caches\.(delete|keys)/.test(src), `${f} must never remove or list caches (other NXLX apps share this address)`);
  if (f === 'app.js') check(!/caches\.open\((?!CACHE_NAME\))/.test(src) && src.includes("CACHE_NAME = 'nxcn-app'"), 'app.js may only open its own cache, nxcn-app');
}
check(new Set(info.files).size === info.files.length, 'version.json files has a duplicate');
for (const f of info.files || []) check(!/^([a-z]+:|\/|\.\.)/i.test(f), `file paths must be relative and inside the app: ${f}`);
const html = read('index.html');
for (const m of html.matchAll(/(?:src|href)="([^"#:]+)"/g)) check(info.files.includes(m[1]), `index.html uses ${m[1]} but version.json files does not list it`);
for (const icon of manifest.icons || []) check(info.files.includes(icon.src), `manifest icon ${icon.src} is not in version.json files`);
check(!/cache\.put\(\s*'\.\/'/.test(sw), "sw.js must not store './' (the start page is always answered from index.html)");
check(/src="app\.js"/.test(html) && /href="app\.css"/.test(html), 'index.html must load app.js and app.css');

if (problems.length) { console.error('Static checks failed:\n- ' + problems.join('\n- ')); process.exit(1); }
console.log(`Static checks passed (version ${info.version}, ${info.files.length} files, games: ${info.games.join(', ')}).`);
