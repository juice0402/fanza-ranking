// 女優の歩み（年表）の部品（画面に依存しない。テスト: tests/test_history.mjs）。運営者の希望「世界一の女優深掘りサイトにしたい」。2026-10-27。
// データは data/actress_history.json（scripts/actress_history.py が FANZA公式のAPIで、出演者ごとの全作品を数えたもの）と、
// data/actress_stories.json（Claude が数字だけを使って書いた短い紹介文。scripts/claude_history.py）。
// 書くのは FANZA の作品の数字だけ。「デビュー作」とは言い切らず「FANZAでいちばん古い作品」と書く（配信より前の作品があるため）。

import { KANA_ROWS, KANA_OTHER, kanaRow, toHiragana } from './kana.js';
import { fit } from './describe.js';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
export const NENPYO_PATH = '/actress/nenpyo/'; // 女優の年表の一覧（2026-10-27。運営者「名前は女優の年表、入口は女優検索のページだけ」）
export const HISTORY_MAKER_MIN = 3; // 年表に「〇〇でいちばん古い作品」を出すのは、そのメーカーの作品が3本以上あるときだけ
export const HISTORY_MAKER_MAX = 4; // 年表に出すメーカーの数（最初の作品のメーカーは除く）
export const HISTORY_GENRES = 5; // 「多いジャンル」の数

const pick = (w) => (w && typeof w === 'object' && /^[a-z0-9_]+$/.test(String(w.c ?? '')) && DAY.test(String(w.d ?? '')) ? { c: String(w.c), d: String(w.d), m: String(w.m ?? ''), t: String(w.t ?? '') } : null);
const num = (v) => (Number.isInteger(v) && v >= 0 ? v : 0);
const pairs = (list) => (Array.isArray(list) ? list.filter((p) => Array.isArray(p) && typeof p[0] === 'string' && p[0] && Number.isInteger(p[1]) && p[1] > 0).map(([name, n]) => ({ name, n })) : []);

export const HISTORY_TOP_MIN = 3; // 人気作ベスト・評価の高い作品（FANZA全体）の欄は、この本数からだけ出す
const FANZA_URL = /^https:\/\/([a-z0-9-]+\.)*(dmm\.co\.jp|dmm\.com|fanza\.co\.jp)\//;

/**
 * 人気順・評価順の上位（actress_history.json の popular・rated。FANZA全体から。2026-10-27）→ 作品の形のリスト（並びの順）。
 * このサイトに載っている作品は、そのまま（作品ページへ）。ほかは保存した形から作る（作品ページが無いので、FANZAへ直接）。
 * レビュー（★）は保存した rv を使う（このサイトの作品で評価があれば、そちら）。skip(タイトル, このサイトの作品 | null): 出さない作品
 * （未成年を連想させるタイトル・学生を思わせる設定の作品。このサイトの作品は2つめに作品が渡るので、ジャンルでも見られる。2026-12-02）
 */
export function topWorks(list, byCid = new Map(), skip = () => false) {
  const out = [];
  const seen = new Set();
  for (const r of Array.isArray(list) ? list : []) {
    if (!r || typeof r !== 'object' || typeof r.c !== 'string' || !/^[A-Za-z0-9_-]{1,40}$/.test(r.c) || seen.has(r.c)) continue;
    const rv = Array.isArray(r.rv) && Number.isInteger(r.rv[0]) && Number.isInteger(r.rv[1]) && r.rv[0] >= 100 && r.rv[0] <= 500 && r.rv[1] > 0 ? { avg: r.rv[0] / 100, count: r.rv[1] } : null;
    const own = byCid.get(r.c);
    if (own) {
      seen.add(r.c);
      if (!skip(own.title, own)) out.push(own.review || !rv ? own : { ...own, review: rv });
      continue;
    }
    const title = String(r.t ?? '').trim();
    if (!title || skip(title, null) || !FANZA_URL.test(String(r.u ?? '')) || !FANZA_URL.test(String(r.i ?? '')) || !DAY.test(String(r.d ?? ''))) continue;
    seen.add(r.c);
    out.push({
      cid: r.c,
      title,
      dateKey: r.d,
      actress: Array.isArray(r.a) ? r.a.filter((a) => typeof a === 'string' && a).slice(0, 4) : [],
      maker: typeof r.m === 'string' && r.m ? r.m : '不明',
      image_url: r.i,
      url: r.u,
      vr: r.v === 1,
      genres: [],
      comment: '',
      review: rv,
      fanzaOnly: true,
    });
  }
  return out;
}

/** actress_history.json → 名前 → 1人分（読めない人は入れない）。byCid・skip は人気作・評価の高い作品（topWorks）に使う */
export function normalizeHistory(raw, byCid = new Map(), skip = () => false) {
  const out = new Map();
  const rows = raw && typeof raw === 'object' && raw.actresses && typeof raw.actresses === 'object' ? raw.actresses : {};
  for (const [id, r] of Object.entries(rows)) {
    if (!r || typeof r !== 'object' || typeof r.name !== 'string' || !r.name || !DAY.test(String(r.checked ?? ''))) continue;
    const first = pick(r.first);
    const total = num(r.total);
    if (!first || total < 1) continue;
    const years = [];
    for (const [y, v] of Object.entries(r.years && typeof r.years === 'object' ? r.years : {})) {
      if (/^\d{4}$/.test(y) && v && num(v.n) > 0) years.push({ year: +y, n: num(v.n), makers: pairs(v.m) });
    }
    years.sort((a, b) => a.year - b.year);
    out.set(r.name, {
      id: String(id),
      name: r.name,
      checked: r.checked,
      total,
      upcoming: num(r.upcoming),
      first,
      latest: pick(r.latest),
      years,
      makers: (Array.isArray(r.makers) ? r.makers : []).filter((m) => m && typeof m.m === 'string' && m.m && num(m.n) > 0 && DAY.test(String(m.f ?? ''))).map((m) => ({ name: m.m, n: num(m.n), first: String(m.f), c: String(m.c ?? '') })),
      milestones: (Array.isArray(r.milestones) ? r.milestones : []).map((m) => (pick(m) && num(m.n) > 0 ? { ...pick(m), n: num(m.n) } : null)).filter(Boolean),
      vr: r.vr && num(r.vr.n) > 0 && pick(r.vr.first) ? { n: num(r.vr.n), first: pick(r.vr.first) } : null,
      best: num(r.best),
      solo: num(r.solo),
      costars: pairs(r.costars),
      genres: pairs(r.genres),
      popular: topWorks(r.popular, byCid, skip),
      rated: topWorks(r.rated, byCid, skip).filter((w) => w.review),
    });
  }
  return out;
}

/** actress_stories.json → 名前 → { text, written }（Claude が書いた紹介文。数字を書いたときの集めた日 checked も） */
export function normalizeStories(raw) {
  const out = new Map();
  const rows = raw && typeof raw === 'object' && raw.stories && typeof raw.stories === 'object' ? raw.stories : {};
  for (const [name, s] of Object.entries(rows)) {
    if (!s || typeof s.text !== 'string' || !s.text.trim() || !DAY.test(String(s.written ?? ''))) continue;
    out.set(name, { text: s.text.trim(), written: s.written, checked: DAY.test(String(s.checked ?? '')) ? s.checked : '' });
  }
  return out;
}

/** 年ごとの本数を、いちばん古い年から最後の年まで、0本の年も入れて並べる（棒グラフ用） */
export function yearBars(h) {
  if (!h || h.years.length === 0) return [];
  const by = new Map(h.years.map((y) => [y.year, y]));
  const from = h.years[0].year;
  const to = h.years[h.years.length - 1].year;
  const out = [];
  for (let y = from; y <= to; y++) out.push({ year: y, n: by.get(y)?.n ?? 0, makers: by.get(y)?.makers ?? [] });
  return out;
}

/** 棒グラフの下に出す年（多いときは、最初・最後と5で割り切れる年。最初・最後に近すぎる年は出さない） */
export function yearTicks(bars) {
  if (bars.length <= 12) return bars.map((b) => b.year); // 12年までは全部（スマホの幅で、4けたの年が12個ならぶ）
  const first = bars[0].year;
  const last = bars[bars.length - 1].year;
  return bars.map((b) => b.year).filter((y) => y === first || y === last || (y % 5 === 0 && y - first >= 2 && last - y >= 2));
}

const ym = (d) => `${+d.slice(0, 4)}年${+d.slice(5, 7)}月`;

/**
 * 年表の行（古い順）: FANZAでいちばん古い作品・メーカーごとのいちばん古い作品（3本以上のメーカー）・いちばん古いVR作品・100本目などの節目・いちばん新しい作品。
 * 返す形: [{ d, when: '2018年4月', label, c, t, m }]
 */
export function historyTimeline(h, { makerMin = HISTORY_MAKER_MIN, makerMax = HISTORY_MAKER_MAX } = {}) {
  if (!h) return [];
  const rows = [{ d: h.first.d, label: 'FANZAでいちばん古い作品', ...h.first, order: 0 }];
  const firstMaker = h.first.m;
  for (const m of h.makers.filter((x) => x.name !== firstMaker && x.n >= makerMin).slice(0, makerMax)) {
    rows.push({ d: m.first, label: `${m.name}でいちばん古い作品`, c: m.c, t: '', m: m.name, order: 1 });
  }
  if (h.vr && h.vr.first.c !== h.first.c) rows.push({ d: h.vr.first.d, label: 'いちばん古いVR作品', ...h.vr.first, order: 2 });
  for (const ms of h.milestones) rows.push({ d: ms.d, label: `${ms.n.toLocaleString('ja-JP')}本目`, c: ms.c, t: ms.t, m: ms.m, order: 3 });
  if (h.latest && h.latest.c !== h.first.c) rows.push({ d: h.latest.d, label: 'いちばん新しい作品', ...h.latest, order: 4 });
  const seen = new Set();
  return rows
    .sort((a, b) => a.d.localeCompare(b.d) || a.order - b.order)
    .filter((r) => (seen.has(`${r.label}|${r.c}`) ? false : seen.add(`${r.label}|${r.c}`)))
    .map(({ order, ...r }) => ({ ...r, when: ym(r.d) }));
}

/** 見出しの下の1行: 「FANZAの作品277本・2018年から（予約3本）」 */
export function historyLine(h) {
  if (!h) return '';
  return `FANZAの作品${h.total.toLocaleString('ja-JP')}本・${+h.first.d.slice(0, 4)}年から${h.upcoming > 0 ? `（予約${h.upcoming}本）` : ''}`;
}

/** 多いジャンル（内容のジャンルだけ。形式のジャンル「ハイビジョン」「独占配信」などは、allowed に無いので出ない） */
export const historyGenres = (h, allowed, limit = HISTORY_GENRES) => (h ? h.genres.filter((g) => allowed.has(g.name)).slice(0, limit) : []);

/** いちばん本数の多い年（同じなら新しい年） */
export function peakYear(h) {
  if (!h || h.years.length === 0) return null;
  return h.years.reduce((best, y) => (y.n > best.n || (y.n === best.n && y.year > best.year) ? y : best));
}

/** 説明文（meta description）の頭に付ける1文: 「FANZAの作品は277本（2018年から）。」 */
export const historyDescriptionHead = (h) => (h ? `FANZAの作品は${h.total.toLocaleString('ja-JP')}本（${+h.first.d.slice(0, 4)}年から）。` : '');

/** 一覧の1行の短い数字: 「2018〜2026年・120本」（同じ年なら「2026年・12本」） */
export function historyBrief(h) {
  if (!h) return '';
  const from = +h.first.d.slice(0, 4);
  const lastYear = h.years.length ? h.years[h.years.length - 1].year : from;
  const to = Math.max(from, h.latest ? +h.latest.d.slice(0, 4) : lastYear, lastYear);
  return `${from === to ? `${from}年` : `${from}〜${to}年`}・${h.total.toLocaleString('ja-JP')}本`;
}

const NENPYO_NONE = { head: 'その他', key: 'none' };

/**
 * 女優の年表の一覧（/actress/nenpyo/）: 50音の行ごとに分ける → [{ head, key, id, entries: [{ name, path, reading, brief }] }]
 * entries: [{ name, path, history, reading }]。読みがなの無い人は、いちばん最後の「その他」（名前の順）
 */
export function nenpyoIndex(entries, prefix = 'nenpyo') {
  const rows = new Map();
  for (const e of entries) {
    if (!e || !e.name || !e.path || !e.history) continue;
    const reading = toHiragana(e.reading ?? '').replace(/\s+/g, '');
    const row = reading ? kanaRow(reading) : NENPYO_NONE;
    if (!rows.has(row.key)) rows.set(row.key, { head: row.head, key: row.key, id: `${prefix}-${row.key}`, entries: [] });
    const top = e.history.makers[0];
    rows.get(row.key).entries.push({ name: e.name, path: e.path, reading, brief: historyBrief(e.history), maker: top ? { name: top.name, n: top.n } : null, history: e.history });
  }
  const by = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  const order = [...KANA_ROWS, KANA_OTHER, NENPYO_NONE].map((r) => r.key);
  return order
    .filter((k) => rows.has(k))
    .map((k) => {
      const r = rows.get(k);
      return { ...r, entries: r.entries.sort((a, b) => by(a.reading, b.reading) || by(a.name, b.name)) };
    });
}

// ------------------------------------------------------------------
// 女優の年表の一覧のしぼりこみと並べかえ（2026-11-12 #255。しょーくん「案は全部おすすめで」）。
// 条件は URL に入れない（住所をふやさない）。行ごとの値はページの data 属性に持たせ、public/nenpyo.js が同じやり方でしぼって並べる。
// 「デビュー」「専属」とは書かない（FANZA のデータに無い・推測になるため）。「FANZAで最初の作品の年」「いちばん多いメーカー」
// ------------------------------------------------------------------
export const NENPYO_YEARS = 12; // 最初の作品の年は、今年から12年（2026〜2015）を1年ずつ、それより前は1つにまとめる
export const NENPYO_MAKERS = 30; // いちばん多いメーカーの選択肢（人数の多い順）
export const NENPYO_ACTIVE_DAYS = 90; // 「いまも新作あり」: いちばん新しい作品が、この日数より前でない人（予約がある人も）
export const NENPYO_SORTS = [
  ['kana', '50音順'],
  ['first', 'FANZAで最初の作品が新しい順'],
  ['total', 'FANZAの作品の多い順'],
];

const dayNum = (d) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 86400000;

/** 最初の作品の年 → 選択肢の値（今年から NENPYO_YEARS 年は "2025" など、それより前は "old"） */
export const nenpyoYearKey = (year, thisYear) => (year > thisYear - NENPYO_YEARS ? String(year) : 'old');

/** いまも新作あり: 予約があるか、いちばん新しい作品が today から NENPYO_ACTIVE_DAYS 日以内（発売前の日付も入る） */
export function nenpyoActive(h, today) {
  if (!h || !DAY.test(String(today ?? ''))) return false;
  if (h.upcoming > 0) return true;
  const last = h.latest?.d || h.first?.d || '';
  return DAY.test(last) && dayNum(today) - dayNum(last) <= NENPYO_ACTIVE_DAYS;
}

/**
 * 一覧の行（nenpyoIndex の entries を並べたもの）→ しぼりこみの選択肢と、行ごとの値。
 * 返す形: { years: [{ value, label, count }], makers: [{ value, name, count }], data: Map(行 → { y, m, a, t, f, o }) }
 *   y: 年の値・m: メーカーの選択肢の番号（選択肢に無いメーカーは -1）・a: いまも新作あり 1/0・t: 本数・f: 最初の作品の日（20180401）・o: 50音の順番
 * 選択肢は人のいるものだけ（空の選択肢を並べない）。メーカーは人数の多い順に NENPYO_MAKERS まで（同じなら名前の順）
 */
export function nenpyoFilters(entries, today) {
  const thisYear = +String(today ?? '').slice(0, 4) || new Date().getFullYear();
  const yearN = new Map();
  const makerN = new Map();
  for (const e of entries) {
    const k = nenpyoYearKey(+e.history.first.d.slice(0, 4), thisYear);
    yearN.set(k, (yearN.get(k) ?? 0) + 1);
    if (e.maker) makerN.set(e.maker.name, (makerN.get(e.maker.name) ?? 0) + 1);
  }
  const years = [...yearN.entries()]
    .sort((a, b) => (a[0] === 'old') - (b[0] === 'old') || +b[0] - +a[0])
    .map(([value, count]) => ({ value, label: value === 'old' ? `${thisYear - NENPYO_YEARS}年以前` : `${value}年`, count }));
  const makers = [...makerN.entries()]
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    .slice(0, NENPYO_MAKERS)
    .map(([name, count], i) => ({ value: String(i), name, count }));
  const makerIdx = new Map(makers.map((m, i) => [m.name, i]));
  const data = new Map();
  entries.forEach((e, o) => {
    data.set(e, {
      y: nenpyoYearKey(+e.history.first.d.slice(0, 4), thisYear),
      m: e.maker && makerIdx.has(e.maker.name) ? makerIdx.get(e.maker.name) : -1,
      a: nenpyoActive(e.history, today) ? 1 : 0,
      t: e.history.total,
      f: +e.history.first.d.replace(/-/g, ''),
      o,
    });
  });
  return { years, makers, data };
}

/**
 * 行ごとの値（nenpyoFilters の data の値）を、条件でしぼって並べる（public/nenpyo.js と同じやり方）。
 * cond: { year: '' | '2025' | 'old', maker: '' | '3', active: true/false, sort: 'kana' | 'first' | 'total' }
 */
export function nenpyoPick(rows, { year = '', maker = '', active = false, sort = 'kana' } = {}) {
  const hit = rows.filter((r) => (!year || r.y === year) && (maker === '' || r.m === +maker) && (!active || r.a === 1));
  const by = sort === 'first' ? (a, b) => b.f - a.f || a.o - b.o : sort === 'total' ? (a, b) => b.t - a.t || a.o - b.o : (a, b) => a.o - b.o;
  return hit.sort(by);
}

// ------------------------------------------------------------------
// 女優名鑑その3（2026-10-27 #173。しょーくん「作品が多い人だけ増やす」）: 女優検索の名簿にいて、このサイトに女優のページが無い人のうち、
// 年表を集めた（FANZA全体で NENKAN_MIN_TOTAL 本以上の）人にもページを作る。年表と紹介文の両方がそろうまでは noindex
// ------------------------------------------------------------------
export const NENKAN_MIN_TOTAL = 50; // scripts/actress_history.py の DIRECTORY_MIN_TOTAL と同じ

/**
 * 名簿の人のページのまとまり [{ name, slug, path, items: [], nenkan: true, profile }]（FANZA全体の本数の多い順）。
 * history: 名前 → 年表（normalizeHistory）、directoryByName: 名前 → 名簿の1人（同じ名前が1人だけの人）。
 * 入れる人: 年表があり本数が min 以上・名簿の id が年表の id と同じ・まだページの無い名前と短い名前（taken）。
 * profile は名簿の値から作る（顔写真は名簿の画像のファイル名、FANZAの全作品のURLは template の {ID} に id を入れたもの）
 */
export function nenkanGroups(history, directoryByName, { takenNames = new Set(), takenSlugs = new Set(), slugOf, pathOf, template = '', imageBase = '', min = NENKAN_MIN_TOTAL } = {}) {
  const out = [];
  const slugs = new Set(takenSlugs);
  for (const h of history.values()) {
    const d = directoryByName.get(h.name);
    if (!d || d.id !== h.id || h.total < min || takenNames.has(h.name)) continue;
    const slug = slugOf(h.name);
    if (slugs.has(slug)) continue;
    slugs.add(slug);
    const img = d.img ? `${imageBase}${d.img}.jpg` : '';
    const listUrl = template && template.includes('{ID}') ? template.replace('{ID}', d.id) : '';
    out.push({ name: h.name, slug, path: pathOf(slug), items: [], nenkan: true, profile: { ...d, imageSmall: img, imageLarge: img, listUrl } });
  }
  return out.sort((a, b) => history.get(b.name).total - history.get(a.name).total || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
}

/** 名簿の人のページを検索エンジンに出すか: 年表と紹介文の両方があるときだけ */
export const nenkanIndexable = (history, story) => Boolean(history && story && story.text);

/** 名簿の人のページのタイトル: 「〇〇のプロフィール・年表と人気作（FANZA 277本）｜サイト名」（プロフィールの表が無い人は「プロフィール・」なし） */
export const nenkanPageTitle = (name, h, withProfile, siteName) =>
  `${name.length > 30 ? `${name.slice(0, 29)}…` : name}の${withProfile ? 'プロフィール・' : ''}年表と人気作（FANZA ${h.total.toLocaleString('ja-JP')}本）｜${siteName}`;

/** 名簿の人のページの説明文（80〜120文字。describe.js の fit）: 「FANZAの作品は277本（2018年から）。」＋紹介文の文＋いちばん多い年＋何があるか */
export function nenkanDescription(name, h, story) {
  const peak = peakYear(h);
  const storySentences = String(story?.text ?? '').split(/(?<=。)/).map((x) => x.trim()).filter(Boolean);
  return fit([
    historyDescriptionHead(h),
    ...storySentences,
    peak ? `いちばん多い年は${peak.year}年の${peak.n}本です。` : '',
    `${name}さんの年ごとの作品数・おもなメーカー・FANZAの人気作をまとめています。`,
  ]);
}
