// 사용법: node tools/check-precache.mjs
// sw.js의 APP_FILES와 실제 앱 파일(루트의 html/css/webmanifest/svg, icons/, js/)을 비교한다.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const sw = readFileSync(join(root, 'sw.js'), 'utf8');
const list = [...sw.match(/const APP_FILES = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map(m => m[1]);
const listed = new Set(list.filter(f => f !== './').map(f => f.replace(/^\.\//, '')));

const walk = (dir) => readdirSync(join(root, dir)).flatMap(n => {
  const rel = dir ? `${dir}/${n}` : n;
  return statSync(join(root, rel)).isDirectory() ? walk(rel) : [rel];
});
const onDisk = [
  ...readdirSync(root).filter(n => /\.(html|css|webmanifest|svg)$/.test(n)),
  ...walk('icons'), ...walk('js'),
];
const missing = onDisk.filter(f => !listed.has(f));
const extra = [...listed].filter(f => !onDisk.includes(f));
console.log(`precache ${listed.size + 1}개(./ 포함), 앱 파일 ${onDisk.length}개`);
if (missing.length) console.log('목록에 없음:', missing);
if (extra.length) console.log('디스크에 없음:', extra);
if (!list.includes('./')) console.log("'./' 없음");
process.exit(missing.length || extra.length ? 1 : 0);
