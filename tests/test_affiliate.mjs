// DMM のリンクのアフィリエイトIDを、ページの種類で分ける部品（site/src/lib/affiliate.js）のテスト。実行: node tests/test_affiliate.mjs
import fs from 'node:fs';
import vm from 'node:vm';
import * as A from '../site/src/lib/affiliate.js';
import { FLOOR_KEYS } from '../site/src/lib/floors.js';

let pass = 0, fail = 0;
const check = (name, cond, detail = '') => {
  if (cond) { pass++; console.log('  ✅ ' + name); }
  else { fail++; console.log('  ❌ ' + name + (detail ? '  → ' + detail : '')); }
};

console.log('■ ページの住所 → IDの末尾');
const want = {
  '/': '991',
  '/sale/': '994', '/sale/10yen/': '994', '/sale/ending/': '994', '/sale/abc/': '994', '/doujin/sale/': '994', '/vr/sale/': '994', '/amateur/sale/x/': '994',
  '/item/ssis00001/': '992', '/w/ssis00001/': '992',
  '/actress/': '993', '/actress/fd7fdff272/': '993', '/actress/nenpyo/': '993',
  '/vr/': '995', '/vr/item/x/': '995', '/vr/w/x/': '995', '/vr/ranking/': '995',
  '/doujin/': '996', '/doujin/item/d_1/': '996', '/doujin/comic/': '996',
  '/game/': '997', '/anime/item/x/': '997', '/amateur/': '997', '/cinema/': '997', '/comic/': '997', '/photo/w/x/': '997',
  '/yomimono/': '998', '/yomimono/vr/': '998', '/weekly/': '998', '/weekly/2026-11-23/': '998', '/month/2026-11/': '998',
  '/ranking/': '999', '/ranking/review/': '999',
  '/search/': '990', '/maker/abc/': '990', '/series/x/': '990', '/label/x/': '990', '/tag/x/': '990', '/archive/1/': '990', '/calendar/': '990', '/favorites/': '990', '/hinban/': '990', '/404': '990', '/event/': '990', '/about/': '990',
  '/salesman/': '990', '/items/': '990', '/vrx/': '990',
};
const bad = Object.entries(want).filter(([p, s]) => A.afSuffixFor(p) !== s).map(([p, s]) => `${p}=${A.afSuffixFor(p)}（${s}のはず）`);
check('住所ごとの末尾が表のとおり', !bad.length, bad.join(' / '));
check('売り場は全部どれかの種類（VR・同人・ほか）に入る', FLOOR_KEYS.every((k) => A.afSuffixFor(`/${k}/`) !== '990'), FLOOR_KEYS.join());
const suffixes = [...A.AF_KINDS.map((k) => k.suffix), A.AF_OTHER.suffix];
check('末尾は 990〜999 の中で、重ならない', suffixes.every((s) => /^99[0-9]$/.test(s)) && new Set(suffixes).size === suffixes.length, suffixes.join());

console.log('■ dist の中の場所 → 住所');
check('index.html → /・item/abc/index.html → /item/abc/・404.html → /404・Windows の区切り', A.pagePathOfFile('index.html') === '/' && A.pagePathOfFile('item/abc/index.html') === '/item/abc/'
  && A.pagePathOfFile('404.html') === '/404' && A.pagePathOfFile('sale\\10yen\\index.html') === '/sale/10yen/');

console.log('■ HTMLの書きかえ');
const html = '<!DOCTYPE html><html lang="ja"><body><a href="https://al.fanza.co.jp/?lurl=x&amp;af_id=juice0402-990&amp;ch=api">a</a>'
  + '<a href="https://al.fanza.co.jp/?lurl=y&af_id=juice0402-990">b</a><a href="https://al.fanza.co.jp/?af_id=juice0402-004">c</a>'
  + '<a href="https://al.fanza.co.jp/?af_id=juice0402-9901">d</a><p>af_id=juice0402-990</p></body></html>';
const out = A.rewriteAfIds(html, '992');
check('末尾 990 のリンクを全部その種類の末尾にする（&amp; の形も）', (out.match(/af_id=juice0402-992/g) || []).length === 3 && !/af_id=juice0402-990(?![0-9])/.test(out), out);
check('ほかの末尾（手で作ったリンクの 004）と、990 で始まる長い末尾はさわらない', out.includes('af_id=juice0402-004') && out.includes('af_id=juice0402-9901'));
check('<html> に data-af を付ける（1回だけ・2回かけても同じ）', out.includes('<html data-af="992" lang="ja">') && A.rewriteAfIds(out, '992') === out);
check('990（そのほか）はリンクはそのまま・data-af="990"', A.rewriteAfIds(html, '990') === html.replace('<html', '<html data-af="990"'));
check('変な末尾は 990 として扱う', A.rewriteAfIds(html, '123') === html.replace('<html', '<html data-af="990"') && A.rewriteAfIds(html, undefined).includes('data-af="990"'));

console.log('■ ブラウザで作るリンク（作品検索・女優検索）');
for (const file of ['search.js', 'actress-search.js']) {
  const source = fs.readFileSync(new URL(`../site/public/${file}`, import.meta.url), 'utf-8');
  const run = (af) => {
    const sandbox = { module: { exports: {} } };
    if (af !== null) sandbox.document = { documentElement: { getAttribute: (k) => (k === 'data-af' ? af : null) } };
    vm.runInNewContext(source, sandbox);
    return sandbox.module.exports;
  };
  const u = 'https://al.fanza.co.jp/?lurl=x&af_id=juice0402-990&ch=api';
  check(`${file}: <html data-af> の末尾にする・付いていなければ・変な値ならそのまま・空はそのまま`, run('993').afUrl(u) === u.replace('-990', '-993')
    && run(null).afUrl(u) === u && run('12').afUrl(u) === u && run('993').afUrl('') === '' && run('993').afUrl('https://al.fanza.co.jp/?af_id=juice0402-004') === 'https://al.fanza.co.jp/?af_id=juice0402-004');
  check(`${file}: FANZA のリンクを作る所で afUrl を通す`, (source.match(/afUrl\(safeUrl\(/g) || []).length === 2);
}

console.log('■ ビルドの最後の書きかえにつながっている');
const integ = fs.readFileSync(new URL('../site/src/integrations/phrase-breaks.js', import.meta.url), 'utf-8');
check('phrase-breaks.js が phraseDirectory に rewriteAfIds を渡す', integ.includes('(html, rel) => rewriteAfIds(html, afSuffixFor(pagePathOfFile(rel)))'));
const docs = fs.readFileSync(new URL('../docs/architecture.md', import.meta.url), 'utf-8');
check('docs/architecture.md に割り当ての表（末尾ごとの1行）がある', suffixes.every((s) => docs.includes(`| ${s} |`)), suffixes.filter((s) => !docs.includes(`| ${s} |`)).join());

console.log(`\n${fail ? '❌' : '✅'} ${pass}件成功 / ${fail}件失敗`);
if (fail) process.exit(1);
