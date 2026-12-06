// 「運命の1本」（site/src/lib/gacha.js・site/public/gacha.js）のテスト。実行: node tests/test_gacha.mjs
import fs from 'node:fs';
import vm from 'node:vm';
import * as G from '../site/src/lib/gacha.js';
import { tinyImage, THUMB_MEDIA } from '../site/src/lib/items.js';

let pass = 0, fail = 0;
const check = (name, cond, detail = '') => {
  if (cond) { pass++; console.log('  ✅ ' + name); }
  else { fail++; console.log('  ❌ ' + name + (detail ? '  → ' + detail : '')); }
};
const source = fs.readFileSync(new URL('../site/public/gacha.js', import.meta.url), 'utf-8');
const sandbox = { module: { exports: {} } };
vm.runInNewContext(source, sandbox);
const B = sandbox.module.exports;
const plain = (v) => JSON.parse(JSON.stringify(v));

console.log('■ 未成年を連想させるタイトルの判定（scripts/claude_comments.py と同じ言葉）');
const py = fs.readFileSync(new URL('../scripts/claude_comments.py', import.meta.url), 'utf-8');
const pyList = (name) => {
  const m = new RegExp(`^${name} = \\[([\\s\\S]*?)\\]\\n`, 'm').exec(py);
  return m ? [...m[1].matchAll(/"([^"]*)"/g)].map((x) => x[1]) : null;
};
const pyMinor = pyList('MINOR_WORDS');
const pyOk = pyList('MINOR_TITLE_OK');
check('言葉の一覧が、claude_comments.py の MINOR_WORDS・MINOR_TITLE_OK と同じ', pyMinor && pyOk && JSON.stringify(pyMinor) === JSON.stringify(G.MINOR_WORDS) && JSON.stringify(pyOk) === JSON.stringify(G.MINOR_TITLE_OK), JSON.stringify([pyMinor?.length, G.MINOR_WORDS.length]));
check('伏せ字の形（J● など）も、claude_comments.py と同じ', py.includes('MINOR_CENSORED = re.compile(rf"[JＪjｊ]{_C}|女子{_C}{{1,2}}生|{_C}{{1,2}}[学校]生|[中小高]{_C}生|ロ{_C}")') && py.includes('_C = "[●○◯〇＊*×]"'));
check('未成年を連想させるタイトル', ['制服の少女', '女子校生の放課後', 'ＪＫ', '過去最高！制服J●の', '女子○生', 'ロ●'].every(G.isMinorTitle));
check('大人どうしの言葉は数えない（幼なじみ・姉妹・母娘・女の子・処女）', ['幼なじみの人妻', '美人姉妹', '母娘', '近所の女の子', '処女作'].every((t) => !G.isMinorTitle(t)) && !G.isMinorTitle('人妻の温泉旅行'));
check('学生を思わせる設定（2026-12-02）: タイトル（isMinorTitle）か、学生のジャンル（女子校生・制服・学園もの・女教師 など）', G.isSchoolSetting({ title: '女子校生の放課後', genres: [] })
  && G.isSchoolSetting({ title: '人妻の温泉旅行', genres: ['制服'] }) && G.isSchoolSetting({ title: 'x', genres: ['女教師'] }) && G.isSchoolSetting({ title: 'x', genres: ['体操着・ブルマ'] })
  && !G.isSchoolSetting({ title: '人妻の温泉旅行', genres: ['人妻・主婦', '女子大生', '美少女', 'ミニ系'] }) && !G.isSchoolSetting(null) && !G.isSchoolSetting({ title: 'x' }));
const pySchool = pyList('SCHOOL_GENRES');
check('学生を思わせる設定のジャンルの一覧が、claude_comments.py の SCHOOL_GENRES と同じ（読み物・まとめの道具も同じ決まりで外す）',
  pySchool && JSON.stringify(pySchool) === JSON.stringify(G.SCHOOL_GENRES) && py.includes('def is_school_setting(item):'), JSON.stringify(pySchool));
check('全角・半角の違い（体操着･ブルマ）もそろえて見る', G.isSchoolSetting({ title: 'x', genres: ['体操着･ブルマ'] }));
check('frontWorks: 学生を思わせる設定の作品だけを除き、並びはそのまま', G.frontWorks([{ cid: '1', title: 'a', genres: [] }, { cid: '2', title: 'b', genres: ['制服'] }, { cid: '3', title: 'c', genres: ['OL'] }]).map((i) => i.cid).join() === '1,3'
  && G.frontWorks(null).length === 0);

check('スマホの窓の表紙は、表紙を幅200に縮めた版。サイト側の tinyImage・THUMB_MEDIA と同じ', B.THUMB_MEDIA === THUMB_MEDIA && ['https://pics.dmm.co.jp/digital/video/a/aps.jpg', 'https://pics.dmm.co.jp/digital/video/a/apl.jpg', 'https://example.net/aps.jpg', ''].every((u) => B.tinyImageUrl(u) === tinyImage(u)));
check('窓の表紙が読めなければ、縮めた版 → ps → pl の順に戻し、それも読めなければ隠す', /if \(img\.src\.indexOf\(AWS_IMG\) === 0\) \{\s*img\.src = unresizedUrl\(img\.src\);/.test(source) && B.unresizedUrl(B.tinyImageUrl('https://pics.dmm.co.jp/digital/video/a/apl.jpg')) === 'https://pics.dmm.co.jp/digital/video/a/aps.jpg' && source.includes("img.src = img.src.replace(/ps\\.jpg$/, 'pl.jpg');") && source.includes("img.style.visibility = 'hidden';"));
console.log('\n■ 候補（gachaPool）');
const it = (cid, extra = {}) => ({ cid, title: `作品 ${cid}`, dateKey: '2026-10-01', comment: 'ひとこと。', image_url: `https://pics.dmm.co.jp/${cid}.jpg`, actress: ['花子'], maker: 'M', vr: false, popAll: null, popNew: null, ...extra });
const items = [
  it('a', { popAll: 30 }), it('b', { popNew: 2 }), it('c', { popAll: 10, popNew: 50 }),
  it('d', { comment: '' }), // コメントの無い作品は入れない
  it('e', { dateKey: '2026-10-09' }), // 予約（まだ発売前）は入れない
  it('f', { image_url: '' }), // 画像の無い作品は入れない
  it('g', { title: '女子校生の放課後' }), // 未成年を連想させるタイトルは入れない
  it('s', { popAll: 1, genres: ['セーラー服'] }), // 学生を思わせる設定のジャンルの作品も入れない（人気1位でも。2026-12-02）
  it('h', { vr: true, actress: ['a', 'b', 'c', 'd'], comment: 'あ'.repeat(100) }),
  it('nopage'), // 作品ページの無い作品は入れない
];
const paged = new Set(items.map((i) => i.cid).filter((c) => c !== 'nopage'));
const pool = G.gachaPool(items, paged, '2026-10-05');
check('コメント・作品ページ・画像のある発売済みの作品だけ・未成年を連想させるタイトル・学生を思わせる設定の作品は入れない', pool.map((r) => r.c).sort().join() === 'a,b,c,h', pool.map((r) => r.c).join());
check('人気の高い順（全体と新着の順位の、上のほう）。順位の無い作品はあと', pool.map((r) => r.c).join() === 'b,c,a,h', pool.map((r) => r.c).join());
const h = pool.find((r) => r.c === 'h');
check('VRの印・出演者は3名まで・ひとことは短く', h.v === 1 && h.a === 'a、b、c ほか1名' && Array.from(h.x.replace(/[\u200b\u2060]/g, '')).length <= G.GACHA_COMMENT_MAX && !('v' in pool[0]));
check('本数の上限', G.gachaPool(items, paged, '2026-10-05', 2).length === 2);
const json = G.gachaJson([{ c: 'x', t: '</script><b>&', i: '', a: '', x: '' }]);
check('ページに入れるJSONは、「<」「>」「&」を書きかえる（タグとして読まれない）', !/[<>&]/.test(json) && JSON.parse(json)[0].t === '</script><b>&');

console.log('\n■ 3本えらぶ（public/gacha.js。スロット）');
check('窓は3つ', B.REELS === 3);
check('VR作品を隠すときはVR作品を、単体作品のみのときは単体でない作品を、候補から外す', JSON.stringify(plain(B.eligible([{}, { v: 1 }, { o: 1 }, { v: 1, o: 1 }], true, false))) === '[0,2]' && JSON.stringify(plain(B.eligible([{}, { v: 1 }, { o: 1 }, { v: 1, o: 1 }], false, true))) === '[2,3]' && JSON.stringify(plain(B.eligible([{}, { v: 1 }, { o: 1 }, { v: 1, o: 1 }], true, true))) === '[2]' && JSON.stringify(plain(B.eligible([{}, { v: 1 }], false, false))) === '[0,1]');
let seed = 0.37;
const rand = () => { seed = (seed * 9301 + 0.49297) % 1; return seed; };
const three = plain(B.pickMany([0, 1, 2, 3, 4, 5], [], rand, 3));
check('重ならない3本', three.length === 3 && new Set(three).size === 3 && three.every((n) => n >= 0 && n <= 5), JSON.stringify(three));
const fresh = plain(B.pickMany([0, 1, 2, 3, 4], [0, 1], rand, 3));
check('直前に出た作品は、ほかに候補があるあいだは選ばない', fresh.sort().join() === '2,3,4', JSON.stringify(fresh));
const fill = plain(B.pickMany([0, 1, 2, 3], [0, 1, 2], rand, 3));
check('足りないときは、直前に出た作品からも（重ならずに）', fill.length === 3 && fill.includes(3) && new Set(fill).size === 3, JSON.stringify(fill));
check('候補が3本より少なければ、ある分だけ・候補が無ければ空', plain(B.pickMany([7, 8], [], rand, 3)).length === 2 && plain(B.pickMany([], [], rand, 3)).length === 0);
const pool2 = G.gachaPool([it('s1', { solo: true }), it('s2')], new Set(['s1', 's2']), '2026-10-05');
check('候補に、単体作品の印（o:1）が付く', pool2.find((r) => r.c === 's1').o === 1 && !('o' in pool2.find((r) => r.c === 's2')));

console.log(`\n=== ${pass}/${pass + fail} 合格 ===`);
process.exit(fail ? 1 : 0);
