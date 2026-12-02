// 検索エンジンに教えるための地図（/sitemap.xml）を、ビルド時に自動で作ります。
// lastmod（最後に変わった日）は、データにある updated（コメントを変えた日）から付けます。分からないページには付けません。
// 作品ページは、出演者をタイトルの前に出した作品だけ、config.js の ITEM_TITLE_SINCE（タイトルの形を変えた日）より古くしません（items.js の itemLastmod）。
// ただし config.js の SITE_URL_SINCE（2026-10-27。正式な住所にした日）より古い日は、その日にそろえます（buildSitemap）。
// 検索エンジンに出さない（noindex の）ページ（コメントの無い作品ページ・過去作品だけの一覧）は、地図にも入れません。
import { actressByName, historyByName, storiesByName, nenkanActressGroups, all, allReleased, events, paged, popularity, sale, saleWorks, saleCampaignPages, saleHistory, released, today, upcoming, upcomingEventList, actressGroups, makerGroups, roundups, yomimonoPages, monthGroups, monthlyByMonth, tagGroups, seriesGroups, labelGroups, activeFloors, floors, floorMakerGroups, floorCollectionGroups, floorEntityRankings, floorHasSale, floorSale, floorSaleHistory, floorSalePageGroups, tenYen, tenYenFloors, reviewRanking, reviews, floorReviewRankings, floorPeriodRankings, floorSearchIndexes } from '../lib/data.js';
import { REVIEW_RANKING_MIN_ITEMS, REVIEW_RANKING_PATH, floorReviewRankingPath } from '../lib/reviews.js';
import { FLOORS, FLOOR_COLLECTION_KINDS, FLOOR_HUB_SHOWN, FLOOR_PERIODS, floorGirlsPath, girlsIndexable, floorPeriodIndexable, floorPeriodPath, floorEntityIndexable, floorEntityRankingPath, collectionIndexIndexable, collectionIndexable, floorCollectionIndexPath, floorSaleHistoryIndexable, floorSaleHistoryPath, floorSalePageIndexable, FLOOR_RANKING_LIMIT, FLOOR_SALE_LIMIT, floorItemPath, floorMakerIndexPath, floorNewPopular, floorPath, floorRanking, floorRankingPath, floorSaleItems, floorSalePath, floorSaleShelf, floorUpcoming } from '../lib/floors.js';
import { LABEL_INDEX_PATH, SERIES_INDEX_PATH } from '../lib/insights.js';
import { EVENT_PATH } from '../lib/events.js';
import { itemIndexable, listIndexable } from '../lib/plan.js';
import { RANKING_PATH, newRanking } from '../lib/popularity.js';
import { SALE_ENDING_ITEMS, SALE_ENDING_PATH, SALE_HISTORY_PATH, SALE_PATH, endingThisWeek, isTenYenCampaign, saleGroups } from '../lib/sale.js';
import { TEN_YEN_PATH, tenYenIndexable, tenYenPath } from '../lib/ten-yen.js';
import { HINBAN_INDEX_MIN, HINBAN_PATH, hinbanPrefixes } from '../lib/hinban.js';
import { frontWorks, isMinorTitle } from '../lib/gacha.js';
import { MONTH_INDEX_PATH, TAG_INDEX_PATH } from '../lib/collections.js';
import {
  ABOUT_PATH,
  ABOUT_UPDATED,
  ACTRESS_INDEX_PATH,
  ARCHIVE_PAGE_SIZE,
  HOME_RELEASED_LIMIT,
  HOME_UPCOMING_LIMIT,
  MAKER_INDEX_PATH,
  archivePageCount,
  buildSitemap,
  itemPath,
  itemLastmod,
  listLastmod,
} from '../lib/items.js';
import { WEEKLY_INDEX_PATH, weeklyPath } from '../lib/roundups.js';
import { NENPYO_PATH, nenkanIndexable } from '../lib/history.js';
import { YOMIMONO_PATH } from '../lib/yomimono.js';

export function GET() {
  const home = [...released.slice(0, HOME_RELEASED_LIMIT), ...upcoming.slice(0, HOME_UPCOMING_LIMIT)];
  const archive = Array.from({ length: archivePageCount(allReleased.length) }, (_, i) => allReleased.slice(i * ARCHIVE_PAGE_SIZE, (i + 1) * ARCHIVE_PAGE_SIZE))
    .map((items, i) => ({ path: `/archive/${i + 1}/`, items }))
    .filter((p) => listIndexable(p.items))
    .map((p) => ({ path: p.path, lastmod: listLastmod(p.items, today) }));
  // 人気ランキング（作品が無い・コメントのある作品が1本も無いあいだは、ページが noindex なので入れない）
  const rankingPages = [
    [RANKING_PATH, newRanking(frontWorks(all), today)], // ページの側と同じく、学生を思わせる設定の作品を除いた並び（2026-12-02）
  ].filter(([, list]) => list.length > 0 && listIndexable(list)).map(([path]) => ({ path, lastmod: popularity.date || today }));
  // セール・キャンペーン（作品が無い・コメントのある作品が1本も無いあいだは、ページが noindex なので入れない）
  const saleItems = saleGroups(saleWorks, sale, today, undefined, { front: true }).flatMap((g) => g.items); // ページの側と同じ（2026-12-02）
  if (saleItems.length > 0 && listIndexable(saleItems)) rankingPages.push({ path: SALE_PATH, lastmod: sale.date || today });
  // 今週終わるセール（2026-10-27。ページの側と同じ決まり）
  const endingItems = endingThisWeek(saleGroups(saleWorks, sale, today, SALE_ENDING_ITEMS), today).flatMap((g) => g.items);
  if (endingItems.length > 0 && listIndexable(endingItems)) rankingPages.push({ path: SALE_ENDING_PATH, lastmod: sale.date || today });
  // 特集ごとのページ（開催中で、コメントのある作品があるものだけ。開催していないあいだは noindex）と「FANZAのセールはいつ？」
  for (const p of saleCampaignPages) {
    if (!isTenYenCampaign(p.title) && p.active && p.active.items.length > 0 && listIndexable(p.active.items)) rankingPages.push({ path: p.path, lastmod: sale.date || today });
  }
  // 10円セール（2026-10-09）。まとめのページはいつも、同人・ゲームのページは、開催中か開催を見かけたことがあるときだけ（ページの側と同じ決まり）
  const tenLastmod = tenYen.checked ? tenYen.checked.slice(0, 10) : today;
  rankingPages.push({ path: TEN_YEN_PATH, lastmod: tenLastmod });
  for (const k of tenYenFloors) if (tenYenIndexable(tenYen, k)) rankingPages.push({ path: tenYenPath(k), lastmod: tenLastmod });
  if (saleHistory.rows.some((r) => !isMinorTitle(r.title))) rankingPages.push({ path: SALE_HISTORY_PATH, lastmod: saleHistory.updated || today });
  // 品番の見方（2026-10-27。ページの側と同じ決まり）
  if (hinbanPrefixes(all).length >= HINBAN_INDEX_MIN) rankingPages.push({ path: HINBAN_PATH, lastmod: today });
  // 高評価ランキング（2026-10-10。ページの側と同じ決まり）
  if (reviewRanking.length >= REVIEW_RANKING_MIN_ITEMS && listIndexable(reviewRanking)) rankingPages.push({ path: REVIEW_RANKING_PATH, lastmod: reviews.updated || today });
  // 女優のイベント情報（1件も無いあいだは、ページが noindex なので入れない）
  if (upcomingEventList.length > 0) rankingPages.push({ path: EVENT_PATH, lastmod: events.updated || today });
  const groupPages = (groups) => groups.filter((g) => listIndexable(g.items)).map((g) => ({ path: g.path, lastmod: listLastmod(g.items, today) }));
  // FANZA同人・FANZAゲーム（2026-10-09）。どのページも、コメントのある作品が1本も無いあいだは noindex なので入れない（ページの側と同じ決まり）
  const commented = (list) => list.length > 0 && list.some((i) => i.comment);
  const floorPages = activeFloors.flatMap((k) => {
    const fl = floors[k];
    const out = [];
    const lastmod = fl.updated || today;
    const front = frontWorks(fl.items); // ランキング・新作で人気・予約は、ページの側と同じく、学生を思わせる設定の作品を除いた並び（2026-12-02）
    const hub = [...floorRanking(front, FLOOR_HUB_SHOWN), ...floorSaleItems(fl.items, FLOOR_HUB_SHOWN), ...floorNewPopular(front, today), ...floorUpcoming(front)];
    if (commented(hub)) out.push({ path: floorPath(k), lastmod });
    if (commented(floorRanking(front, FLOOR_RANKING_LIMIT))) out.push({ path: floorRankingPath(k), lastmod });
    const saleShown = floorSaleShelf(fl.items, k, floorSale, FLOOR_SALE_LIMIT).filter((i) => !i.external);
    if (floorHasSale(k) && commented(saleShown)) out.push({ path: floorSalePath(k), lastmod });
    const makers = floorMakerGroups[k].filter((g) => commented(g.items.slice(0, 60)));
    if (floorMakerGroups[k].some((g) => commented(g.items))) out.push({ path: floorMakerIndexPath(k), lastmod });
    for (const g of makers) out.push({ path: g.path, lastmod: listLastmod(g.items, today) });
    // 人気サークル/ブランド・作家ランキング（2026-10-09）。ページの側と同じ決まり
    for (const [by, list] of Object.entries(floorEntityRankings[k])) if (list.length > 0 && floorEntityIndexable(list)) out.push({ path: floorEntityRankingPath(k, by), lastmod });
    // セールごと（ゲーム）・割引ごと（同人）のページと「セールはいつ？」（2026-10-09）。ページの側と同じ決まり
    for (const p of floorSalePageGroups[k]) if (floorSalePageIndexable(p)) out.push({ path: p.path, lastmod });
    if (floorHasSale(k) && floorSaleHistoryIndexable(floorSaleHistory[k], fl.updated)) out.push({ path: floorSaleHistoryPath(k), lastmod: floorSaleHistory.updated || lastmod });
    if (floorReviewRankings[k].length >= REVIEW_RANKING_MIN_ITEMS && listIndexable(floorReviewRankings[k])) out.push({ path: floorReviewRankingPath(k), lastmod });
    // 素人の女の子検索（2026-10-12）。ページの側と同じ決まり
    if (FLOORS[k].girls && girlsIndexable(floorSearchIndexes[k], fl.items)) out.push({ path: floorGirlsPath(k), lastmod });
    // 素人の週間・月間の女の子ランキング（2026-10-12）。ページの側と同じ決まり（記録の日数がそろってから）
    for (const p of FLOOR_PERIODS) {
      const r = floorPeriodRankings[k][p.span];
      if (r && floorPeriodIndexable(r, p.days) && listIndexable(r.list.map((x) => x.item))) out.push({ path: floorPeriodPath(k, p.span), lastmod });
    }
    // コレクション（ジャンル・シリーズ・作家・発売月。2026-10-09）。ページの側と同じ決まり（collectionIndexable）
    for (const kind of FLOOR_COLLECTION_KINDS) {
      const groups = floorCollectionGroups[k][kind];
      if (collectionIndexIndexable(groups)) out.push({ path: floorCollectionIndexPath(k, kind), lastmod });
      for (const g of groups) if (collectionIndexable(g)) out.push({ path: g.path, lastmod: listLastmod(g.items, today) });
    }
    for (const i of fl.items) if (i.comment) out.push({ path: floorItemPath(k, i.cid), lastmod: i.updated });
    return out;
  });
  const entries = [
    { path: '/', lastmod: listLastmod(home, today) },
    ...rankingPages,
    ...archive,
    { path: ACTRESS_INDEX_PATH, lastmod: listLastmod(actressGroups.flatMap((g) => g.items), today) },
    // 女優の年表の一覧（2026-10-27。ページの側と同じく、年表のある人がいるときだけ）
    ...([...historyByName.keys()].some((n) => actressByName.has(n)) ? [{ path: NENPYO_PATH, lastmod: today }] : []),
    ...groupPages(actressGroups),
    // 名簿の人のページ（女優名鑑その3。#173）: 年表と紹介文の両方がそろった人だけ（ページの側の noindex と同じ決まり）
    ...nenkanActressGroups.filter((g) => nenkanIndexable(historyByName.get(g.name), storiesByName.get(g.name))).map((g) => ({ path: g.path, lastmod: historyByName.get(g.name).checked })),
    { path: MAKER_INDEX_PATH, lastmod: listLastmod(makerGroups.flatMap((g) => g.items), today) },
    ...groupPages(makerGroups),
    // シリーズ・レーベルのページ（2026-10-07。コメントのある作品があるページだけ。一覧のページは、載せたページが1つでもあるとき）
    ...(groupPages(seriesGroups).length > 0 ? [{ path: SERIES_INDEX_PATH, lastmod: listLastmod(seriesGroups.flatMap((g) => g.items), today) }, ...groupPages(seriesGroups)] : []),
    ...(groupPages(labelGroups).length > 0 ? [{ path: LABEL_INDEX_PATH, lastmod: listLastmod(labelGroups.flatMap((g) => g.items), today) }, ...groupPages(labelGroups)] : []),
    // 月ごと・ジャンルごとのまとめページ（1つも無いあいだは、一覧ページも地図に入れない）
    // 月のページは、月のまとめ記事があれば、その公開日のほうが新しければそれ（2026-10-07）
    ...(monthGroups.length > 0
      ? [{ path: MONTH_INDEX_PATH, lastmod: listLastmod(monthGroups.flatMap((g) => g.items), today) },
        ...groupPages(monthGroups).map((e) => {
          const written = monthlyByMonth.get(e.path.slice(7, 14))?.written ?? '';
          return written > e.lastmod ? { ...e, lastmod: written } : e;
        })]
      : []),
    ...(tagGroups.length > 0 ? [{ path: TAG_INDEX_PATH, lastmod: listLastmod(tagGroups.flatMap((g) => g.items), today) }, ...groupPages(tagGroups)] : []),
    ...all.filter((item) => itemIndexable(item, paged)).map((item) => ({ path: itemPath(item.cid), lastmod: itemLastmod(item) })),
    ...floorPages,
    // このサイトについて（lastmod は、中身を最後に変えた日）
    { path: ABOUT_PATH, lastmod: ABOUT_UPDATED },
    // 週のまとめ記事（1本も無いあいだは、一覧ページも地図に入れない）
    ...(roundups.length > 0
      ? [
          { path: WEEKLY_INDEX_PATH, lastmod: roundups.map((r) => r.written).sort().at(-1) },
          ...roundups.map((r) => ({ path: weeklyPath(r.week_start), lastmod: r.written })),
        ]
      : []),
    // 読み物（2026-10-28。1本も無いあいだは、一覧ページも地図に入れない。ページの側の noindex と同じ決まり）。lastmod は数えた日
    ...(yomimonoPages.length > 0
      ? [
          { path: YOMIMONO_PATH, lastmod: yomimonoPages.map((a) => a.checked).sort().at(-1) },
          ...yomimonoPages.map((a) => ({ path: a.path, lastmod: a.checked })),
        ]
      : []),
  ];

  return new Response(buildSitemap(entries), {
    headers: { 'Content-Type': 'application/xml; charset=utf-8' },
  });
}
