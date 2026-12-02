// DMM（FANZA）のリンクのアフィリエイトIDを、ページの種類で分ける（2026-12-02。司令塔の頼み）。
// DMM のレポートの「アフィリエイトID」で、どの種類のページから買われたかを見られるようにするため。
// API 用のIDは末尾 990〜999 の10個（DMM の決まり。API の下調べ 24 で、10個とも使え、989・900 ははじかれるのを確かめた）。
// データ（API の affiliateURL）は今までどおり末尾 990 のまま保存し、ビルドの最後に、できあがったページのHTMLの中だけを書きかえる
// （integrations/phrase-breaks.js が全ページを回るついでに）。ブラウザで作るリンク（作品検索・女優検索）は、
// <html data-af="99X"> を見て同じ末尾にする（public/search.js・public/actress-search.js の afUrl）。
// 割り当ての表は docs/architecture.md の「DMM のリンクのID」。変えるときは表も直す。

import { FLOOR_KEYS } from './floors.js';

const OTHER_FLOORS = FLOOR_KEYS.filter((k) => !['vr', 'doujin'].includes(k));
const under = (prefixes) => (p) => prefixes.some((x) => p === x || p.startsWith(x));
const floorSale = (p) => FLOOR_KEYS.some((k) => p.startsWith(`/${k}/sale/`) || p === `/${k}/sale`);

/** 上から順に見て、最初に当てはまったものの末尾を使う。どれにも当てはまらなければ 990（そのほか） */
export const AF_KINDS = [
  { suffix: '991', name: 'トップ', test: (p) => p === '/' },
  { suffix: '994', name: 'セール（動画のセール・10円セール・各売り場のセール）', test: (p) => under(['/sale/'])(p) || floorSale(p) },
  { suffix: '992', name: '作品ページ（動画）', test: under(['/item/', '/w/']) },
  { suffix: '993', name: '女優（女優ページ・年表・女優検索）', test: under(['/actress/']) },
  { suffix: '995', name: 'VR見放題の売り場', test: under(['/vr/']) },
  { suffix: '996', name: '同人の売り場', test: under(['/doujin/']) },
  { suffix: '997', name: 'ほかの売り場（ゲーム・アニメ・素人・成人映画・コミック・写真集）', test: under(OTHER_FLOORS.map((k) => `/${k}/`)) },
  { suffix: '998', name: '読み物・週と月のまとめ', test: under(['/yomimono/', '/weekly/', '/month/']) },
  { suffix: '999', name: 'ランキング', test: under(['/ranking/']) },
];
export const AF_OTHER = { suffix: '990', name: 'そのほか（作品検索・メーカー・シリーズ・レーベル・ジャンル・過去作品・カレンダーなど。いままでのID）' };

/** ページの住所（/item/abc/ の形）→ アフィリエイトIDの末尾 */
export function afSuffixFor(pathname) {
  const p = String(pathname || '/');
  return (AF_KINDS.find((k) => k.test(p)) ?? AF_OTHER).suffix;
}

/** dist の中のファイルの場所（item/abc/index.html の形・区切りは / か \）→ ページの住所（/item/abc/） */
export function pagePathOfFile(rel) {
  const r = String(rel).split('\\').join('/').replace(/^\/+/, '');
  if (r === 'index.html') return '/';
  if (r.endsWith('/index.html')) return `/${r.slice(0, -'index.html'.length)}`;
  return `/${r.replace(/\.html$/, '')}`;
}

// af_id=<名前>-990 の 990 だけを書きかえる（ほかの末尾・手で作ったリンクの ID はさわらない）
const AF_990 = /(af_id=[A-Za-z0-9_.]+-)990(?![0-9])/g;

/** ページのHTMLの中の DMM のリンクの末尾 990 を、その種類の末尾にする。<html> に data-af を付ける（ブラウザで作るリンク用） */
export function rewriteAfIds(html, suffix) {
  const s = /^99[0-9]$/.test(String(suffix)) ? String(suffix) : '990';
  let out = s === '990' ? html : html.replace(AF_990, `$1${s}`);
  out = out.replace(/<html\b(?![^>]*\bdata-af=)/, `<html data-af="${s}"`);
  return out;
}
