// 出演者のプロフィール（顔写真・年齢・体型）と、売れ筋ランキングのための部品（画面に依存しない）。
// データは get_new_releases.py が毎日取ってくる actresses.json / ranking.json（FANZA公式のAPIの値）。
// ブラウザ側の絞り込みの動きは site/public/actress-search.js。
import { FANZA_HOSTS, daysBetween, isDay, isVrWork, safeHttpsUrl } from './items.js';

export const ACTRESS_SEARCH_INDEX_PATH = '/data/actresses-index.json';

// 女優検索の、スリーサイズの幅（cm。数字を入れる代わりにタップで選ぶ。運営者の希望「何センチと言われてもサイズ感が分からない」。2026-10-05）。
// FANZA公式の名簿の分かれ方（バスト・ヒップは80〜89cm、ウエストは56〜61cmの人が多い）に合わせた区切り。
// "-79" は79cmまで、"100-" は100cm以上。site/public/actress-search.js の BUCKETS と同じ（tests/test_profiles.mjs で突き合わせている）
export const SIZE_BUCKETS = {
  bust: ['-79', '80-84', '85-89', '90-94', '95-99', '100-'],
  waist: ['-55', '56-58', '59-61', '62-64', '65-'],
  hip: ['-79', '80-84', '85-89', '90-94', '95-'],
};

// 女優名鑑の絞りこみ（2026-10-27。issue #172「絞って探せる女優名鑑」）。どれも site/public/actress-search.js の BUCKETS と同じ（tests/test_profiles.mjs で突き合わせている）
// 年代: 年齢（a）の幅。生まれた年は出さず「20代前半」のような幅だけ
export const ERA_BUCKETS = ['18-19', '20-24', '25-29', '30-34', '35-39', '40-'];
export const ERA_LABELS = { '18-19': '18・19歳', '20-24': '20代前半', '25-29': '20代後半', '30-34': '30代前半', '35-39': '30代後半', '40-': '40代〜' };
// FANZA全体の作品数（ft。年表 actress_history.json を集めた人だけ）の幅
export const TOTAL_BUCKETS = ['-49', '50-99', '100-299', '300-'];
export const TOTAL_LABELS = { '-49': '〜49本', '50-99': '50〜99本', '100-299': '100〜299本', '300-': '300本〜' };
export const BLOOD_CHOICES = ['A', 'B', 'O', 'AB'];
// 出身地（bp）は、47都道府県のどれかに読めたときだけ索引に入れる（この並びで選択肢を出す）
export const PREFECTURES = ['北海道', '青森県', '岩手県', '宮城県', '秋田県', '山形県', '福島県', '茨城県', '栃木県', '群馬県', '埼玉県', '千葉県', '東京都', '神奈川県', '新潟県', '富山県', '石川県', '福井県', '山梨県', '長野県', '岐阜県', '静岡県', '愛知県', '三重県', '滋賀県', '京都府', '大阪府', '兵庫県', '奈良県', '和歌山県', '鳥取県', '島根県', '岡山県', '広島県', '山口県', '徳島県', '香川県', '愛媛県', '高知県', '福岡県', '佐賀県', '長崎県', '熊本県', '大分県', '宮崎県', '鹿児島県', '沖縄県'];

/** 出身地の文 → 都道府県の名前（「東京」「東京都」→「東京都」）。47都道府県のどれかで始まらなければ ''（海外・市町村だけなどは絞りこみに使わない） */
export function prefectureOf(text) {
  const s = String(text ?? '').normalize('NFKC').replace(/\s+/g, '');
  if (!s) return '';
  for (const pref of PREFECTURES) {
    const short = pref === '北海道' ? pref : pref.slice(0, -1);
    if (s.startsWith(pref) || s === short) return pref;
  }
  return '';
}

/** 出身地の選択肢（索引の bp。人のいる都道府県だけ、北から順に）→ [{ name, count }] */
export function prefectureCounts(rows) {
  const counts = new Map();
  for (const r of rows ?? []) if (r && PREFECTURES.includes(r.bp)) counts.set(r.bp, (counts.get(r.bp) ?? 0) + 1);
  return PREFECTURES.filter((p) => counts.has(p)).map((name) => ({ name, count: counts.get(name) }));
}

/** 幅の表示（"-79" → "〜79"、"80-84" → "80〜84"、"100-" → "100〜"） */
export const sizeBucketLabel = (bucket) => String(bucket).replace('-', '〜');

/** 幅ごとの人数（索引の行から。値が無い人は数えない）→ [{ bucket, count }] */
export function sizeBucketCounts(rows, key, buckets) {
  return buckets.map((bucket) => {
    const [lo, hi] = bucket.split('-').map((v) => (v === '' ? null : Number(v)));
    const count = rows.filter((r) => typeof r[key] === 'number' && (lo === null || r[key] >= lo) && (hi === null || r[key] <= hi)).length;
    return { bucket, count };
  });
}

/** いちばん人数の多い幅（同じなら先の幅。だれも数字が無ければ ''） */
export function commonSizeBucket(rows, key, buckets) {
  const counts = sizeBucketCounts(rows, key, buckets);
  const top = counts.reduce((best, c) => (c.count > best.count ? c : best), { bucket: '', count: 0 });
  return top.bucket;
}
export const FANZA_LIST_HOSTS = ['fanza.co.jp', 'dmm.co.jp']; // 「FANZAで全作品を見る」のリンクとして通してよいホスト
export const RANKING_MAX = 6; // 売れ筋ランキングの、取っておく本数の上限（画面に出すのは先頭の RANKING_SHOWN 本。VR作品を隠すとき、次の順位から差し替えるため、多めに持つ）
export const RANKING_STALE_DAYS = 7;
/** 女優の顔写真（FANZA公式）の置き場所。索引には、ファイル名（例 hasumi_kurea）だけを入れて、ブラウザで、ここにつなげる */
export const ACTRESS_IMAGE_BASE = 'https://pics.dmm.co.jp/mono/actjpgs/thumbnail/';
const IMAGE_KEY = /^https:\/\/pics\.dmm\.co\.jp\/mono\/actjpgs\/(?:thumbnail\/)?([a-z0-9_]{1,60})\.jpg$/;
const KEY_ONLY = /^[a-z0-9_]{1,60}$/; // 売れ筋ランキングが、これより古い日付になったら、画面には出さない（更新が止まっているときに、古い順位を出し続けない）

/** 整数で、範囲内のときだけその値（そうでなければ null） */
const intIn = (v, lo, hi) => (Number.isInteger(v) && v >= lo && v <= hi ? v : null);

/** 実在する日付（YYYY-MM-DD）か */
function isRealDay(s) {
  if (!isDay(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

/** FANZAの顔写真のURL → ファイル名（例 hasumi_kurea）。決まった形でなければ '' */
export const imageKeyOf = (url) => (IMAGE_KEY.exec(String(url ?? '')) || [])[1] || '';

/**
 * actress_directory.json（女優検索の名簿。FANZA公式の出演者検索の一覧から、毎日の更新が集める）を、画面で使う形に揃える。
 * 生年月日は、年齢と、誕生日の月日（トップの「誕生日の近い女優」用。年は持ち出さない）にだけ変える。壊れた値は空にする。ファイルが無い・形が違っても落ちない
 */
export function normalizeDirectory(raw, today) {
  const rows = Array.isArray(raw?.rows) ? raw.rows : [];
  const seen = new Set();
  const out = [];
  for (const r of rows) {
    if (!r || typeof r !== 'object') continue;
    const id = String(r.id ?? '').trim();
    const name = String(r.name ?? '').trim();
    if (!/^\d{1,12}$/.test(id) || !name || seen.has(id)) continue;
    seen.add(id);
    const cup = typeof r.cup === 'string' && /^[A-Z]$/.test(r.cup) ? r.cup : '';
    out.push({
      id,
      name,
      ruby: String(r.ruby ?? '').trim(),
      img: typeof r.img === 'string' && KEY_ONLY.test(r.img) ? r.img : '',
      bust: intIn(r.bust, 50, 160),
      cup,
      waist: intIn(r.waist, 40, 130),
      hip: intIn(r.hip, 50, 160),
      height: intIn(r.height, 120, 210),
      age: ageFromBirthday(r.birthday, today),
      birthMD: birthMonthDay(r.birthday, today),
      ...profileExtras(r),
    });
  }
  return out;
}

/**
 * 生年月日 → 誕生日の月日（"MM-DD"）。トップの「誕生日の近い女優」だけに使う（運営者の希望。2026-10-05。年は出さない）。
 * 年齢が出せない（18〜80歳の範囲外・日付でない）ものは ''（あり得ない値は表示しない）
 */
export function birthMonthDay(birthday, today) {
  return ageFromBirthday(birthday, today) === null ? '' : birthday.slice(5, 10);
}

/** 「FANZAで全作品を見る」のURLの形（{ID} のところに女優の id が入る）を、保存済みのプロフィールのURLから作る。作れなければ '' */
export function listTemplateOf(profiles) {
  for (const p of profiles) {
    if (!p.listUrl || !p.id) continue;
    const parts = p.listUrl.split(p.id);
    if (parts.length === 2 && safeHttpsUrl(p.listUrl, FANZA_LIST_HOSTS)) return parts.join('{ID}');
  }
  return '';
}

/** 生年月日 → 今日の年齢。18〜80歳の範囲外・日付でないものは null（あり得ない値は表示しない） */
export function ageFromBirthday(birthday, today) {
  if (!isRealDay(birthday) || !isRealDay(today)) return null;
  const [y, m, d] = birthday.split('-').map(Number);
  const [ty, tm, td] = today.split('-').map(Number);
  const age = ty - y - (tm < m || (tm === m && td < d) ? 1 : 0);
  return age >= 18 && age <= 80 ? age : null;
}

/**
 * actresses.json の中身を、画面で使う形に揃える（壊れた値は空にする。ファイルが無い・形が違っても落ちない）。
 * 生年月日は、年齢と、誕生日の月日（トップの「誕生日の近い女優」用）にだけ変えて、年は持ち出さない（画面・JSONに生年月日が出ないようにするため）。
 */
export function normalizeProfiles(raw, today) {
  const rows = Array.isArray(raw?.actresses) ? raw.actresses : [];
  // 同じ名前の人が別々の id で2人以上いるとき（作品には名前しか載らないので、どちらの人か決められない）は、どちらも使わない
  // （推測で選ぶと、別の人の顔・年齢・体型を出してしまうため）。同じ id が重なっているだけなら、先のものを使う
  const idsByName = new Map();
  for (const r of rows) {
    if (!r || typeof r !== 'object') continue;
    const id = String(r.id ?? '').trim();
    const name = String(r.name ?? '').trim();
    if (!/^\d{1,12}$/.test(id) || !name) continue;
    if (!idsByName.has(name)) idsByName.set(name, new Set());
    idsByName.get(name).add(id);
  }
  const seen = new Set();
  const profiles = [];
  for (const r of rows) {
    if (!r || typeof r !== 'object') continue;
    const id = String(r.id ?? '').trim();
    const name = String(r.name ?? '').trim();
    if (!/^\d{1,12}$/.test(id) || !name || seen.has(id) || idsByName.get(name).size > 1) continue;
    seen.add(id);
    const cup = typeof r.cup === 'string' && /^[A-Z]$/.test(r.cup) ? r.cup : '';
    profiles.push({
      id,
      name,
      ruby: String(r.ruby ?? '').trim(),
      imageSmall: safeHttpsUrl(r.image_small, FANZA_HOSTS),
      imageLarge: safeHttpsUrl(r.image_large, FANZA_HOSTS),
      bust: intIn(r.bust, 50, 160),
      cup,
      waist: intIn(r.waist, 40, 130),
      hip: intIn(r.hip, 50, 160),
      height: intIn(r.height, 120, 210),
      age: ageFromBirthday(r.birthday, today),
      birthMD: birthMonthDay(r.birthday, today),
      listUrl: safeHttpsUrl(r.list_url, FANZA_LIST_HOSTS),
      fetched: isDay(r.fetched) ? r.fetched : '',
      ...profileExtras(r),
    });
  }
  return profiles;
}

/** 名前 → プロフィール */
export const profileByName = (profiles) => new Map(profiles.map((p) => [p.name, p]));

/** 顔写真のURL。大きい画像（ページの見出し用）が無ければ小さい画像、その逆も。無ければ '' */
export const faceUrl = (profile, large = false) => (profile ? (large ? profile.imageLarge || profile.imageSmall : profile.imageSmall || profile.imageLarge) : '');

const BLOOD_TYPES = new Set(['A', 'B', 'O', 'AB']);
export const HOBBY_SHOWN = 50; // 趣味は公式の文のまま、長いときはこの文字数ほどで切る（2026-10-27）

/** 血液型・出身地・趣味（FANZA公式の出演者検索の値。2026-10-27 から「女優名鑑」のプロフィール表に出す）。無い・形が違うときは '' */
export function profileExtras(r) {
  const text = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
  return {
    bloodType: typeof r?.blood_type === 'string' && BLOOD_TYPES.has(r.blood_type) ? r.blood_type : '',
    birthplace: text(r?.prefectures, 30),
    hobby: text(r?.hobby, 100),
  };
}

/** 趣味を画面に出す長さに（HOBBY_SHOWN 文字をこえたら切って「…」） */
export const hobbyLine = (h) => (h.length > HOBBY_SHOWN ? `${h.slice(0, HOBBY_SHOWN)}…` : h);

/**
 * プロフィールの表の項目 [[見出し, 値]…]（載っている項目だけ）: 年齢・身長・バスト（カップ）・ウエスト・ヒップ・血液型・出身地・趣味。
 * skip: 出さない文（趣味に、未成年を連想させる言葉があるとき。ページの側で isMinorTitle を渡す）
 */
export function profileFacts(p, { skip = () => false } = {}) {
  const facts = [];
  if (!p) return facts;
  if (p.age !== null) facts.push(['年齢', `${p.age}歳`]);
  if (p.height !== null) facts.push(['身長', `${p.height}cm`]);
  if (p.bust !== null) facts.push(['バスト', `${p.bust}cm${p.cup ? `（${p.cup}カップ）` : ''}`]);
  else if (p.cup) facts.push(['カップ', `${p.cup}カップ`]);
  if (p.waist !== null) facts.push(['ウエスト', `${p.waist}cm`]);
  if (p.hip !== null) facts.push(['ヒップ', `${p.hip}cm`]);
  if (p.bloodType) facts.push(['血液型', `${p.bloodType}型`]);
  if (p.birthplace && !skip(p.birthplace)) facts.push(['出身地', p.birthplace]);
  if (p.hobby && !skip(p.hobby)) facts.push(['趣味', hobbyLine(p.hobby)]);
  return facts;
}

/** 検索結果に出す短い体型の文（例: 「28歳・158cm・B86(F) W57 H87」）。載っている項目だけをつなぐ。何も無ければ '' */
export function compactSpec({ age = null, height = null, bust = null, cup = '', waist = null, hip = null } = {}) {
  const parts = [];
  if (age !== null) parts.push(`${age}歳`);
  if (height !== null) parts.push(`${height}cm`);
  const size = [];
  if (bust !== null) size.push(`B${bust}${cup ? `(${cup})` : ''}`);
  else if (cup) size.push(`${cup}カップ`);
  if (waist !== null) size.push(`W${waist}`);
  if (hip !== null) size.push(`H${hip}`);
  if (size.length) parts.push(size.join(' '));
  return parts.join('・');
}

/** 作品の出演者名ごとの本数（1本だけの人も数える） */
export function countWorksByName(items) {
  const counts = new Map();
  for (const item of items) for (const name of new Set(item.actress)) counts.set(name, (counts.get(name) ?? 0) + 1);
  return counts;
}

/**
 * 出演者検索の索引（/data/actresses-index.json）。ブラウザが読んで、年齢・身長・サイズで絞り込む。
 * 短い名前の項目: n 名前 / r 読み / s 出演者ページの短い名前（ページが無い人は ''）/ k 掲載作品の本数 / i 顔写真 /
 *   a 年齢 / h 身長 / b バスト / c カップ / wa ウエスト / hi ヒップ / l FANZAの全作品リンク /
 *   bt 血液型 / bp 出身地（都道府県） / fy FANZAで最初の作品の年 / ft FANZA全体の作品数（fy・ft は年表を集めた人だけ。2026-10-27）。載っていない項目は入れない。
 * 生年月日は入れない。作品の多い順。
 * 入れる人: プロフィールを取得済み（fetched がある）の人 ＋ 専用ページがある人。
 *   専用ページがある人は、プロフィールを取れていなくても入れる（検索の部品が出ると、最初から載っている一覧は隠れるため。
 *   入れないと、新しく2本以上になった出演者が一覧から消える）。その場合、数字は null。
 */
export function buildActressSearchIndex(profiles, items, actressByName, today, directory = [], history = new Map()) {
  // 女優検索の索引（/data/actresses-index.json）。
  //   名簿（directory: FANZA公式の出演者検索で、体型・身長・生年月日が載っている人。約1万人）＋ 取得済みのプロフィール（このサイトの作品の出演者）
  //   ＋ 専用ページのある出演者（プロフィールが無くても、名前・作品数で探せるように）。
  // 1人の行: { n 名前, r 読み, id FANZAの女優の番号, s 専用ページの短い名前, k このサイトの作品数, i 顔写真のファイル名（または URL）,
  //            a 年齢, h 身長, b バスト, c カップ, wa ウエスト, hi ヒップ, l 全作品のURL（決まった形と違うときだけ） }。値が無い項目は入れない（索引を小さくするため）
  // 生年月日は入れない（年齢だけ）。同じ名前の別人（id が違う）は、それぞれ別の行（専用ページは、作品の出演者と同じ人の行にだけ付ける）
  const counts = countWorksByName(items);
  const template = listTemplateOf(profiles);
  const byId = new Map();
  const put = (id, fields) => {
    const row = byId.get(id) ?? { id };
    for (const [k, v] of Object.entries(fields)) if (v !== null && v !== '' && v !== undefined) row[k] = v;
    byId.set(id, row);
  };
  for (const d of directory) {
    put(d.id, { n: d.name, r: d.ruby, i: d.img, a: d.age, h: d.height, b: d.bust, c: d.cup, wa: d.waist, hi: d.hip, bt: d.bloodType, bp: prefectureOf(d.birthplace) });
  }
  const byName = profileByName(profiles);
  for (const p of profiles.filter((x) => x.fetched)) {
    const img = imageKeyOf(p.imageSmall) || imageKeyOf(p.imageLarge) || p.imageSmall || p.imageLarge;
    put(p.id, { n: p.name, r: p.ruby, i: img, a: p.age, h: p.height, b: p.bust, c: p.cup, wa: p.waist, hi: p.hip, bt: p.bloodType, bp: prefectureOf(p.birthplace) });
    if (p.listUrl && p.listUrl !== template.replace('{ID}', p.id)) byId.get(p.id).l = p.listUrl;
  }
  // FANZAで最初の作品の年（fy）・FANZA全体の作品数（ft）: 年表（actress_history.json）を集めた人だけ。年表の id（FANZAの女優の番号）が同じ行に付ける
  for (const h of history.values()) {
    const row = byId.get(String(h?.id ?? ''));
    if (!row || row.n !== h.name) continue;
    const year = Number(String(h.first?.d ?? '').slice(0, 4));
    if (year >= 1970 && year <= 2100) row.fy = year;
    if (Number.isInteger(h.total) && h.total >= 1) row.ft = h.total;
  }
  const rows = [...byId.values()];
  // このサイトの作品数・専用ページは、名前で付ける（作品には名前しか載らない）。同じ名前の別人がいるときは、プロフィールの id の人にだけ付ける
  for (const row of rows) {
    const p = byName.get(row.n);
    if (p && p.id !== row.id) continue;
    if (!p && rows.some((o) => o !== row && o.n === row.n)) continue; // 同じ名前が2人以上いて、どちらか分からない
    const k = counts.get(row.n);
    if (k) row.k = k;
    const slug = actressByName.get(row.n)?.slug;
    if (slug) row.s = slug;
  }
  const haveName = new Set(rows.filter((r) => r.s).map((r) => r.n));
  for (const [name, group] of actressByName) {
    if (haveName.has(name)) continue;
    const p = byName.get(name);
    const row = { n: name, s: group.slug, k: counts.get(name) ?? group.items?.length ?? 0 };
    if (p?.ruby) row.r = p.ruby;
    rows.push(row);
  }
  rows.sort((a, b) => (b.k ?? 0) - (a.k ?? 0) || (a.n < b.n ? -1 : a.n > b.n ? 1 : 0) || String(a.id ?? '').localeCompare(String(b.id ?? '')));
  return { generated: today, img: ACTRESS_IMAGE_BASE, list: template, actresses: rows };
}

/** 出演者の一覧に「どれくらいの人のデータがあるか」を出すための数（データが無い人が多いことを、正直に伝える） */
export function profileCoverage(profiles) {
  const got = profiles.filter((p) => p.fetched);
  return {
    total: got.length,
    withFace: got.filter((p) => p.imageSmall || p.imageLarge).length,
    withAge: got.filter((p) => p.age !== null).length,
    withHeight: got.filter((p) => p.height !== null).length,
    withSize: got.filter((p) => p.bust !== null && p.waist !== null && p.hip !== null).length,
  };
}

/** 女優検索の索引で、探せる人数（全体・年齢・身長・スリーサイズ・カップが分かる人数） */
export function indexCoverage(index) {
  const rows = Array.isArray(index?.actresses) ? index.actresses : [];
  return {
    total: rows.length,
    withAge: rows.filter((r) => typeof r.a === 'number').length,
    withHeight: rows.filter((r) => typeof r.h === 'number').length,
    withSize: rows.filter((r) => typeof r.b === 'number' && typeof r.wa === 'number' && typeof r.hi === 'number').length,
    withCup: rows.filter((r) => r.c).length,
  };
}

/**
 * 売れ筋ランキングの表示用の形。画面に出せないとき（無い・古い・壊れている）は null。
 * 出せるときは { date, items }（items は 1〜RANKING_MAX 本。順位・品番・題名・リンク・画像・メーカー・出演者・VRか）
 * VRか（vr）: データの vr（取得のときにジャンルなどから判定したもの）が true、または、題名の【VR】、
 *   または、当サイトに同じ品番の作品があって、そのジャンルなどからVRと分かるもの（vrCids: そうした品番の集まり（Set））
 * skip({ cid, title }): 入れない作品（トップの TOP3 の代わりに出すので、学生を思わせる設定の作品。2026-12-02。lib/data.js が渡す）
 */
export function rankingForDisplay(raw, today, vrCids = new Set(), skip = () => false) {
  if (!raw || typeof raw !== 'object' || !isRealDay(raw.date) || !Array.isArray(raw.items)) return null;
  if (daysBetween(today, raw.date) > RANKING_STALE_DAYS) return null;
  const items = [];
  for (const r of raw.items) {
    if (!r || typeof r !== 'object') continue;
    const cid = String(r.cid ?? '').trim();
    const title = String(r.title ?? '').trim();
    const url = safeHttpsUrl(r.url, FANZA_LIST_HOSTS);
    if (!/^[A-Za-z0-9_-]+$/.test(cid) || !title || !url || skip({ cid, title })) continue;
    items.push({
      rank: items.length + 1, // 抜けがあっても、表示する順位は 1,2,3… とそろえる
      cid,
      title,
      url,
      image_url: safeHttpsUrl(r.image_url, FANZA_HOSTS),
      date: isDay(String(r.date ?? '').slice(0, 10)) ? String(r.date).slice(0, 10) : '',
      maker: String(r.maker ?? ''),
      actress: Array.isArray(r.actress) ? r.actress.filter((a) => typeof a === 'string' && a).slice(0, 6) : [],
      vr: r.vr === true || isVrWork({ title }) || vrCids.has(cid),
    });
    if (items.length >= RANKING_MAX) break;
  }
  return items.length ? { date: raw.date, items } : null;
}

// ---- 女優検索の「はじめの一覧」（運営者の「女優検索が重い」。2026-10-07） ----
// 女優検索は、索引（約1万人）を読み終えるまで、検索欄も一覧も出ていなかった（スマホで開いてから約1.5秒）。
// 条件なしのときの、はじめの1ページ（作品の多い順に ACTRESS_PAGE_SIZE 人）を、ページを作るときに先に入れておく。
// 並び・行の中身は、ブラウザの actress-search.js と同じになるように、同じ決まりで作る（tests/test_profiles.mjs で突き合わせている）。
// ブラウザは、索引が届いたら、入っている一覧が自分の作る一覧と同じかを確かめ、同じなら作り直さない（違えば作り直す）

/** 女優検索で1回に出す人数（actress-search.js の PAGE_SIZE と同じ） */
export const ACTRESS_PAGE_SIZE = 30;

/** 名前の照らし合わせ・並べ替え用に、全角/半角・大文字小文字・カタカナ/ひらがな・空白や中点の違いをそろえる（actress-search.js の normalizeText と同じ） */
export function actressSearchText(text) {
  let s = String(text == null ? '' : text);
  if (/^[ぁ-ゖー]*$/.test(s)) return s;
  s = s.normalize('NFKC');
  s = s.toLowerCase().replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
  return s.replace(/[\s　・·.・]/g, '');
}

// actress-search.js の safeUrl と同じ（ホストのあとはポート・パス・?・# だけ。ユーザー名の欄に見せかける形は通さない）
function searchSafeUrl(url, hosts) {
  if (typeof url !== 'string') return '';
  const m = /^https:\/\/([A-Za-z0-9.-]+)(?::\d{1,5})?(?:[/?#]|$)/.exec(url);
  if (!m || /[\\\s\x00-\x1f\x7f]/.test(url)) return '';
  const host = m[1].toLowerCase();
  return hosts.some((h) => host === h || host.slice(-(h.length + 1)) === '.' + h) ? url : '';
}

function searchPagePath(slug) {
  return typeof slug === 'string' && /^[0-9a-f]{10}$/.test(slug) ? `/actress/${slug}/` : '';
}

function searchListUrl(row, template) {
  if (row.l) return searchSafeUrl(row.l, FANZA_LIST_HOSTS);
  if (!row.id || !/^\d{1,12}$/.test(String(row.id)) || typeof template !== 'string' || template.split('{ID}').length !== 2) return '';
  return searchSafeUrl(template.replace('{ID}', String(row.id)), FANZA_LIST_HOSTS);
}

function searchImageUrl(i, base) {
  if (typeof i !== 'string' || !i) return '';
  if (/^[a-z0-9_]{1,60}$/.test(i)) return searchSafeUrl(String(base || '') + i + '.jpg', ['dmm.co.jp']);
  return searchSafeUrl(i, ['dmm.co.jp']);
}

/**
 * 検索結果の1行の中身（actress-search.js の rowView と同じ）。行を出せない（専用ページも全作品のリンクも無い）ときは null。
 * → { key, name, initial, href, external（FANZAへのリンクか）, img, spec, agency, meta }
 */
export function actressRowView(row, index) {
  const page = searchPagePath(row.s);
  const out = searchListUrl(row, index.list);
  if (!page && !out) return null;
  const names = index.agencies && typeof index.agencies === 'object' ? index.agencies : {};
  const g = String(row.g || '');
  const agencyName = /^[a-z]{2,12}$/.test(g) && Object.prototype.hasOwnProperty.call(names, g) ? String(names[g] || '') : '';
  return {
    key: `${row.id ?? ''}|${row.n}`,
    name: row.n,
    initial: Array.from(row.n)[0] || '',
    href: page || out,
    external: !page,
    img: searchImageUrl(row.i, index.img),
    spec: compactSpec({ age: row.a ?? null, height: row.h ?? null, bust: row.b ?? null, cup: row.c ?? '', waist: row.wa ?? null, hip: row.hi ?? null }),
    agency: agencyName ? `所属：${agencyName}` : '',
    meta: page ? `このサイトの作品 ${row.k}本` : row.k ? `このサイトの作品 ${row.k}本・FANZAで全作品を見る` : 'FANZAで全作品を見る',
  };
}

/**
 * 条件なしのときの検索結果（作品の多い順。同じ本数は読みの順）の、はじめの size 人と、全体の人数。
 * actress-search.js の filterRows(rows, {}) から、出せない行（専用ページも全作品のリンクも無い人）を除いたものと同じ
 */
export function actressFirstPage(index, size = ACTRESS_PAGE_SIZE) {
  const rows = Array.isArray(index?.actresses) ? index.actresses.filter((r) => r && typeof r === 'object' && typeof r.n === 'string' && r.n) : [];
  const keyed = rows.map((row, i) => ({ row, i, k: row.k || 0, name: actressSearchText(row.r || row.n) }));
  keyed.sort((a, b) => b.k - a.k || (a.name < b.name ? -1 : a.name > b.name ? 1 : a.i - b.i));
  const views = [];
  for (const { row } of keyed) {
    const v = actressRowView(row, index);
    if (v) views.push(v);
  }
  return { total: views.length, rows: views.slice(0, size) };
}
