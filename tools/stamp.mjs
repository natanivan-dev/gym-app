// Lists the app's files in sw.js and stamps it with a hash of their content, so phones notice every new version.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs'; import { createHash } from 'node:crypto';
const root = new URL('../', import.meta.url), files = ['index.html', 'manifest.webmanifest', ...['css', 'js', 'fonts', 'icons'].flatMap(d => readdirSync(new URL(d, root)).filter(f => !f.endsWith('.txt')).sort().map(f => `${d}/${f}`))];
const hash = createHash('sha256'); for (const f of files) hash.update(f).update(readFileSync(new URL(f, root)));
const sw = new URL('sw.js', root), old = readFileSync(sw, 'utf8'); hash.update(old.replace(/^const (VERSION|FILES).*$/gm, ''));
const v = hash.digest('hex').slice(0, 10);
const now = old.replace(/^const VERSION.*$/m, `const VERSION = '${v}';`).replace(/^const FILES.*$/m, `const FILES = ${JSON.stringify(files)};`);
if (process.argv.includes('--check')) { if (now !== old) { console.error('sw.js is out of date: run npm run stamp'); process.exit(1); } } else writeFileSync(sw, now);
console.log(v, files.length, 'files');
