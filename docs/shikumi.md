# 公開・毎日の仕組み・ページのくわしいこと

CLAUDE.md の「公開」「仕組み」「どこに何があるか」「コマンド」から移したもの（2026-10-30。CLAUDE.md を1万字以内にするため）。
**全部は読まない。** さわる所の節だけ読む。

## 公開（くわしく）

**公開は GitHub Actions が行う**（`deploy.yml`。ビルド → 全ページの点検 `tests/verify_dist.py` → Cloudflare Workers に直接アップロード（2026-10-28 から。前は Pages）。Cloudflare のビルド（月500回を「あそびトーク」と共有）は使わない。2026-10-09 から）。

- **独自ドメイン**（2026-10-22 取得。Cloudflare Registrar・1年・自動更新）: サイト名も「FANZA新作情報」から **FANZAセール情報** に（`config.js` の `SITE_NAME`）。本番は `https://av-sale-guide.com`（`site/src/config.js` の `SITE_URL` 1か所で、URL・canonical・sitemap・robots.txt・RSS・構造化データ・IndexNow が切りかわる）。旧 `https://fanza-ranking.pages.dev` は Cloudflare の Bulk Redirects で同じパスへ 301（プレビューの `<ブランチ名>.fanza-ranking.pages.dev` は転送しない＝サブドメインを含めない）。Search Console は新ドメインのドメインプロパティ＋旧プロパティからアドレス変更。**前の住所のサイトマップ** `/sitemap-pages-dev.xml`（2026-11-02。`sitemap.xml` と同じページを `config.js` の `OLD_SITE_URL` の住所で。`sitemap-pages-dev.xml.js`・`items.js` の `buildOldSitemap`）: Google の「サイトの移転」の手順の古い URL のサイトマップで、Search Console に1回送る（11/2 に、作品ページは前の住所が正式のまま・最後に読まれたのが転送の前の 10/26 だったため）。robots.txt には書かない。前の住所が検索から消えたら消してよい。DMM は新しいサイトとして追加（リンクは API 用の `juice0402-990` のまま）
- **検索エンジンへのお知らせ（IndexNow。2026-10-17）**: 本番の公開のたびに `deploy.yml` が `scripts/indexnow.py` で、新しいページ・コメントや記事が入ったページ（一覧・ランキングなどは7日に1回まで）を Bing などへ知らせる（1万件ずつ。前回の記録は本番の `/indexnow-pages.json`。受け付けてもらえなかったページは Actions の置き場（cache）にとっておき、次の公開で送り直す。main にはコミットしない。鍵は `site/public/<鍵>.txt`。Google は sitemap と Search Console のまま。くわしくは docs/architecture.md の「公開」）
  - **送り方の点検**（issue #345。2026-12-25。12/18〜12/24 の公開の注記と、過去のデータで sitemap を作り直して数えた）: 1日平均 約670件＝新しいページ 約210（女優 約53・`/archive/N/` 約50・作品 約44・売り場の作品 約19・ほかはシリーズ・メーカーなど）・コメントや記事が入ったページ 約23・7日に1回の一覧など 約430（作り直しでは約半分が女優のページ）
  - **見つけて直したむだ**: `/archive/N/` は、並びがずれると検索に出したり外したりが入れかわり、もどるたびに「新しいページ」としてすぐ送っていた。sitemap から消えたページの記録も7日とっておき、もどった一覧は7日に1回までにした（作り直しでは、新しいページに数える `/archive/N/` が1日 約50 → 約12）。シリーズ・レーベル・女優などの、もどったページにも同じに効く
  - **女優のページの lastmod が動く理由**: 載せている作品のどれかの `updated`（作品を足した日・コメントを書いた日・空だった項目を埋めた日）か、発売日を迎えた日。順位や価格だけの変化では動かない。1日に動くのは約500〜900人で、多くは過去の作品が足されたため。送るのは前から7日に1回まで
  - **そのままにしたもの**: 過去の作品が人気順の一回りで外れ、またもどると、足した日が新しくなり、女優のページの lastmod も動く（それだけが理由の人は1日 約60〜210人）。前に足した日を覚えておくデータが要り、7日に1回までの型なので変えていない
- **Workers への引っ越し（連絡 C-012。2026-10-28）**: Pages は有料プランでも2万ファイルまで（本物で確かめた）。本番もプレビューも Workers（静的ファイル10万まで）に出す（`workers/wrangler.jsonc` の `routes` で av-sale-guide.com が Workers から出る・`scripts/deploy_workers.sh`・鍵は Secrets の `CLOUDFLARE_WORKERS_TOKEN`）。Pages には出さない（プロジェクトは pages.dev の転送のために残す）。`FILE_BUDGET` は4万（#188。次に上げるかは11/10 の見直しで）。戻し方は docs/architecture.md の「Workers への引っ越し」

CLAUDE.md から移した行（2026-11-16）:

- 独自ドメインは `https://av-sale-guide.com`（`site/src/config.js` の `SITE_URL` 1か所で、URL・canonical・sitemap・robots.txt・RSS・構造化データ・IndexNow が切りかわる）。旧 fanza-ranking.pages.dev は Bulk Redirects で 301（前の住所のサイトマップ `/sitemap-pages-dev.xml` は Search Console 用）。くわしくは docs/shikumi.md の「公開（くわしく）」
- 本番の公開のたびに `deploy.yml` が `scripts/indexnow.py` で、新しいページ・変わったページを IndexNow で知らせる（Google は sitemap と Search Console）。くわしくは docs/shikumi.md
- Cloudflare 側の自動ビルドは止めてある（2026-10-09。ダッシュボードの「ブランチコントロール」。戻すときはそこをオンに）。コミット・Merge のメッセージに `[CI Skip]` は要らない（入れても何も変わらない）。

CLAUDE.md から移した行（2026-11-16 #272。CLAUDE.md を5,000字くらいにするため）:

**公開は GitHub Actions が行う**（`deploy.yml`: ビルド → 全ページの点検 `tests/verify_dist.py` → Cloudflare Workers に直接アップロード）。Cloudflare のビルド（月500回を「あそびトーク」と共有）は使わない。
- main に入ると本番に公開される。毎日の更新・取り直しは、データを保存したあとに `deploy.yml` を動かす（ワークフローが保存したコミットでは、ほかのワークフローが自動では動かないため）。点検に落ちたら公開しない（前の公開のまま）。
- コード・デザインを変えるPR（`site/` の中。データは除く）は、CI がプレビュー（`<ブランチ名>-av-sale-guide.juice-juice-0402.workers.dev`。URL は check の注釈）を作る。
- 独自ドメインは `https://av-sale-guide.com`（`site/src/config.js` の `SITE_URL` 1か所で全部が切りかわる）。旧 pages.dev の転送・前の住所のサイトマップは docs/shikumi.md の「公開（くわしく）」
- 本番の公開のたびに `scripts/indexnow.py` が IndexNow で知らせる（docs/shikumi.md の「公開（くわしく）」）
- 本番もプレビューも Cloudflare Workers（`workers/wrangler.jsonc`・`scripts/deploy_workers.sh`・Secrets の `CLOUDFLARE_WORKERS_TOKEN`）。Pages には出さない。ファイル数の上限 `FILE_BUDGET` は4万。戻し方は docs/architecture.md の「Workers への引っ越し」
- Cloudflare 側の自動ビルドは止めてある。コミット・Merge に `[CI Skip]` は要らない（docs/shikumi.md の「公開（くわしく）」）

## 毎日・毎週の仕組み（くわしい表）

| いつ | 何が動く | おもに書くデータ（`site/src/data/`） |
|---|---|---|
| 毎日 0:05 | `update.yml`: `get_new_releases.py`（動画の新作・予約（人気順に1日12本・30日先まで）・Gemini の下書き・出演者・名簿・売れ筋・過去作品（人気の上位1万本）・人気の順位・セール・レビュー）→ 所属事務所（週1）・イベント・売り場（同人・ゲーム・アニメ・素人・成人映画・コミック・写真集・VR見放題）・読みがな（週1）・ジャンルの人気TOP20・10円セール → main に commit → `deploy.yml` | `new_releases.json`・`catalog/`・`popularity.json`・`sale.json`・`price_history.json`・`reviews.json`・`actresses.json`・`doujin.json` などの売り場・`ten_yen.json` ほか |
| 毎日 0:20 | Claude の予約タスク: コメントを仕上げる（1日60件。いつもの40件＋過去作品の枠20件・検索に出ていない女優の作品が先。2026-11-06〜。公開の終わりは待たない。手順は `docs/claude-comments.md`）＋女優の歩みの紹介文を5人（`docs/claude-history.md`。2026-10-27〜） | `new_releases.json`・`catalog/`・売り場のファイル・`actress_stories.json` |
| 毎日 0:35・10:17 | `sale-refresh.yml`: 動画のセールの読み直し（発売日の区切りごとに人気順の上から・1回223回）・10:17 は売り場の集め直し・0:35 は素人/アニメ/成人映画のキャンペーンごと | `sale.json`・`sale_history.json`・`price_history.json`・`floor_sale.json` |
| 毎日 10:12・12:12・16:12・20:12 | `ten-yen.yml`: 10円セールが変わったときだけ保存して公開 | `ten_yen.json` |
| 毎日 4:23 | `actress-history.yml`: 女優の歩み（出演者ごとの全作品を数える。`scripts/actress_history.py`。1回600回まで。公開はしない） | `actress_history.json` |
| 毎週月曜 0:01 | `health.yml`: 見張り番（この7日の更新・公開・コメント・過去作品の数・リポジトリの大きさ。Claude を使わない。おかしいときだけ ⚠️ で失敗にして、`mihari.yml` が issue にする。失敗の回数は表に書くだけ） | なし（読むだけ） |
| 公開・更新などが終わるたび | `mihari.yml`: 見張り（失敗したら issue。次の成功で閉じる。下の「見張り（mihari.yml）」） | なし（issue だけ） |
| ラベル merge-ok が付いたとき・CI が終わるたび | `merge-ok.yml`: マージの印（下の「マージの印（merge-ok.yml）」） | なし（マージだけ） |
| 毎週月曜 0:50 | Claude の予約タスク: 週のまとめ記事（`docs/claude-roundups.md`）。月が変わって最初の月曜は、月のまとめ記事（`docs/claude-monthly.md`）も同じPRで。読み物を1本（新しいテーマか90日をこえた書き直し。`docs/claude-yomimono.md`）。見張り番の結果も報告 | `roundups.json`・`monthly.json`・`yomimono.json` |

週1回の仕事は、日曜から月曜に日付が変わったあとにそろえる（運営者の希望。2026-10-13）: 所属事務所・読みがなも、月曜 0:05 の毎日の更新で集める（月曜に集められなかったときは7日たった日）。

CLAUDE.md から移した行（2026-11-16 #272。CLAUDE.md を5,000字くらいにするため）:

#### 仕組み（時刻は日本時間。くわしくは docs/architecture.md の「データの流れ」）

| いつ | 何が動く（くわしい表は docs/shikumi.md） |
|---|---|
| 毎日 0:05 | `update.yml`: `get_new_releases.py`（新作・予約・Gemini の下書き・出演者・過去作品・人気・セール・レビュー）と売り場など → main に commit → `deploy.yml` |
| 毎日 0:20 | Claude の予約タスク: コメント（1日60件。ふえた20件は過去作品。`docs/claude-comments.md`）＋女優の歩みの紹介文5人（`docs/claude-history.md`） |
| 毎日 0:35・10:17 | `sale-refresh.yml`: セールと売り場の読み直し |
| 毎日 10:12・12:12・16:12・20:12 | `ten-yen.yml`: 10円セールが変わったときだけ保存して公開 |
| 毎日 4:23 | `actress-history.yml`: 女優の歩み（公開はしない） |
| 毎週月曜 0:01 | `health.yml`: 見張り番（Claude を使わない） |
| 公開・更新などが終わるたび・3時間ごと | `mihari.yml`: 見張り（失敗したら issue・ラベル mihari。次の成功で閉じる。bot が動かした公開は終わっても知らせが来ないので3時間ごとにも見る。docs/shikumi.md の「見張り（mihari.yml）」） |
| ラベル merge-ok・CI が終わるたび | `merge-ok.yml`: マージの印（CI が通ったら GitHub がマージして公開を動かす。docs/shikumi.md の「マージの印（merge-ok.yml）」） |
| 毎週月曜 0:50 | Claude の予約タスク: 週のまとめ（`docs/claude-roundups.md`）・月が変わって最初の月曜は月のまとめ（`docs/claude-monthly.md`）・読み物1本（`docs/claude-yomimono.md`）・見張り番の報告 |

週1回の仕事は、日曜から月曜に日付が変わったあとにそろえる（所属事務所・読みがなも月曜 0:05 の更新で集める）。

## ページ（くわしく）

- 読み物 `/yomimono/`（ジャンル・テーマのブログ調の記事＋厳選5本＋自動の棚。`lib/yomimono.js`・データ `yomimono.json`・外す題の言葉は `lib/yomimono-exclude.json` だけ）— 2026-10-28 #181。docs/architecture.md の「読み物」
- 名簿の人の女優のページ（FANZAで50本以上・このサイトに作品が無くても。年表と紹介文がそろうまで noindex）— 2026-10-27 #173。docs/architecture.md の「名簿の人のページ」
- `/sale/ending/`（今週終わるセール）・`/hinban/`（品番の見方。`lib/hinban.js`）— 2026-10-27。くわしくは docs/architecture.md の「セール・キャンペーン」の下
- `/actress/nenpyo/`（女優の年表の一覧。年表のある女優を50音順に・入口は女優検索のページだけ）— 2026-10-27。くわしくは docs/architecture.md の「女優の歩み」
- **作品ページの住所**（案A。2026-11-10）: コメントのある作品は `/item/<作品ID>/`（検索に出す）、コメントの無い作品は `/w/<作品ID>/`（売り場は `/doujin/w/…` など。noindex・robots.txt で止める）。コメントが付くと /item/ に移る。くわしくは docs/architecture.md の `site/src/lib/plan.js`
- 作品ページの品番と出演者（説明文の頭・見出しの下の1行・構造化データ Movie・OGP video.movie・タイトル「品番 ○○出演｜題名」〔2026-11-08 C-018〕。出演者がいない作品には何も足さない）— 2026-10-28 #174。docs/architecture.md の `items.js` の節


CLAUDE.md から移した行（2026-11-16）:

- 作品ページの住所は、コメントのある作品が `/item/`・無い作品が `/w/`（robots.txt で止める。`itemPagePath`・`floorItemPagePath`。2026-11-10。docs/architecture.md の `plan.js`）
- 作品ページの「○○の作品を人気の順に」（前の作品・次の作品）と女優のページの「次に見る女優」（共演・同じメーカー。検索に出せる人が先）は `lib/stay.js`（2026-11-12。docs/architecture.md の `stay.js` の節）

CLAUDE.md から移した行（2026-11-16 #272。CLAUDE.md を5,000字くらいにするため）:

- ページのくわしいこと（トップの推しの棚は docs/design.md・読み物 `/yomimono/`・名簿の人の女優のページ・`/sale/ending/`・`/hinban/`・`/actress/nenpyo/`・作品ページの品番と出演者）は docs/shikumi.md の「ページ（くわしく）」
- `scripts/indexnow.py` — 検索エンジンへのお知らせ（IndexNow。本番の公開のときだけ）
- 作品ページの住所は、コメントのある作品が `/item/`・無い作品が `/w/`（docs/shikumi.md の「ページ（くわしく）」）
- 前の作品・次の作品と「次に見る女優」は `lib/stay.js`（docs/shikumi.md の「ページ（くわしく）」）

## site/src/lib（くわしく）

- `site/src/lib/` — 画面に依存しない部品（テストは `tests/test_*.mjs`）。`data.js`（読み込み）・`items.js`（並べ替え・構造化データ・規約の表記）・`plan.js`（ファイル数の計画）・`floors.js`（売り場）・`sale.js`・`ten-yen.js`・`topics.js`（トップ）・`search.js`・`profiles.js`・`insights.js`・`reviews.js`・`kana.js`・`phrase.js`（文節の改行）・`describe.js`（検索結果の説明文。ページのデータの数字から80〜120文字）など

## コマンドの補足

- **Geminiを使わずに、取り直しだけ**したいときは `python get_new_releases.py --refresh-only`（Actions では「Refresh FANZA Data」）。新しい作品の追加もAIコメントもしないので、Geminiの無料枠を使わない。`ACTRESSES_PATH` / `RANKING_PATH` で出演者データ・ランキングの書き込み先も変えられる。
- Claude のクラウド環境では npm が使えない/ビルドが動かないことがある。その場合は `bash scripts/check.sh`（ビルドなし）で確認し、**PRのCIが最初のビルド**になる。コード・デザインのPRなら、CI がプレビュー（`<名前>-av-sale-guide.juice-juice-0402.workers.dev`）も作るので、運営者にスマホで見てもらえる（URL は check の注釈。クラウド環境からは開かない）。見ていないものを「確認した」と書かない。

CLAUDE.md から移した行（2026-11-16）:

- 本番サイトを WebFetch で確認するときは、URLの末尾に `?cb=日時` を付ける（付けないと、前に取得した古い内容が返ってきて、更新されていないように見えることがある。2026-10-03 の仮運転で確認）。
- Claude のクラウド環境では npm が使えない/ビルドが動かないことがある。その場合は `bash scripts/check.sh`（ビルドなし）で確認し、**PRのCIが最初のビルド**になる（プレビューの URL は check の注釈。クラウド環境からは開かない）。見ていないものを「確認した」と書かない。

CLAUDE.md から移した行（2026-11-16 #272。CLAUDE.md を5,000字くらいにするため）:

```sh
bash scripts/check.sh            # テスト一式（30秒ほど）。変更したら必ず実行。成功は1行ずつ・失敗だけくわしく
bash scripts/check.sh --build    # + ビルドして全ページを点検（Node 22.12+ が必要。CIでも実行される）
bash scripts/check.sh --verbose  # テストの出力を全部出す
python3 scripts/wait_run.py ci <sha>      # CI が終わるまで待って1行で（update・deploy <sha> も）
cd site && npm ci && npm run dev # 画面を見ながら開発（ローカル）
```

- `get_new_releases.py` を本物のAPIで動かすのは、運営者に頼まれたときだけ（`API_ID`/`GEMINI_API_KEY` が要る。`DATA_PATH` で書き込み先を変えられる）。
  - Gemini を使わずに取り直しだけしたいときは `python get_new_releases.py --refresh-only`（Actions では「Refresh FANZA Data」）。くわしくは docs/shikumi.md の「コマンドの補足」
- 本番サイトを WebFetch で確認するときは URL の末尾に `?cb=日時`（docs/shikumi.md の「コマンドの補足」）
- クラウド環境でビルドが動かないときは `bash scripts/check.sh` で確認し、PRのCIが最初のビルド。見ていないものを「確認した」と書かない（docs/shikumi.md の「コマンドの補足」）
- 本番に公開されたかは `python3 scripts/wait_run.py deploy <Merge のコミット>`（`deploy.yml` の実行を見る。ビルドと点検とアップロードで10〜15分。`cancelled` は、あとの Merge の公開に含まれたということで、そちらの結果を返す）

## ファイル（くわしく）

- `scripts/claude_comments.py`・`claude_roundups.py`・`claude_monthly.py`・`claude_history.py`・`claude_yomimono.py` — Claude がコメント・週/月のまとめ・女優の歩みの紹介文・読み物を書く道具（`list` → 書く → `apply` が点検して書き込む）
- `scripts/doujin_game.py`・`floor_data.py`・`floor_history.py`・`floor_sales.py` — 売り場（同人・ゲーム・アニメ・素人・成人映画・コミック・写真集・VR見放題）を集める・人気の動き・セールの記録・キャンペーンごと
- `scripts/ten_yen.py` — 10円セール ／ `scripts/readings.py` — 読みがな ／ `scripts/genre_tops.py` — ジャンルの人気TOP20
- `scripts/agency_links.py`・`agency_events.py` — 所属事務所とSNS・女優のイベント情報（事務所の公式サイトから。守ること9）
- `scripts/health.py`（`health.yml`）— 週1回の見張り番（毎週月曜 0:01。Claude を使わない。`--last` で結果を1行ずつ）
- `scripts/mihari.py`（`mihari.yml`）— 見張り（公開・更新が失敗したら issue。下の「見張り（mihari.yml）」）
- `scripts/merge_ok.py`（`merge-ok.yml`）— マージの印（下の「マージの印（merge-ok.yml）」）
- `scripts/screens.mjs`（`screens.yml`）— 画面の写真と形のくずれの点検（GitHub の上で撮る）／ `scripts/probe_api.py`（`probe-api.yml`）— API の応答の形を調べる
- `.github/workflows/` — update・sale-refresh・ten-yen・ci・deploy（`scripts/deploy_pages.sh`）・health（見張り番）・mihari（見張り）・merge-ok（マージの印）・refresh-data（取り直しだけ。手動）・probe-api・screens
- `site/public/` — ブラウザで動く小さなスクリプト（作品検索・女優検索・売り場の検索・VR/単体の絞り込み・お気に入り・運命の作品・セール・拡大表示・サンプル動画）と `_headers`・`_redirects`

CLAUDE.md から移した行（2026-11-16 #272。CLAUDE.md を5,000字くらいにするため）:

#### どこに何があるか（くわしくは docs/architecture.md の、そのファイルの節）

- `get_new_releases.py` — 毎日の更新（動画の新作・予約・過去作品・人気・セール・レビュー）。Python の標準ライブラリだけ
- Claude が書く道具 `scripts/claude_*.py`（コメント・まとめ・紹介文・読み物。`list` → 書く → `apply` が点検して書き込む）・売り場 `scripts/doujin_game.py`・`floor_*.py`・10円セール `ten_yen.py`・読みがな `readings.py`・所属事務所 `agency_*.py`（守ること9）・見張り番 `health.py`・画面の点検 `screens.mjs`・`.github/workflows/`・`site/public/`（ブラウザの小さなスクリプト）は docs/shikumi.md の「ファイル（くわしく）」
- `scripts/check.sh`（`quiet_step.sh`）— テスト一式 ／ `scripts/wait_run.py` — GitHub の実行を待つ ／ `scripts/already_updated.sh` — 今日の更新が済んだか
- `site/` — サイト本体（Astro 7・静的出力）。`src/config.js` がサイト名・URL・件数・ファイル数の上限（`FILE_BUDGET`＝4万。Workers の静的ファイルは10万まで）の設定
- `site/src/lib/` — 画面に依存しない部品（テストは `tests/test_*.mjs`）。`data.js`（読み込み）・`items.js`（並べ替え・構造化データ・規約の表記）など。一覧は docs/shikumi.md の「site/src/lib（くわしく）」
- `site/src/pages/`・`components/`・`layouts/Base.astro`・`styles/site.css` — ページ・部品・全ページ共通の部分・デザイン
- `site/src/data/` — **自動更新のデータ。手で編集しない**（書く道具が決まっている。形は docs/architecture.md の、そのファイルの節）
- `tests/` — テスト一式（`fixtures/` は固定データ）。`tests/verify_dist.py` がビルドした全ページを点検する
- `docs/` — 予約タスクの手順書（`claude-comments.md`・`claude-roundups.md`・`claude-monthly.md`）・`architecture.md`・`design-notes.md`

## 見張り（mihari.yml）

- 見るもの: main の公開（Deploy）・毎日の更新・セールの読み直し・10円セール・週1回の見張り番。failure・timed_out で issue を作り、次の成功で「直った」とコメントして閉じる（cancelled は無視）。`scripts/mihari.py`（Claude を使わない。2026-11-02 から。前の Claude の予約タスク「FANZA 公開の失敗の見張り」の代わり）
- issue のラベルは `mihari`（しょーくんに知らせるだけ。毎朝の Claude の「朝の確認」が知らせる）。同じ題の開いた issue があれば作らず、1日1回だけ「まだ続いている」
- いじるとき: 見張る workflow の name を変えたら、`mihari.yml` の `workflows:` と `scripts/mihari.py` の `WATCH` もそろえる（`tests/test_mihari.py` が見る）。試すのは Actions の「見張り」→「Run workflow」（`dry_run` が true なら書かない）

## マージの印（merge-ok.yml）

- しょーくんの「マージして」のあと、司令塔が PR にラベル `merge-ok` を付ける → `merge-ok.yml`（`scripts/merge_ok.py`。2026-11-02）が CI の合格を待って squash でマージし（本文は「マージの印（merge-ok）で #番号 をマージ」）、公開（`deploy.yml`）を main で1回動かす（公開の失敗は見張り）。`merge-ok` の無い PR（予約タスクが自分でマージするデータの PR も）はさわらない
- 本文の「#数字 のあとにマージ」の PR が開いているあいだは待つ。点検の失敗・main とのぶつかりは、PR にコメントして `merge-blocked`（司令塔が見る）
- 試すのは Actions の「マージの印」→「Run workflow」（`dry_run` が true ならマージしない。`pr` に番号を入れると、その PR だけ）。CI の name を変えたら `merge-ok.yml` の `workflows:` も（`tests/test_merge_ok.py` が見る）

## コード・デザインのPRのプレビュー

- コード・デザインを変えるPR（`site/` の中。データ `site/src/data/` は除く）は、CI が**プレビュー**（`<ブランチ名を英数字とハイフンにしたもの>-av-sale-guide.juice-juice-0402.workers.dev`。URL は check の注釈と要約）を作る。データだけ・手順書やテストだけのPRには作らない。

## トークンの節約（くわしく）

CLAUDE.md から移した行（2026-11-16 #272。CLAUDE.md を5,000字くらいにするため）:

**くわしい説明は `docs/architecture.md`**（データの流れの全体・ファイルごとの役割と決まり・経緯・運営者の希望）。**全部は読まない**: 変えるファイル・機能の名前で検索して（`grep -n "floor_sales" docs/architecture.md`）、その節だけ Read の offset/limit で読む。**変える前に、そのファイルの節は必ず読む。** 新しい機能を足したら、くわしい説明はそこの節に書き、このファイルには1行だけ足す。
くわしいことは docs/ の `shikumi.md`（公開・毎日の仕組みの表・ページ・コマンドの補足）・`kimari.md`（守ることのくわしいこと）・`design.md`（デザインの決まり）・`architecture.md`（ファイルごと）（全部は読まず、さわる所の節・行だけ読む）。

#### トークンの節約（運営者の希望「クロードのトークンをできるだけ節約したい。サイトが確実に運用されることが優先」。2026-10-13）

- このファイルは、毎回の会話で自動で読み込まれる（読み直さない）。**短く保つ**（くわしいことは docs/architecture.md へ）
- テストは `bash scripts/check.sh`（成功は1行ずつ・失敗したテストだけ ❌ の行と出力の後ろ。全部見たいときだけ `--verbose`。CI では全部出る）
- GitHub の実行（毎日の更新・CI・公開）を待つときは、何度も見に行かずに `python3 scripts/wait_run.py update|ci <sha>|deploy <sha>` を1回（Bash の timeout は 600000。中で30秒ごとに見て、終わったら1行で返す。3 が返ったら同じコマンドをもう一度）
- 大きなファイル（docs/design-notes.md・docs/architecture.md・データの JSON・ビルドのログ）は、全部を読まずに検索して必要な所だけ。`gh api` は `--jq` で要る所だけ出す（PR を作った答えの全体は数万文字ある）
- 点検（テスト・CI・公開前の全ページの点検）は減らさない
