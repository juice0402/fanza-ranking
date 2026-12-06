// 作品ページとトップの「次のページへの棚」（2026-12-02 司令塔の頼み「1ページで帰る人を減らす」「セールと VR を厚く」）。画面に依存しない（tests/test_more_shelves.mjs）。
// 11月に買われた単品14本のうち VR が7本・カテゴリーの13件はみな100円のセール作品・12/2 の朝の人は VR の作品ページとセールを見ていた（claude/geppo.md）。
// 作品ページ: 出演者のセール中の作品・100円のセール・VR。トップ: VR の入口。
// 学生を思わせる設定の作品（lib/gacha.js の isSchoolSetting）は、どの棚にも出さない（2026-12-02 しょーくん OK）。
import { bestRank } from './popularity.js';
import { isSchoolSetting } from './gacha.js';
import { offPercent, onSaleItems } from './sale.js';

export const MORE_SHELF_MAX = 6; // 1つの棚の本数（小さな表紙の棚 MiniShelf の1〜2段）
export const CHEAP_SALE_MIN = 3; // 安いセールの棚を出す最少の本数（少ないと棚に見えない）
export const ONE_COIN_MAX = 110; // 「100円のセール」に入れる値段（税こみの100円・110円）
export const CHEAP_SALE_MAX = 300; // 100円の作品が少ないときの「300円以下のセール」

const popularity = (i) => bestRank(i.popAll ?? null, i.popNew ?? null) ?? Infinity;
const byPopular = (a, b) => popularity(a) - popularity(b) || b.dateKey.localeCompare(a.dateKey) || a.cid.localeCompare(b.cid);

// セール中の作品（人気の順）は、全作品から1回だけ作る（作品ページは2万近くあるので、ページごとに全作品を見ない）
const saleCache = new WeakMap(); // 全作品 → セールのデータ → 日付 → { list, byName }
function saleList(all, sale, today) {
  let bySale = saleCache.get(all);
  if (!bySale) saleCache.set(all, (bySale = new WeakMap()));
  let byToday = bySale.get(sale);
  if (!byToday) bySale.set(sale, (byToday = new Map()));
  const key = String(today);
  if (!byToday.has(key)) {
    const list = onSaleItems(all, sale, today).filter((i) => !isSchoolSetting(i));
    const byName = new Map();
    for (const i of list) for (const n of new Set(i.actress)) (byName.get(n) ?? byName.set(n, []).get(n)).push(i);
    byToday.set(key, { list, byName });
  }
  return byToday.get(key);
}

const usable = (i, item, exclude) => i.cid !== item?.cid && !exclude.has(i.cid);

// 棚の本数は、スマホの3列・パソコンの6列で段がそろうように 6本か3本（2本以下はそのまま）。4〜5本の棚は、下の段に1〜2本だけ残って見えるため（12/2 の写真）
export const fitRow = (items, max = MORE_SHELF_MAX) => {
  const list = items.slice(0, max);
  return list.length >= 6 ? list.slice(0, 6) : list.length >= 3 ? list.slice(0, 3) : list;
};

/** 出演者のセール中の作品: 出演者の順に見て、セール中の作品（この作品・exclude を除く）がある最初の人の棚 { name, items }。なければ null */
export function castSaleShelf(item, all, sale, today, { exclude = new Set(), max = MORE_SHELF_MAX } = {}) {
  const { byName } = saleList(all, sale, today);
  for (const name of item.actress ?? []) {
    const items = fitRow((byName.get(name) ?? []).filter((i) => usable(i, item, exclude)), max);
    if (items.length) return { name, items };
  }
  return null;
}

/**
 * 安いセールの棚: 100円（ONE_COIN_MAX 以下）のセール作品が CHEAP_SALE_MIN 本以上あれば「100円のセール」、
 * 少なければ「300円以下のセール」（CHEAP_SALE_MAX）。どちらも足りなければ null。{ kind: '100' | '300', items, total }
 */
export function cheapSaleShelf(all, sale, today, { item = null, exclude = new Set(), max = MORE_SHELF_MAX } = {}) {
  const { list } = saleList(all, sale, today);
  for (const [kind, limit] of [['100', ONE_COIN_MAX], ['300', CHEAP_SALE_MAX]]) {
    const hit = list.filter((i) => i.sale.price && i.sale.price <= limit && usable(i, item, exclude));
    if (hit.length >= CHEAP_SALE_MIN) return { kind, items: fitRow(hit, max), total: hit.length };
  }
  return null;
}

/**
 * VR の棚: 出演者の VR 作品（発売済み・人気の順）があれば「○○のVR作品」、なければセール中の VR 作品（人気の順）。
 * groupOf: 名前 → 出演者のまとまり（{ items }）。どちらもなければ null。{ kind: 'cast' | 'sale', name, items }
 */
export function vrShelf(item, groupOf, all, sale, today, { exclude = new Set(), max = MORE_SHELF_MAX } = {}) {
  for (const name of item?.actress ?? []) {
    const items = (groupOf(name)?.items ?? [])
      .filter((i) => i.vr && i.dateKey <= today && usable(i, item, exclude) && !isSchoolSetting(i))
      .sort(byPopular);
    if (items.length) return { kind: 'cast', name, items: fitRow(items, max) };
  }
  const items = fitRow(saleList(all, sale, today).list.filter((i) => i.vr && usable(i, item, exclude)), max);
  return items.length ? { kind: 'sale', name: '', items } : null;
}

/** 棚の作品の下の1行（セール中なら「◯%OFF・◯円」。値段が分からなければ空＝出演者を出す） */
export function saleNote(i) {
  const s = i?.sale;
  if (!s?.price) return '';
  const off = offPercent(s.price, s.listPrice);
  return `${off ? `${off}%OFF・` : ''}${s.price.toLocaleString('ja-JP')}円`;
}

export const TOP_VR_RECENT_DAYS = 30; // トップの VR の棚: セール中の VR 作品が無いときの「最近の VR 作品」の日数

/**
 * トップの VR の入口の棚（2026-12-02 司令塔の頼み「VR の入口を前に」）: セール中の VR 作品（人気の順）。
 * セール中が少ない（CHEAP_SALE_MIN 本より少ない）ときは、最近 TOP_VR_RECENT_DAYS 日に発売された VR 作品を人気の順に。{ kind: 'sale' | 'new', items } か null
 * recent: 毎日の更新で載せた作品（curated）。addDays: 日付の足し算（lib/items.js）
 */
export function topVrShelf(all, recent, sale, today, addDays, { max = MORE_SHELF_MAX } = {}) {
  const onSale = fitRow(saleList(all, sale, today).list.filter((i) => i.vr), max);
  if (onSale.length >= CHEAP_SALE_MIN) return { kind: 'sale', items: onSale };
  const from = addDays(today, -TOP_VR_RECENT_DAYS);
  const items = recent
    .filter((i) => i.vr && i.dateKey <= today && i.dateKey >= from && popularity(i) !== Infinity && !isSchoolSetting(i))
    .sort(byPopular);
  return items.length >= CHEAP_SALE_MIN ? { kind: 'new', items: fitRow(items, max) } : null;
}
