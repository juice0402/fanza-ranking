// 作品ページ・トップの「次のページへの棚」（site/src/lib/more-shelves.js）のテスト。実行: node tests/test_more_shelves.mjs
import * as M from '../site/src/lib/more-shelves.js';

let pass = 0, fail = 0;
const check = (name, cond, detail = '') => {
  if (cond) { pass++; console.log('  ✅ ' + name); }
  else { fail++; console.log('  ❌ ' + name + (detail ? '  → ' + detail : '')); }
};

const today = '2026-12-02';
const mk = (cid, o = {}) => ({ cid, title: `作品${cid}`, actress: ['A'], genres: [], dateKey: '2026-11-01', vr: false, popAll: null, popNew: null, ...o });
const items = [
  mk('cur', { popAll: 1 }),
  mk('s1', { popAll: 5 }), mk('s2', { popAll: 2 }), mk('s3', { actress: ['B'], popAll: 3 }),
  mk('school', { popAll: 1, genres: ['女子校生'] }),
  mk('jk', { popAll: 1, title: '制服の放課後' }),
  mk('c1', { actress: ['C'], popAll: 10 }), mk('c2', { actress: ['C'], popAll: 11 }), mk('c3', { actress: ['C'], popAll: 12 }), mk('c4', { actress: ['C'], popAll: 13 }),
  mk('v1', { actress: ['A'], vr: true, popAll: 7 }), mk('v2', { actress: ['A'], vr: true, popAll: 4 }), mk('vfuture', { actress: ['A'], vr: true, dateKey: '2026-12-20' }),
  mk('vs', { actress: ['D'], vr: true, popAll: 8 }),
  mk('future', { dateKey: '2026-12-10' }),
];
const camps = [{ title: '30％OFF', end: '2026-12-08 23:59' }, { title: '厳選！ビデオ100円セール', end: '2026-12-03 23:59' }, { title: '終わった', end: '2026-11-30 23:59' }];
const on = (k, price, listPrice) => ({ k, price, listPrice });
const sale = {
  date: today, campaigns: camps,
  byCid: new Map([
    ['s1', on(0, 350, 500)], ['s2', on(0, 210, 300)], ['s3', on(0, 210, 300)], ['school', on(0, 100, 300)], ['jk', on(1, 100, 300)],
    ['c1', on(1, 100, 500)], ['c2', on(1, 100, 500)], ['c3', on(1, 110, 500)], ['c4', on(2, 100, 500)],
    ['vs', on(0, 980, 1400)], ['future', on(1, 100, 500)], ['cur', on(1, 100, 500)],
  ]),
};
const cur = items[0];

console.log('■ 出演者のセール中の作品');
const cs = M.castSaleShelf(cur, items, sale, today);
check('この作品と学生を思わせる作品（ジャンル・タイトル）を除き、人気の順', cs && cs.name === 'A' && cs.items.map((i) => i.cid).join() === 's2,s1', JSON.stringify(cs?.items.map((i) => i.cid)));
check('出演者の順に見て、セール中の作品がある最初の人', M.castSaleShelf(mk('x', { actress: ['Z', 'B'] }), items, sale, today)?.name === 'B');
check('除く作品（exclude）・セールが無い人は null', M.castSaleShelf(cur, items, sale, today, { exclude: new Set(['s1', 's2']) }) === null && M.castSaleShelf(mk('x', { actress: ['Z'] }), items, sale, today) === null);
check('セールの値段が棚の作品に付く（sale.price）', cs.items[0].sale.price === 210);

console.log('■ 100円のセール');
const cheap = M.cheapSaleShelf(items, sale, today, { item: cur });
check('110円以下・終わったセール・発売前・この作品・学生の作品は入らない（c1・c2・c3 の3本で「100円」）', cheap && cheap.kind === '100' && cheap.items.map((i) => i.cid).join() === 'c1,c2,c3' && cheap.total === 3, JSON.stringify(cheap));
const cheap300 = M.cheapSaleShelf(items, sale, today, { item: cur, exclude: new Set(['c1']) });
check('100円が3本に足りなければ「300円以下」（4本あっても3本＝段をそろえる）', cheap300 && cheap300.kind === '300' && cheap300.items.map((i) => i.cid).join() === 's2,s3,c2' && cheap300.total === 4, JSON.stringify(cheap300?.items.map((i) => i.cid)));
check('どちらも足りなければ null', M.cheapSaleShelf(items, sale, today, { exclude: new Set(['c1', 'c2', 's2', 's3']) }) === null);

console.log('■ VR');
const groupOf = (n) => ({ items: items.filter((i) => i.actress.includes(n)) });
const vr = M.vrShelf(cur, groupOf, items, sale, today);
check('出演者の発売済みの VR 作品を人気の順に（発売前は入れない）', vr && vr.kind === 'cast' && vr.name === 'A' && vr.items.map((i) => i.cid).join() === 'v2,v1', JSON.stringify(vr));
const vr2 = M.vrShelf(mk('x', { actress: ['C'] }), groupOf, items, sale, today);
check('出演者の VR 作品が無ければ、セール中の VR 作品', vr2 && vr2.kind === 'sale' && vr2.items.map((i) => i.cid).join() === 'vs', JSON.stringify(vr2));
check('どちらも無ければ null', M.vrShelf(mk('x', { actress: ['C'] }), groupOf, items, { ...sale, byCid: new Map() }, '2026-12-03') === null);

console.log('■ トップの VR の入口');
const addDays = (d, n) => { const t = new Date(d + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const vrItems = [mk('a1', { vr: true, popAll: 3, dateKey: '2026-11-20' }), mk('a2', { vr: true, popAll: 1, dateKey: '2026-11-20' }), mk('a3', { vr: true, popAll: 2, dateKey: '2026-11-20' }), mk('a4', { vr: true, popAll: 4, dateKey: '2026-11-20', genres: ['制服'] }), mk('old', { vr: true, popAll: 1, dateKey: '2026-10-01' }), mk('nopop', { vr: true })];
const vrSale = { date: today, campaigns: camps, byCid: new Map([['a1', on(0, 980, 1400)], ['a2', on(0, 980, 1400)], ['a3', on(0, 980, 1400)], ['a4', on(0, 980, 1400)]]) };
const tv = M.topVrShelf(vrItems, vrItems, vrSale, today, addDays);
check('セール中の VR 作品が3本以上なら、それを人気の順に（学生の作品は除く）', tv && tv.kind === 'sale' && tv.items.map((i) => i.cid).join() === 'a2,a3,a1', JSON.stringify(tv));
const tv2 = M.topVrShelf(vrItems, vrItems, { ...vrSale, byCid: new Map() }, today, addDays);
check('セールが少なければ、最近30日の VR 作品を人気の順に（順位の無い作品・古い作品・学生の作品は除く）', tv2 && tv2.kind === 'new' && tv2.items.map((i) => i.cid).join() === 'a2,a3,a1', JSON.stringify(tv2));
check('どちらも3本に足りなければ null', M.topVrShelf([], vrItems.slice(0, 2), { ...vrSale, byCid: new Map() }, today, addDays) === null);

console.log('■ 棚の本数');
check('6本以上は6本・3〜5本は3本・2本以下はそのまま', [1, 2, 3, 4, 5, 6, 7, 9].map((n) => M.fitRow(Array.from({ length: n }, (_, k) => k)).length).join() === '1,2,3,3,3,6,6,6');

console.log('■ 作品の下の1行');
check('「◯%OFF・◯円」・値段が無ければ空', M.saleNote({ sale: { price: 210, listPrice: 300 } }) === '30%OFF・210円' && M.saleNote({ sale: { price: null } }) === '' && M.saleNote({}) === '');

console.log(`\n${fail ? '❌' : '✅'} ${pass}件成功 / ${fail}件失敗`);
if (fail) process.exit(1);
