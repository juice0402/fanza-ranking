"""売り場のセール（キャンペーン）ごとの本数と対象作品を集める道具（scripts/floor_sales.py）のテスト。実行: python3 tests/test_floor_sales.py
（ネットには出ない。APIの答えは、作った作品で差し替える。名前・タイトルは、どれも作ったもの）"""
import contextlib
import io
import json
import os
import re
import sys
import tempfile
from datetime import datetime

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "scripts"))
import floor_sales as S  # noqa: E402
import floor_data as F  # noqa: E402
import floor_history as H  # noqa: E402
G_ = S.G

S.G.DMM_INTERVAL_SEC = 0
passed = failed = 0


def check(name, cond, detail=""):
    global passed, failed
    if cond:
        passed += 1
        print("  ✅ " + name)
    else:
        failed += 1
        print("  ❌ " + name + (f"  → {detail}" if detail else ""))


NOW = datetime(2026, 10, 12, 10, 20, tzinfo=S.G.JST)
HOIHOI = {"title": "作ったメーカー他30％OFF", "date_begin": "2026-10-07 00:10:00", "date_end": "2026-10-13 23:59:59"}
DAILY = {"title": "作った日替わりセール", "date_begin": "2026-10-12 00:00:00", "date_end": "2026-10-12 23:59:59"}
ENDED = {"title": "終わったセール", "date_begin": "2026-10-01 00:00:00", "date_end": "2026-10-12 09:59:59"}
LATER = {"title": "これからのセール", "date_begin": "2026-10-13 00:00:00", "date_end": "2026-10-20 23:59:59"}


def raw(n, camp=None, title=None, genres=("巨乳", "素人", "ハイビジョン"), price="343", list_price="490", date="2026-09-30 10:00:00"):
    cid = f"amt{n:05d}"
    item = {
        "content_id": cid,
        "title": title or f"作った素人作品その{n}",
        "date": date,
        "affiliateURL": f"https://al.fanza.co.jp/?lurl=https%3A%2F%2Fwww.dmm.co.jp%2Fdigital%2Fvideoc%2F-%2Fdetail%2F%3D%2Fcid%3D{cid}%2F&af_id=test-990&ch=api",
        "imageURL": {"list": f"https://pics.dmm.co.jp/digital/amateur/{cid}/{cid}jm.jpg", "small": f"https://pics.dmm.co.jp/digital/amateur/{cid}/{cid}jp.jpg"},
        "prices": {"price": price + "~", "list_price": list_price},
        "volume": "1:03:00",
        "iteminfo": {
            "genre": [{"id": i, "name": g} for i, g in enumerate(genres)],
            "maker": [{"id": 300000 + (n % 3), "name": f"作ったメーカー{n % 3}"}],
            "actress": [{"id": 1, "name": "作った名前"}],
        },
    }
    if camp:
        item["campaign"] = [camp]
    return item


class FakeAPI:
    def __init__(self, rows, fail_at=()):
        self.rows, self.fail_at, self.calls = rows, set(fail_at), []

    def __call__(self, endpoint, params):
        self.calls.append(dict(params))
        off = int(params["offset"])
        if off in self.fail_at:
            raise RuntimeError("テストの失敗")
        # 発売日の区切り（gte_date・lte_date）で絞る（APIと同じ。"YYYY-MM-DDTHH:MM:SS"）
        rows = [r for r in self.rows if params.get("gte_date", "").replace("T", " ") <= r["date"] <= params.get("lte_date", "9999").replace("T", " ")]
        return {"items": rows[off - 1: off - 1 + params["hits"]]}


def load_text(text):
    with tempfile.TemporaryDirectory() as tmp:
        p = os.path.join(tmp, "f.json")
        with open(p, "w", encoding="utf-8") as f:
            f.write(text)
        return S.load(p)


LAST = {}


def run(rows, site=(), keys=("amateur",), fail_at=(), old=None, calls=None, now=NOW, windows=None):
    """テスト用のファイルに集める → (保存したか, 要約, ファイルの中身, 文字)。APIを呼んだ回数は LAST["calls"]"""
    with tempfile.TemporaryDirectory() as tmp:
        path = os.path.join(tmp, "floor_sale.json")
        os.environ["FLOOR_SALE_HISTORY_PATH"] = os.path.join(tmp, "floor_sale_history.json")
        if old is not None:
            with open(path, "w", encoding="utf-8") as f:
                f.write(old)
        saved_site = S.site_cids
        S.site_cids = lambda key: set(site)
        before = F.FLOORS["amateur"]["campaign_windows"]
        F.FLOORS["amateur"]["campaign_windows"] = windows or ((), calls or 50)  # ふだんのテストは区切りなし（全部を1つ）
        api = FakeAPI(rows, fail_at)
        try:
            saved, lines = S.update(now, list(keys), api, path)
        finally:
            S.site_cids = saved_site
            F.FLOORS["amateur"]["campaign_windows"] = before
        LAST["calls"] = len(api.calls)
        text = open(path, encoding="utf-8").read() if os.path.exists(path) else ""
        hist = open(os.environ["FLOOR_SALE_HISTORY_PATH"], encoding="utf-8").read() if os.path.exists(os.environ["FLOOR_SALE_HISTORY_PATH"]) else ""
        del os.environ["FLOOR_SALE_HISTORY_PATH"]
    try:
        data = json.loads(text) if text else None
    except ValueError:
        data = None
    return saved, lines, data, text, hist


print("■ 設定")
check("名前のあるキャンペーンが付く売り場（素人・アニメ・成人映画）だけを読む（同人は割引ごと・ゲームは札ごと・ブックス・見放題は無し）",
      S.KEYS == ["anime", "amateur", "cinema"], S.KEYS)
floors_js = open(os.path.join(ROOT, "site", "src", "lib", "floors.js"), encoding="utf-8").read()
check("キャンペーンのページに並べる本数（FLOOR_SALE_PAGE_LIST）と、集める本数が同じ",
      f"FLOOR_SALE_PAGE_LIST = {S.EXTRA_PER_CAMPAIGN};" in floors_js)
js_camp = re.findall(r"(\w+): \{ key: '\w+'[^\n]*campaigns: true", floors_js)
check("lib/floors.js の FLOORS の campaigns と、同じ売り場", sorted(js_camp) == sorted(S.KEYS), js_camp)
_win_calls = {k: sum(n for _, n in G_.release_windows(NOW, *F.FLOORS[k]["campaign_windows"])) for k in S.KEYS}
check("発売日の区切りで読む回数（issue #323）: 素人は61回（月ごと12・1年ごと4・それより前）・アニメと成人映画は2つの区切りで100回まで（全部で4千・6千本ほどなので、ふだんは60回ほどで終わる）",
      _win_calls == {"anime": 100, "amateur": 61, "cinema": 100} and len(G_.release_windows(NOW, *F.FLOORS["amateur"]["campaign_windows"])) == 17, _win_calls)

_cap_out = io.StringIO()
with contextlib.redirect_stdout(_cap_out):
    _cap = run([raw(n, HOIHOI) for n in range(1, 9001)], calls=500)
check("1つの区切りは、APIの offset の上限（5,000）まで読んだら、そこでやめる（多く頼んでも50回まで・保存する）・区切りを細かくするように知らせる",
      LAST["calls"] == 50 and _cap[0] and _cap[2]["amateur"]["campaigns"] and "campaign_windows を細かく" in _cap_out.getvalue(), (LAST["calls"], _cap[1]))

print("■ キャンペーンごとの本数と、このサイトに無い作品")
rows = [raw(n, HOIHOI if n % 2 else (DAILY if n % 5 == 0 else None)) for n in range(1, 251)]
rows[2] = raw(3, ENDED)
rows[4] = raw(5, LATER)
rows[6] = raw(7, HOIHOI, title="放課後のなにか")  # 未成年を連想させる作品は、数えるが入れない
saved, lines, data, text, hist = run(rows, site={"amt00001", "amt00009"})
am = data["amateur"]
hoi = [c for c in am["campaigns"] if c["title"] == HOIHOI["title"]]
check("保存した・確かめた時刻", saved and data["checked"] == "2026-10-12 10:20", lines)
check("期間中のキャンペーンだけ（終わった・これからのは数えない）・終わりが近い順",
      [c["title"] for c in am["campaigns"]] == ["作った日替わりセール", HOIHOI["title"]], am["campaigns"])
check("本数は、未成年を連想させる作品・このサイトの作品も入れて数える（終わった・これからのセールの作品は数えない）", hoi and hoi[0]["n"] == 125 - 2,
      hoi)
check("期間は「YYYY-MM-DD HH:MM」", hoi and hoi[0]["begin"] == "2026-10-07 00:10" and hoi[0]["end"] == "2026-10-13 23:59", hoi)
ex = am["extra"]
check("このサイトに無い作品だけ・キャンペーンごとに60本まで・未成年を連想させる作品は入れない",
      all(r["cid"] not in ("amt00001", "amt00009", "amt00007") for r in ex)
      and sum(1 for r in ex if r["campaign"]["title"] == HOIHOI["title"]) == S.EXTRA_PER_CAMPAIGN
      and sum(1 for r in ex if r["campaign"]["title"] == "作った日替わりセール") == 25, len(ex))
first = next(r for r in ex if r["cid"] == "amt00003" or r["cid"] == "amt00011")
check("作品の形（品番・タイトル・URL・表紙・発売日・メーカー・出演者・ジャンル・価格・定価・キャンペーン・人気の順位＝区切って読むので「まだ分からない」の50000）",
      set(first) == {"cid", "title", "url", "image_url", "date", "maker", "maker_id", "actress", "genres", "price", "list_price", "campaign", "rank"}
      and first["price"] == 343 and first["list_price"] == 490 and first["rank"] == G_.UNKNOWN_RANK and first["campaign"]["begin"] in ("2026-10-07", "2026-10-12")
      and first["image_url"].startswith("https://pics.dmm.co.jp/"), first)
check("1作品1行（差分が読みやすい）", all(line.startswith("{\"cid\"") for line in text.split("\n") if "\"cid\"" in line) and text.count("\n{\"cid\"") == len(ex))
check("読んで書き直しても1文字も変わらない", S.dump(load_text(text)) == text)
check("セールの記録（floor_sale_history.json）に、キャンペーンの名前と本数を足す（始まりは日付）",
      '"title":"作ったメーカー他30％OFF","begin":"2026-10-07","first":"2026-10-12","last":"2026-10-12","count":123,"off":30' in hist, hist[:300])

print("■ 読めなかったとき・変わらないとき")
old_text = text
saved2, lines2, data2, text2, _ = run(rows, site={"amt00001", "amt00009"}, old=old_text)
check("中身が同じなら保存しない", not saved2 and text2 == old_text, lines2)
saved3, lines3, data3, text3, hist3 = run(rows, fail_at={1, 101, 201}, old=old_text, calls=10)
check("最後まで読めなかったら、前のデータのうち、まだ期間中のキャンペーンだけ残す（同じなら保存しない）・セールの記録は足さない",
      not saved3 and text3 == old_text and [c["title"] for c in data3["amateur"]["campaigns"]] == [c["title"] for c in am["campaigns"]] and not hist3, lines3)
old_ended = old_text.replace("2026-10-12 23:59", "2026-10-12 09:59")
saved4, lines4, data4, _, _ = run(rows, fail_at={1, 101, 201}, old=old_ended, calls=10)
check("終わったキャンペーンと、その作品は外す", [c["title"] for c in data4["amateur"]["campaigns"]] == [HOIHOI["title"]]
      and all(r["campaign"]["title"] == HOIHOI["title"] for r in data4["amateur"]["extra"]), data4["amateur"]["campaigns"])
saved5, lines5, data5, _, _ = run(rows, old='{"checked":', calls=10)
check("前のファイルが壊れていたら、保存しない（壊れたまま残す）", not saved5 and data5 is None, lines5)
saved6, _, data6, _, _ = run(rows, keys=("anime",), old=old_text)
check("ほかの売り場だけを集めた日も、素人の前のデータ（期間中のもの）は残す", data6 and data6.get("amateur", {}).get("campaigns") == am["campaigns"], data6)

print("■ 読むときの見張り")
bad = json.loads(old_text)
bad["amateur"]["campaigns"].append({"title": "", "begin": "", "end": "2026-10-13 23:59", "n": 3})
bad["amateur"]["campaigns"].append({"title": "形の違う終わり", "begin": "", "end": "そのうち", "n": 3})
bad["amateur"]["extra"].append({"cid": "x y", "title": "形の違う作品"})
bad["amateur"]["extra"].append(dict(ex[0], url="https://example.com/x"))
with tempfile.TemporaryDirectory() as tmp:
    p = os.path.join(tmp, "f.json")
    with open(p, "w", encoding="utf-8") as f:
        json.dump(bad, f, ensure_ascii=False)
    got = S.load(p)
check("名前・終わりの形が違うキャンペーン、品番・URLの形が違う作品は捨てる",
      len(got["amateur"]["campaigns"]) == len(am["campaigns"]) and len(got["amateur"]["extra"]) == len(ex), (len(got["amateur"]["campaigns"]), len(got["amateur"]["extra"])))

print("■ 発売日の期間で区切って読む（APIの offset の上限5,000は、1つの検索の条件ごと。issue #323）")
# 9月に発売の作品（150本）と、去年に発売の作品（150本）。区切りは「今月と先月（2か月）を100本まで」と「それより前を100本まで」
split_rows = [raw(n, HOIHOI if n % 2 else None, date="2026-09-20 10:00:00") for n in range(1, 151)] + \
             [raw(n, HOIHOI if n % 2 else None, date="2025-05-01 10:00:00") for n in range(151, 301)]
_sp = run(split_rows, windows=(((2, 1),), 1))
check("区切りごとに、上から決めた回数だけ読む（2つの区切りで2回）・本数は区切りで見かけたものを数える（どちらも50本）",
      LAST["calls"] == 2 and _sp[2]["amateur"]["campaigns"][0]["n"] == 100, (LAST["calls"], _sp[2]["amateur"]["campaigns"]))
_sp_ex = _sp[2]["amateur"]["extra"]
check("このサイトに無い作品は、区切りの中の順位の高い順（同じなら新しい区切り）に60本まで・全体の順位は「まだ分からない」（50000）",
      len(_sp_ex) == 60 and all(r["rank"] == G_.UNKNOWN_RANK for r in _sp_ex)
      and {r["cid"] for r in _sp_ex} == {f"amt{n:05d}" for n in list(range(1, 61, 2)) + list(range(151, 211, 2))}, sorted(r["cid"] for r in _sp_ex)[:6])
_w = G_.release_windows(datetime(2026, 1, 15, 0, 35, tzinfo=S.G.JST), ((1, 3), (2, 2), (12, 5)), 4)
check("区切りの作り方: 今月の1日から過去へ（年をまたぐ）・いちばん新しい区切りの終わりは今日の23:59:59・最後はそれより前の全部",
      _w == [({"gte_date": "2026-01-01T00:00:00", "lte_date": "2026-01-15T23:59:59"}, 3), ({"gte_date": "2025-11-01T00:00:00", "lte_date": "2025-12-31T23:59:59"}, 2),
             ({"gte_date": "2024-11-01T00:00:00", "lte_date": "2025-10-31T23:59:59"}, 5), ({"lte_date": "2024-10-31T23:59:59"}, 4)], _w)
with contextlib.redirect_stdout(io.StringIO()):
    _, lines_f, data_f, _, _ = run(split_rows, windows=(((2, 1),), 1), fail_at={1})
check("区切りのどれかで読めなかったら、その売り場は前のデータのまま（前が無ければ入れない）",
      "amateur" not in data_f and "最後まで読めなかった" in "".join(lines_f), lines_f)

print(f"\n{passed} 件成功 / {failed} 件失敗")
sys.exit(1 if failed else 0)
