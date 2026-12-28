// サイトの部品（site/src/lib/items.js）のテスト。実行: node tests/test_items.mjs
import * as L from '../site/src/lib/items.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import vm from 'node:vm';
import { assetUrl } from '../site/src/lib/assets.js';
import * as A from '../site/src/lib/assets.js';

let pass = 0, fail = 0;
const check = (name, cond, detail = '') => {
  if (cond) { pass++; console.log('  ✅ ' + name); }
  else { fail++; console.log('  ❌ ' + name + (detail ? '  → ' + detail : '')); }
};

console.log('■ 日付');
// UTC 2026-10-01 15:30 = 日本時間 2026-10-02 00:30
check('日本時間の日付またぎ(UTC 15:30 → 翌日)', L.jstToday(Date.UTC(2026, 9, 1, 15, 30)) === '2026-10-02', L.jstToday(Date.UTC(2026, 9, 1, 15, 30)));
check('UTC 14:59 はまだ前日', L.jstToday(Date.UTC(2026, 9, 1, 14, 59)) === '2026-10-01');
check('曜日: 2026-10-02 は金', L.dateParts('2026-10-02').wd === '金', L.dateParts('2026-10-02').wd);
check('曜日: 2026-11-22 は日', L.dateParts('2026-11-22').wd === '日', L.dateParts('2026-11-22').wd);
check('曜日: 2026-01-01 は木', L.dateParts('2026-01-01').wd === '木');
check('日付の日本語表記', L.formatDateJp('2026-11-02') === '2026年11月2日');
check('日数の差(月またぎ)', L.daysBetween('2026-10-02', '2026-09-30') === 2);
check('日数の差(年またぎ)', L.daysBetween('2027-01-01', '2026-12-31') === 1);

console.log('\n■ 整形・分類');
const raw = JSON.parse(fs.readFileSync(new URL('./fixtures/items.json', import.meta.url), 'utf-8'));
const items = L.normalizeItems(raw);
check('壊れたデータ(cid無し/日付不正/タイトル無し/重複)を除外', items.length === raw.length - 4, `${items.length} / ${raw.length}`);
check('配列でない入力でも落ちない', L.normalizeItems(null).length === 0 && L.normalizeItems({}).length === 0);
check('足りない項目に既定値', items.every((i) => Array.isArray(i.actress) && Array.isArray(i.sample_images) && typeof i.comment === 'string'));
check('AI判定(comment_kind)', items.some((i) => i.isAi) && items.some((i) => !i.isAi));
check('Claude が仕上げたコメント（comment_kind: claude）も、文章のコメントとして扱う。知らない種類は定型文の扱い', L.normalizeItems([{ cid: 'k1', title: 't', date: '2026-10-01', comment_kind: 'claude', comment: 'x' }, { cid: 'k2', title: 't', date: '2026-10-01', comment_kind: 'template', comment: 'x' }, { cid: 'k3', title: 't', date: '2026-10-01', comment_kind: '???', comment: 'x' }]).map((i) => i.isAi).join() === 'true,false,false');
const byCid = Object.fromEntries(items.map((i) => [i.cid, i]));
check('更新日(updated): 正しい日付はそのまま', /^\d{4}-\d{2}-\d{2}$/.test(byCid.smp0001.updated) && byCid.smp0001.updated === raw[0].updated, byCid.smp0001.updated);
check('更新日(updated): 無い作品は空（sitemapに載せない）', byCid.smp0003.updated === '' && byCid.smp0004.updated === '');
check('更新日(updated): 壊れた値（「昨日」）も空', byCid.smp0005.updated === '', byCid.smp0005.updated);
check('更新日(updated): すべて文字列（空か日付）', items.every((i) => i.updated === '' || /^\d{4}-\d{2}-\d{2}$/.test(i.updated)));

console.log('\n■ サンプル動画のURL・URLの安全確認');
const mv = L.normalizeItems([
  { cid: 'mv1', title: 't', date: '2026-10-01', sample_movie: 'https://www.dmm.co.jp/litevideo/-/part/=/cid=mv1/size=476_306/' },
  { cid: 'mv2', title: 't', date: '2026-10-01', sample_movie: 'http://www.dmm.co.jp/litevideo/x/' },
  { cid: 'mv3', title: 't', date: '2026-10-01', sample_movie: 'https://evil.example/x' },
  { cid: 'mv4', title: 't', date: '2026-10-01', sample_movie: 'javascript:alert(1)' },
  { cid: 'mv5', title: 't', date: '2026-10-01', sample_movie: 'https://dmm.co.jp.evil.example/x' },
  { cid: 'mv6', title: 't', date: '2026-10-01' },
  { cid: 'mv7', title: 't', date: '2026-10-01', sample_movie: 123 },
]);
const mvBy = Object.fromEntries(mv.map((i) => [i.cid, i.sample_movie]));
check('動画のURL: FANZA(DMM)の https はそのまま', mvBy.mv1 === 'https://www.dmm.co.jp/litevideo/-/part/=/cid=mv1/size=476_306/', mvBy.mv1);
check('動画のURL: http は https に直す', mvBy.mv2 === 'https://www.dmm.co.jp/litevideo/x/', mvBy.mv2);
check('動画のURL: 他のサイト・javascript:・似せたホスト名は空', mvBy.mv3 === '' && mvBy.mv4 === '' && mvBy.mv5 === '', JSON.stringify(mvBy));
check('動画のURL: 無い・文字列でない値でも落ちず、空', mvBy.mv6 === '' && mvBy.mv7 === '');
check('safeHttpsUrl: 複数のホストを指定でき、サブドメインも通る', L.safeHttpsUrl('https://al.fanza.co.jp/?x=1', ['fanza.co.jp', 'dmm.co.jp']) === 'https://al.fanza.co.jp/?x=1' && L.safeHttpsUrl('https://notfanza.co.jp/', ['fanza.co.jp']) === '');

const today = '2026-10-02';
const { released, upcoming } = L.splitByRelease(items, today);
check('発売済み: 新しい順', released.every((x, i, a) => i === 0 || a[i - 1].dateKey >= x.dateKey));
check('予約: 近い順', upcoming.every((x, i, a) => i === 0 || a[i - 1].dateKey <= x.dateKey));
check('当日発売は「発売済み」', released.some((i) => i.dateKey === today));
check('翌日発売は「予約」', upcoming.some((i) => i.dateKey === '2026-10-03'));
check('発売済み+予約=全件', released.length + upcoming.length === items.length);

const groups = L.groupByDate(released);
check('日付ごとのまとめ: 日付が重複しない', new Set(groups.map((g) => g.dateKey)).size === groups.length);
check('日付ごとのまとめ: 件数の合計が一致', groups.reduce((n, g) => n + g.items.length, 0) === released.length);
check('空でも落ちない', L.groupByDate([]).length === 0);

check('シール: 当日=new', L.statusOf({ dateKey: '2026-10-02' }, today) === 'new');
check('シール: 6日前=new', L.statusOf({ dateKey: '2026-09-26' }, today) === 'new');
check('シール: 7日前=なし', L.statusOf({ dateKey: '2026-09-25' }, today) === '');
check('シール: 翌日=wait', L.statusOf({ dateKey: '2026-10-03' }, today) === 'wait');

console.log('\n■ 関連作品・ページ送り');
const base = items.find((i) => i.actress.length && i.actress[0] === '佐藤みお');
const rel = L.relatedItems(base, items, 8);
check('関連: 自分自身を含まない', !rel.some((r) => r.cid === base.cid));
check('関連: 重複なし', new Set(rel.map((r) => r.cid)).size === rel.length);
check('関連: 同じ出演者が先頭', rel.length > 0 && rel[0].actress.includes('佐藤みお'));
check('関連: 上限を守る', L.relatedItems(base, items, 2).length <= 2);
check('関連: メーカー不明どうしを関連にしない', L.relatedItems({ cid: 'x', actress: [], maker: '不明' }, items, 8).length === 0);
check('ページ数: 0件でも1ページ', L.archivePageCount(0) === 1);
check('ページ数: 30件=1, 31件=2', L.archivePageCount(30) === 1 && L.archivePageCount(31) === 2);
check('ページ番号の窓', JSON.stringify(L.pageWindow(10, 20)) === JSON.stringify([1, '…', 8, 9, 10, 11, 12, '…', 20]), JSON.stringify(L.pageWindow(10, 20)));
check('ページ番号: 全部表示できる少なさ', JSON.stringify(L.pageWindow(1, 3)) === JSON.stringify([1, 2, 3]));

console.log('\n■ sitemap / メタ情報');
const xml = L.buildSitemap(['/', '/item/a&b/']);
check('sitemap: 文字列だけでも作れる（lastmodなし）', !xml.includes('<lastmod>'));
const xml2 = L.buildSitemap([
  { path: '/', lastmod: '2026-10-03' },
  { path: '/item/x/', lastmod: '' },
  { path: '/item/y/', lastmod: '昨日' },
  { path: '/item/z/', lastmod: '2026-10-3' },
  { path: '/item/w/' },
], undefined, '');
const xml3 = L.buildSitemap([
  { path: '/old/', lastmod: '2026-10-03' },
  { path: '/new/', lastmod: '2026-11-01' },
  { path: '/none/', lastmod: '' },
]);
check('sitemap: 正式な住所にした日（SITE_URL_SINCE）より古い lastmod は、その日にそろえる', xml3.includes(`/old/</loc><lastmod>${L.SITE_URL_SINCE}</lastmod>`) && L.SITE_URL_SINCE === '2026-10-27', xml3);
check('sitemap: それより新しい lastmod はそのまま・無いものは無いまま', xml3.includes('/new/</loc><lastmod>2026-11-01</lastmod>') && xml3.includes('/none/</loc></url>'), xml3);
check('sitemap: 正しい日付だけ lastmod を出す', (xml2.match(/<lastmod>/g) || []).length === 1 && xml2.includes('<loc>https://av-sale-guide.com/</loc><lastmod>2026-10-03</lastmod></url>'), xml2);
check('sitemap: 日付が空・壊れていても、そのページ自体は載せる', ['/item/x/', '/item/y/', '/item/z/', '/item/w/'].every((p) => xml2.includes(`<loc>https://av-sale-guide.com${p}</loc></url>`)), xml2);
check('isDay: 形の判定', L.isDay('2026-10-03') && !L.isDay('2026-10-3') && !L.isDay('') && !L.isDay(undefined) && !L.isDay('2026-10-03 00:00:00'));
const lm = (list, t) => L.listLastmod(list.map((x) => ({ dateKey: '2000-01-01', updated: '', ...x })), t);
check('一覧の更新日: updated の一番新しい日', lm([{ updated: '2026-10-01' }, { updated: '2026-10-03' }, { updated: '2026-10-02' }], '2026-10-05') === '2026-10-03');
check('一覧の更新日: 発売日を迎えた日も数える（予約→発売中の切り替わり）', lm([{ updated: '2026-10-01', dateKey: '2026-10-04' }], '2026-10-05') === '2026-10-04');
check('一覧の更新日: まだ先の発売日は数えない', lm([{ updated: '2026-10-01', dateKey: '2026-10-09' }], '2026-10-05') === '2026-10-01');
check('一覧の更新日: 発売日当日は数える', lm([{ updated: '', dateKey: '2026-10-05' }], '2026-10-05') === '2026-10-05');
check('一覧の更新日: 分からないとき・空のときは空', lm([], '2026-10-05') === '' && L.listLastmod([{ dateKey: '2026-10-09', updated: '' }], '2026-10-05') === '');
check('一覧の更新日: 壊れた日付は無視', lm([{ updated: '昨日' }, { updated: '2026-10-02' }], '2026-10-05') === '2026-10-02');
check('sitemap: XMLの記号をエスケープ', xml.includes('/item/a&amp;b/') && !xml.includes('a&b'));
check('sitemap: 絶対URL', xml.includes('<loc>https://av-sale-guide.com/</loc>'));
check('sitemap: 宣言とurlset', xml.startsWith('<?xml version="1.0"') && xml.includes('<urlset'));
const robotsTxt = L.buildRobots();
check('robots.txt: 全体を許可し、sitemapの場所を案内', robotsTxt.includes('User-agent: *') && robotsTxt.includes('Allow: /') && robotsTxt.includes('Sitemap: https://av-sale-guide.com/sitemap.xml'), robotsTxt);
check('robots.txt: 作品検索の画面（/search/・売り場の /○○/search/）・コメントの無い作品ページ（/w/・売り場の /○○/w/）・条件つきの女優検索（/actress/?…）だけ止める',
  robotsTxt.includes('Disallow: /search/') && robotsTxt.includes('Disallow: /*/search/') && robotsTxt.includes('Disallow: /w/') && robotsTxt.includes('Disallow: /*/w/')
  && robotsTxt.split('\n').includes('Disallow: /actress/?')
  && robotsTxt.split('\n').filter((l) => l.startsWith('Disallow')).length === 5 && !robotsTxt.includes('Disallow: /item/') && !robotsTxt.split('\n').includes('Disallow: /actress/'), robotsTxt);
check('robots.txt: 指定したURLを使う', L.buildRobots('https://example.com').includes('Sitemap: https://example.com/sitemap.xml'));
const long = { ...base, title: 'あ'.repeat(200) };
check('タイトルを切り詰める', L.itemPageTitle(long).length < 80, L.itemPageTitle(long).length);
check('説明文は120字以内', L.itemPageDescription({ ...base, comment: 'い'.repeat(300) }).length <= 120);
check('作品パス', L.itemPath('abc123') === '/item/abc123/' && L.archivePath(3) === '/archive/3/');
// 案A（2026-11-10）: コメントのある作品は /item/、無い作品は /w/（robots.txt で検索エンジンに読ませない）
check('作品ページの住所: コメントがあれば /item/・無ければ（空白だけも）/w/',
  L.waitPath('abc123') === '/w/abc123/' && L.itemPagePath({ cid: 'a1', comment: 'ひとこと' }) === '/item/a1/'
  && L.itemPagePath({ cid: 'a1', comment: '' }) === '/w/a1/' && L.itemPagePath({ cid: 'a1', comment: '  ' }) === '/w/a1/' && L.itemPagePath({ cid: 'a1' }) === '/w/a1/'
  && L.hasComment({ comment: 'x' }) && !L.hasComment({ comment: ' ' }) && !L.hasComment(null));

console.log('\n■ 出演者ページ・メーカーページ');
check('形式(formats)は英数字のタグだけ', items.every((i) => i.formats.every((t) => /^[0-9A-Za-z]{1,6}$/.test(t))));
check('形式(formats): 日本語のタグは入れない', L.normalizeItems([{ cid: 'a', title: 't', date: '2026-10-01', tags: ['VR', '内容を表す言葉', '8K', 123] }])[0].formats.join() === 'VR,8K');
const slugA = L.entitySlug('花守夏歩');
check('URL用の名前: 10文字の英数字で、同じ名前なら同じ', /^[0-9a-f]{10}$/.test(slugA) && slugA === L.entitySlug('花守夏歩'), slugA);
check('URL用の名前: 違う名前なら違う（/ や 括弧を含む名前でも英数字だけ）',
  new Set(['花守夏歩', '花守夏帆', 'チキチキカマー/妄想族', '善場まみ（茉城まみ）']).size === new Set(['花守夏歩', '花守夏帆', 'チキチキカマー/妄想族', '善場まみ（茉城まみ）'].map(L.entitySlug)).size
  && ['チキチキカマー/妄想族', '善場まみ（茉城まみ）', 'a b?c#d%'].every((n) => /^[0-9a-f]{10}$/.test(L.entitySlug(n))));
const aGroups = L.groupByActress(items);
const mGroups = L.groupByMaker(items);
check('出演者グループ: 2本以上の人だけ', aGroups.length > 0 && aGroups.every((g) => g.items.length >= 2));
const mixed = L.normalizeItems([
  { cid: 's1', title: 't', date: '2026-10-01', actress: ['Solo', 'Duo'], maker: 'M1' },
  { cid: 's2', title: 't', date: '2026-10-02', actress: ['Duo'], maker: 'M1' },
  { cid: 's3', title: 't', date: '2026-10-03', actress: [], maker: 'M2' },
]);
check('出演者グループ: 作品が1本だけの人は作らない（最小本数を1にすれば作る）', L.groupByActress(mixed).map((g) => g.name).join() === 'Duo' && L.groupByActress(mixed, 1).length === 2);
check('メーカーグループ: 作品が1本だけのメーカーは作らない', L.groupByMaker(mixed).map((g) => g.name).join() === 'M1' && L.groupByMaker(mixed, 1).length === 2);
check('出演者グループ: 件数が実際の作品数と一致', aGroups.every((g) => g.items.length === items.filter((i) => i.actress.includes(g.name)).length));
check('出演者グループ: 作品は新しい順', aGroups.every((g) => g.items.every((x, i, a) => i === 0 || a[i - 1].dateKey >= x.dateKey)));
check('出演者グループ: 作品数の多い順', aGroups.every((g, i, a) => i === 0 || a[i - 1].items.length >= g.items.length));
check('出演者グループ: ページのパスと短い名前が重複しない', new Set(aGroups.map((g) => g.path)).size === aGroups.length && aGroups.every((g) => g.path === `/actress/${L.entitySlug(g.name)}/`));
check('メーカーグループ: 「不明」は作らない', !mGroups.some((g) => g.name === '不明') && !L.groupByMaker(items, 1).some((g) => g.name === '不明'));
check('メーカーグループ: 2本以上・パスは /maker/', mGroups.length > 0 && mGroups.every((g) => g.items.length >= 2 && g.path.startsWith('/maker/')));
const dup = L.normalizeItems([
  { cid: 'x1', title: 't', date: '2026-10-01', actress: ['A', 'A'], maker: 'M' },
  { cid: 'x2', title: 't', date: '2026-10-02', actress: ['A'], maker: 'M' },
  { cid: 'x3', title: 't', date: '2026-10-03', actress: [], maker: '' },
  { cid: 'x4', title: 't', date: '2026-10-04', actress: [], maker: '' },
]);
check('同じ作品に同じ名前が2回あっても1本と数える', L.groupByActress(dup)[0].items.length === 2 && L.groupByActress(dup)[0].items[0].cid === 'x2');
check('メーカーが「不明」の作品が何本あっても、「不明」のページは作らない', dup.filter((i) => i.maker === '不明').length === 2 && L.groupByMaker(dup).map((g) => g.name).join() === 'M');
const clash = L.groupItems(L.normalizeItems([
  { cid: 'c1', title: 't', date: '2026-10-01', actress: ['先に出た人'] }, { cid: 'c2', title: 't', date: '2026-10-02', actress: ['先に出た人', '同じ短い名前になった人'] },
  { cid: 'c3', title: 't', date: '2026-10-03', actress: ['同じ短い名前になった人'] },
]), (i) => i.actress, L.actressPath, 1, () => 'same');
check('別の名前が同じ短い名前になったときは、先の名前のページだけ作り、混ぜない', clash.length === 1 && clash[0].name === '先に出た人' && clash[0].items.length === 2, JSON.stringify(clash.map((g) => [g.name, g.items.length])));
check('空のデータでも落ちない', L.groupByActress([]).length === 0 && L.groupByMaker([]).length === 0);
check('名前から探す表（indexByName）', L.indexByName(aGroups).get(aGroups[0].name) === aGroups[0] && !L.indexByName(aGroups).has('いない人'));
check('形式の一覧: 重複なし・出てきた順', L.formatsOf([{ formats: ['VR', '8K'] }, { formats: ['8K', 'VR'] }]).join() === 'VR,8K');

const g0 = aGroups[0];
const sum = L.actressSummary(g0);
check('出演者の紹介文: 名前・本数・発売日の範囲が入る', sum.includes(g0.name) && sum.includes(`${g0.items.length}本`) && sum.includes('年') && sum.includes('発売日は'), sum);
const oneDay = { name: 'A', items: [{ dateKey: '2026-10-01', maker: '不明', actress: ['A'], formats: [] }, { dateKey: '2026-10-01', maker: '不明', actress: ['A'], formats: [] }] };
check('出演者の紹介文: 発売日が1日だけなら「から」を使わない・メーカー不明の文は出さない', !L.actressSummary(oneDay).includes('から') && !L.actressSummary(oneDay).includes('メーカー'), L.actressSummary(oneDay));
const manyMakers = { name: 'A', items: ['M1', 'M2', 'M3', 'M4'].map((m) => ({ dateKey: '2026-10-01', maker: m, actress: ['A'], formats: ['VR'] })) };
check('出演者の紹介文: メーカーは3つまで＋「ほか」・形式を書く', /M1、M2、M3ほか/.test(L.actressSummary(manyMakers)) && !L.actressSummary(manyMakers).includes('M4') && L.actressSummary(manyMakers).includes('VRの作品を含みます'), L.actressSummary(manyMakers));
const mg = mGroups[0];
check('メーカーの紹介文: 名前・本数が入る', L.makerSummary(mg).includes(mg.name) && L.makerSummary(mg).includes(`${mg.items.length}本`), L.makerSummary(mg));
check('紹介文に作品タイトルを含めない', aGroups.every((g) => !g.items.some((i) => L.actressSummary(g).includes(i.title))) && mGroups.every((g) => !g.items.some((i) => L.makerSummary(g).includes(i.title))));
check('ページのタイトル・説明文の長さ', L.actressPageTitle({ name: 'あ'.repeat(100), items: [{ dateKey: '2026-12-01' }, { dateKey: '2026-01-01' }] }, '2026-10-06').length < 70 && L.summaryDescription('い'.repeat(300)).length <= 120 && L.makerPageTitle(mg).includes(`${mg.items.length}本`));
check('出演者のページのタイトル: 年月（ビルドの日）・予約の作品があるときだけ「予約」・本数',
  L.actressPageTitle({ name: '架空ゆめか', items: [{ dateKey: '2026-10-17' }, { dateKey: '2026-09-01' }] }, '2026-10-06').startsWith('架空ゆめかの新作・予約・出演作品一覧【2026年10月】（2本）')
  && L.actressPageTitle({ name: '架空ゆめか', items: [{ dateKey: '2026-09-01' }] }, '2026-10-06').startsWith('架空ゆめかの新作・出演作品一覧【2026年10月】（1本）')
  && L.actressPageTitle({ name: '架空ゆめか', items: [{ dateKey: '2026-09-01' }] }).startsWith('架空ゆめかの新作・出演作品一覧（1本）')
  && L.actressPageTitle({ name: '架空ゆめか', items: [{ dateKey: '2026-09-01' }] }, '2026-10-06', true, true).startsWith('架空ゆめかのプロフィール・新作・出演作品一覧と年表【2026年10月】（1本）'));
check('メーカーのページのタイトル: 女優のページと同じ形（年月・予約があるときだけ「予約」・本数）',
  L.makerPageTitle({ name: '架空メーカー', items: [{ dateKey: '2026-10-17' }, { dateKey: '2026-09-01' }] }, '2026-10-06').startsWith('架空メーカーの新作・予約・作品一覧【2026年10月】（2本）｜')
  && L.makerPageTitle({ name: '架空メーカー', items: [{ dateKey: '2026-09-01' }] }, '2026-10-06').startsWith('架空メーカーの新作・作品一覧【2026年10月】（1本）｜')
  && L.makerPageTitle({ name: '架空メーカー', items: [{ dateKey: '2026-09-01' }] }).startsWith('架空メーカーの新作・作品一覧（1本）｜')
  && L.makerPageTitle({ name: 'め'.repeat(100), items: [{ dateKey: '2026-12-01' }] }, '2026-10-06').length < 70);
check('出演者・メーカーのページの説明文: 次の新作の発売日・セール中の本数と最大の割引を先に（120文字まで・作品タイトルは入れない）',
  L.entityDescription('紹介文です。', { next: { dateKey: '2026-10-17', title: '作品のタイトル' }, saleCount: 3, maxOff: 50 }) === '次の新作は10月17日発売。いまセール中の作品が3本（最大50%OFF）。紹介文です。'
  && L.entityDescription('紹介文です。') === '紹介文です。' && L.entityDescription('あ'.repeat(300), { saleCount: 1 }).length <= 120
  && !L.entityDescription('紹介文', { next: { dateKey: '2026-10-17', title: '作品のタイトル' } }).includes('作品のタイトル'));

check('発売日の幅の短い形: 同じ年は月日・同じ日は1日・年をまたぐと年月（日付の無い作品は数えない）',
  L.shortSpan([{ dateKey: '2026-10-20' }, { dateKey: '2026-10-03' }]) === '10月3日〜10月20日' && L.shortSpan([{ dateKey: '2026-10-03' }]) === '10月3日'
  && L.shortSpan([{ dateKey: '2025-05-09' }, { dateKey: '2026-10-17' }, { dateKey: '' }]) === '2025年5月〜2026年10月' && L.shortSpan([]) === '');

console.log('\n■ 構造化データ（JSON-LD）');
const bc = L.breadcrumbLd([{ name: 'トップ', path: '/' }, { name: 'メーカー一覧', path: '/maker/' }, { name: 'A', path: '/maker/abc/' }]);
check('パンくず: 種類と順番（1から）', bc['@type'] === 'BreadcrumbList' && bc['@context'] === 'https://schema.org' && bc.itemListElement.map((e) => e.position).join() === '1,2,3');
check('パンくず: URLは絶対URL', bc.itemListElement.every((e) => e.item.startsWith('https://av-sale-guide.com/')) && bc.itemListElement[2].item === 'https://av-sale-guide.com/maker/abc/');
check('パンくず: 指定したURLを使う', L.breadcrumbLd([{ name: 'a', path: '/x/' }], 'https://example.com').itemListElement[0].item === 'https://example.com/x/');
const ws = L.websiteLd();
check('サイト情報: 名前・URL・言語', ws['@type'] === 'WebSite' && ws.name === L.SITE_NAME && ws.url === 'https://av-sale-guide.com/' && ws.inLanguage === 'ja');
const evil = { name: '</script><script>alert(1)</script>& ' };
const script = L.jsonLdScript(evil);
check('JSON-LD: ページを壊す記号（</script> など）を置き換える', !script.includes('<') && !script.includes('>') && !script.includes('&') && !script.includes(' '), script);
check('JSON-LD: 置き換えても、読み戻すと元のデータと同じ', JSON.stringify(JSON.parse(script)) === JSON.stringify(evil));

console.log('\n■ 発売日ごとの本数（一覧が途中で切れても、その日の全部の本数を出す）');
const dayItems = L.normalizeItems(Array.from({ length: 5 }, (_, i) => ({ cid: `d${i}`, title: 't', date: i < 3 ? '2026-10-03' : '2026-10-02' })));
const totalsAll = L.countByDate(dayItems);
check('日ごとの本数', totalsAll.get('2026-10-03') === 3 && totalsAll.get('2026-10-02') === 2 && totalsAll.size === 2);
const cut = L.groupByDate(dayItems.slice(0, 4), totalsAll);
check('途中で切れた日（見えているのは1本）でも、total はその日の全部の数', cut.map((g) => `${g.items.length}/${g.total}`).join() === '3/3,1/2', cut.map((g) => `${g.items.length}/${g.total}`).join());
check('totals を渡さなければ、見えている数が total', L.groupByDate(dayItems).map((g) => g.total).join() === '3,2');
check('totals に無い日は、見えている数', L.groupByDate(dayItems, new Map()).map((g) => g.total).join() === '3,2');

console.log('\n■ URLの安全確認・文字の切り方');
const urlItem = L.normalizeItems([{
  cid: 'u1', title: 't', date: '2026-10-01',
  url: 'javascript:alert(1)', image_url: 'data:text/html,<b>x</b>',
  sample_images: ['https://pics.dmm.co.jp/a.jpg', 'http://pics.dmm.co.jp/b.jpg', 'https://evil.example/c.jpg', 'javascript:alert(2)', 'https://evil.com\\@dmm.co.jp/d.jpg', 'https://dmm.co.jp:x@evil.com/e.jpg', 42, null],
}])[0];
check('作品のリンク・画像: javascript: や data: は空にする', urlItem.url === '' && urlItem.image_url === '');
check('サンプル画像: DMMのhttpsだけ残す（httpはhttpsに直す・他のサイト・javascript:・ブラウザと解釈がずれるURL・数字やnullは除く）', urlItem.sample_images.join() === 'https://pics.dmm.co.jp/a.jpg,https://pics.dmm.co.jp/b.jpg', urlItem.sample_images.join());
const okItem = L.normalizeItems([{ cid: 'u2', title: 't', date: '2026-10-01', url: 'https://al.fanza.co.jp/?lurl=https%3A%2F%2Fvideo.dmm.co.jp%2Fav%2Fcontent%2F%3Fid%3Dx&af_id=a-990', image_url: 'https://pics.dmm.co.jp/digital/video/x/xpl.jpg' }])[0];
check('本物の形のアフィリエイトURL（al.fanza.co.jp）・画像URL（pics.dmm.co.jp）は通る', okItem.url.startsWith('https://al.fanza.co.jp/?lurl=') && okItem.image_url === 'https://pics.dmm.co.jp/digital/video/x/xpl.jpg');
check('作品のリンクに他のサイトのURLは通さない', L.normalizeItems([{ cid: 'u3', title: 't', date: '2026-10-01', url: 'https://evil.example/?x=fanza.co.jp' }])[0].url === '');
const hasLone = (str) => /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/.test(str);
check('絵の説明の文字（alt）: 作品名。60字ちょうどはそのまま・こえたら60字で「…」・文節の区切り（U+200B）は入れない（issue #344）',
  L.workAlt('あ'.repeat(60)) === 'あ'.repeat(60) && L.workAlt('あ'.repeat(61)) === 'あ'.repeat(59) + '…' && L.workAlt('見本\u200b作品') === '見本作品' && L.workAlt(undefined) === '');
// 画面のスクリプトの workAlt は、items.js と同じ答え（ファイルごとに同じ形で書いてある）
for (const f of ['search', 'floor-search', 'favorites', 'gacha', 'recent']) {
  const src = fs.readFileSync(new URL(`../site/public/${f}.js`, import.meta.url), 'utf-8');
  const fn = src.match(/function workAlt\(title\) \{[\s\S]*?\n  \}/)?.[0];
  const run = fn ? vm.runInNewContext(`(${fn})`) : () => null;
  check(`絵の説明の文字（alt）: ${f}.js の workAlt も同じ・空の alt を付けない`, ['', '見本\u200b作品', 'あ'.repeat(60), 'い'.repeat(80), '😀'.repeat(61)].every((t) => run(t) === L.workAlt(t)) && !src.includes("img.alt = ''"));
}
check('文字を切る: 絵文字（2つ分の文字）の途中で切らない', !hasLone(L.truncate('あ'.repeat(42) + '😀' + 'い'.repeat(10), 44)), JSON.stringify(L.truncate('あ'.repeat(42) + '😀' + 'い'.repeat(10), 44)));
check('文字を切る: 「𠮷」の途中でも切らない・文字数は見た目の文字数で数える', L.truncate('𠮷'.repeat(10), 5) === '𠮷𠮷𠮷𠮷…' && L.truncate('𠮷𠮷', 2) === '𠮷𠮷');
check('文字を切る: 短ければそのまま・長ければ max 文字（…を含む）', L.truncate('abc', 5) === 'abc' && L.truncate('abcdef', 4) === 'abc…' && L.truncate(null, 3) === '');

console.log('\n■ VR作品の判定（「VR作品を隠す」・検索の除外に使う）');
check('タイトルの【VR】で判定（【VR】【8K】のように複数の括弧でも）', L.isVrWork({ title: '【VR】テスト' }) && L.isVrWork({ title: '【8K】【VR】テスト' }) && L.isVrWork({ title: '【VR】【8K】テスト' }));
check('形式タグ（VR・8KVR）で判定', L.isVrWork({ formats: ['VR'] }) && L.isVrWork({ formats: ['8K', '8KVR'] }));
check('ジャンル（VR専用・ハイクオリティVR・8KVR）で判定。予約でタイトルが紛らわしくても、ジャンルが載れば分かる', ['VR専用', 'ハイクオリティVR', '8KVR'].every((g) => L.isVrWork({ title: 'ふつうのタイトル', genres: ['中出し', g] })));
check('VRではない作品は false（8K・4K・NTR・タイトル本文の「VR」は、括弧書きでなければ数えない）', !L.isVrWork({ title: '【8K】テスト', formats: ['8K'], genres: ['4K', 'ハイビジョン', 'NTR'] }) && !L.isVrWork({ title: 'VRのような体験の人妻', genres: [] }) && !L.isVrWork({}) && !L.isVrWork());
const vrItems = L.normalizeItems([
  { cid: 'v1', title: '【VR】テスト', date: '2026-10-01', tags: ['VR'] },
  { cid: 'v2', title: 'ふつう', date: '2026-10-01', genres: ['VR専用'] },
  { cid: 'v3', title: 'ふつう', date: '2026-10-01', genres: ['中出し'], tags: ['8K'] },
]);
check('normalizeItems が vr を付ける（タイトル・ジャンル・どちらでもVR、VRでなければ false）', vrItems.map((i) => i.vr).join() === 'true,true,false', vrItems.map((i) => i.vr).join());
check('一覧の1マスの目印（filterAttrs）: VR作品だけ data-vr が付く', L.filterAttrs(vrItems[0])['data-vr'] === 'true' && !('data-vr' in L.filterAttrs(vrItems[2])));
check('単体作品: ジャンル「単体作品」があれば単体。ジャンルがまだ無い作品は、出演者が1人なら単体', L.isSoloWork({ genres: ['単体作品', '巨乳'], actress: ['花子', '月子'] }) && !L.isSoloWork({ genres: ['企画'], actress: ['花子'] }) && L.isSoloWork({ genres: [], actress: ['花子'] }) && !L.isSoloWork({ genres: [], actress: ['花子', '月子'] }) && !L.isSoloWork({}));
const soloItem = L.normalizeItems([{ cid: 's1', title: 'T', date: '2026-10-01', actress: ['花子'], genres: ['単体作品'] }])[0];
check('一覧の1マスの目印（filterAttrs）: 単体作品に data-solo。VR作品のページ（vr: false）でも、単体の印は付く', soloItem.solo === true && L.filterAttrs(soloItem)['data-solo'] === 'true' && L.filterAttrs({ ...soloItem, vr: true }, { vr: false })['data-solo'] === 'true' && !('data-vr' in L.filterAttrs({ ...soloItem, vr: true }, { vr: false })));

console.log('\n■ 小さな表紙（ps.jpg）と、スクリプトのURLの印（読み込みを軽くする）');
check('smallImage: DMMの表紙（…pl.jpg）は、表紙だけの小さな画像（…ps.jpg）に', L.smallImage('https://pics.dmm.co.jp/digital/video/abc00001/abc00001pl.jpg') === 'https://pics.dmm.co.jp/digital/video/abc00001/abc00001ps.jpg' && L.smallImage('https://pics.dmm.co.jp/mono/movie/adult/x/xpl.jpg') === 'https://pics.dmm.co.jp/mono/movie/adult/x/xps.jpg');
check('smallImage: DMM以外・pl.jpg でないもの・空は、そのまま', L.smallImage('https://example.net/apl.jpg') === 'https://example.net/apl.jpg' && L.smallImage('https://pics.dmm.co.jp/digital/video/a/a-1.jpg') === 'https://pics.dmm.co.jp/digital/video/a/a-1.jpg' && L.smallImage('') === '' && L.smallImage(undefined) === '');
check('小さな画像が無いときは、大きい画像に戻す（onerror。2回目は隠す）', /ps\\\.jpg\$/.test(L.SMALL_IMG_ONERROR) && L.SMALL_IMG_ONERROR.includes("'pl.jpg'") && L.SMALL_IMG_ONERROR.includes("visibility='hidden'") && !L.SMALL_IMG_ONERROR.includes('"'));
const shapeOf = (w, h) => { const got = []; new Function(L.COVER_SHAPE_ONLOAD).call({ naturalWidth: w, naturalHeight: h, classList: { add: (c) => got.push(c) } }); return got.join(); };
check('パッケージ画像の形: 見開き（800×533〜540・800×565 など）はそのまま、見開きでない形（VRなどの横長 800×500/600/450・800×516・正方形・表紙だけの縦長 563×800）には印 is-flat（2026-10-07）', ['800x538', '800x540', '800x536', '800x533', '800x565', '800x587'].every((s) => shapeOf(...s.split('x').map(Number)) === '') && ['800x500', '800x600', '800x450', '800x516', '500x500', '563x800', '90x122'].every((s) => shapeOf(...s.split('x').map(Number)) === 'is-flat'), [shapeOf(800, 538), shapeOf(563, 800)]);
check('パッケージ画像の形: 大きさが分からないとき（0）は印を付けない・属性に入れても壊れない（" < > & を使わない）', shapeOf(0, 0) === '' && shapeOf(800, 0) === 'is-flat' && !/["<>&]/.test(L.COVER_SHAPE_ONLOAD));

console.log('\n■ シリーズ・レーベル（2026-10-07 から保存）');
const withSeries = L.normalizeItems([
  { cid: 's1', title: 'T', date: '2026-10-01', series_id: 223790, series: ' unfinished  VR ', label_id: 25739, label: 'SODVR' },
  { cid: 's2', title: 'T', date: '2026-10-01', series_id: 0, series: '', label_id: 99999, label: '----' },
  { cid: 's3', title: 'T', date: '2026-10-01' },
]);
check('シリーズ・レーベルは { id, name }（名前の空白をそろえる）。無い・「----」・id 99999 は null（get_new_releases.py の clean_entry と同じ）',
  JSON.stringify(withSeries[0].series) === '{"id":223790,"name":"unfinished VR"}' && JSON.stringify(withSeries[0].label) === '{"id":25739,"name":"SODVR"}'
  && withSeries[1].series === null && withSeries[1].label === null && withSeries[2].series === null && withSeries[2].label === null);
check('entryOf: id が数字でない・0以下・名前が空なら null', L.entryOf('x', 'a') === null && L.entryOf(-1, 'a') === null && L.entryOf(3, ' ') === null && JSON.stringify(L.entryOf('12', 'a')) === '{"id":12,"name":"a"}');

console.log('\n■ スマホのサムネ（軽い画像。components/Thumb.astro。2026-10-07。2026-10-09 に「少し粗すぎた」で、縮めて返す版の幅300・幅200に）');
const PL = 'https://pics.dmm.co.jp/digital/video/abc00001/abc00001pl.jpg';
const PS = PL.replace('pl.jpg', 'ps.jpg');
const PT = PL.replace('pl.jpg', 'pt.jpg');
const AWS = 'https://awsimgsrc.dmm.co.jp/pics_dig/';
const PS300 = AWS + 'digital/video/abc00001/abc00001ps.jpg?w=300&q=75';
const PS200 = AWS + 'digital/video/abc00001/abc00001ps.jpg?w=200&q=75';
const GL = 'https://pics.dmm.co.jp/digital/pcgame/brand_0001/brand_0001pl.jpg';
const GS = GL.replace('pl.jpg', 'ps.jpg');
const DL = 'https://pics.dmm.co.jp/digital/comic/d_000001/d_000001pl.jpg';
const SL = 'https://pics.dmm.co.jp/digital/video/abc00001/abc00001jp-3.jpg'; // サンプル画像（切りかえない）
check('スマホの幅は1つ（THUMB_MEDIA。スマホの縦向き）', L.THUMB_MEDIA === '(max-width: 480px)');
check('resizedImage: pics.dmm.co.jp の画像を、同じ道すじの縮めて返す版（幅・画質75）に。DMM以外・空はそのまま',
  L.resizedImage(PL, 300) === AWS + 'digital/video/abc00001/abc00001pl.jpg?w=300&q=75' && L.resizedImage(DL, 240) === AWS + 'digital/comic/d_000001/d_000001pl.jpg?w=240&q=75'
  && L.resizedImage('https://example.net/apl.jpg', 300) === 'https://example.net/apl.jpg' && L.resizedImage('', 300) === '' && L.resizedImage(PL + '?x=1', 300) === PL + '?x=1');
check('tinyImage: 動画の …pl.jpg・…ps.jpg は、表紙を幅200に縮めた版。ゲームは表紙 ps。DMM以外・サンプル画像・空はそのまま',
  L.tinyImage(PL) === PS200 && L.tinyImage(PS) === PS200 && L.tinyImage(GL) === GS && L.tinyImage(GS) === GS && L.tinyImage(PT) === PT
  && L.tinyImage('https://example.net/apl.jpg') === 'https://example.net/apl.jpg' && L.tinyImage(SL) === SL && L.tinyImage('') === '' && L.tinyImage(undefined) === '');
check('cardImage: 動画は表紙を幅300に・ゲームはパッケージを幅300に（表紙だけの版が小さいため）', L.cardImage(PL) === PS300 && L.cardImage(GL) === AWS + 'digital/pcgame/brand_0001/brand_0001pl.jpg?w=300&q=75');
const ts = (u, k) => JSON.stringify(L.thumbSources(u, k));
check('thumbSources: 作品カード・TOP3（card）＝ふだんパッケージ・スマホは表紙の幅300（表紙だけ）', ts(PL, 'card') === JSON.stringify({ src: PL, small: PS300, cover: true }) && ts(PL) === ts(PL, 'card'));
check('thumbSources: ゲームのカード＝スマホはパッケージの幅300（表紙だけではないので、切り出しはパソコンと同じ）', ts(GL, 'card') === JSON.stringify({ src: GL, small: AWS + 'digital/pcgame/brand_0001/brand_0001pl.jpg?w=300&q=75', cover: false }));
check('thumbSources: 小さな表紙（tiny）＝ふだん ps・スマホは幅200（索引の ps から作っても同じ）。ゲームは切りかえない（ps のまま）', ts(PL, 'tiny') === JSON.stringify({ src: PS, small: PS200, cover: true }) && ts(PS, 'tiny') === JSON.stringify({ src: PS, small: PS200, cover: true }) && L.thumbSources(GL, 'tiny').small === GS && L.thumbSources(GL, 'tiny').src === GS);
check('thumbSources: 人気のジャンル（genre）＝ふだんパッケージ・スマホは幅200', ts(PL, 'genre') === JSON.stringify({ src: PL, small: PS200, cover: true }));
check('thumbSources: FANZA以外の画像・サンプル画像は、切りかえない（src と small が同じ）', ['card', 'tiny', 'genre'].every((k) => { const t = L.thumbSources('https://example.net/a.jpg', k); const u = L.thumbSources(SL, k); return t.src === t.small && u.src === u.small; }));
// onerror を、ブラウザの代わりの小さな見本で動かす
const runErr = ({ src, prev, matches }) => {
  const log = [];
  const img = {
    src,
    previousElementSibling: prev ? { tagName: prev, media: L.THUMB_MEDIA, remove: () => log.push('remove-source') } : null,
    classList: { remove: (c) => log.push('-' + c) },
    style: {},
  };
  new Function('matchMedia', L.THUMB_ONERROR).call(img, () => ({ matches }));
  if (img.src !== src) log.push('src=' + img.src.slice(-6));
  if (img.style.visibility) log.push('hidden');
  return log.join(',');
};
check('THUMB_ONERROR: スマホで小さい版が読めない → <source> を外し、印 has-small も外す（ふだんの画像に戻る）', runErr({ src: PL, prev: 'SOURCE', matches: true }) === 'remove-source,-has-small');
check('THUMB_ONERROR: パソコン（<source> の幅に合わない）でふだんの ps が読めない → パッケージ pl に戻し、印 is-small を外す', runErr({ src: PS, prev: 'SOURCE', matches: false }) === '-is-small,src=pl.jpg' && runErr({ src: PS, prev: null, matches: false }) === '-is-small,src=pl.jpg');
check('THUMB_ONERROR: パッケージ pl も読めない・前の要素が <source> でない → 隠す', runErr({ src: PL, prev: null, matches: true }) === 'hidden' && runErr({ src: PL, prev: 'SPAN', matches: true }) === 'hidden' && runErr({ src: PL, prev: 'SOURCE', matches: false }) === 'hidden');
check('THUMB_ONERROR: 属性に入れても壊れない（" < > & を使わない）', !/["<>&]/.test(L.THUMB_ONERROR));
const css = fs.readFileSync(new URL('../site/src/styles/site.css', import.meta.url), 'utf-8');
const thumbMedias = [...css.matchAll(/@media \(max-width: (\d+)px\) \{\s*\.(?:item-img|genre-img)\.has-small/g)].map((m) => `(max-width: ${m[1]}px)`);
check('CSS: スマホの切り出し（印 has-small）の @media が、THUMB_MEDIA と同じ幅（作品カード・ジャンル）', thumbMedias.length === 2 && thumbMedias.every((m) => m === L.THUMB_MEDIA), thumbMedias.join(' '));
check('CSS: <picture> は箱を作らない（.pic { display: contents }）', /\.pic \{\s*display: contents;/.test(css));
const thumbAstro = fs.readFileSync(new URL('../site/src/components/Thumb.astro', import.meta.url), 'utf-8');
check('Thumb.astro: <source> は THUMB_MEDIA・img は THUMB_ONERROR（小さい版が無ければ戻す）・印 has-small は表紙だけの版のときだけ', thumbAstro.includes('<source media={THUMB_MEDIA} srcset={small} />') && (thumbAstro.match(/onerror=\{THUMB_ONERROR\}/g) || []).length === 2 && thumbAstro.includes("swap && cover && kind !== 'tiny' ? ' has-small' : ''"));

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'asset-'));
fs.writeFileSync(path.join(tmp, 'x.js'), 'console.log(1)');
const want = createHash('sha1').update('console.log(1)').digest('hex').slice(0, 8);
check('assetUrl: public のファイルの中身から作った8文字の印を付ける', assetUrl('/x.js', [tmp]) === `/x.js?v=${want}`, assetUrl('/x.js', [tmp]));
check('assetUrl: 見つからなければ、そのまま（ビルドは止めない）', assetUrl('/nothing.js', [tmp]) === '/nothing.js');
check('assetUrl: 本物の public の vr-filter.js にも付く', /^\/vr-filter\.js\?v=[0-9a-f]{8}$/.test(assetUrl('/vr-filter.js', [path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'site', 'public')])));
check('inlineScript: public のスクリプトの中身を、ページにそのまま入れる形で返す（無ければ空。</script を含まない）', (() => { const t = A.inlineScript('/sale.js', [new URL('../site/public', import.meta.url).pathname]); return t.includes('MutationObserver') && t.includes('shownSlots') && !/<\/script/i.test(t) && A.inlineScript('/nothing.js', [new URL('../site/public', import.meta.url).pathname]) === ''; })());
// サンプル画像の保存の形（#235）: 枚数だけ（sample_count）は決まった形の住所に戻す・住所の一覧はそのまま（DMMの https だけ）
const cntItem = L.normalizeItems([{ cid: 'abc00123', title: 't', date: '2026-10-01', sample_count: 15 }])[0];
check('サンプル画像: 枚数だけ（sample_count）の作品は、決まった形の住所 1〜N枚目に戻す',
  cntItem.sample_images.length === 15 && cntItem.sample_images[0] === 'https://pics.dmm.co.jp/digital/video/abc00123/abc00123jp-1.jpg'
  && cntItem.sample_images[14] === 'https://pics.dmm.co.jp/digital/video/abc00123/abc00123jp-15.jpg', cntItem.sample_images.slice(0, 2));
check('サンプル画像: 枚数が変な値（0・負・小数・文字・true・大きすぎ）や、品番に決まった字以外があれば無し',
  [0, -1, 2.5, '5', true, 100000].every((n) => L.normalizeItems([{ cid: 'a1', title: 't', date: '2026-10-01', sample_count: n }])[0].sample_images.length === 0)
  && L.normalizeItems([{ cid: 'A/1', title: 't', date: '2026-10-01', sample_count: 3 }])[0].sample_images.length === 0);
const sp20 = L.splitSamples(Array.from({ length: 20 }, (_, i) => `https://pics.dmm.co.jp/x/${i + 1}.jpg`));
check('作品ページのサンプル画像: はじめは8枚・残りは9枚目から全部・ラベルは通し番号',
  L.SAMPLES_SHOWN === 8 && sp20.first.length === 8 && sp20.rest.length === 12 && sp20.first[0].label === 'サンプル画像 1'
  && sp20.rest[0].label === 'サンプル画像 9' && sp20.rest[11].label === 'サンプル画像 20' && sp20.rest[0].src.endsWith('/9.jpg'));
const sp8 = L.splitSamples(Array.from({ length: 8 }, (_, i) => `u${i}`));
check('作品ページのサンプル画像: 8枚以下は今と同じ（残りは無し）・空でもこわれない',
  sp8.first.length === 8 && sp8.rest.length === 0 && L.splitSamples([]).first.length === 0 && L.splitSamples(null).rest.length === 0
  && L.splitSamples(['a', 'b', 'c'], 2).rest.length === 1);

fs.rmSync(tmp, { recursive: true, force: true });

// 見つからないページ（404）から、作品ページの新しい住所へ送る（public/lost.js。2026-11-10。案A）
console.log('\n■ 404 から作品ページの新しい住所へ（public/lost.js）');
const lostSrc = fs.readFileSync(new URL('../site/public/lost.js', import.meta.url), 'utf-8');
const lostBox = {};
vm.runInNewContext(lostSrc, lostBox); // location が無い環境では、部品を出すだけ
const fwd = lostBox.lostForward;
check('/item/ と /w/ を入れかえて1回だけ送る（売り場も）・#nf の印があれば送らない',
  fwd('/item/abc00123/', '') === '/w/abc00123/#nf' && fwd('/w/abc00123/', '') === '/item/abc00123/#nf' && fwd('/w/abc00123', '') === '/item/abc00123/#nf'
  && fwd('/doujin/item/d_1/', '') === '/doujin/w/d_1/#nf' && fwd('/amateur/w/x_9/', '') === '/amateur/item/x_9/#nf' && fwd('/item/abc00123/', '#nf') === '');
check('作品ページ以外・形の違う住所は送らない', ['/', '/actress/abc/', '/item/', '/item/a/b/', '/item/<x>/', '/item/w/abc/', '/sale/10yen/', '//evil.example/item/a/', '/DOUJIN/item/a/'].every((p) => fwd(p, '') === ''));
const moved = [];
vm.runInNewContext(lostSrc, { location: { pathname: '/item/abc00123/', hash: '', replace: (u) => moved.push(u) } });
vm.runInNewContext(lostSrc, { location: { pathname: '/w/abc00123/', hash: '#nf', replace: (u) => moved.push(u) } });
check('ページの中では、すぐ送る（送った先でも無ければ、もう送らない）', moved.join() === '/w/abc00123/#nf', moved);

console.log(`\n=== ${pass}/${pass + fail} 合格 ===`);
process.exit(fail ? 1 : 0);
