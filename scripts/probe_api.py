#!/usr/bin/env python3
"""FANZA(DMM) アフィリエイトAPI の「本物の応答の形」を調べる道具（読むだけ。Pythonの標準ライブラリだけ）

新しい機能（サンプル動画・出演者のプロフィール・売れ筋ランキング）を作る前に、本物のAPIが返す項目を確かめるために、
GitHub Actions の「Probe FANZA API」から手動で動かします。保存はしません。Geminiは使いません。
実行結果は Actions のログと「結果の要約」に出ます（リポジトリは公開なので、ログも公開されます）。
・API_ID などの秘密の値と、それを含むURLは、出力しません
・出演者の誕生日・血液型・趣味・出身地は、値を出さず「あるかどうか」だけ出します
"""
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone

JST = timezone(timedelta(hours=9))
API_ID = os.environ.get("API_ID", "")
AFFILIATE_ID = os.environ.get("AFFILIATE_ID", "juice0402-990")
DATA_PATH = os.path.join("site", "src", "data", "new_releases.json")
BASE = "https://api.dmm.com/affiliate/v3/"
PERSONAL = {"birthday", "blood_type", "hobby", "prefectures"}  # 値は出さない
lines = []


def say(text=""):
    print(text)
    lines.append(text)


def call(endpoint, params):
    """APIを呼ぶ。失敗しても止まらず (結果, エラー文) を返す。URL（API_IDを含む）は出さない"""
    q = {"api_id": API_ID, "affiliate_id": AFFILIATE_ID, "output": "json"}
    q.update(params)
    url = BASE + endpoint + "?" + urllib.parse.urlencode(q)
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=30) as res:
            data = json.loads(res.read().decode("utf-8"))
    except Exception as e:  # noqa: BLE001
        return None, f"{type(e).__name__}: {str(e).replace(API_ID, '***')}"[:200]
    result = data.get("result") or {}
    status = result.get("status")
    if status is not None and str(status) != "200":
        return None, f"status={status} message={result.get('message')}"
    return result, None


def shape(value, depth=0):
    """値の「形」だけを文字にする（値そのものは出さない）"""
    if isinstance(value, dict):
        if depth >= 3:
            return "{…}"
        return "{" + ", ".join(f"{k}: {shape(v, depth + 1)}" for k, v in list(value.items())[:20]) + "}"
    if isinstance(value, list):
        return f"[{shape(value[0], depth + 1)} ×{len(value)}]" if value else "[]"
    if isinstance(value, str):
        return f"str({len(value)})"
    return type(value).__name__ + (f"={value}" if isinstance(value, (int, float, bool)) else "")


def mask_url(url):
    """URLの形だけ（ホスト + パスの数字を # に）。af_id は出さない"""
    p = urllib.parse.urlparse(str(url))
    text = f"{p.scheme}://{p.netloc}{re.sub(r'[0-9]+', '#', p.path)}"
    inner = urllib.parse.parse_qs(p.query).get("lurl", [""])[0]  # アフィリエイトの飛び先（本来のURL）の形も見る
    if inner:
        q = urllib.parse.urlparse(inner)
        text += f" → lurl={q.scheme}://{q.netloc}{re.sub(r'[0-9]+', '#', q.path)}" + ("?…" if q.query else "")
    elif p.query:
        text += "?…"
    return text



def probe_ten_yen():
    """13) 10円セール: 安い順（sort=-price）の中で、10円の作品がどこから始まり、何本あるか
    （運営者の「同人の10円セールは71本あるのに、サイトは18本。期間中は全部載せたい」。2026-10-10。
    人気順の上から3,000本しか見ていないので、安い順の中の10円の場所を、二分探索で探せるかを確かめる）"""
    import time
    from collections import Counter
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import ten_yen as T
    import doujin_game as D
    import get_new_releases as G
    try:
        have = json.load(open(T.PATH, encoding="utf-8"))
    except (OSError, ValueError):
        have = {}
    import floor_data as F
    targets = [("video", "動画", "digital", "videoa")] + [(k, c["label"], c["service"], c["floor"]) for k, c in F.FLOORS.items() if k != "vr"]
    for key, label, svc, flr in targets:
        say(f"## 13-{key}) 10円セール: {label}の安い順")
        base = {"site": "FANZA", "service": svc, "floor": flr, "sort": "-price"}
        calls = [0]

        def page(off, hits):
            calls[0] += 1
            time.sleep(0.4)
            res, err = call("ItemList", dict(base, offset=off, hits=hits))
            if err:
                raise RuntimeError(err)
            return res

        try:
            first = page(1, 1)
        except RuntimeError as e:
            say(f"- ❌ {e}")
            continue
        total = int(first.get("total_count") or 0)
        top = min(total, G.API_OFFSET_MAX)  # APIの offset の上限（issue #322）
        price = lambda raw: T.price_pair(raw)[0]  # noqa: E731
        p1 = price((first.get("items") or [{}])[0])
        say(f"- 全体 {total}本・先頭の価格 {p1}")
        lo, hi, unknown = 1, top + 1, 0  # 価格が10円以上の、いちばん前の位置を探す
        try:
            while lo < hi:
                mid = (lo + hi) // 2
                got = page(mid, 1).get("items") or []
                pr = price(got[0]) if got else None
                if pr is None:
                    unknown += 1
                if pr is None or pr >= T.PRICE:
                    hi = mid
                else:
                    lo = mid + 1
        except RuntimeError as e:
            say(f"- ❌ 二分探索の途中: {e}")
            continue
        say(f"- 10円以上が始まる位置 {lo}（呼んだ回数 {calls[0]}・価格が読めない {unknown}）")
        start = max(1, lo - 5)
        tens, prices, drops, last = [], [], 0, None
        off = start
        try:
            for _ in range(30):
                got = page(off, 100).get("items") or []
                stop = False
                for raw in got:
                    pr = price(raw)
                    prices.append(pr)
                    if pr is not None and last is not None and pr < last:
                        drops += 1
                    if pr is not None:
                        last = pr
                    if pr == T.PRICE:
                        tens.append(raw)
                    elif pr is not None and pr > T.PRICE:
                        stop = True
                if stop or len(got) < 100 or off + 100 > G.API_OFFSET_MAX:  # APIの offset の上限（issue #322）
                    break
                off += 100
        except RuntimeError as e:
            say(f"- ❌ 読み進める途中: {e}")
        say(f"- はじめの価格 {prices[:8]}・終わりの価格 {prices[-3:]}・前より安くなった所 {drops}・読んだ位置 {start}〜{off + 99}")
        blocked = Counter()
        rows, list_prices, names = [], Counter(), Counter()
        for raw in tens:
            reason = D.blocked_reason(raw)
            if reason:
                blocked[reason] += 1
            _, lp = T.price_pair(raw)
            list_prices["定価なし" if lp is None else ("300円以上" if lp >= 300 else "300円未満")] += 1
            for c in T.campaigns(raw):
                names[c[0]] += 1
            row = T.video_row(raw) if key == "video" else T.floor_row(raw, key)
            if row:
                rows.append(row)
        cur = {r.get("cid") for r in have.get(key) or []}
        got_c = {r["cid"] for r in rows}
        say(f"- 価格がちょうど10円 {len(tens)}本 / うち未成年を連想させる {sum(blocked.values())}本（{dict(blocked)}） / 定価 {dict(list_prices)}")
        say(f"- 10円セールの対象として載せられる {len(rows)}本 / いまのデータ {len(cur)}本 / いまのデータにもある {len(cur & got_c)}本 / いまのデータにだけある {len(cur - got_c)}本")
        say(f"- キャンペーンの名前: {dict(names.most_common(6))}")
        say(f"- 発売日が未来（予約） {sum(1 for r in rows if str(r.get('date'))[:10] > datetime.now(JST).strftime('%Y-%m-%d'))}本")



def probe_book_prices():
    """14) FANZAコミック・写真集の価格の形（安い順が価格の順に並ばないので、prices の中身の形を見る）。2026-10-10"""
    import time
    for label, svc, flr in (("コミック", "ebook", "comic"), ("写真集", "ebook", "photo")):
        for sort in ("-price", "price"):
            say(f"## 14-{flr}-{sort}) {label}の価格の形（sort={sort}）")
            time.sleep(0.4)
            res, err = call("ItemList", {"site": "FANZA", "service": svc, "floor": flr, "sort": sort, "hits": 12, "offset": 1})
            if err:
                say(f"- ❌ {err}")
                continue
            for x in res.get("items") or []:
                pr = x.get("prices") or {}
                dl = pr.get("deliveries") or {}
                dls = dl.get("delivery") if isinstance(dl, dict) else dl
                dls = dls if isinstance(dls, list) else ([dls] if dls else [])
                say(f"- price={pr.get('price')} list={pr.get('list_price')} keys={sorted(pr.keys())} deliveries=" + ",".join(f"{d.get('type')}:{d.get('price')}/{d.get('list_price')}" for d in dls if isinstance(d, dict))
                    + f" volume={str(x.get('volume') or '')[:10]} camp={len(x.get('campaign') or [])}")



def probe_sales_refresh():
    """15) 日中のセールの読み直し（get_new_releases.py --sales-only）を、保存せずに試す（2026-10-10）。
    いまの sale.json（0:05 ごろ）と比べて、10時に始まったセールが入るか・終わったセールが外れるかを見る"""
    import shutil
    import tempfile
    sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    import get_new_releases as G
    now = datetime.now(JST).replace(second=0, microsecond=0)
    say(f"## 15) 日中のセールの読み直し（{now.strftime('%H:%M')}の時点・保存しない）")
    with tempfile.TemporaryDirectory() as tmp:
        sp, hp = os.path.join(tmp, "sale.json"), os.path.join(tmp, "sale_history.json")
        shutil.copy(G.SALE_PATH, sp)
        shutil.copy(G.SALE_HISTORY_PATH, hp)
        before = G.load_sale_file(sp)
        saved, lines = G.refresh_sales(now, sale_path=sp, history_path=hp)
        after = G.load_sale_file(sp)
    count = lambda d: {t: sum(1 for v in d.values() if v[0]["title"] == t) for t in sorted({v[0]["title"] for v in d.values()})}  # noqa: E731
    b, a = count(before), count(after)
    for line in lines:
        say(line)
    say(f"- 0:05 ごろのデータ: {len(before)}本・{b}")
    say(f"- 読み直したあと: {len(after)}本・{a}")
    say(f"- 新しく入った特集: {[t for t in a if t not in b]} / 外れた特集: {[t for t in b if t not in a]}")
    ends = sorted({v[0]["begin"] + '〜' + v[0]["end"] + ' ' + v[0]["title"] for v in after.values()})
    say("- 期間: " + " / ".join(ends[:12]))



def probe_daily_sale():
    """16) 動画の「日替わりセール」の作品が、人気順のどこにあるか（運営者の「FANZAでは51本なのに、サイトは1本」。2026-10-10）。
    人気順（発売済み）を上から最後（5万本）まで読み、セールの名前ごとの本数と、日替わりセールの作品の順位・このサイトにあるかを数える"""
    import time
    from collections import Counter
    sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    import get_new_releases as G
    now = datetime.now(JST)
    today_s, now_s = now.strftime("%Y-%m-%d"), now.strftime("%Y-%m-%d %H:%M")
    archive = G.load_archive()
    catalog = G.load_catalog(today_s) or {"items": {}}
    site = set(archive) | set(catalog["items"])
    say(f"## 16) 日替わりセール（{now.strftime('%H:%M')}の時点）")
    lte = now.strftime("%Y-%m-%dT23:59:59")
    camps, daily, calls, fails, total, t0 = Counter(), [], 0, 0, None, time.time()
    off = 1
    while off <= G.API_OFFSET_MAX and fails < 3:
        time.sleep(0.25)
        res, err = call("ItemList", {"site": "FANZA", "service": "digital", "floor": "videoa", "sort": "rank", "hits": 100, "offset": off, "lte_date": lte})
        calls += 1
        if err:
            fails += 1
            continue
        fails = 0
        total = total or res.get("total_count")
        items = res.get("items") or []
        for pos, x in enumerate(items):
            sale = G.sale_of(x, today_s, now_s)
            if not sale:
                continue
            camps[sale[0]["title"]] += 1
            for c in x.get("campaign") or []:
                if "日替" in str(c.get("title") or ""):
                    daily.append((off + pos, str(x.get("content_id") or "") in site, str(c.get("title"))[:20], str(c.get("date_begin"))[:16], str(c.get("date_end"))[:16]))
        if len(items) < 100:
            break
        off += 100
    say(f"- 読んだ回数 {calls}・最後の位置 {off}・全体 {total}・かかった時間 {int(time.time() - t0)}秒・失敗で止まった {fails >= 3}")
    say(f"- セール中（名前ごと・上位15）: {dict(camps.most_common(15))}")
    say(f"- 日替わりセールの作品 {len(daily)}本・このサイトにある {sum(1 for d in daily if d[1])}本")
    say(f"- 日替わりの名前と期間: {sorted({(d[2], d[3], d[4]) for d in daily})}")
    say(f"- 日替わりの順位: {sorted(d[0] for d in daily)}")


def probe_floor_extras():
    """17) 素人の「女の子」の情報と、売り場ごとに使える並び（運営者の希望「素人のページを1,000本に拡充。日刊女の子ランキング・
    女の子のタイプ（年齢・身長・スリーサイズ・カップ）から探す」「ほかの売り場も、独自のランキングが取れる情報があれば」。2026-10-12）。
    値は出さず、項目の形・数だけ出す（スリーサイズなどの項目があれば、名前と「入っている作品の数」だけ）"""
    import time
    from collections import Counter
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import doujin_game as D
    import floor_data as F
    now = datetime.now(JST)
    lte = now.strftime("%Y-%m-%dT23:59:59")
    say("## 17a) 素人の作品の形（人気順の上位100本）")
    res, err = call("ItemList", {"site": "FANZA", "service": "digital", "floor": "videoc", "sort": "rank", "hits": 100, "offset": 1, "lte_date": lte})
    if err:
        say(f"- 取れませんでした: {err}")
    else:
        items = res.get("items") or []
        say(f"- 全体 {res.get('total_count')}本・読めた {len(items)}本")
        top = Counter(k for x in items for k in x)
        say(f"- 作品の項目（入っている本数）: {dict(top)}")
        info = Counter(k for x in items for k in (x.get('iteminfo') or {}))
        say(f"- iteminfo の項目: {dict(info)}")
        if items:
            say(f"- 1件目の形: {shape(items[0])}")
            say(f"- 1件目の iteminfo の形: {shape(items[0].get('iteminfo') or {})}")
        body = re.compile(r"size|bust|waist|hip|height|cup|age|birth|body|type|名前|サイズ|年齢|身長", re.I)
        found = Counter()
        def walk(v, path):
            if isinstance(v, dict):
                for k, w in v.items():
                    if body.search(str(k)):
                        found[path + "." + str(k)] += 1
                    walk(w, path + "." + str(k))
            elif isinstance(v, list):
                for w in v[:5]:
                    walk(w, path + "[]")
        for x in items:
            walk(x, "item")
        say(f"- 体型・年齢らしい項目の名前（入っている本数）: {dict(found) or 'なし'}")
        say(f"- タイトルの文字数（上位10本）: {[len(str(x.get('title') or '')) for x in items[:10]]}")
        say(f"- 出演者・監督・レーベル・シリーズが入っている本数: 出演者 {sum(1 for x in items if (x.get('iteminfo') or {}).get('actress'))}・監督 {sum(1 for x in items if (x.get('iteminfo') or {}).get('director'))}・レーベル {sum(1 for x in items if (x.get('iteminfo') or {}).get('label'))}・シリーズ {sum(1 for x in items if (x.get('iteminfo') or {}).get('series'))}")
        say(f"- 収録時間（volume）の形: {Counter(type(x.get('volume')).__name__ for x in items)}・レビュー: {sum(1 for x in items if x.get('review'))}本")

    say("## 17b) 素人: 人気順の上位2,500本で、入れてよい作品の数（1,000本に必要な深さ）")
    picked, scanned, blocked, reasons, depth = 0, 0, 0, Counter(), None
    for off in range(1, 2501, 100):
        time.sleep(0.25)
        res, err = call("ItemList", {"site": "FANZA", "service": "digital", "floor": "videoc", "sort": "rank", "hits": 100, "offset": off, "lte_date": lte})
        if err:
            say(f"- {off}本目から取れませんでした: {err}")
            break
        for pos, raw in enumerate(res.get("items") or []):
            scanned += 1
            why = D.blocked_reason(raw)
            if why:
                blocked += 1
                reasons[why] += 1
            else:
                picked += 1
                if picked == 1000 and depth is None:
                    depth = off + pos
    say(f"- 読んだ {scanned}本・入れてよい {picked}本・入れない {blocked}本（{dict(reasons)}）・1,000本目の位置 {depth}")

    say("## 17c) 売り場ごとの並び（人気順・評価の高い順・新しい順の全体の本数と、評価の高い順の上位5本のレビューの件数）")
    for key, conf in F.FLOORS.items():
        base = {"site": "FANZA", "service": conf["service"], "floor": conf["floor"], "hits": 20, "offset": 1, "lte_date": lte}
        out = []
        for sort in ("rank", "review", "date"):
            time.sleep(0.25)
            res, err = call("ItemList", dict(base, sort=sort))
            if err:
                out.append(f"{sort}: ×（{err[:60]}）")
                continue
            items = res.get("items") or []
            ok = [x for x in items if not D.blocked_reason(x)]
            revs = [(x.get("review") or {}).get("count") for x in ok[:5]]
            out.append(f"{sort}: 全体{res.get('total_count')}・20本中入れてよい{len(ok)}本" + (f"・レビュー件数{revs}" if sort == "review" else ""))
        say(f"- {conf['label']}: " + " / ".join(out))

    say("## 17d) 売り場ごとのジャンル（GenreSearch）と、ジャンルで絞った人気順（article=genre）が使えるか")
    for key, conf in F.FLOORS.items():
        time.sleep(0.25)
        res, err = call("GenreSearch", {"floor_id": conf["floor_id"], "hits": 500, "offset": 1})
        if err:
            say(f"- {conf['label']}: ジャンルの一覧 ×（{err[:60]}）")
            continue
        genres = res.get("genre") or []
        gid = None
        for g in genres:
            if str(g.get("name")) in ("巨乳", "人妻・主婦", "中出し", "美少女", "ファンタジー", "恋愛"):
                gid = g.get("genre_id")
                break
        line = f"- {conf['label']}: ジャンル {res.get('total_count')}個"
        if gid:
            time.sleep(0.25)
            r2, e2 = call("ItemList", {"site": "FANZA", "service": conf["service"], "floor": conf["floor"], "sort": "rank", "hits": 20, "offset": 1, "lte_date": lte, "article": "genre", "article_id": gid})
            line += f"・ジャンルで絞った人気順: " + (f"×（{e2[:60]}）" if e2 else f"全体{r2.get('total_count')}本・20本中入れてよい{sum(1 for x in (r2.get('items') or []) if not D.blocked_reason(x))}本")
        say(line)


def probe_floor_campaigns():
    """18) 売り場ごとのセール（キャンペーン）の名前と本数（運営者の「素人のセールも、動画みたいに『○○セール』が何種類かあると思う」。2026-10-12）。
    人気順（発売済み）を上から読み（素人は5万本＝APIの上限まで）、キャンペーンの名前・期間ごとに、本数・入れてよい本数・
    人気順のいちばん上の位置・上位1,000/5,000/1万/2万本の中の本数を数える。値引きの分かる作品でキャンペーンの無いものも数える"""
    import time
    from collections import Counter, defaultdict
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import doujin_game as D
    import floor_data as F
    import get_new_releases as G
    now = datetime.now(JST)
    lte = now.strftime("%Y-%m-%dT23:59:59")
    limits = {k: G.API_OFFSET_MAX for k in ("amateur", "anime", "cinema", "comic", "photo", "doujin")}  # APIの offset の上限まで（issue #322）
    for key, limit in limits.items():
        conf = F.FLOORS[key]
        say(f"## 18) {conf['label']}のセール（人気順の上位{limit}本まで・{now.strftime('%H:%M')}の時点）")
        stat = defaultdict(lambda: {"n": 0, "ok": 0, "top": None, "b": Counter(), "off": Counter()})
        nocamp, calls, fails, total, off, t0, scanned = 0, 0, 0, None, 1, time.time(), 0
        while off <= limit and fails < 3:
            time.sleep(0.2)
            res, err = call("ItemList", {"site": "FANZA", "service": conf["service"], "floor": conf["floor"], "sort": "rank", "hits": 100, "offset": off, "lte_date": lte})
            calls += 1
            if err:
                fails += 1
                continue
            fails = 0
            total = total or res.get("total_count")
            items = res.get("items") or []
            for pos, x in enumerate(items):
                scanned += 1
                rank = off + pos
                prices = x.get("prices") if isinstance(x.get("prices"), dict) else {}
                try:
                    price, lp = int(str(prices.get("price") or "").replace(",", "").rstrip("~〜")), int(str(prices.get("list_price") or "").replace(",", ""))
                except ValueError:
                    price = lp = None
                camps = [c for c in (x.get("campaign") or []) if isinstance(c, dict) and str(c.get("title") or "").strip()]
                if not camps:
                    if price and lp and price < lp:
                        nocamp += 1
                    continue
                for c in camps[:3]:
                    k = (str(c["title"]).strip()[:60], str(c.get("date_begin") or "")[:16], str(c.get("date_end") or "")[:16])
                    s = stat[k]
                    s["n"] += 1
                    if not D.blocked_reason(x):
                        s["ok"] += 1
                    s["top"] = rank if s["top"] is None else min(s["top"], rank)
                    for b in (1000, 5000, 10000, 20000):
                        if rank <= b:
                            s["b"][b] += 1
                    if price and lp and price < lp:
                        s["off"][round((1 - price / lp) * 100)] += 1
            if len(items) < 100:
                break
            off += 100
        camps_n = len(stat)
        say(f"- 読んだ {scanned}本（{calls}回・{int(time.time() - t0)}秒）・全体 {total}・失敗で止まった {fails >= 3}・キャンペーン {camps_n}件・値引きなのにキャンペーンの無い作品 {nocamp}本")
        for (title, begin, end), s in sorted(stat.items(), key=lambda kv: -kv[1]["n"])[:25]:
            say(f"- {title}｜{begin}〜{end}｜{s['n']}本（入れてよい{s['ok']}）・いちばん上{s['top']}位・上位1千{s['b'][1000]}/5千{s['b'][5000]}/1万{s['b'][10000]}/2万{s['b'][20000]}・割引{dict(s['off'].most_common(3))}")


def probe_limited_sale():
    """19) 素人の「期間限定セール」がAPIでどう見えるか（運営者の「FANZAの素人のセールの絞り込みに『期間限定セール』がある。タグに『セール』とだけ
    書いてある作品が、たぶんそれ」。2026-10-12 夜）。人気順を5万本まで読み、キャンペーンの名前（期間ごと）・ジャンルの札にセール/OFF/期間限定がある作品・
    キャンペーンが無いのに値引きされている作品を数え、品番・価格・ジャンルの札・キャンペーンの形の見本を出す（品番・価格・札の名前だけ。個人の情報は無い）"""
    import time
    from collections import Counter
    sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    import get_new_releases as G
    now = datetime.now(JST)
    lte = now.strftime("%Y-%m-%dT23:59:59")
    say(f"## 19) 素人の期間限定セール（{now.strftime('%H:%M')}の時点・人気順の上位{G.API_OFFSET_MAX}本）")
    camps, tags, nocamp_n, samples_tag, samples_nocamp, scanned, calls, fails, off, t0 = Counter(), Counter(), 0, [], [], 0, 0, 0, 1, time.time()
    deliv = Counter()
    while off <= G.API_OFFSET_MAX and fails < 3:
        time.sleep(0.2)
        res, err = call("ItemList", {"site": "FANZA", "service": "digital", "floor": "videoc", "sort": "rank", "hits": 100, "offset": off, "lte_date": lte})
        calls += 1
        if err:
            fails += 1
            continue
        fails = 0
        items = res.get("items") or []
        for pos, x in enumerate(items):
            scanned += 1
            for c in x.get("campaign") or []:
                if isinstance(c, dict):
                    camps[(str(c.get("title"))[:40], str(c.get("date_begin"))[:16], str(c.get("date_end"))[:16])] += 1
            gnames = [str(g.get("name")) for g in ((x.get("iteminfo") or {}).get("genre") or []) if isinstance(g, dict)]
            st = [g for g in gnames if re.search(r"セール|OFF|ＯＦＦ|期間限定|特価|割引", g)]
            for g in st:
                tags[g] += 1
            prices = x.get("prices") if isinstance(x.get("prices"), dict) else {}
            price, lp = G.parse_yen(prices.get("price")), G.parse_yen(prices.get("list_price"))
            dl = prices.get("deliveries") or {}
            dls = dl.get("delivery") if isinstance(dl, dict) else dl
            dls = dls if isinstance(dls, list) else ([dls] if dls else [])
            dl_off = [d for d in dls if isinstance(d, dict) and G.parse_yen(d.get("price")) and G.parse_yen(d.get("list_price")) and G.parse_yen(d.get("price")) < G.parse_yen(d.get("list_price"))]
            if dl_off:
                deliv["配信形式のどれかが値引き"] += 1
            if not x.get("campaign") and ((price and lp and price < lp) or dl_off):
                nocamp_n += 1
                if len(samples_nocamp) < 6:
                    samples_nocamp.append((off + pos, str(x.get("content_id")), price, lp, [(d.get("type"), d.get("price"), d.get("list_price")) for d in dls][:4], st))
            if st and len(samples_tag) < 6:
                samples_tag.append((off + pos, str(x.get("content_id")), price, lp, st, [str(c.get("title"))[:30] for c in x.get("campaign") or [] if isinstance(c, dict)]))
        if len(items) < 100:
            break
        off += 100
    say(f"- 読んだ {scanned}本（{calls}回・{int(time.time() - t0)}秒）・失敗で止まった {fails >= 3}")
    say(f"- キャンペーン（名前・始まり・終わり）: {dict(camps.most_common(10))}")
    say(f"- ジャンルの札でセールらしいもの: {dict(tags.most_common(10))}")
    say(f"- キャンペーンが無いのに値引きされている作品: {nocamp_n}本・{dict(deliv)}")
    say(f"- 見本（キャンペーン無しの値引き。順位・品番・価格・定価・配信形式・札）: {samples_nocamp}")
    say(f"- 見本（セールらしい札。順位・品番・価格・定価・札・キャンペーン）: {samples_tag}")


def probe_sale_ends():
    """20) 素人の期間限定セールの作品がAPIでどう見えるか（キーワードで直接さがす。人気順の5万本より下にあるかも）と、
    売り場ごとのセールの終わりの日時がAPIにあるか（運営者の「FANZAは、どの売り場もセールの期間（何時何分まで）を出している」。2026-10-12 夜）。
    作品のタイトル・名前は出さない（品番・人気順の位置・価格・キャンペーンの形だけ）"""
    import time
    from collections import Counter
    sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    import get_new_releases as G
    now = datetime.now(JST)
    lte = now.strftime("%Y-%m-%dT23:59:59")
    say(f"## 20a) 素人の期間限定セール（{now.strftime('%H:%M')}の時点・FANZAの期間限定セールの一覧に出ていた作品の名前の一部で、キーワード検索）")
    for kw in ("HONO", "cerine"):
        time.sleep(0.3)
        res, err = call("ItemList", {"site": "FANZA", "service": "digital", "floor": "videoc", "hits": 20, "offset": 1, "keyword": kw, "sort": "rank"})
        if err:
            say(f"- 「{kw}」: ×（{err[:80]}）")
            continue
        rows = []
        for x in res.get("items") or []:
            pr = x.get("prices") if isinstance(x.get("prices"), dict) else {}
            dl = pr.get("deliveries") or {}
            dls = dl.get("delivery") if isinstance(dl, dict) else dl
            dls = dls if isinstance(dls, list) else ([dls] if dls else [])
            rows.append((str(x.get("content_id")), pr.get("price"), pr.get("list_price"), [(d.get("type"), d.get("price"), d.get("list_price")) for d in dls if isinstance(d, dict)][:3],
                         [(str(c.get("title"))[:20], str(c.get("date_begin"))[:16], str(c.get("date_end"))[:16]) for c in x.get("campaign") or [] if isinstance(c, dict)], sorted(pr.keys())))
        say(f"- 「{kw}」: 全体{res.get('total_count')}本・{rows[:8]}")

    say("## 20b) 売り場ごとのセールの終わりの日時（人気順の上から。キャンペーンの date_end があるか・キャンペーンの項目の名前・セールの札の名前に日時があるか）")
    for key, svc, flr, pages in (("doujin", "doujin", "digital_doujin", 30), ("game", "pcgame", "digital_pcgame", 10), ("anime", "digital", "anime", 5), ("videoa", "digital", "videoa", 10)):
        camp_n, end_n, keys, ends, sale_tags = 0, 0, Counter(), Counter(), Counter()
        for off in range(1, pages * 100, 100):
            time.sleep(0.3)
            res, err = call("ItemList", {"site": "FANZA", "service": svc, "floor": flr, "sort": "rank", "hits": 100, "offset": off, "lte_date": lte})
            if err:
                break
            for x in res.get("items") or []:
                for c in x.get("campaign") or []:
                    if not isinstance(c, dict):
                        continue
                    camp_n += 1
                    keys[tuple(sorted(c.keys()))] += 1
                    e = str(c.get("date_end") or "")
                    if e:
                        end_n += 1
                        ends[e[11:16] if len(e) >= 16 else e] += 1
                for g in ((x.get("iteminfo") or {}).get("genre") or []):
                    n = str((g or {}).get("name") or "")
                    if re.search(r"セール|OFF|期間|まで|\d+/\d+|\d+月", n):
                        sale_tags[re.sub(r"[0-9]", "#", n)[:30]] += 1
        say(f"- {key}: キャンペーン {camp_n}件・終わりの日時あり {end_n}件・終わりの時刻 {dict(ends.most_common(5))}・項目 {dict(keys.most_common(3))}・セールらしい札（数字は#） {dict(sale_tags.most_common(6))}")


def probe_affiliate_suffixes():
    """24: API 用のアフィリエイトID（末尾990〜999）が使えるか。ページの種類ごとに ID を分ける前の確かめ（2026-12-02）。
    末尾だけを変えて ItemList を1件ずつ呼び、応答の affiliateURL の af_id がその末尾になるかを見る（ID そのものは出さない）"""
    say("## 24. アフィリエイトIDの末尾（990〜999・くらべに 989 と 900）")
    base = AFFILIATE_ID.rsplit("-", 1)[0] if "-" in AFFILIATE_ID else AFFILIATE_ID
    for suffix in ["989", "900"] + [str(n) for n in range(990, 1000)]:
        aff = f"{base}-{suffix}"
        q = {"api_id": API_ID, "affiliate_id": aff, "output": "json", "site": "FANZA", "service": "digital", "floor": "videoa", "hits": 1}
        url = BASE + "ItemList?" + urllib.parse.urlencode(q)
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
            with urllib.request.urlopen(req, timeout=30) as res:
                data = json.loads(res.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            say(f"- 末尾{suffix}: HTTP {e.code}（{e.read().decode('utf-8', 'replace')[:160].replace(API_ID, '***').replace(base, '***')}）")
            continue
        except Exception as e:  # noqa: BLE001
            say(f"- 末尾{suffix}: {type(e).__name__}")
            continue
        result = data.get("result") or {}
        items = result.get("items") or []
        aurl = (items[0].get("affiliateURL") or "") if items else ""
        m = re.search(r"af_id=([^&]+)", aurl)
        got = m.group(1).rsplit("-", 1)[-1] if m else "なし"
        msg = str(result.get("message") or "")[:120].replace(base, "***")
        say(f"- 末尾{suffix}: status={result.get('status')} 件数={len(items)} 応答の af_id の末尾={got}" + (f" message={msg}" if msg else ""))


def main():
    if not API_ID:
        sys.exit("❌ API_ID が設定されていません")
    if os.environ.get("PROBE_ONLY") == "24":
        probe_affiliate_suffixes()
        finish()
        return
    if os.environ.get("PROBE_ONLY") == "23":
        probe_actress_history_run()
        finish()
        return
    if os.environ.get("PROBE_ONLY") == "21":
        probe_video_ten_yen()
        finish()
        return
    if os.environ.get("PROBE_ONLY") == "13":
        probe_ten_yen()
        finish()
        return
    if os.environ.get("PROBE_ONLY") == "20":
        probe_sale_ends()
        finish()
        return
    if os.environ.get("PROBE_ONLY") == "19":
        probe_limited_sale()
        finish()
        return
    if os.environ.get("PROBE_ONLY") == "18":
        probe_floor_campaigns()
        finish()
        return
    if os.environ.get("PROBE_ONLY") == "17":
        probe_floor_extras()
        finish()
        return
    if os.environ.get("PROBE_ONLY") == "16":
        probe_daily_sale()
        finish()
        return
    if os.environ.get("PROBE_ONLY") == "15":
        probe_sales_refresh()
        finish()
        return
    if os.environ.get("PROBE_ONLY") == "14":
        probe_book_prices()
        finish()
        return
    today = datetime.now(JST).replace(hour=0, minute=0, second=0, microsecond=0)
    fmt = "%Y-%m-%dT%H:%M:%S"
    try:
        archive = json.load(open(DATA_PATH, encoding="utf-8"))
    except (OSError, ValueError):
        archive = []
    base = {"site": "FANZA", "service": "digital", "floor": "videoa"}

    # 新しい売り場の下調べ（運営者の希望「アニメ動画・素人・成人映画・FANZAブックス（コミック・写真集）・VR見放題も」。2026-10-10）
    sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__))))
    try:
        from claude_comments import title_block_reason as tbr
    except Exception:  # noqa: BLE001
        tbr = lambda x: ""  # noqa: E731
    from collections import Counter

    def masked(u, cid):
        u = str(u or "")
        if cid:
            u = u.replace(cid, "{cid}")
        return re.sub(r"[0-9]", "#", u)[:110]

    for n_, (label, svc, flr) in enumerate((("アニメ動画", "digital", "anime"), ("素人", "digital", "videoc"), ("成人映画", "digital", "nikkatsu"),
                                             ("ブックス・コミック", "ebook", "comic"), ("ブックス・写真集", "ebook", "photo"), ("VR見放題", "monthly", "vr")), start=1):
        say(f"## 11-{n_}) 新しい売り場: {label}（{svc}/{flr}）")
        got, total = [], None
        for off in (1, 101, 201):
            res, err = call("ItemList", {"site": "FANZA", "service": svc, "floor": flr, "sort": "rank", "hits": 100, "offset": off})
            if err:
                say(f"- offset={off}: ❌ {err}")
                break
            total = res.get("total_count")
            got += res.get("items") or []
        if not got:
            continue
        keys, info_keys, img_forms, smp_forms, aff_forms, price_forms = Counter(), Counter(), Counter(), Counter(), Counter(), Counter()
        blocked = cid_bad = with_review = with_actress = with_author = with_maker = with_movie = future = 0
        today_s = today.strftime("%Y-%m-%d")
        for x in got:
            cid = str(x.get("content_id") or "")
            keys.update(x.keys())
            info = x.get("iteminfo") or {}
            info_keys.update(info.keys())
            img_forms[masked((x.get("imageURL") or {}).get("large"), cid)] += 1
            smp = x.get("sampleImageURL") or {}
            smp_forms[",".join(sorted(smp.keys())) + " " + masked(((smp.get("sample_l") or smp.get("sample_s") or {}).get("image") or [""])[0], cid)] += 1
            aff_forms[mask_url(x.get("affiliateURL"))] += 1
            pr = x.get("prices") or {}
            price_forms[re.sub(r"[0-9]", "#", f"{pr.get('price')}|{pr.get('list_price')}")] += 1
            texts = [x.get("title")] + [g.get("name") for k in ("genre", "series", "maker", "author", "label") for g in info.get(k) or [] if isinstance(g, dict)]
            if any(t and tbr({"title": str(t)}) == "minor" for t in texts):
                blocked += 1
            if not re.match(r"^[A-Za-z0-9_\-]{1,40}$", cid):
                cid_bad += 1
            with_review += bool(x.get("review"))
            with_actress += bool(info.get("actress"))
            with_author += bool(info.get("author"))
            with_maker += bool(info.get("maker"))
            with_movie += bool(x.get("sampleMovieURL"))
            future += str(x.get("date") or "")[:10] > today_s
        say(f"- 取得 {len(got)}本 / 全体 {total} / 未成年を連想させる {blocked}本 / 品番の形が違う {cid_bad}本 / 予約 {future}本 / レビューあり {with_review} / 出演者あり {with_actress} / 作者あり {with_author} / メーカーあり {with_maker} / サンプル動画あり {with_movie}")
        say(f"- 項目: {', '.join(sorted(keys))} / iteminfo: {dict(info_keys.most_common(12))}")
        say(f"- 表紙の形: {img_forms.most_common(3)}")
        say(f"- サンプル画像の形: {smp_forms.most_common(2)}")
        say(f"- リンクの形: {aff_forms.most_common(2)} / 価格の形: {price_forms.most_common(4)}")
        ex = got[0]
        say(f"- 1本目: 品番 {ex.get('content_id')} / volume {ex.get('volume')} / 発売日 {ex.get('date')} / iteminfo {json.dumps({k: [g.get('name') for g in v][:3] for k, v in (ex.get('iteminfo') or {}).items() if isinstance(v, list)}, ensure_ascii=False)[:300]}")

    # 新しい売り場の画像（表紙の大きさ・ほかのサイトの中で読めるか・pics.dmm.co.jp にも同じ画像があるか）
    def jpeg_size(data):
        i = 2
        while i < len(data) - 9:
            if data[i] != 0xFF:
                i += 1
                continue
            m = data[i + 1]
            if m in (0xC0, 0xC1, 0xC2):
                return int.from_bytes(data[i + 7:i + 9], "big"), int.from_bytes(data[i + 5:i + 7], "big")
            i += 2 + int.from_bytes(data[i + 2:i + 4], "big")
        return None

    def fetch_img(url, referer=None):
        try:
            h = {"User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1"}
            if referer:
                h["Referer"] = referer
            with urllib.request.urlopen(urllib.request.Request(url, headers=h), timeout=20) as r:
                body = r.read()
                return r.status, len(body), jpeg_size(body), body
        except Exception as e:  # noqa: BLE001
            return type(e).__name__ + str(getattr(e, "code", "")), 0, None, b""

    for n_, (label, svc, flr) in enumerate((("素人", "digital", "videoc"), ("ブックス・コミック", "ebook", "comic"), ("ブックス・写真集", "ebook", "photo"), ("成人映画", "digital", "nikkatsu")), start=1):
        say(f"## 12-{n_}) 画像: {label}")
        res, err = call("ItemList", {"site": "FANZA", "service": svc, "floor": flr, "sort": "rank", "hits": 2})
        if err:
            say(f"- ❌ {err}")
            continue
        for x in res.get("items") or []:
            cid = str(x.get("content_id") or "")
            imgs = x.get("imageURL") or {}
            say(f"- {cid}: imageURL {json.dumps({k: masked(v, cid) for k, v in imgs.items()}, ensure_ascii=False)}")
            for k in ("large", "small", "list"):
                u = imgs.get(k)
                if not u:
                    continue
                st, ln, sz, body = fetch_img(u)
                st2, ln2, _, _ = fetch_img(u, "https://av-sale-guide.com/")
                line = f"  - {k}: 状態 {st} {ln}バイト {sz} / ほかのサイトから {st2} {ln2}バイト"
                if "ebook-assets.dmm.co.jp/" in u:
                    alt = u.replace("https://ebook-assets.dmm.co.jp/", "https://pics.dmm.co.jp/")
                    st3, ln3, sz3, body3 = fetch_img(alt)
                    line += f" / pics.dmm.co.jp: {st3} {ln3}バイト {sz3} 同じ中身={body3 == body and bool(body)}"
                    small = re.sub(r"pl\.jpg$", "ps.jpg", u)
                    if small != u:
                        st4, ln4, sz4, _ = fetch_img(small)
                        line += f" / ps.jpg: {st4} {ln4}バイト {sz4}"
                say(line)
            if not imgs.get("large") and svc == "digital":
                for guess in (f"https://pics.dmm.co.jp/digital/amateur/{cid}/{cid}jp.jpg", f"https://pics.dmm.co.jp/digital/amateur/{cid}/{cid}jm.jpg", f"https://pics.dmm.co.jp/digital/video/{cid}/{cid}pl.jpg"):
                    st, ln, sz, _ = fetch_img(guess)
                    say(f"  - 推測 {masked(guess, cid)}: {st} {ln}バイト {sz}")
            break

    say("\n## 8) まだ使っていないAPI・項目（レビュー・評価順・フロア・ジャンル・メーカー・シリーズ・作者の検索）")
    res, err = call("ItemList", dict(base, sort="rank", hits=5))
    if err:
        say(f"- 人気順の review: ❌ {err}")
    else:
        say("- 人気順の上位5本の review: " + " / ".join(f"{x.get('content_id')}={json.dumps(x.get('review'), ensure_ascii=False)}" for x in res.get("items") or []))
        it = (res.get("items") or [{}])[0]
        say("- iteminfo のキー: " + ", ".join(sorted((it.get("iteminfo") or {}).keys())) + " / 項目のキー: " + ", ".join(sorted(it.keys())))
    res, err = call("ItemList", dict(base, sort="review", hits=5))
    say("- sort=review（評価順）の上位5本: " + (f"❌ {err}" if err else " / ".join(f"{x.get('content_id')}（{str(x.get('date'))[:10]}）={json.dumps(x.get('review'), ensure_ascii=False)}" for x in res.get("items") or [])))
    for label, fl in (("同人", {"site": "FANZA", "service": "doujin", "floor": "digital_doujin"}), ("ゲーム", {"site": "FANZA", "service": "pcgame", "floor": "digital_pcgame"})):
        res, err = call("ItemList", dict(fl, sort="rank", hits=3))
        say(f"- {label}の人気順の review・iteminfo のキー: " + (f"❌ {err}" if err else " / ".join(f"{x.get('content_id')}={json.dumps(x.get('review'), ensure_ascii=False)}" for x in res.get("items") or [])
            + " / " + ", ".join(sorted(((res.get("items") or [{}])[0].get("iteminfo") or {}).keys()))))
    res, err = call("FloorList", {})
    floor_ids = {}
    if err:
        say(f"- FloorList: ❌ {err}")
    else:
        for site_ in res.get("site") or []:
            if site_.get("code") != "FANZA":
                continue
            for sv in site_.get("service") or []:
                fls = [f"{f.get('name')}({f.get('code')}/{f.get('id')})" for f in sv.get("floor") or []]
                for f in sv.get("floor") or []:
                    floor_ids[(sv.get("code"), f.get("code"))] = f.get("id")
                say(f"- FANZA の {sv.get('name')}（{sv.get('code')}）: " + "、".join(fls))
    say("\n## 9) ジャンル・メーカー・シリーズ・作者の検索API（売り場ごと）")
    for label, key in (("動画", ("digital", "videoa")), ("同人", ("doujin", "digital_doujin")), ("ゲーム", ("pcgame", "digital_pcgame"))):
        fid = floor_ids.get(key)
        if not fid:
            say(f"- {label}: フロアの id が分からない")
            continue
        for api, extra in (("GenreSearch", {}), ("MakerSearch", {}), ("SeriesSearch", {}), ("AuthorSearch", {})):
            res, err = call(api, dict(floor_id=fid, hits=3, **extra))
            if err:
                say(f"- {label} {api}: ❌ {err}")
                continue
            rows = next((v for k, v in res.items() if isinstance(v, list)), [])
            say(f"- {label} {api}: 全体 {res.get('total_count')}件 / キー {sorted(rows[0].keys()) if rows else '-'} / 例 {[(r.get('name'), r.get('ruby')) for r in rows[:2]]}")
    say("\n## 10) ジャンルを指定した人気順・評価順")
    res, err = call("GenreSearch", dict(floor_id=floor_ids.get(("digital", "videoa")) or 43, hits=100))
    if not err:
        g = next((r for r in res.get("genre") or [] if r.get("name") in ("巨乳", "人妻・主婦", "単体作品")), None)
        if g:
            r2, e2 = call("ItemList", dict(base, article="genre", article_id=g.get("genre_id"), sort="rank", hits=3))
            say(f"- ItemList article=genre（{g.get('name')}）: " + (f"❌ {e2}" if e2 else f"全体 {r2.get('total_count')}件 / 上位 {[x.get('content_id') for x in r2.get('items') or []]}"))
            r3, e3 = call("ItemList", dict(base, article="genre", article_id=g.get("genre_id"), sort="review", hits=3))
            say(f"- 同じジャンルの評価順: " + (f"❌ {e3}" if e3 else str([(x.get('content_id'), (x.get('review') or {}).get('count'), (x.get('review') or {}).get('average')) for x in r3.get('items') or []])))
    for label, fl in (("同人", {"site": "FANZA", "service": "doujin", "floor": "digital_doujin"}), ("ゲーム", {"site": "FANZA", "service": "pcgame", "floor": "digital_pcgame"})):
        r4, e4 = call("ItemList", dict(fl, sort="review", hits=5))
        say(f"- {label}の評価順: " + (f"❌ {e4}" if e4 else str([(x.get('content_id'), (x.get('review') or {}).get('count'), (x.get('review') or {}).get('average')) for x in r4.get('items') or []])))
    with_review = 0
    total = 0
    for off in (1, 101, 1001):
        r5, e5 = call("ItemList", dict(base, sort="rank", hits=100, offset=off))
        if not e5:
            got = r5.get("items") or []
            total += len(got)
            with_review += sum(1 for x in got if x.get("review"))
    say(f"- 動画の人気順（1〜100・101〜200・1001〜1100本目）で、レビューのある作品: {with_review}/{total}本")

    say("\n## 7) 安い順（sort=-price）で、10円の作品を見つけられるか（動画・同人・ゲーム）")
    floors = (("動画", base), ("同人", {"site": "FANZA", "service": "doujin", "floor": "digital_doujin"}),
              ("ゲーム", {"site": "FANZA", "service": "pcgame", "floor": "digital_pcgame"}))

    def yen(v):
        m = re.match(r"^\s*([0-9][0-9,]*)", str(v or ""))
        return int(m.group(1).replace(",", "")) if m else None

    for label, fl in floors:
        for sort in ("-price", "price"):
            for off in ((1, 101, 501) if sort == "-price" else (1,)):
                res, err = call("ItemList", dict(fl, sort=sort, hits=100, offset=off))
                if err:
                    say(f"- {label} sort={sort} offset={off}: ❌ {err}")
                    continue
                got = res.get("items") or []
                pr = [(yen((x.get("prices") or {}).get("price")), yen((x.get("prices") or {}).get("list_price"))) for x in got]
                now = [p for p, _ in pr if p is not None]
                mono = all(a <= b for a, b in zip(now, now[1:])) if sort == "-price" else all(a >= b for a, b in zip(now, now[1:]))
                disc = sum(1 for p, l in pr if p is not None and l is not None and p < l)
                raw_forms = sorted({re.sub(r"[0-9]", "#", str((x.get("prices") or {}).get("price"))) for x in got})[:5]
                camps = sorted({str(c.get("title"))[:24] for x in got for c in (x.get("campaign") or []) if isinstance(c, dict)})[:8]
                say(f"- {label} sort={sort} offset={off}: {len(got)}件 / 全体 {res.get('total_count')} / 価格 {now[:12]}… 最後 {now[-3:]} / 価格の順に並ぶ={mono} / 値引き中 {disc}件 / 0円 {sum(1 for p in now if p == 0)}件 / 10円 {sum(1 for p in now if p == 10)}件 / 10円以下 {sum(1 for p in now if p <= 10)}件 / 価格の書き方 {raw_forms} / キャンペーン名 {camps}")
                if sort == "-price" and off == 1:
                    ten = [x for x in got if yen((x.get("prices") or {}).get("price")) == 10][:3]
                    for x in ten:
                        say(f"  - 10円の例: {x.get('content_id')} 定価 {(x.get('prices') or {}).get('list_price')} / deliveries {json.dumps((x.get('prices') or {}).get('deliveries'), ensure_ascii=False)[:300]} / campaign {json.dumps(x.get('campaign'), ensure_ascii=False)[:200]} / 発売日 {str(x.get('date'))[:10]}")
                    cheap = [x for x in got if (yen((x.get("prices") or {}).get("price")) or 0) > 0][:2]
                    for x in cheap:
                        say(f"  - 0円より上の最初の例: {x.get('content_id')} 価格 {(x.get('prices') or {}).get('price')} 定価 {(x.get('prices') or {}).get('list_price')} / campaign {json.dumps(x.get('campaign'), ensure_ascii=False)[:160]}")

    say("\n## 0) 過去作品の集め方（人気順・発売済みだけ・offset で続きから）")
    lte = today.replace(hour=23, minute=59, second=59).strftime(fmt)
    for off in (1, 101, 2501, 4901):  # APIの offset の上限（G.API_OFFSET_MAX）をこえる位置は呼ばない（issue #322）
        res, err = call("ItemList", dict(base, sort="rank", hits=100, offset=off, lte_date=lte))
        if err:
            say(f"- offset={off}: ❌ {err}")
            continue
        got = res.get("items") or []
        days = sorted(str(x.get("date", ""))[:10] for x in got if x.get("date"))
        future = sum(1 for d in days if d > today.strftime("%Y-%m-%d"))
        say(f"- offset={off}: 取得 {len(got)}件 / 全体 {res.get('total_count')}件 / first_position {res.get('first_position')} / 発売日 {days[0] if days else '-'}〜{days[-1] if days else '-'} / 未来の発売日 {future}件")
    res1, _ = call("ItemList", dict(base, sort="rank", hits=100, offset=1, lte_date=lte))
    res2, _ = call("ItemList", dict(base, sort="rank", hits=100, offset=101, lte_date=lte))
    if res1 and res2:
        a = {x.get("content_id") for x in res1.get("items") or []}
        b = {x.get("content_id") for x in res2.get("items") or []}
        say(f"- 1〜100本目と101〜200本目の重なり: {len(a & b)}件（0なら、offset で続きを取れている）")

    say("\n## 1) ItemList（新しい作品）の項目")
    res, err = call("ItemList", dict(base, sort="date", hits=20, gte_date=(today - timedelta(days=3)).strftime(fmt), lte_date=today.replace(hour=23, minute=59, second=59).strftime(fmt)))
    if err:
        say(f"❌ {err}")
        items = []
    else:
        items = res.get("items") or []
        say(f"- 取得 {len(items)}件 / 全体 {res.get('total_count')}件")
        if items:
            it = items[0]
            say("- 1件目の項目（形）: " + shape({k: v for k, v in it.items() if k not in ("title", "affiliateURL", "affiliateURLsp", "URL", "URLsp")}))
            say("- sampleMovieURL（値）: " + json.dumps(it.get("sampleMovieURL"), ensure_ascii=False))
            say("- review: " + json.dumps(it.get("review"), ensure_ascii=False))
            say("- iteminfo.actress（id と名前）: " + json.dumps((it.get("iteminfo") or {}).get("actress"), ensure_ascii=False))
        movies = [x.get("sampleMovieURL") for x in items]
        say(f"- サンプル動画あり: {sum(1 for m in movies if m)}件 / 20件中。pc_flag=1: {sum(1 for m in movies if m and m.get('pc_flag') in (1, '1'))}件、sp_flag=1: {sum(1 for m in movies if m and m.get('sp_flag') in (1, '1'))}件")
        say(f"- 出演者あり: {sum(1 for x in items if (x.get('iteminfo') or {}).get('actress'))}件 / 出演者なし: {sum(1 for x in items if not (x.get('iteminfo') or {}).get('actress'))}件")

    say("\n## 2) ItemList sort=rank（人気順 = 売れ筋）の上位")
    for label, extra in (("日付の絞り込みなし", {}), ("発売日が直近30日", {"gte_date": (today - timedelta(days=30)).strftime(fmt), "lte_date": today.replace(hour=23, minute=59, second=59).strftime(fmt)})):
        res, err = call("ItemList", dict(base, sort="rank", hits=5, **extra))
        if err:
            say(f"- {label}: ❌ {err}")
            continue
        rows = [f"{x.get('content_id')}（発売日 {str(x.get('date'))[:10]}）" for x in (res.get("items") or [])]
        say(f"- {label}: " + " / ".join(rows))

    say("\n## 3) ItemList を cid（品番）で指定して取り直せるか")
    for entry in [x for x in archive if isinstance(x, dict) and x.get("cid")][:3]:
        res, err = call("ItemList", dict(base, cid=entry["cid"], hits=5))
        if err:
            say(f"- {entry['cid']}: ❌ {err}")
            continue
        got = res.get("items") or []
        say(f"- {entry['cid']}: {len(got)}件 / 先頭の cid = {got[0].get('content_id') if got else None} / sampleMovieURL あり = {bool(got and got[0].get('sampleMovieURL'))} / 出演者 = {[a.get('name') for a in ((got[0].get('iteminfo') or {}).get('actress') or [])] if got else None}")

    say("\n## 4) ActressSearch（出演者）")
    actress = None
    for it in items:
        for a in (it.get("iteminfo") or {}).get("actress") or []:
            if a.get("id") and a.get("name"):
                actress = a
                break
        if actress:
            break
    if not actress:
        say("- 出演者つきの作品が取れなかったので、スキップ")
    else:
        res, err = call("ActressSearch", {"actress_id": actress["id"], "hits": 3})
        if err:
            say(f"❌ actress_id={actress['id']}: {err}")
        else:
            rows = res.get("actress") or []
            say(f"- actress_id 指定: {len(rows)}件（total_count {res.get('total_count')}）")
            if rows:
                a = rows[0]
                say("- 項目（形）: " + shape(a))
                say("- 個人情報の項目は、あるかどうかだけ: " + ", ".join(f"{k}={'あり' if a.get(k) else 'なし'}" for k in sorted(PERSONAL)))
                say("- 体型・画像（値）: " + json.dumps({k: a.get(k) for k in ("name", "ruby", "bust", "cup", "waist", "hip", "height")}, ensure_ascii=False))
                say("- imageURL（値）: " + json.dumps(a.get("imageURL"), ensure_ascii=False))
                say("- listURL（形）: " + json.dumps({k: mask_url(v) for k, v in (a.get("listURL") or {}).items()}, ensure_ascii=False))
                bd = str(a.get("birthday") or "")
                say(f"- birthday の書き方: {re.sub(r'[0-9]', '#', bd) or '（なし）'}")
        # 名前（keyword）で探したとき、同じ名前が何人出るか
        names = []
        for entry in archive:
            for n in (entry.get("actress") or []) if isinstance(entry, dict) else []:
                if n not in names:
                    names.append(n)
        for name in names[:5]:
            res, err = call("ActressSearch", {"keyword": name, "hits": 5})
            if err:
                say(f"- keyword={name}: ❌ {err}")
                continue
            rows = res.get("actress") or []
            exact = [a for a in rows if a.get("name") == name]
            say(f"- keyword={name}: {len(rows)}件 / 名前が完全に一致 {len(exact)}件 / id = {[a.get('id') for a in exact]}")
        # 出演者の他の作品を、ItemList で取れるか
        res, err = call("ItemList", dict(base, article="actress", article_id=actress["id"], sort="date", hits=3))
        say(f"- ItemList article=actress（{actress.get('name')}）: " + (f"❌ {err}" if err else f"{len(res.get('items') or [])}件 / 全体 {res.get('total_count')}件"))

    say("\n## 5) ActressSearch: 体型などが入っている出演者の値の書き方")
    for aid in ("1017139", "1047611", "1043753", "1092663", "1056220"):
        res, err = call("ActressSearch", {"actress_id": aid, "hits": 1})
        rows = [] if err else (res.get("actress") or [])
        if not rows:
            say(f"- id={aid}: {'❌ ' + err if err else '0件'}")
            continue
        a = rows[0]
        bd = str(a.get("birthday") or "")
        lurl = urllib.parse.parse_qs(urllib.parse.urlparse(str((a.get("listURL") or {}).get("digital") or "")).query).get("lurl", [""])[0]
        lq = urllib.parse.urlparse(lurl)
        say(f"- id={aid} {a.get('name')}: " + json.dumps({k: a.get(k) for k in ("bust", "cup", "waist", "hip", "height")}, ensure_ascii=False)
            + f" / birthday={re.sub(r'[0-9]', '#', bd) or 'なし'} / 型 bust={type(a.get('bust')).__name__} height={type(a.get('height')).__name__}"
            + f" / 画像 {a.get('imageURL')} / digital の飛び先 {lq.scheme}://{lq.netloc}{lq.path}?{urllib.parse.urlencode({k: re.sub(r'[0-9]', '#', v[0]) for k, v in urllib.parse.parse_qs(lq.query).items()})}")

    say("\n## 6) サンプル動画のページ（iframe で埋め込めるか）")
    movie = None
    for it in items:
        m = it.get("sampleMovieURL") or {}
        if m.get("size_720_480"):
            movie = m["size_720_480"]
            break
    if not movie:
        say("- サンプル動画のURLが無いのでスキップ")
    else:
        try:
            req = urllib.request.Request(movie, headers={"User-Agent": "Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1", "Referer": "https://av-sale-guide.com/"})
            with urllib.request.urlopen(req, timeout=30) as res:
                head = {k.lower(): v for k, v in res.headers.items()}
                body = res.read(200000).decode("utf-8", "replace")
                final = urllib.parse.urlparse(res.geturl())
            say(f"- 状態 {res.status} / 最終URL {final.scheme}://{final.netloc}{re.sub(r'[0-9]+', '#', final.path)}")
            say("- x-frame-options: " + str(head.get("x-frame-options")) + " / content-security-policy(frame-ancestors): " + str(re.findall(r"frame-ancestors[^;]*", head.get("content-security-policy", "")) or None))
            say("- content-type: " + str(head.get("content-type")) + f" / 本文 {len(body)}文字 / 年齢確認らしい語: {bool(re.search('age_check|年齢確認|18歳', body))} / video または source タグ: {bool(re.search('<video|<source|mp4|m3u8', body))}")
        except Exception as e:  # noqa: BLE001
            say(f"- 取得できませんでした: {type(e).__name__}: {str(e)[:150]}")

    finish()


def probe_video_ten_yen():
    """21) 動画の10円セール: サイトのセールの記録（sale.json）で10円の作品が、安い順（sort=-price）のどこにあるか・価格の形
    （2026-10-24。動画の10円セールが始まっているのに、安い順の読み取りで1本も見つからなかった）"""
    import time
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import ten_yen as T
    sale = json.load(open(os.path.join("site", "src", "data", "sale.json"), encoding="utf-8"))
    cids = [r["c"] for r in sale.get("items") or [] if r.get("p") == 10][:8]
    say(f"## 21-a) sale.json で10円の動画 {len(cids)}本: 1本ずつの価格の形")
    for cid in cids:
        time.sleep(0.4)
        res, err = call("ItemList", {"site": "FANZA", "service": "digital", "floor": "videoa", "cid": cid, "hits": 1})
        if err:
            say(f"- {cid}: ❌ {err}")
            continue
        it = (res.get("items") or [{}])[0]
        pr = it.get("prices") or {}
        say(f"- {cid}: price={pr.get('price')!r} list_price={pr.get('list_price')!r} deliveries={[ (d.get('type'), d.get('price'), d.get('list_price')) for d in ((pr.get('deliveries') or {}).get('delivery') or [])][:4]} campaign={[ (c.get('title'), c.get('date_end')) for c in (it.get('campaign') or [])][:2]}")
    base = {"site": "FANZA", "service": "digital", "floor": "videoa"}
    for label, extra in (("安い順（sort=-price）の先頭", {"sort": "-price"}), ("キーワード「10円」・安い順", {"sort": "-price", "keyword": "10円"}), ("キーワード「10円セール」", {"keyword": "10円セール"})):
        time.sleep(0.4)
        res, err = call("ItemList", dict(base, offset=1, hits=100, **extra))
        say(f"## 21-b) {label}")
        if err:
            say(f"- ❌ {err}")
            continue
        items = res.get("items") or []
        prices = [T.price_pair(x)[0] for x in items]
        tens = [x.get("content_id") for x in items if T.price_pair(x)[0] == 10]
        say(f"- 全体 {res.get('total_count')}本・先頭の価格 {prices[:10]}・100本のうち10円 {len(tens)}本（{tens[:5]}）・sale.json の10円にある {len(set(tens) & set(cids))}本")
    # 10円の作品は、安い順の何本目あたりにあるか（先頭から5,000本まで、100本ずつ。見つかったら止める）
    say("## 21-c) 安い順の中で、sale.json の10円の作品が出てくる位置")
    want, found, price_seen = set(cids), {}, []
    for off in range(1, 5001, 100):
        time.sleep(0.4)
        res, err = call("ItemList", dict(base, sort="-price", offset=off, hits=100))
        if err:
            say(f"- ❌ {off}本目から: {err}")
            break
        items = res.get("items") or []
        for i, x in enumerate(items):
            if x.get("content_id") in want:
                found[x.get("content_id")] = off + i
        if items:
            price_seen.append((off, T.price_pair(items[0])[0], T.price_pair(items[-1])[0]))
        if len(found) == len(want) or len(items) < 100:
            break
    say(f"- 見つかった位置 {found}・読んだ所の価格（位置, はじめ, 終わり） {price_seen[:6]} … {price_seen[-3:]}")


def probe_actress_history_run():
    """23) 女優の歩み: scripts/actress_history.py を本物のAPIで少しだけ動かし、まとめの形を見る（保存はしない。2026-10-27）"""
    import tempfile
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import actress_history as H
    H.G.API_ID = API_ID
    H.G.AFFILIATE_ID = AFFILIATE_ID
    with tempfile.TemporaryDirectory() as d:
        H.PATH = os.path.join(d, "actress_history.json")
        today = datetime.now(JST).strftime("%Y-%m-%d")
        done = H.run(today, max_calls=int(os.environ.get("PROBE_CALLS", "60")))
        data = json.load(open(H.PATH, encoding="utf-8")) if done else {"actresses": {}}
    say(f"## 23) {done}人をまとめた")
    for aid, row in list(data["actresses"].items())[:6]:
        say(f"## 23) {row.get('name')}（{aid}）")
        say(json.dumps(row, ensure_ascii=False)[:1800])


def finish():
    """結果を注釈と要約に出す"""
    # ログの取得が制限される環境でも読めるように、見出しごとに「注釈（notice）」としても出す（GitHub の check-run の注釈として読める）
    if os.environ.get("GITHUB_ACTIONS"):
        sections = []
        for text in lines:
            if text.lstrip("\n").startswith("## ") or not sections:
                sections.append([text])
            else:
                sections[-1].append(text)
        for block in sections[:30]:
            title = block[0].strip().lstrip("# ").strip()[:100]
            body = "\n".join(block[1:]).replace("%", "%25").replace("\r", "%0D").replace("\n", "%0A")
            print(f"::notice title={title}::{body}")

    path = os.environ.get("GITHUB_STEP_SUMMARY")
    if path:
        with open(path, "a", encoding="utf-8") as f:
            f.write("### FANZA API の応答の形\n\n" + "\n".join(lines) + "\n")


if __name__ == "__main__":
    main()
