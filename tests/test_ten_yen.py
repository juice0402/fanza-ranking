"""10円セールを集める道具（scripts/ten_yen.py）のテスト。実行: python3 tests/test_ten_yen.py
（ネットには出ない。APIの答えは、作った作品で差し替える。名前・タイトルは、どれも作ったもの）"""
import contextlib
import io
import json
import os
import sys
import tempfile
from datetime import datetime

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "scripts"))
import ten_yen as T  # noqa: E402

T.G.DMM_INTERVAL_SEC = 0
passed = failed = 0


def check(name, cond, detail=""):
    global passed, failed
    if cond:
        passed += 1
        print("  ✅ " + name)
    else:
        failed += 1
        print("  ❌ " + name + (f"  → {detail}" if detail else ""))


NOW = datetime(2026, 10, 9, 10, 15, tzinfo=T.G.JST)


def video(n, price="10~", list_price="2,980~", title=None, camp=None, date="2024-05-01 10:00:00"):
    cid = f"abc{n:05d}"
    item = {
        "content_id": cid, "title": title or f"作った動画その{n}", "date": date,
        "affiliateURL": f"https://al.fanza.co.jp/?lurl=https%3A%2F%2Fvideo.dmm.co.jp%2Fav%2Fcontent%2F%3Fid%3D{cid}&af_id=test-990&ch=api",
        "imageURL": {"large": f"https://pics.dmm.co.jp/digital/video/{cid}/{cid}pl.jpg"},
        "prices": {"price": price, "list_price": list_price},
        "iteminfo": {"maker": [{"id": 1, "name": "作ったメーカー"}], "actress": [{"id": 9, "name": "作った女優"}], "genre": [{"id": 1, "name": "単体作品"}]},
    }
    if camp:
        item["campaign"] = [camp]
    return item


def floor(n, key="doujin", price="10", list_price="1100", title=None, genres=("巨乳", "男性向け"), camp=None, date="2025-01-10 00:00:00"):
    cid = f"d_{200000 + n}" if key == "doujin" else f"brand_{n:04d}"
    path = "comic" if key == "doujin" else "pcgame"
    item = {
        "content_id": cid, "title": title or f"作った作品その{n}", "date": date,
        "affiliateURL": f"https://al.fanza.co.jp/?lurl=https%3A%2F%2Fwww.dmm.co.jp%2Fdc%2Fdoujin%2F-%2Fdetail%2F%3D%2Fcid%3D{cid}%2F&af_id=test-990&ch=api",
        "imageURL": {"large": f"https://pics.dmm.co.jp/digital/{path}/{cid}/{cid}pl.jpg"},
        "prices": {"price": price, **({"list_price": list_price} if list_price is not None else {})},
        "iteminfo": {"genre": [{"id": i, "name": g} for i, g in enumerate(genres)], "maker": [{"id": 300 + n, "name": f"サークル{n}"}]},
    }
    if camp:
        item["campaign"] = [camp]
    return item


class FakeAPI:
    """売り場（floor）と並び順（sort）ごとの一覧を、100本ずつ返す。fail に入れた (floor, sort) は失敗する"""

    def __init__(self, lists, fail=()):
        self.lists, self.fail, self.calls = lists, set(fail), []

    def __call__(self, endpoint, params):
        self.calls.append(dict(params))
        key = (params["floor"], params["sort"])
        if key in self.fail:
            raise RuntimeError("テストの失敗")
        rows = self.lists.get(key, [])
        # 発売日の区切り（gte_date・lte_date）で絞る（APIと同じ。"YYYY-MM-DDTHH:MM:SS"）
        rows = [r for r in rows if params.get("gte_date", "").replace("T", " ") <= r["date"] <= params.get("lte_date", "9999").replace("T", " ")]
        off = int(params["offset"])
        return {"total_count": str(min(len(rows), 50000)), "items": rows[off - 1: off - 1 + params["hits"]]}


cheap_video = [
    video(1, camp={"title": "10円セール第1弾", "date_begin": "2026-10-09 10:00:00", "date_end": "2026-10-11 09:59:59"}),
    video(2, camp={"title": "10円セール第1弾", "date_begin": "2026-10-09 10:00:00", "date_end": "2026-10-11 09:59:59"}),
    video(3, list_price="10~"),  # 値引きでない10円
    video(4, title="放課後のなにか"),  # 未成年を連想させる
    video(5, price="60~", list_price="60~"),
    *[video(100 + i, price="99~", list_price="99~") for i in range(150)],
]
doujin_rank = [
    floor(1),  # 1,100円 → 10円
    floor(2, list_price="110"),  # ふだんの安売り（110円の作品が10円）
    floor(3, list_price="110", camp={"title": "10円セール", "date_begin": "2026-10-09T03:00:00Z", "date_end": "2026-10-16T02:59:59Z"}),
    floor(4, price="5", list_price="110"),
    floor(5, title="制服のなにか"),
    *[floor(10 + i, price="770", list_price="1100") for i in range(250)],
]
game_rank = [floor(1, key="game", price="8800", list_price=None)] * 1 + [floor(i, key="game", price="5500", list_price=None) for i in range(2, 120)]
game_cheap = [floor(500, key="game", price="0", list_price=None), floor(501, key="game", price="10", list_price=None, genres=("10円セール【秋の大感謝祭】", "男性向け")),
              floor(502, key="game", price="10", list_price=None)]
# 同人の安い順（5円 → 10円 → ふだんの値段）。10円の作品が見つかったときだけ、人気順を読んで順位を付ける
doujin_cheap = [doujin_rank[3], doujin_rank[0], doujin_rank[1], doujin_rank[2], doujin_rank[4]] + doujin_rank[5:125]
LISTS = {("videoa", "-price"): cheap_video, ("digital_doujin", "rank"): doujin_rank, ("digital_doujin", "-price"): doujin_cheap,
         ("digital_pcgame", "rank"): game_rank, ("digital_pcgame", "-price"): game_cheap}

print("■ 10円の作品の見分け方")
check("価格がちょうど10円で、値引きされているものだけ（動画は定価が10円より高いか分からないもの・同人とゲームは定価300円以上か名前に「10円」）",
      T.is_ten_yen("video", 10, 2980, []) and T.is_ten_yen("video", 10, None, []) and not T.is_ten_yen("video", 10, 10, [])
      and not T.is_ten_yen("video", 11, 2980, []) and T.is_ten_yen("doujin", 10, 1100, []) and not T.is_ten_yen("doujin", 10, 110, [])
      and T.is_ten_yen("doujin", 10, 110, ["10円セール"]) and not T.is_ten_yen("game", 10, None, []) and T.is_ten_yen("game", 10, None, ["10円セール【秋】"]))
check("終わりの日時は「YYYY-MM-DD HH:MM」の形のときだけ（Z の付いた形は、日本時間か分からないので使わない）",
      T.campaigns({"campaign": [{"title": "a", "date_end": "2026-10-11 09:59:59"}, {"title": "b", "date_end": "2026-10-16T02:59:59Z"}, {"title": " ", "date_end": ""}]})
      == [("a", "2026-10-11 09:59"), ("b", "")])

print("\n■ 集める（作ったAPIの答えで）")
api = FakeAPI(LISTS)
rows, ok = T.fetch_video(api, NOW)
check("動画: 安い順の先頭から、10円の作品だけ（値引きでない10円・未成年を連想させる作品は入れない）", ok and [r["cid"] for r in rows] == ["abc00001", "abc00002"], rows)
check("動画: 先頭がもう10円なら探さず、10円以下が1本も無い100本が出たらやめる（位置を1回・100本ずつを2回）",
      [(c["offset"], c["hits"]) for c in api.calls if c["floor"] == "videoa" and "keyword" not in c] == [(1, 1), (1, 100), (101, 100)], api.calls)
check("動画: キャンペーンの名前・終わり・定価・価格を持つ（作品の項目は new_releases.json と同じ名前）",
      rows[0]["sale_title"] == "10円セール第1弾" and rows[0]["sale_end"] == "2026-10-11 09:59" and rows[0]["price"] == 10 and rows[0]["list_price"] == 2980
      and rows[0]["actress"] == ["作った女優"] and rows[0]["maker"] == "作ったメーカー" and rows[0]["url"].startswith("https://al.fanza.co.jp/"))
# 動画の安い順がセールの価格で並ばないとき（2026-10-24 の本物のAPI: 安い順の先頭は60円・99円で、10円セールの作品は出てこない）。
# キャンペーンの名前「10円セール」で探して見つける
TEN_CAMP = {"title": "10円セール", "date_begin": "2026-10-23 10:00:00", "date_end": "2026-10-26 09:59:59"}
kw_lists = {("videoa", "-price"): [video(5, price="60~", list_price="60~")] + [video(100 + i, price="99~", list_price="99~") for i in range(120)],
            ("videoa", "date"): [video(7, price="10", list_price="1180", camp=TEN_CAMP), video(8, price="210", list_price="300"), video(9, price="10", list_price="1280", camp=TEN_CAMP, title="放課後のなにか")]}
api = FakeAPI(kw_lists)
rows, ok = T.fetch_video(api, NOW)
kw_calls = [c for c in api.calls if c.get("keyword")]
check("動画: 安い順に10円の作品が無くても、キャンペーンの名前（「10円セール」）で探して見つける（10円でない作品・未成年を連想させる作品は入れない）",
      ok and [r["cid"] for r in rows] == ["abc00007"] and rows[0]["sale_title"] == "10円セール" and rows[0]["sale_end"] == "2026-10-26 09:59"
      and [(c["keyword"], c["sort"], c["offset"]) for c in kw_calls] == [("10円セール", "date", 1)], ([r["cid"] for r in rows], kw_calls))
api = FakeAPI({**LISTS, ("videoa", "date"): [cheap_video[0], video(7, price="10", list_price="1180", camp=TEN_CAMP)]})
rows, ok = T.fetch_video(api, NOW)
check("動画: 安い順とキャンペーンの名前の両方で見つけた作品は1回だけ", ok and [r["cid"] for r in rows] == ["abc00001", "abc00002", "abc00007"], [r["cid"] for r in rows])
api = FakeAPI(LISTS, fail={("videoa", "date")})
rows, ok = T.fetch_video(api, NOW)
check("動画: キャンペーンの名前で探せなかったら「最後まで読めなかった」（前のデータを残す）・安い順で見つけた分は返す", not ok and [r["cid"] for r in rows] == ["abc00001", "abc00002"], (ok, rows))
api = FakeAPI({("digital_doujin", "-price"): [floor(10 + i, price="770", list_price="1100") for i in range(5)],
               ("digital_doujin", "date"): [floor(3, list_price="1100", camp=TEN_CAMP)], ("digital_doujin", "rank"): []})
rows, ok = T.fetch_floor("doujin", api, NOW)
check("同人: 安い順に10円が無くても、キャンペーンの名前で見つけたら載せる（人気順も読んで順位を付けにいく）",
      ok and [r["cid"] for r in rows] == ["d_200003"] and any(c["sort"] == "rank" for c in api.calls), ([r["cid"] for r in rows], [c["sort"] for c in api.calls]))

api = FakeAPI(LISTS)
rows, ok = T.fetch_floor("doujin", api, NOW)
check("同人: 人気順の上から、定価300円以上の10円か、名前に「10円」のあるキャンペーンの作品だけ（5円・ふだんの安売り・未成年を連想させる作品は入れない）",
      ok and [r["cid"] for r in rows] == ["d_200001", "d_200003"], [r["cid"] for r in rows])
check("同人: 人気順の順位・キャンペーンの名前を持ち、Z の付いた終わりは使わない",
      rows[0]["rank"] == 1 and rows[1]["rank"] == 3 and rows[1]["sale_title"] == "10円セール" and rows[1]["sale_end"] == "" and rows[0]["list_price"] == 1100)
check("同人: 安い順で10円の作品が見つかったら、人気順を最後まで読んで順位を付ける（作品が尽きたらやめる）",
      [c["offset"] for c in api.calls if c["sort"] == "rank"] == [1, 101, 201] and all(c.get("lte_date") for c in api.calls if c["sort"] == "rank")
      and api.calls[0]["sort"] == "-price")
api = FakeAPI({**LISTS, ("digital_doujin", "-price"): doujin_rank[5:]})
rows, ok = T.fetch_floor("doujin", api, NOW)
check("同人: 安い順に10円の作品が無ければ、人気順（30回分）は読まない（ふだんの日の確認を軽く。運営者の「とことん最適化」）",
      ok and rows == [] and not any(c["sort"] == "rank" for c in api.calls), [c["sort"] for c in api.calls][:5])
api = FakeAPI(LISTS)
rows, ok = T.fetch_floor("game", api, NOW)
check("ゲーム: 人気順と、安い順の先頭も読む。セールの札に「10円」がある10円の作品だけ（定価の分からない10円は入れない）",
      ok and [r["cid"] for r in rows] == ["brand_0501"] and rows[0]["sale_title"] == "10円セール【秋の大感謝祭】" and rows[0]["rank"] is None, rows)
print("\n■ 10円の作品を、人気順の外まで全部（運営者の希望「期間中だけ、いつもの枠をこえて全部載せたい」）")
cheap_doujin = ([floor(9000 + i, price="0", list_price="770") for i in range(2600)] + [floor(12000 + i, price="5", list_price="110") for i in range(300)]
                + [floor(1), floor(20000, list_price="1320"), floor(20001, list_price="1650", title="制服のなにか"), floor(20002, list_price="110"),
                   *[floor(20100 + i, list_price="1320") for i in range(130)]]
                + [floor(30000 + i, price="11", list_price="110") for i in range(400)])
cheap_doujin.insert(2850, floor(19999, list_price="2200"))  # 安い順で、少し前に入りこんだ10円（順番が前後する所）
api = FakeAPI({**LISTS, ("digital_doujin", "-price"): cheap_doujin})
rows, ok = T.fetch_floor("doujin", api, NOW)
cids = [r["cid"] for r in rows]
check("人気順の外の10円の作品も、すべて入る（未成年を連想させる作品・ふだんの安売りは入れない・人気順で見つけた作品は二重にしない）",
      ok and cids[:2] == ["d_200001", "d_200003"] and "d_220000" in cids and "d_219999" in cids and "d_220001" not in cids and "d_220002" not in cids
      and {f"d_{220100 + i}" for i in range(130)} <= set(cids) and len(cids) == len(set(cids)) == 2 + 1 + 1 + 130, len(cids))
check("人気順の外の作品は、順位なし", next(r for r in rows if r["cid"] == "d_220000")["rank"] is None and rows[0]["rank"] == 1)
cheap_calls = [c for c in api.calls if c["sort"] == "-price"]
probes = [c for c in cheap_calls if c["hits"] == 1]
pages = [c["offset"] for c in cheap_calls if c["hits"] == 100]
start = T.ten_yen_start({"service": "doujin", "floor": "digital_doujin"}, FakeAPI({("digital_doujin", "-price"): cheap_doujin}))
check("10円がはじまる位置は二分探索で（1本ずつ・20回まで）、その100本前から、10円以下が無い100本が出るまで読む",
      2 <= len(probes) <= 20 and start in (2851, 2902) and pages[0] == start - 100 and pages[-1] > 3032 and pages[-1] < 3500
      and pages == list(range(pages[0], pages[-1] + 1, 100)), (len(probes), start, pages))
check("位置を探す途中で読めなければ「最後まで読めなかった」", not T.fetch_floor("doujin", FakeAPI({**LISTS, ("digital_doujin", "-price"): cheap_doujin}, fail={("digital_doujin", "-price")}), NOW)[1])
check("先頭から10円以上なら、探さない（位置は1）", T.ten_yen_start({"service": "digital", "floor": "videoa"}, FakeAPI(LISTS)) == 1)
# APIの offset の上限（5,000。2026-12-21〜。issue #322）: 10円より安い作品が5,000本より多くて、どう区切っても（発売日が同じ）5,000本より多いときは、
# 5,000本目までだけを見て止まらない
deep_cheap = [floor(300000 + i, price="5", list_price="110") for i in range(8000)] + [floor(310000 + i, price="770", list_price="1100") for i in range(200)]
api_deep = FakeAPI({("digital_doujin", "-price"): deep_cheap})
start_deep = T.ten_yen_start({"service": "doujin", "floor": "digital_doujin"}, api_deep)
rows_deep = []
ok_deep = T.scan_cheap({"service": "doujin", "floor": "digital_doujin"}, api_deep, lambda raw: None, rows_deep, set(), NOW.strftime("%Y-%m-%d"))
_deep_offs = [int(c["offset"]) for c in api_deep.calls]
check("安い順の二分探索と読み込みは、5,000本目まで（offset は5,000まで）・止まらずに読めた扱い",
      T.OFFSET_MAX == 5000 and start_deep == 5001 and ok_deep and max(_deep_offs) <= 5000, (start_deep, max(_deep_offs)))
# 10円より安い作品が、全部では5,000本より多いが、発売日で区切れば5,000本まで（2015年 4,000本・2023年 4,000本）→ 区切りごとに10円の作品を見つける（issue #323）
split_cheap = sorted([floor(400000 + i, price="5", list_price="110", date="2015-03-01 00:00:00") for i in range(4000)]
                     + [floor(410000 + i, price="5", list_price="110", date="2023-03-01 00:00:00") for i in range(4000)]
                     + [floor(420000 + i, price="10", list_price="1100", date="2015-03-01 00:00:00") for i in range(30)]
                     + [floor(430000 + i, price="10", list_price="1100", date="2023-03-01 00:00:00") for i in range(30)]
                     + [floor(440000 + i, price="770", list_price="1100", date=d) for i in range(200) for d in ("2015-03-01 00:00:00", "2023-03-01 00:00:00")],
                     key=lambda r: int(r["prices"]["price"].rstrip("~")))
api_split = FakeAPI({("digital_doujin", "-price"): split_cheap})
rows_split = []
with contextlib.redirect_stdout(io.StringIO()):
    ok_split = T.scan_cheap({"service": "doujin", "floor": "digital_doujin"}, api_split, lambda raw: T.floor_row(raw, "doujin"), rows_split, set(), NOW.strftime("%Y-%m-%d"))
_split_ten = {r["cid"] for r in rows_split if r["price"] == 10}
check("10円より安い作品が5,000本より多いときは、発売日の期間を半分ずつに区切って、区切りごとに探す（10円の作品60本を全部見つける・offset は5,000まで）",
      ok_split and len(_split_ten) == 60 and max(int(c["offset"]) for c in api_split.calls) <= 5000
      and any("gte_date" in c for c in api_split.calls) and len(api_split.calls) < 200, (len(_split_ten), len(api_split.calls)))

print("\n■ ほかの売り場も（運営者の希望「同人以外の、ゲームとか動画とか、ほかの売り場の10円セールも逃さず」）")
check("集める売り場: 動画・同人・ゲーム・アニメ・素人・成人映画・コミック・写真集（VR見放題は月額なので入れない）",
      T.FLOOR_KEYS == ("video", "doujin", "game", "anime", "amateur", "cinema", "comic", "photo") and "vr" not in T.FLOOR_KEYS
      and all(k in T.F.FLOORS for k in T.FLOOR_KEYS[1:]))
check("アニメ・素人・成人映画は、定価が10円より高いか分からない10円を10円セールとみる（ふだん10円の作品が無いので）",
      T.is_ten_yen("amateur", 10, None, []) and T.is_ten_yen("anime", 10, 550, []) and not T.is_ten_yen("cinema", 10, 10, []) and not T.is_ten_yen("cinema", 11, None, []))
check("ブックス（コミック・写真集）は定価が分からないので、キャンペーン・セールの札のある10円だけ（ふだんから10円の単話があるため）",
      not T.is_ten_yen("comic", 10, None, []) and T.is_ten_yen("comic", 10, None, ["99%OFF"]) and not T.is_ten_yen("photo", 10, None, []) and T.is_ten_yen("photo", 10, None, ["10円セール"]))


def amateur(n, price="10", list_price=None, title=None):
    item = floor(n, price=price, list_price=list_price, title=title)
    cid = f"abc{n:04d}"
    item.update(content_id=cid, imageURL={"large": f"https://pics.dmm.co.jp/digital/amateur/{cid}/{cid}jp.jpg"},
                affiliateURL=f"https://al.fanza.co.jp/?lurl=https%3A%2F%2Fvideo.dmm.co.jp%2Famateur%2Fcontent%2F%3Fid%3D{cid}&af_id=test-990&ch=api")
    return item


amateur_cheap = [amateur(1), amateur(2, title="制服のなにか"), amateur(3, price="100", list_price="100")] + [amateur(10 + i, price="100") for i in range(120)]
api = FakeAPI({("videoc", "-price"): amateur_cheap})
rows, ok = T.fetch_floor("amateur", api, NOW)
check("素人: 安い順の10円の作品（未成年を連想させる作品は入れない）", ok and [r["cid"] for r in rows] == ["abc0001"], [r["cid"] for r in rows])
api = FakeAPI({("comic", "rank"): [floor(i, price="10", list_price=None) for i in range(1, 4)]})
rows, ok = T.fetch_floor("comic", api, NOW)
check("コミック: 安い順は価格の順に並ばないので読まない（人気順の上からだけ）",
      ok and not any(c["sort"] == "-price" for c in api.calls) and any(c["sort"] == "rank" for c in api.calls), api.calls[:2])

rows, ok = T.fetch_floor("doujin", FakeAPI(LISTS, fail={("digital_doujin", "rank")}), NOW)
check("続けて失敗したら「最後まで読めなかった」", not ok)

print("\n■ 開催の記録")
found = {"video": [{"sale_title": "10円セール第1弾", "sale_end": "2026-10-11 09:59"}] * 3}
runs = T.merge_runs([], found, "2026-10-09")
check("はじめて見かけた日に、新しい回", runs == [{"floor": "video", "first": "2026-10-09", "last": "2026-10-09", "count": 3, "end": "2026-10-11 09:59", "titles": ["10円セール第1弾"]}], runs)
runs = T.merge_runs(runs, {"video": [{"sale_title": "10円セール第2弾", "sale_end": "2026-10-13 09:59"}] * 5}, "2026-10-10")
check("次の日も見かけたら、同じ回を延ばす（本数はいちばん多い日・終わりは遅いほう・名前は足す）",
      len(runs) == 1 and runs[0]["last"] == "2026-10-10" and runs[0]["count"] == 5 and runs[0]["end"] == "2026-10-13 09:59" and runs[0]["titles"] == ["10円セール第1弾", "10円セール第2弾"])
runs = T.merge_runs(runs, {"video": [], "doujin": [{"sale_title": "", "sale_end": ""}]}, "2026-10-13")
runs = T.merge_runs(runs, {"video": [{"sale_title": "", "sale_end": ""}]}, "2026-10-13")
check("1日より空いたら別の回・売り場ごとに分ける・新しい順", [(r["floor"], r["first"]) for r in runs] == [("video", "2026-10-13"), ("doujin", "2026-10-13"), ("video", "2026-10-09")], runs)
old = [{"floor": "video", "first": "2025-01-01", "last": "2025-01-03", "count": 2, "end": "", "titles": []}, {"floor": "x", "first": "2026-01-01", "last": "2026-01-01"}]
check("400日より前の回・形の違う行は消す", T.merge_runs(old, {}, "2026-10-09") == [])

print("\n■ 保存（1日に数回の確認は、変わったときだけ）")
with tempfile.TemporaryDirectory() as tmp:
    path = os.path.join(tmp, "ten_yen.json")
    saved, lines = T.update(NOW, FakeAPI(LISTS), path)
    data = json.load(open(path, encoding="utf-8"))
    raw_text = open(path, encoding="utf-8").read()
    check("保存する（確かめた時刻・売り場ごとの作品・開催の記録）",
          saved and data["checked"] == "2026-10-09 10:15" and len(data["video"]) == 2 and len(data["doujin"]) == 2 and len(data["game"]) == 1
          and {r["floor"] for r in data["runs"]} == {"video", "doujin", "game"}, lines)
    check("1作品・1回を1行に書く（読んで書き直しても同じ）", sum(1 for ln in raw_text.splitlines() if ln.startswith('{"cid"')) == 5 and sum(1 for ln in raw_text.splitlines() if ln.startswith('{"floor"')) == 3 and T.dump(T.load(path)) == raw_text)
    later = NOW.replace(hour=12, minute=15)
    saved, lines = T.update(later, FakeAPI(LISTS), path, if_changed=True)
    check("変わっていなければ保存しない（確かめた時刻も書かない）", not saved and json.load(open(path, encoding="utf-8"))["checked"] == "2026-10-09 10:15", lines)
    saved, _ = T.update(later, FakeAPI({**LISTS, ("videoa", "-price"): cheap_video[1:]}), path, if_changed=True)
    data = json.load(open(path, encoding="utf-8"))
    check("変わったら保存する", saved and [r["cid"] for r in data["video"]] == ["abc00002"] and data["checked"] == "2026-10-09 12:15")
    saved, _ = T.update(later.replace(hour=13), FakeAPI(LISTS, fail={("digital_doujin", "rank")}), path)
    data = json.load(open(path, encoding="utf-8"))
    check("最後まで読めなかった売り場は、前の作品のまま", saved and [r["cid"] for r in data["doujin"]] == ["d_200001", "d_200003"])
    saved, _ = T.update(later.replace(day=10, hour=0, minute=5), FakeAPI({}), path)
    data = json.load(open(path, encoding="utf-8"))
    check("毎日の更新は、変わらなくても確かめた時刻を書く・10円の作品が無くなったら空に（開催の記録は残す）",
          saved and data["checked"] == "2026-10-10 00:05" and not data["video"] and not data["doujin"] and not data["game"] and len(data["runs"]) == 3)
    open(path, "w", encoding="utf-8").write("{壊れた")
    try:
        T.update(NOW, FakeAPI(LISTS), path)
        broken = False
    except ValueError:
        broken = True
    check("前のデータが壊れていたら、上書きしない", broken and open(path, encoding="utf-8").read() == "{壊れた")

print(f"\n=== {passed}/{passed + failed} 合格 ===")
sys.exit(1 if failed else 0)
