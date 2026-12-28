# このリポジトリのくわしい説明（データの流れ・ファイルごとの役割）

CLAUDE.md から移したもの（2026-10-13。運営者の希望「クロードのトークンをできるだけ節約したい」。CLAUDE.md は毎回の会話で自動で読み込まれるので、短くした）。
**全部は読まない。** 変えるファイル・機能の名前で検索して（例: `grep -n "floor_sales" docs/architecture.md`）、その節だけ Read の offset/limit で読む。変える前に、そのファイルの節は必ず読む（決まり・経緯・運営者の希望が書いてある）。
新しい機能を足したら、ここの、そのファイルの節に書き足す（CLAUDE.md には1行だけ）。

## 公開のしかた（くわしく）

FANZAの新作・予約作品を毎日自動で集め、AIのひとことコメントを添えて公開するアフィリエイトブログ。
公開先: https://av-sale-guide.com/ （リポジトリは **public**）

運営者はコードに詳しくない。説明は専門用語を避けた平易な日本語で、手順は1手ずつ示す。
開発は「Claude に頼む → ブランチ+プルリクエスト → CI（check。ビルドと全ページの点検）で確認 → 運営者が Merge」の1本道（ターミナル操作は不要）。
**公開は GitHub Actions が行う**（`deploy.yml`。ビルド → 全ページの点検 → Cloudflare に直接アップロード。2026-10-09 から Pages、2026-10-28 から Workers（「Workers への引っ越し」）。Cloudflare のビルド（月500回を「あそびトーク」と共有）を使わない）: main に入ると本番に公開される（毎日の更新・取り直しは、データを保存したあとに `deploy.yml` を動かす）。点検に落ちたら公開しない（前の公開のまま）。コード・デザインを変えるPR（`site/` の中が変わるもの）は、CI が**プレビュー**（Workers の `<ブランチ名を英数字とハイフンにしたもの>-av-sale-guide.juice-juice-0402.workers.dev`。2026-10-28 まではPages の `<ブランチ名>.fanza-ranking.pages.dev`。URL は check の注釈と要約）を作る。データだけ・手順書やテストだけのPRには作らない。Cloudflare 側の自動ビルドは止めてある（2026-10-09。運営者がダッシュボードの「ブランチコントロール」で、本番ブランチの自動デプロイをオフ・プレビューブランチを「なし」にした。戻すときはそこをオンに）。だから、コミットメッセージ・Merge のメッセージに `[CI Skip]` は要らない（入れても何も変わらない）。

## データの流れ

```
GitHub Actions（毎日 0:05 JST。日付が変わった直後）
  → get_new_releases.py
      FANZA(DMM) アフィリエイトAPI から「発売済み」「予約」を別々に取得（予約は30日先までを人気順に100本取り、保存済みをのぞいた上から1日12本＝`UPCOMING_ITEMS`。Gemini の下書きは上位4本＝`UPCOMING_AI_ITEMS`、残り8本は代替文 template で入れ、Claude の予約タスクが仕上げる。2026-10-27 から。シリーズ・レーベルも保存する。2026-10-07 から。それより前の作品は、毎日の取り直しのついでに入る）
      保存済み作品の「空だった出演者・ジャンル・サンプル画像・収録時間」「未取得のサンプル動画」を補い、発売日の変更（延期）を反映する（今回の取得に出ていれば refresh_from_fetched、
        出ていなければ品番を指定して取り直し refetch_by_cid。1回20件まで。出演者は発売30日後まで、動画は3回まで。
        ジャンルは、予約の作品にあとから載るので、今回の取得か、出演者・動画の取り直しのついでに入る）
      Gemini でひとことコメントの「下書き」を作成（comment_kind: ai。ブロック時は代替文 template → 次回再挑戦）
      → site/src/data/new_releases.json に作品IDごとにためていく
      出演者のプロフィール（顔写真・体型・生年月日・FANZAの全作品リンク）を女優検索APIで取得（1回30人まで）
      → site/src/data/actresses.json（Geminiは使わない）
      女優検索の名簿（FANZA公式の出演者検索の一覧。体型・身長・生年月日が載っている人。毎日40回×100人ずつ続きから、約6日で一回り。絞り込みは7つ＝下の「APIの offset の上限」）
      → site/src/data/actress_directory.json（Geminiは使わない）
      売れ筋ランキング（FANZAの人気順の上位6本。トップのTOP3は新着の人気順で出し、これは新着の人気順がまだ無いときの代わり）→ site/src/data/ranking.json
      過去作品（FANZAの人気順の上位5千本の、発売済みの作品。2026-10-09 に1.5万本から1万本（同人・ゲームのページの分を空ける）、2026-12-12 にAPIの offset の上限に合わせて5千本（下の「APIの offset の上限」）。毎日、その日の上位1,000本を取り直して順位を入れ替え、その下を30回×100本ずつ続きから（約2日で一回り）。
        新着の人気順（最近1週間の発売の、その日の上位500本）も取り、持っていない作品は過去作品に足す。
        2回続けて一回りで見かけなかった作品（人気の上位から外れた作品）は外す（`prune_catalog`。新しく外れる作品が全体の2割をこえるときは、APIの答えがおかしかったものとして、その分だけ次の一回りまで残す。前から見かけていない作品は数えずに外す＝2026-10-19。前は全部を数えていたので、外れるはずの作品がたまり続けて毎回「多すぎる」になり、過去作品が2.3万本にふくらんだ。週1回の見張り番が見つけた）。Claude がコメントを書いた作品と、読み物の厳選の5本（`yomimono.json` の picks。`load_yomimono_picks`）の作品は残す。new_releases.json にある作品は入れない。厳選の作品が毎日の更新にも過去作品にも無ければ、過去作品の取得のあと・保存の前に品番で取り直して足す＝`refetch_picks`・1回10本まで・取れない作品は ::notice。2026-12-07 #314）
      → site/src/data/catalog/YYYY-MM.json（発売月ごと・1作品1行。Geminiは使わない。コメントは無し）・順位は catalog_rank.json・続きの場所は catalog_state.json
      → site/src/data/popularity.json（新着の人気順・前の日の新着の人気順・毎日の更新の作品の全体の人気順の順位）・sale.json（その日に見かけたセール・キャンペーン中の作品）
      → site/src/data/sale_history.json（セールの履歴。その日に見かけたキャンペーンの名前・期間・このサイトの作品の本数・最大の割引を、毎日足していく。2026-10-05 から）
      → site/src/data/price_history.json（作品ごとの値段の記録。sale.json を書くたびに、セール中の作品の定価・いちばん安い値段・セールに入った回数を足していく。2026-10-29 から。下の「price_history.json」）
      → site/src/data/rank_history.json（人気の動き。新着の人気順に出てきた作品の毎日の順位。新着の人気順は8日分・全体の人気順の上位1,000本は30日分。2026-10-05 から）
      FANZAのレビューの評価（★の平均・件数。どの取得でも、見かけた動画の作品の review をためる。見かけなかった毎日の更新の作品は、品番で30件ずつ順番に取り直す。2026-10-10 から）
      → site/src/data/reviews.json（1作品1行。カード・作品ページの★・高評価ランキング・評価の高い作品の棚・評価が高い順の検索に使う。Geminiは使わない）
      予約の人気順の上位30本（きょうの話題に使う）と、FANZA動画の日ごとの発売本数7日分・予約受付中の本数（いまは画面に出していない）→ site/src/data/today.json（Geminiは使わない）
  → scripts/agency_links.py --update（週1回。前に集めてから7日たった日だけ。失敗しても更新は止めない）
      所属事務所とSNS（13の事務所の公式サイトの、所属女優の一覧とプロフィールのページ。robots.txt を守り、同じサイトへは2秒ずつ間をあける。事務所どうしは同時に読む）
      → site/src/data/agencies.json（FANZAの名前と完全に同じ1人に結びついた人だけ。Geminiは使わない）
  → scripts/agency_events.py --update（毎日。失敗しても更新は止めない）
      女優のイベント情報（4つの事務所の公式サイトのイベントの一覧（RSS）を1ページずつ。robots.txt を守る。所属の名前を使うので、所属事務所のあと）
      → site/src/data/events.json（きょうから60日先まで。FANZAの名前と完全に同じ1人に結びつくイベントだけ。Geminiは使わない）
  → scripts/doujin_game.py --update（毎日。失敗しても更新は止めない。2026-10-09 から。アニメ・素人・成人映画・コミック・写真集・VR見放題は 2026-10-10 から）
      FANZA同人（service=doujin・floor=digital_doujin）3,000本（2026-10-28 に1,000本から。#190）・FANZAゲーム（PCゲーム・DL版。service=pcgame・floor=digital_pcgame）500本＋予約を、人気順の上から毎日集め直す（0:05 と、10時のセールの入れかわりに合わせて 10:17 にも＝sale-refresh.yml）。
      未成年を連想させる作品（タイトル・ジャンル・シリーズ・サークル/ブランド・作家の名前）は入れない（同人の約半分・ゲームの約7割が当たるので、上位2,000本・1,300本ほどまで見る）
      → site/src/data/doujin.json・game.json（1作品1行。順位は ranks に分ける。Geminiは使わない。Claude がコメントを書いた作品は、上位から外れても残す）
      → site/src/data/floor_rank_history.json（人気の動き。売り場ごとの人気ランキングの順位を、上位300本・30日分）・floor_sale_history.json（セールの記録。1日ごとのセール中の本数・最大の割引と、セールの名前ごとの期間・本数。400日分）（scripts/floor_history.py。2026-10-09 から）
      新しい売り場（運営者の希望「アニメ動画・素人・成人映画・FANZAブックス（コミック・写真集）・VR見放題も。各100、素人は見たい人が多いので500」。2026-10-10）:
      FANZAアニメ（digital/anime）・FANZA成人映画（digital/nikkatsu）・FANZAコミック（ebook/comic）・FANZA写真集（ebook/photo）・FANZA VR見放題（monthly/vr）各100本・
      FANZA素人（digital/videoc）3,000本（2026-10-28 に1,000本から。#190。2026-10-12 に500本から。運営者の希望「素人のページを1,000本ほどに拡充」）を、同じしくみで（未成年を連想させる名前の調べ先に、レーベル・出版社・出演者・監督も）
      → site/src/data/anime.json・amateur.json・cinema.json・comic.json・photo.json・vr.json（形は doujin.json と同じ）
  → scripts/readings.py --update（週1回。前に集めてから7日たった日と、読みきれなかった一覧の続きがある日だけ。失敗しても更新は止めない。2026-10-10 から）
      ジャンル・メーカー・シリーズ・作家の読みがな（FANZA公式のAPIの GenreSearch・MakerSearch・SeriesSearch・AuthorSearch。売り場ごと。1回400回まで）
      → site/src/data/readings.json（このサイトに載っている名前の分だけ。一覧のページの「50音で探す」・見出しの下の読み・ひらがなの作品検索に使う。Geminiは使わない）
  → scripts/genre_tops.py --update（毎日。失敗しても更新は止めない。2026-10-10 から）
      ジャンルのページ（TAG_PAGE_GENRES。ベスト・総集編を除く）ごとに、FANZA全体の人気順（article=genre・sort=rank・発売済み）の上から、未成年を連想させる作品を除いて20本
      → site/src/data/genre_tops.json（ジャンルのページの「FANZA全体で人気の○○ TOP20」。Geminiは使わない）
      素人の「女の子のタイプ」（floor_data.py の GIRL_TYPES）ごとに、FANZA素人の人気順から同じく20本（2026-10-12 から）
      → site/src/data/floor_genre_tops.json（素人のタイプのページの「FANZA素人で人気の○○ TOP20」）
  → scripts/ten_yen.py --update（毎日。失敗しても更新は止めない。2026-10-09 から）
      FANZAの10円セール（動画・同人・ゲーム・アニメ・素人・成人映画・コミック・写真集。VR見放題は月額なので無し）の対象作品（価格がちょうど10円に値下げされた作品。**期間中は、いつもの枠をこえて全部**＝安い順の一覧で10円がはじまる位置を二分探索で見つけて、10円のあたりを全部読む。同人3,000本・ゲーム1,500本などは人気順でも読んで順位を付ける。コミックは安い順が使えないので人気順の上から3,000本。2026-10-10 から）
      → site/src/data/ten_yen.json（Geminiは使わない。開催中の入れかわりは ten-yen.yml が1日に4回確かめ、変わったときだけ保存して公開）
  → main に commit → 公開のワークフロー（deploy.yml）を動かす → GitHub Actions でビルド（Astro, 静的サイト）・全ページの点検 → Cloudflare Pages に直接アップロード → 公開

GitHub Actions（10:12・12:12・16:12・20:12 JST。ten-yen.yml）
  → scripts/ten_yen.py --update --if-changed（10円の作品が変わったときだけ保存 → main に commit → deploy.yml。変わらなければ何もしない。
    売り場ごとに、先に安い順の10円のあたりを読み、10円の作品が無ければ人気順（順位を付けるため）は読まない＝ふだんの日は軽い。2026-10-12）。**キャンペーンの名前「10円セール」でも探す**（`TEN_KEYWORDS`。2026-10-24。動画は安い順がセールの価格で並ばず＝先頭が60円・99円で、10円セールの作品はその後ろにも出てこないので、安い順だけでは動画の10円セールを1本も見つけられず、トップの10円セールの欄が同人だけになっていた。キーワードで探すと、その名前のキャンペーンの作品が全部出る。`scripts/probe_api.py` の 21 で確かめた。どの売り場も1回ずつ多く読むだけ）

GitHub Actions（4:23 JST。actress-history.yml。2026-10-27 から）
  → scripts/actress_history.py --update（出演者ごとの全作品をFANZA公式のAPIで数える。1回600回まで。保存だけして公開はしない）
      → site/src/data/actress_history.json（Geminiは使わない）

GitHub Actions（10:17 と 0:35 JST。sale-refresh.yml。2026-10-10 から。運営者の「FANZAの動画は、だいたい10時にいつもセールの更新が入る」→「動画基準で全ての売り場はもう10時更新で統一」）
  → get_new_releases.py --sales-only（動画: **発売日の期間で区切って、区切りごとに人気順の上から**読み（issue #323。APIの offset の上限5千本は1つの検索の条件ごと。
    `release_windows`・`SALE_WINDOW_SPANS`: 今月の1日から過去へ、発売から1年以内は月ごとに500本・1〜2年は月ごとに300本・2〜16年は1年ごとに800本・それより前は全部まとめて1,000本＝39の区切り）、
    新着の人気順の上位500本と合わせて1回223回（`SALE_REFRESH_MAX_CALLS`＝250回まで。テストが見る。2026-12-12 までは全体の人気順の上位5万本＝500回と、「はじめは上位1万本だけ」のしかけ）。
    セール中の作品 sale.json とセールの履歴 sale_history.json・作品ごとの値段の記録 price_history.json だけを新しくする。見かけなかった作品は、まだ期間中のセールを残す。時刻まで見る。Geminiは使わない。
    **このサイトに無いセール中の作品も、特集ごとに48本まで**（sale.json の extra。区切りの中の順位の高い順・同じなら新しい区切り。全体の人気順位は分からないので、
    順位 r は過去作品の順位か「まだ分からない」の 50000＝`UNKNOWN_RANK`）と、特集ごとの本数（n＝区切りごとの人気順で見かけた本数）を保存する
    （運営者の「日替わりセールはFANZAで51本なのに、サイトは1本」。日替わりセールの作品は、ふだんは人気の上位に入らない昔の作品で、過去作品（上位1万本）に無かった。
    日替わりセールは0時に入れかわるので、0:35 にも動画だけ読み直す）
  → scripts/doujin_game.py --update（10:17 だけ。同人・ゲーム・アニメ・素人・成人映画・コミック・写真集・VR見放題: 0:05 と同じ集め直し。価格・セールの札・順位・
    人気の動き・セールの記録。同じ日に2回動いても、その日の記録はあとのほうで上書きするだけ。失敗した売り場は前のまま）
  → scripts/floor_sales.py --update（0:35 だけ。2026-10-12 から。運営者の「素人のセールも、動画みたいに『○○セール』ごとに」。
      キャンペーンは0時に入れかわる（素人 0:10〜23:59・アニメ 0:00〜23:59）ので、10:17 には読まない＝10時の読み直しを遅らせない（運営者の「20分って結構かかるね」）。
      発売日の期間で区切り（`floor_data.py` の `campaign_windows`。issue #323）、区切りごとに人気順の上から毎回ぜんぶ読む（素人は月ごと12・1年ごと4・それより前＝61回、アニメ・成人映画は発売から5年以内とそれより前の2つ＝ふだん60回ほど）。
      動画のセールを保存・公開したあとに読み、キャンペーンのデータだけを、もう一度保存・公開する）
      素人・アニメ・成人映画を区切りごとの人気順に読み、キャンペーン（「○○他30％OFF」など）の名前・期間ごとの対象の本数と、
      このサイトに無い対象作品をキャンペーンごとに60本まで → site/src/data/floor_sale.json（本数はセールの記録 floor_sale_history.json の tags にも）
  → 変わったときだけ main に commit → deploy.yml（0:05 の更新だけだと、10時に始まったセールが次の日までサイトに出なかった）

Claude の予約タスク（毎日 0:20 JST。手順は docs/claude-comments.md）
  → まず、今日の更新が済んでいるかを確かめる（scripts/already_updated.sh。GitHubの定時実行は数時間遅れることがある。
    まだなら、更新を手動実行で動かして待つ。遅れて来た定時実行も、行き違いで頼んだ手動実行も、済んでいるのを見て何もしない＝Geminiを二重に使わない。もう一度動かしたいときは手動実行の force）
  → Gemini の下書き・定型文のままの作品と、発売日をすぎたのに「予約」「発売されます」などの言い方が残る作品と、仕上げたあとに出演者・収録時間・ジャンルが増えた作品（info_added）を、Claude が読み直して完成した文章（2〜3文・100〜160文字。内容にさらっと触れる）に書き上げる。
    枠（いつもの40件）が余ったら、コメントがまだ無い過去作品（catalog/）を書く。**2026-11-06 から1日60件で、ふえた20件は過去作品だけの枠**（claude_comments.py の CATALOG_SLOT・split_limit）。過去作品は、まだ検索に出られない女優（ページがあるのに出演作にコメントが無い人。hidden_actresses）の作品を先に、その中は人気順（order_catalog）（コメントが付くと、その作品ページと女優のページが検索エンジンに出る）
    いつもの40件のうち、同人4件・ゲーム1件は、FANZA同人・FANZAゲーム（doujin.json・game.json）の作品（運営者の希望「動画35・同人4・ゲーム1」。2026-10-09。
    新しい売り場（アニメ・素人・成人映画・コミック・写真集・VR見放題）は各1件＝動画は29件（運営者の判断「上限は40のまま、1件ずつ」。claude_comments.py の FLOOR_QUOTA。2026-10-10）。**2026-10-28 から同人8件・素人5件・ほかの売り場は各1件＝動画は21件**（運営者の判断「同人8・素人5・動画21」。同人・素人も人気があるとわかったため）。足りない日は動画に回す）
    （comment_kind: claude。scripts/claude_comments.py。1日60件まで）
  → ブランチ+PR → CIが緑ならMerge → 公開

Claude の予約タスク（毎週月曜 0:50 JST。手順は docs/claude-roundups.md）
  → 前の週（月〜日）に発売された作品の「週のまとめ記事」を Claude が書く（scripts/claude_roundups.py）
    導入文・この週の傾向（前の週との比べ・ジャンルの増減・新着の人気順の最高順位。2026-10-07 から）・注目の作品。傾向の数字は書いたときのものを記事と一緒に保存（facts）
  → site/src/data/roundups.json に追加 → ブランチ+PR → CIが緑ならMerge → /weekly/ に公開

Claude の予約タスク（月が変わって最初の月曜 0:50 JST。毎週月曜の予約タスクが、週のまとめと同じPRで書く（2026-10-13 から。前は毎月1日 1:25 の別の予約タスク）。手順は docs/claude-monthly.md。2026-10-07 から）
  → 前の月に発売された作品の「月のまとめ記事」を Claude が書く（scripts/claude_monthly.py。週のまとめと同じ形・同じ点検）
  → site/src/data/monthly.json に追加 → ブランチ+PR → CIが緑ならMerge → 月のページ（/month/YYYY-MM/）のいちばん上に公開
```

## ファイルごとの役割

### 集める道具（GitHub Actions で動くもの・Claude の予約タスクの道具）

#### APIの offset の上限（5,000。2026-12-21 12:00〜。issue #322）

DMM のお知らせ（2026-12-11）で、アフィリエイトAPIの offset の上限が 50,000 → 5,000 に下がる（対象のAPIの名前は書かれていないので、ItemList・ActressSearch・GenreSearch ほか全部を5,000までにした）。上限は `get_new_releases.py` の `API_OFFSET_MAX` の1か所で、`scripts/` の道具（`floor_sales.py`・`doujin_game.py`・`readings.py`・`genre_tops.py`・`ten_yen.py`・`actress_history.py`・`probe_api.py`）もこれを使い、offset がこれをこえる呼び出しはしない（`tests/test_script.py` が、ほんとうに呼ばないかを見る）。
- 過去作品: 集める深さ `CATALOG_LIMIT` は5千本（毎日の一回りも5千本まで）。前に集めた人気の5,001〜1万位の作品（`catalog_rank.json` の最後に見た順位が `CATALOG_LIMIT` より下）は `prune_catalog` が外さない（`frozen_rank`。作品ページも残す・順位は最後に見た順位のまま止まり、見せ方も今のまま）。「まだ分からない」の目印 50000（`UNKNOWN_RANK`）はAPIの上限とは別のもので、変えない
- 女優検索の名簿: `DIRECTORY_FILTERS` を、1つの絞り込みが4,000人まで（`DIRECTORY_CHUNK_MAX`。`tests/test_data.py` がいまの名簿で数える）になるように、バスト3つ・身長2つ・生年月日2つの範囲（gte_/lte_）に分けた。分け方の番号 `DIRECTORY_SPLIT` を `cursor.split` に書き、番号が変わったら、はじめの絞り込みから一回りし直し、その最初の一回りでは誰も外さない（`prev_cycle_start` を空にする＝`prune_directory` が外さない）。1つの絞り込みが上限に届いたら ::warning を出し、その一回りでは外さない
- 売り場（`floor_data.py`）: `max_calls` は50回（5,000本）まで。キャンペーンごとのセールは発売日で区切る（`campaign_windows`。区切りごとに50回まで。issue #323）。同人・素人の3,000本にとどかない日もある。前の順位が5,000位より下の作品は `doujin_game.merge` が外さない（順位は前のまま）
- 動画のセールの読み直し（`--sales-only`）: 発売日の期間で区切って、区切りごとに人気順の上から（`release_windows`・`SALE_WINDOW_SPANS`。1回223回。issue #323）。10円セール（`ten_yen.py`）の安い順の二分探索は、10円のあたりが5,000本目より奥にあるときだけ、発売日の期間を半分ずつに区切って探し直す（`CHEAP_SPLIT_DEPTH`＝5回まで。ふだんは区切らない。issue #323）
- 読みがな（`readings.py`）: 一覧の5,000件目まで読んだら、最後まで読めたものとする（前の読みは残る）

#### `get_new_releases.py`

毎日の更新スクリプト。Python標準ライブラリだけ（pip不要）

**サンプル画像は全部**（2026-11-06 #235 運営者「全てちゃんと掲載してほしい」。前は新作・予約12枚・過去作品8枚まで）: `parse_api_item` は API の `sampleImageURL`（sample_l、なければ sample_s）を全部入れる。`apply_fresh` は、取り直しのほうが枚数が多ければ入れかえる（ほかの項目は空のときだけ補う）。過去作品は、ふだんの一回りで見かけた作品から順に全部の枚数になる（まとめて取り直さない）。**保存の形**: 住所がぜんぶ決まった形（`https://pics.dmm.co.jp/digital/video/<cid>/<cid>jp-1.jpg` 〜 `jp-N.jpg`・すき間なし・品番は小文字と数字と `_`）の作品は、`packed` が `sample_images` の代わりに枚数だけ `"sample_count": N` を書き（`save_archive`・`save_catalog`）、`normalize_loaded` の `loaded_samples` が住所の一覧に戻す（サイトは `items.js` の `sampleImagesOf`、点検は `verify_dist.py` の `samples_of`）。形がちがう作品・空は `sample_images` の一覧のまま。データの大きさは `new_releases.json`＋`catalog/` で 30.3MB → 19.3MB（移した日）

#### `scripts/claude_comments.py`

Claude がコメントを書き上げるための道具（`list` で対象と下書き・使える事実を出し、`apply` で点検して書き込む。書いたものは `comment_kind: "claude"`。確かめられない評価・古くなる言い方・下書きと同じ文は断る）。毎日の更新の作品を先に、枠（いつもの40件）が余ったら、コメントがまだ無い過去作品（`catalog/`）を出す。それとは別に過去作品だけの枠20件（2026-11-06。1日60件）。過去作品は、まだ検索に出られない女優の作品を先に、その中は人気順の順位が上の作品から（順位そのものは出さない）、そのファイルに書き込む。標準ライブラリだけ **1日の上限（60件。2026-11-06 まで40件）の数え方**（2026-10-13）: Claude のコメントで更新日が今日の作品のうち、今日の0時（日本時間）より前の最後の記録（git）とコメントがちがう作品だけを数える（`claude_done_today`。毎日の更新は、出演者などを補った作品の更新日を今日にするので、更新日だけで数えると前の日のコメントまで数えていた。git が使えない・浅い clone なら更新日だけで数える）。**同じ品番が動画にもある売り場の作品**（VR見放題の `13dsvr01627` など）は、`list` が `cid` を「売り場:品番」で出し、`apply` はそれを売り場のほうに書く（前は過去作品のほうに書いていた）

#### `scripts/agency_links.py`

**所属事務所とSNS**（運営者の希望。2026-10-05）。13の事務所（ティーパワーズ・マインズ・バンビプロモーション・SO MODELAGENT・プロダクションALIVE・エスフラート・カプセルエージェンシー・C-more ENTERTAINMENT・LIGHT promotion・ライフプロモーション・LINX・NAX・Duo Entertainment）の公式サイト（robots.txt で止められていない・所属女優の一覧がある所。`SITES`。日本プロダクション協会の加盟社などから下調べ）から、所属女優の名前・X・Instagram を集める（SNS が無い人も所属は付ける）。事務所の側の名前は、一覧のリンクの文字（ローマ字は外す）・決まった形の文字（`label_name`）・決まった見出し（`name_prefix`）・決まった形のページのタイトル（`title_name`）のどれか1つ。プロフィールの横に全員が並ぶ事務所は `via_profile`。**事務所の側の名前（プロフィール1つにつき1つ）の全体が、FANZA の名前（かっこの前）と完全に同じで、FANZA に同じ名前が1人だけのときだけ**結びつける（名前の一部・前の名前・ページの中のほかの見出しでは合わせない。日本語で2文字まで・ローマ字だけで4文字までの短い名前は結びつけない）。事務所のアカウント・2人以上のページに出るSNSは外す。読めない・前の半分も読めない事務所は前の情報を残し（30日まで）、読めた事務所の一覧から消えた人は消す。毎日の更新から `--update`（7日ごと）、「Refresh FANZA Data」の「所属事務所」を 1 にすると `--force`。標準ライブラリだけ。`tests/test_agencies.py` **月曜に集める**（2026-10-13。運営者の希望「週次は日曜から月曜の日付変更のタイミング」）: `weekly_due`＝月曜（月曜 0:05 の毎日の更新）か、前に集めてから7日たった日（月曜に集められなかったときの予備）。同じ日に2回は集めない。`scripts/readings.py` も同じ

#### `scripts/agency_events.py`

**女優のイベント情報**（運営者の希望「女優さんのニュースとかイベント情報…新鮮な情報がほしい」→「本番に作る」。2026-10-05）。所属事務所の公式サイトのイベントの一覧（ティーパワーズ・カプセルエージェンシー・ライフプロモーションのページ、エスフラートのRSS。`SOURCES`。下調べで、新しい情報が載っている所を選んだ。メーカーのサイトは年齢確認・robots.txt で読めない）を、毎日1ページずつ読む（`agency_links.fetch_raw`。1件ずつのページは読まない）。保存するのは日付・時刻・出る人（FANZAの名前）・事務所・種類（`KINDS`。見出しの言葉から。撮影会・サイン会・来店など）・短い見出し（日付・時刻・名前だけの【】・会場を外す。40文字まで）・会場の名前（30文字まで。住所らしいものは捨てる）・URL（事務所のサイトの中だけ。外へのリンクは事務所の一覧のページにする）・見かけた日だけ。**出る人は、事務所が書いた名前（タグ・カテゴリ・「女優名」）が FANZA の名前と完全に同じ1人のとき、または見出しの中に、その事務所の所属（`agencies.json`）の名前が、前後を区切られた形でそのまま出てくるときだけ**（名前の一部・名字だけ・愛称では合わせない）。だれとも結びつかないイベント・中止・延期（振替の日が無い）・未成年を連想させる見出しのイベントは保存しない。行為などの言葉・くだけた性的な言い方（`HIDE_WORDS`）のある見出しは、見出しだけ出さない。読めない事務所は前の情報を残す（すぎたイベントは消す）。`--report` で、採らなかった理由も書き出す（作業用ブランチでの確認用）。標準ライブラリだけ。`tests/test_events.py`

#### `scripts/doujin_game.py` / `scripts/floor_data.py`

**FANZA同人・FANZAゲーム**（運営者の希望「『FANZA セール』で上に来る、同人・ゲームのセール情報のページも」→「同人1,000本・ゲーム500本」。2026-10-09）。**新しい売り場**（2026-10-10。運営者の希望「アニメ動画・素人・成人映画・FANZAブックス（コミック・写真集）・VR見放題も。各100、素人は500」）: `FLOORS` に anime・amateur（500本）・cinema・comic・photo・vr（各100本）。service/floor・floor_id は 2026-10-10 に本物で確かめたもの（`scripts/probe_api.py` の 11・12）。作品の項目に `actress`（出演者・8人まで）・`sample_movie`（サンプル動画のページ）・`trial_url`（立ち読みのページ）を足した（同人・ゲームのデータも移行済み）。**`label`・`label_id`（レーベル。素人は「電影シロウト-バズ-」のようなメーカーの中の名前）・`duration`（収録時間の分。動画の売り場＝`FLOORS` の `duration` だけ。APIの volume は「120」か「1:03:00」の形＝`volume_minutes`）**も（2026-10-12。全部の売り場のデータを移行済み）。表紙は大きい版、無ければ小さい版（素人は 1200×1200 の四角・成人映画の一部は表紙だけ）。ブックスはメーカーの代わりに出版社（`manufacture`）。「ハイビジョン」「4K」「単体作品」などは形式（`formats`）。未成年を連想させる名前の調べ先に、レーベル・出版社・出演者・監督も。**同人・素人は各3,000本**（2026-10-28 #190。運営者「同人とか素人も人気コンテンツってこともわかった」。`max_calls` は80。10/29 の割合で同人は約6,300本・素人は約5,700本読む＝1回の更新で数分ふえるだけなので分けない。サイトのファイルは約2.7万 → 約3.3万の見込みで、FILE_BUDGET 4万の中なので動画の作品ページは減らない。売り場の人気の動き floor_rank_history は上位300本のまま）。`doujin_game.py --update` が、人気順（sort=rank・発売済み）を上から100本ずつ読み、未成年を連想させる作品を飛ばして決めた本数まで集める（`FLOORS` の `target`・1日 `max_calls` 回まで。ゲームは予約の人気順も30本）。ジャンルの札は、中身（`genres`）・形式（`formats`。男性向け・Windows11対応作品 など）・セールの札（`sales`。ゲームの「最大90%OFFセール【…】」「3点以上で5%OFFクーポン」など）に分け、「CGがいい」のような評価の札は持たない。ゲームのサンプル画像は、APIが小さい版（js-）しか返さないので大きい版（jp-。640×360）にする。前の日にあって今日の上位に無い作品は外す（Claude のコメントがある作品は残す）。最後まで読めなかった日・本数が前の半分より少ない日は、前の作品を外さない。読み書きは `floor_data.py`（`claude_comments.py` も使う。読んで書き直しても1文字も変わらない）。`tests/test_doujin_game.py`

サンプル画像（2026-11-06 #235）: `FLOORS` の `samples` が `None` の売り場（同人・ゲーム・アニメ・素人・成人映画・VR見放題）は、API の枚数ぶん全部（住所の一覧のまま）。`0` のコミック・写真集は持たない

#### `scripts/floor_sales.py`

**売り場のセール（キャンペーン）ごと**（運営者の「素人のセールもセールとしてまとめられてるけど、○○セールとか、動画みたいに色んなセールが何種類かあると思う」。2026-10-12。`tests/test_floor_sales.py`）。名前のあるキャンペーンが付く売り場（`floor_data.py` の `FLOORS` の `campaign_windows`＝発売日の区切りと、区切りごとに読む回数。素人は61回・アニメ/成人映画はふだん60回ほど。issue #323。同人の「50%OFF」はサークルごとの名前の無い値引きなので割引ごと、ゲームは札ごとのまま。ブックスはAPIにキャンペーンが出ない＝`probe_api.py` の 18）を、発売日の区切りごとに人気順（発売済み）の上から毎回ぜんぶ読み（2026-12-12 までの「はじめは上位1万本だけ」のしかけは、区切って読む形にしてやめた。区切りが5千本をこえたら ::warning）、いま期間中のキャンペーン（`get_new_releases.py` の `sale_of`。時刻まで見る）ごとに対象の本数（未成年を連想させる作品も数える。動画の特集の本数と同じ）と、このサイトに無い対象作品（未成年を連想させる作品は入れない・表紙のある発売済み。区切りの中の順位の高い順・rank は「まだ分からない」の 50000）を `EXTRA_PER_CAMPAIGN`＝60本まで `floor_sale.json` に。最後まで読めなかった売り場は、前のデータのうち期間中のものだけ残す。本数は `floor_history.py` の `record_campaigns` でセールの記録の tags にも足す。2026-10-12 に本物で確かめたとき: 素人は「素人ホイホイZ他30％OFF」1件だけ（1,404本・上位1,000本に128本）、アニメは「○○他50％OFF」3件。**画面**（`floors.js` の `normalizeFloorSale`・`floorCampaignPages`・`floorSaleShelf`・`floorSaleCount`）: `/<売り場>/sale/<印>/`（印は名前の `entitySlug`）＝動画の特集ごとのページと同じ形（「○月○日 23:59まで・最大30%OFF・対象1,404本」・きょう/あすの札・終わったら作品を隠して「このセールは終わりました」＝`public/sale.js` をページの先頭に）・このサイトの作品＋このサイトに無い作品（FANZAへ直接＝`FloorCard` の `external`。ItemList には入れない）を人気の高い順に60本。セールのページ・売り場のトップの「セールごと」のカード（いつまで・本数）・「セールはいつ？」（ゲームと同じセールの名前ごとの帯）・作品ページの「セール」からリンク。セールのページ・「セールはいつ？」を作る売り場は `data.js` の `floorHasSale`

#### `scripts/floor_history.py`

**同人・ゲームの人気の動き・セールの記録**（運営者の希望「動画と同じレベルの仕組みを同人・ゲームにも」→「人気の動き」「セールの充実」。2026-10-09）。`doujin_game.py` の `update_floor` が、保存したあとに `record` を呼ぶ（失敗しても集めたデータはそのまま）。人気の動き＝`floor_rank_history.json`（`{updated, doujin: {cid: {d, r}}, game: {…}}`・1作品1行。順位はサイトの人気ランキングと同じ数え方（発売済みを人気順に並べた順位）で上位 `RANK_TRACK`＝300本・`RANK_DAYS`＝30日分（古い日は前から捨てて d を進める）・0＝圏外・null＝最後まで読めなかった日・ずっと圏外なら消す・壊れていたら空から）。セールの記録＝`floor_sale_history.json`（`{updated, doujin: {days: [{d, n, max}], tags: [{title, begin, first, last, count, off}]}, game: {…}}`。n＝セール中の本数（値引きの分かる作品か、値下げのセールの札＝`is_sale_tag`）・max＝最大の割引（価格と定価、札の名前の「最大90%OFF」「半額」から）・tags は同人のキャンペーン（「50%OFF」と始まりの日）とゲームの札（クーポン・ポイント還元も名前は残す）。400日分。壊れていたら上書きせず、その日は記録しない）。最後まで読めなかった日は、順位を null にし、セールは記録しない。`tests/test_doujin_game.py`・`tests/test_data.py`。**画面**（`floors.js` の `normalizeFloorRankHistory`・`normalizeFloorSaleHistory`。2026-10-09）: 人気ランキングと売り場のトップのカードに「前日から▲3｜最高2位」（`floorRankNote`。初登場・再登場も）・売り場のトップに「きのうから人気が上がった作品」（`floorRisers`。3つ以上・1.25倍以上上がった作品を6本まで）・作品ページに「人気の動き」（動画と同じ部品 `RankTrend.astro` に `max`＝300・30日分。順位の分かる日が2日に満たないあいだは出さない＝`floorTrendLines`）。**セールのページ**: ゲームは値下げのセールの札ごと（`/game/sale/<印>/`。対象3本以上）・同人は割引ごと（`/doujin/sale/off90/`・`off70/`・`off50/`＝半額以上）（`floorSalePages`。人気の高い順に60本・おもなサークル/ブランド・多いジャンル・ほかのセール・このサイトが見かけ始めた日）。作品ページのセールの札・同人の割引から、そのページへ（`saleTagLink`）。**「FANZA同人/ゲームのセールはいつ？」**（`/…/sale/history/`。`floorSaleFacts`。よくある質問（いまセール中・開催中のセール・セール中の作品があった日数・記録の中の最大の割引・次は分からない）→ 毎日のセール中の本数の棒グラフ（`floorSaleDayChart`）→ ゲームはセールの名前ごとの帯（`SaleBars.astro`）・同人はいまの割引ごとの本数（`offBands`）。データから数えた事実だけで、予想は書かない。記録が7日に満たないあいだは noindex・sitemap なし＝`floorSaleHistoryIndexable`）

#### `scripts/ten_yen.py` / `.github/workflows/ten-yen.yml` / `site/src/lib/ten-yen.js` / `site/src/components/TenYenPage.astro`・`TenYenHero.astro`・`TenYenBanner.astro`

**10円セール**（運営者の希望「動画・同人・ゲームのどれも、10円セールの時は大イベント。開催中はものすごく訴求したいし、SEOもかなり上位に来るように」。2026-10-09。部品は `tests/test_ten_yen.py`・`tests/test_ten_yen.mjs`）。**売り場**（運営者の希望「同人以外の、ゲームとか動画とか、ほかの売り場の10円セールも逃さず」。2026-10-10）: 動画・同人・ゲーム・アニメ・素人・成人映画・コミック・写真集（`FLOOR_KEYS`＝`TEN_YEN_KEYS`。VR見放題は月額の見放題なので無し）。売り場ごとのページ（`/<売り場>/sale/10yen/`）は、同人・ゲームはいつも、ほかの売り場は10円の作品を見かけたことがあるときだけ作る（`TEN_YEN_ALWAYS`・`tenYenFloors`）。開催していないあいだの「いま割引の大きい作品」は、まとめのページでは動画・同人・ゲームだけ（`TEN_YEN_DEAL_KEYS`）。**集め方**（`ten_yen.py`）: 10円の作品＝価格がちょうど10円で値下げされたもの（同人・ゲームは定価300円以上か、キャンペーン・セールの札の名前に「10円」＝`has_ten_yen`・`LIST_RULE_KEYS`。同人には、ふだんから110円の95%OFF＝5円のような安売りが何千本もあるので分ける。ブックス（コミック・写真集）はAPIが定価を返さないので、キャンペーン・セールの札のある10円だけ＝`BOOK_KEYS`（コミックには、キャンペーンの無い10円の単話がある。値引きか確かめられないので入れない）。ほかの売り場は定価が10円より高いか分からないもの＝ふだんのいちばん安い作品が動画60円・素人100円・アニメ200円・成人映画50円（0円をのぞく）で、10円の作品はふだん無いため。2026-10-10 に本物で確かめた）。**10円の作品は、期間中はいつもの枠をこえて全部**（運営者の希望「同人の10円セールは71本あるのに、サイトは18本。機会損失になるので全部載せたい」。2026-10-10）: 安い順（`sort=-price`）の一覧は、先頭に0円・5円が何千本も並ぶ（同人は約2,700本。動画のふだんの最安は60円ほど）ので、「価格が10円以上になる位置」を二分探索（1本ずつ・17回ほど）で見つけ、その100本前から100本ずつ、10円以下が1本も無い100本が出るまで読む（`ten_yen_start`・`scan_cheap`。安い順はところどころ順番が前後するので少し前から。2026-10-10 に本物で確かめた＝`scripts/probe_api.py` の 13。同人は161本が10円・うち未成年を連想させる作品が68本）。動画のほかの売り場は、人気順の上から（同人3,000本・ゲーム1,500本・素人500本・アニメ/成人映画/写真集300本＝`RANK_PAGES`）も読んで順位を付ける（人気順の外の作品は順位なし＝ページでは人気順の作品のあと）。**FANZAコミックだけは、安い順の一覧が価格の順に並ばない**（1,320円・220円・77円…。`probe_api.py` の 14）ので、安い順は使わず人気順の上から3,000本だけ読む（`NO_CHEAP_SORT`。その外の10円の作品は見つけられない）。未成年を連想させる作品は入れない。最後まで読めなかった売り場は前のまま。終わりの日時は「YYYY-MM-DD HH:MM」の形（動画のキャンペーン）のときだけ使う（Z の付いた形は日本時間か分からないので使わない）。開催の記録（`runs`）は、売り場ごとに10円の作品を見かけた日が続くあいだを1回（このサイトが見かけた日・400日分）。毎日の更新（0:05）と、`ten-yen.yml`（10:12・12:12・16:12・20:12。FANZAの発表では、動画の回は10時、同人の回は12時・16時に入れかわる）が `--if-changed` で確かめ、変わったときだけ保存して `deploy.yml` を動かす（同じ順番待ち `daily-update`）。**画面**: いつも同じURLの**10円セールのページ**（`/sale/10yen/`＝動画・同人・ゲームのまとめ。開催していないあいだも検索エンジンに出す。`/doujin/sale/10yen/`・`/game/sale/10yen/`＝売り場ごと。開催中か開催を見かけたことがあるときだけ出す＝`tenYenIndexable`）。タイトルは開催中「FANZA 10円セール開催中｜対象○本・○月○日 9:59まで【○月○日更新】」／開催していない「FANZA 10円セールはいつ？開催状況と対象作品【2026年10月】」（`tenYenTitle`）。中身は 10円玉の印（銅の色の丸・図柄なし）と見出し → いまの様子（開催中の札・本数・いつまで・○時の時点）→ 売り場ごとの10円の作品の棚（札「10円」・「10円（通常2,980円）」。作品ページが無い作品はFANZAへ直接）→ 開催していないあいだは「いま割引の大きい作品」（売り場ごとに6本）→ よくある質問（データから数えた事実だけ・予想は書かない＝`tenYenFaq`。FAQPage の構造化データ）→ これまでの10円セール（このサイトが見かけた日）→ ほかのセール。CollectionPage＋ItemList。**訴求**（開催中だけ）: 全部のページのヘッダーのすぐ下に赤い帯（`TenYenBanner.astro`。全部の作品の終わりが分かるときは、その時刻をすぎたら、すぐ後ろの小さなスクリプトが隠す）、トップ・同人/ゲームの売り場のトップ・セールのページのいちばん上に大きな案内（`TenYenHero.astro`。本数・いつまで・表紙6枚・「10円の作品をすべて見る」。パソコンのトップ・売り場のトップでは見出しの下に横いっぱい＝`--side-start: 3`。そのページには帯を出さない＝`Base` の `tenYenBar={false}`）、`/sale/`・売り場のセールのページ・売り場のトップのタイトルに「10円セール開催中」、作品ページに「10円」の札（`tenYenInfo`）。名前に「10円」のある特集（キャンペーン）のページは noindex で、10円セールのページへ案内（`isTenYenCampaign`。トップの特集のカード・きょうの話題のリンク先も10円セールのページ＝`campaignHrefOf`）。フッターには、いつも「10円セール」へのリンク。開催中の見た目は、`scripts/screens.json` に `"local": "ten_yen"` を書いて写真の道具を動かすと、見本のデータ（`scripts/screens_sample.py`）で GitHub の上でビルドして写せる（保存も公開もしない）

#### `scripts/actress_history.py` / `.github/workflows/actress-history.yml`

**女優の歩み（年表）**（運営者の希望「世界一の女優深掘りサイトにしたい」。2026-10-27。テストは `tests/test_actress_history.py`）。FANZA公式のAPI（`ItemList` の `article=actress`・`article_id`・`sort=date`）で、出演者ごとの全作品を新しい順に100本ずつ読み、数えた結果だけを `actress_history.json` に保存する（作品の一覧は保存しない）。本物のAPIで確かめたこと（`scripts/probe_api.py` の 22。2026-10-27）: 全体の本数（`total_count`）・新しい順の並び・`offset` で末尾（いちばん古い作品）を読めること・`gte_date`/`lte_date` との組み合わせ。予約も先頭に入るので、発売前は本数（`upcoming`）だけ別に数える。
- 対象: `actresses.json` にプロフィールがあり、このサイトに `HISTORY_MIN_ITEMS`（10）本以上ある人（約700人）。まだ集めていない人（このサイトの本数が多い順）→ `REFRESH_DAYS`（21）日より前に集めた人の順。いまの対象のまだの人がいなくなったら、そのあとに女優検索の名簿（`actress_directory.json`）にいて、まだ女優のページが無い人（このサイトに2本より少ない・名簿に同じ名前が1人だけ）を名簿の順に読む（女優名鑑その3。2026-10-27 #173。`pick_directory`。名簿から集めた人の集め直しは `stale_directory`）。名簿の人は、はじめの1回の本数（`total_count`）が `DIRECTORY_MIN_TOTAL`（50）本より少なければ、`actress_history.json` の `few`（`{id: 見た日}`）に覚えて `FEW_RECHECK_DAYS`（180）日は飛ばす。集める回数は毎日1回のまま（しょーくん「ちょっとずつでいい」）。1回に `ACTRESS_HISTORY_CALLS`（ワークフローでは600）回まで。予算が足りない人（本数の多い人）は次の日に回す
- 1人につき、FANZA全体の人気順（`sort=rank`）・評価順（`sort=review`）の上位10本も1回ずつ読む（`fetch_tops`。発売済み・未成年を連想させる作品は `genre_tops.blocked` で外す・評価順はレビューのある作品だけ。1人あたり＋2回で、1日に集める人数が少し減る。読めなかったときは前の分を残す。2026-10-27）
- 1人分の形: `{name, checked, total, upcoming, first, latest, years: {"2021": {n, m: [[メーカー, 本数]…3]}}, makers: [{m, n, f はじめての発売日, c}…8], milestones: [{n 何本目, c, d, m, t}]（100・300・500・1000・2000・3000本目）, vr: {n, first}, best（ベスト・総集編の本数）, solo（出演者1人の本数）, costars: [[名前, 本数]…5]（出演者4人までの作品で2本以上）, genres: [[名前, 本数]…8], popular・rated: [{c, t, d, a, m, i, u, v?, rv?: [★の平均×100, 件数]}…10]}`。`first`・`latest` などの1本は `{c 作品ID, d 発売日, m メーカー, t タイトル}`
- 画面では「デビュー作」と言い切らず「FANZAでいちばん古い作品」と書く（配信より前の作品があるため。波多野結衣さんは、APIのいちばん古い作品が2009年）。私生活・うわさ・ほかのサイトの情報は扱わない（守ること9）。タイトルは、未成年を連想させるものを画面に出さない（`isMinorTitle`）
- 失敗した人は保存しない（前のデータのまま）。3人続けて失敗したら、そこまでの分を保存して止める
- 時間の上限 `ACTRESS_HISTORY_MINUTES`（12分）をこえたら、そこで止めて保存する。10人ごとにも保存する（2026-10-27 の1回目は、APIの返事が1回2秒ほどかかり、600回が20分の時間切れで止まって何も残らなかったため。ワークフローの時間切れは30分）
- **画面**（`lib/history.js`・`components/ActressHistory.astro`、テストは `tests/test_history.mjs`）: 女優のページの「セール中の出演作」のすぐ下に「〇〇さんの歩み」。紹介文（あれば）→「FANZAの作品277本・2018年から（予約3本）」→ 年ごとの本数の棒（0本の年も入れる。いちばん多い年だけ黄色。12年までは年を全部、多いときは最初・最後と5の倍数の年）→ 年譜（FANZAでいちばん古い作品・3本以上あるメーカーごとのいちばん古い作品（最初のメーカーを除いて4社まで）・いちばん古いVR作品・節目・いちばん新しい作品。このサイトに作品ページがあればタイトルをリンク。未成年を連想させるタイトルは出さない）→ よく共演（女優のページがあればリンク）・多いジャンル（`contentGenres` だけ）・内訳（単体・ベスト・総集編・VR）。集めてある人だけ、タイトルに「と年表」、説明文の頭に「FANZAの作品は277本（2018年から）。」。`tests/verify_dist.py` が、欄と「と年表」が集めてある人だけにあること・年譜の見出しが決まった言い方だけ（「デビュー作」と言い切らない）かを点検する
- **女優名鑑の欄**（2026-10-27。運営者「女優名鑑」。部品は `lib/history.js` の `topWorks`・`lib/profiles.js` の `profileFacts`・`profileExtras`、テストは `tests/test_history.mjs`・`test_profiles.mjs`）: 女優のページの並びは「プロフィール（見出し・表）→ 次の新作 → セール中の出演作 → 歩み → 人気作ベスト10 → 評価の高い作品 → イベントの予定 → 出演作品 → 次に見る女優（2026-11-12。下の `stay.js` の節）」。プロフィールの表（年齢・身長・サイズ・血液型・出身地・趣味のどれかがある人）には見出し「プロフィール」、タイトルは「〇〇のプロフィール・新作…」（`actressPageTitle` の4つ目）、構造化データの Person に height・birthPlace。血液型・出身地・趣味を出すのは運営者の判断（「3つとも出す」。2026-10-27）。人気作ベスト・評価の高い作品は `actress_history.json` の popular・rated が3本以上ある人だけ（このサイトに作品ページがあればそこへ・無ければ FANZA へ）。評価のほうが無い人は、いままでの `RatedShelf`（このサイトの作品から）。セール中の出演作は、`sale.json` の `extra` に出演者が入っていれば、このサイトに無い作品も入れる。`tests/verify_dist.py` が、血液型・出身地・趣味の行・見出しとタイトルの「プロフィール」・2つの欄が集めてある人だけか・中に未成年を連想させるタイトルが無いかを点検する
- **名簿の人のページ**（女優名鑑その3。2026-10-27 #173。しょーくん「作品が多い人だけ増やす」。部品は `lib/history.js` の `nenkanGroups`・`nenkanIndexable`・`nenkanPageTitle`・`nenkanDescription`、テストは `tests/test_history.mjs`）: 名簿にいて、このサイトにページの無い人のうち、年表があり FANZA全体で50本以上（`NENKAN_MIN_TOTAL`）・名簿の id が年表の id と同じ人に、`/actress/<短い名前>/` を作る（`data.js` の `nenkanActressGroups`。作品が0本でも。`actressByName` にも入るので、共演・イベント・年表の一覧からリンクされる。カレンダー・お気に入りの索引・女優検索の静的な一覧の数は `actressGroups` だけ）。中身はふつうの女優のページと同じ部品で、プロフィールは名簿の値（顔写真は名簿の画像・全作品のボタンは `listTemplateOf` の形）、見出しは「〇〇の年表と人気作」（`data-nenkan="1"`）、タイトルは「〇〇のプロフィール・年表と人気作（FANZA 277本）」。掲載作品の行・出演作品の欄は作品があるときだけ、お気に入りのボタンは出さない。年表と紹介文の両方がそろうまで noindex・sitemap に入れない。ファイル数の計画（`planPages` の actress）にも数える。`tests/verify_dist.py` が、ページが年表を集めた名簿の人だけ・全員にある・歩みの欄・noindex と sitemap を点検する（ふつうの出演者のページの点検からは `entity_glob` で外す）
- **女優の年表の一覧** `/actress/nenpyo/`（`pages/actress/nenpyo.astro`。運営者 2026-10-27「名前は女優の年表、入口は女優検索のページだけ」。部品は `lib/history.js` の `nenpyoIndex`・`historyBrief`、説明文は `describe.js` の `nenpyoDescription`、テストは `tests/test_history.mjs`）: 年表のデータがあり女優のページがある人だけを、読みがな（`actressReading`＝FANZAのプロフィール・名簿の読み）で50音の行ごとに並べる（読みの無い人は最後の「その他」）。1人1行で、名前は女優のページの `#hist-title` へのリンク、右に「2018〜2026年・277本」。行への目次は文字のリンク。入口は `/actress/` の見出しの下の1行（「女優の年表（27人）」）だけ。0人のあいだは noindex・sitemap に入れず、入口も出さない。`tests/verify_dist.py` が、ページ・飛び先・入口・sitemap を点検する（出演者のページの点検では `entity_glob` でこのページを外す）
  - しぼりこみと並べかえ（2026-11-12 #255。しょーくん「案は全部おすすめで」）: しぼりこみは「FANZAで最初の作品の年」（今年から12年は1年ずつ・それより前は「2014年以前」）・「いちばん多いメーカー」（年表の makers の先頭。人数の多い順に30社まで）・「いまも新作あり」（いちばん新しい作品が90日以内か予約がある）、並べかえは50音順・最初の作品が新しい順・作品の多い順。部品は女優検索と同じ（`.search-layout`。パソコン 960px〜は左にしぼりこみ・右に一覧、スマホはたたんで一覧の上）。行ごとの値は li の data 属性（`nenpyoFilters`。y 年・m メーカーの番号・a いまも新作あり・t 本数・f 最初の作品の日・o 50音の順）、しぼり方は `nenpyoPick` と `public/nenpyo.js`（同じやり方）。50音の目次は50音順のときだけ・ほかは見出しなしの1つの一覧（`#np-flat` に行を移す）。条件は URL に入れない。JavaScript が無いときは欄を出さずに50音の一覧だけ（`html.js`）。各行の2段目に「いちばん多いメーカー（○本）」。「デビュー」「専属」とは書かない。女優のページの歩みの欄のいちばん下に「女優の年表の一覧へ」。`tests/verify_dist.py` が、全員の行のデータ・欄とスクリプト・歩みの欄のリンクを点検する
- **紹介文**（`scripts/claude_history.py`、手順は `docs/claude-history.md`、テストは `tests/test_claude_history.py`）: 毎日 0:20 のコメントの予約タスクが、5人ずつ2〜3文（90〜200文字）を書いて `actress_stories.json`（`{updated, stories: {名前: {text, written, checked}}}`）に入れる。`apply` が、facts に無い数字・「デビュー」・私生活や確かめられないこと・あおり言葉・ほかの人と同じ書き出しを断る。90日より前に書いて、そのあと数字が集め直された人は書き直す

#### `scripts/readings.py` / `site/src/lib/kana.js` / `components/NameIndex.astro`

**読みがな・50音で探す**（2026-10-10。`tests/test_readings.py`・`tests/test_kana.mjs`）。`readings.py` が、売り場ごとのジャンル・メーカー・シリーズ（・作家）の一覧を、FANZA公式のAPIから500件ずつ読み、このサイトに載っている名前（動画のメーカーは名前、同人・ゲームなどのサークル/ブランド・シリーズは id、ジャンル・作家は名前）の読みだけ `readings.json` に保存（`{updated, next: {"売り場.種類": 続きの位置}, 売り場: {genre, maker, series, author}}`・1つの読みを1行に。読めなかった一覧は前の読みのまま）。画面: 一覧のページ（`/maker/`・`/series/`・`/tag/`・売り場のサークル/ブランドの一覧・ジャンル/シリーズ/作家の一覧）は、読みの分かる名前が20以上・半分以上あれば「作品数の多い○○」のタイル（30まで）→「50音で探す」（あ〜わ・英数の行へのボタン＋行ごとの名前の一覧。`NameIndex.astro`・`kanaIndex`）。出演者（FANZAのプロフィール・名簿の読み）・メーカー・シリーズ・サークル/ブランド・ジャンル・作家のページの見出しの下に読み（`.hero-ruby`。名前と同じ読みは出さない＝`readingLine`）と、構造化データの `alternateName`。作品検索の索引に `yomi`（{名前: 読み}。出演者・メーカー・ジャンル／売り場はサークル/ブランド・作家・ジャンル）を入れ、ひらがな・カタカナで打っても見つかる（`public/search.js` の `prepare`・`public/floor-search.js` の `$k`）

#### `scripts/genre_tops.py`

**ジャンルの「FANZA全体で人気の作品 TOP20」**（2026-10-10。`tests/test_genre_tops.py`）。ジャンルの id をジャンルの一覧（GenreSearch）から引き、ジャンルごとに発売済みを人気順に40本取って、未成年を連想させる作品（タイトル・ジャンル・シリーズ・メーカー・レーベル・出演者の名前）・画像の無い作品を除いて20本を `genre_tops.json` に（`{updated, genres: {名前: {id, date, items: [{c, t, d, a, m, i, u, v}]}}}`・1作品1行。取れなかったジャンルは前の日のまま・7日で消す）。画面: ジャンルのページに「FANZA全体で人気の○○ TOP20」（`MiniShelf` の `rank`＝タイトルの前の順位の札。このサイトの作品は作品ページへ、ほかはFANZAへ直接。`insights.js` の `normalizeGenreTops`）、タイトルに「・人気ランキング」（`tagPageTitle`）。データが無いジャンルは、前と同じ「このジャンルで人気の作品」

#### `scripts/screens.mjs` / `.github/workflows/screens.yml`

**画面の写真を撮って、形のくずれを調べる道具**（運営者の「改行・高さがそろっていない所を全域調査して」。2026-10-09）。Claude のクラウド環境からは pages.dev が見えないので、GitHub の上で撮る: `scripts/screens.json`（base＝撮るサイト（本番かプレビュー）・paths・widths・chunks・at＝見たい所のセレクター（任意。ページの下のほうを撮るとき））を書いたブランチを `claude/screens-…` の名前で送ると動き、写真（1画面ずつ）と点検の結果（`report.json`＝横にはみ出す要素・同じ行の棚でタイトルの高さがずれている所・1〜2文字だけの行）を `shots/<実行の番号>` のブランチに置く（`git fetch` して見る。前の `shots/…` と、動かした `claude/screens-…` は、そのときに自動で消える。全部消すときは「Screens」を手動実行）。作品の画像は写さない（灰色の箱。公開のリポジトリに置くため）。サイトには何も書きこまない

#### `scripts/already_updated.sh`

今日（日本時間）の「データ更新」が、もう記録に入っているかを調べる（済んでいれば 0）。毎日の更新の定時実行（遅れて来たときに二重に動かない）と、0:20 の予約タスク（更新が遅れていたら先に動かす）が使う

#### `scripts/claude_roundups.py`

Claude が週のまとめ記事を書くための道具（`list` で週の作品データと**傾向の数字**（前の週との本数の比べ・ジャンルの本数・新着の人気順の最高順位。`week_trend`・`period_trend`。人気の動きは `rank_history.json`、過去作品も引く）を出し、`apply` で点検して `roundups.json` に書き込む。傾向の文 `trend` は必須で、確かめられない評価（`TREND_HYPE_WORDS`）・一覧にない数字は断る。書いたときの数字を `facts` に保存。傾向の無い前の記事には `add-trend`）。標準ライブラリだけ

#### `scripts/claude_monthly.py`

Claude が**月のまとめ記事**を書くための道具（2026-10-07 から。`list`（前の月の作品データ・月の集計・傾向の数字）→ `apply`（点検して `monthly.json` に書き込む）。点検・傾向の数字は `claude_roundups.py` と共通。30本に満たない月は作らない）。標準ライブラリだけ。`tests/test_claude_monthly.py`

### 公開・ワークフロー

#### `.github/workflows/deploy.yml` / `scripts/deploy_pages.sh`

**公開**（2026-10-09。運営者の「Cloudflare のビルド回数が上限に近い」→ 調べて提案 →「Direct Upload」。Cloudflare のビルドを使わない）。`deploy.yml` は main に入ったとき・手動実行（main なら本番、ほかのブランチならプレビュー）・毎日の更新と取り直しが保存したあと（`gh workflow run deploy.yml`。ワークフローが保存したコミットでは、ほかのワークフローが自動では動かないため）に動き、ビルド → `tests/verify_dist.py` → `deploy_workers.sh production`（2026-10-28 まではPages の `deploy_pages.sh production`。下の「Workers への引っ越し」）。続けて Merge したら新しいほうだけ公開。`deploy_pages.sh` は wrangler（`npx wrangler@4 pages deploy`）で送り、本番は sitemap.xml が新しくなったかを確かめる（ならなくても注意だけ）。`preview <ブランチ名> HEAD^1` は CI から。サイトの作り（`site/` の中。データ `site/src/data/` は除く）が変わらないPRには作らない。鍵は Secrets の `CLOUDFLARE_API_TOKEN`（Cloudflare Pages の編集だけ・期限なし）・`CLOUDFLARE_ACCOUNT_ID`。プロジェクトは、Git 連携で作った今の `fanza-ranking` のまま（URL・Search Console はそのまま。Git 連携のプロジェクトでも wrangler で送れる。公式の説明）。`tests/test_deploy.py`

**独自ドメインへの引っ越し**（2026-10-22。司令塔での相談で前倒し。Search Console で pages.dev のサイトマップが「取得できませんでした」のまま、登録が2ページだけだったため。sitemap.xml 自体は正常＝2,079 URL・約215KB・application/xml・Googlebot の名前でも200）。サイト名も、見に来る人のお目当てがセールなので「FANZA新作情報」から **FANZAセール情報** に（運営者の希望。`config.js` の `SITE_NAME`・`site.webmanifest`・トップのタイトルと説明文）。av-sale-navi.com は他人が取得済みだったので **av-sale-guide.com**（Cloudflare Registrar・2026-10-22 取得・1年・自動更新）。Pages の Custom domains でつなぎ、`config.js` の `SITE_URL` を書きかえた（`deploy_pages.sh` の公開の確認先 `LIVE_URL`・集める道具の名乗り・テストも）。IndexNow の鍵はそのまま（鍵はドメインに結びつかない）で、新しいドメインの記録が無いので最初の公開で全部を送り直す。旧 `fanza-ranking.pages.dev` は Bulk Redirects（アカウント単位。元 `fanza-ranking.pages.dev`・先 `https://av-sale-guide.com`・301・サブパス一致・パスの残りを保つ・クエリを保つ・**サブドメインを含めない**＝プレビューを転送しない）。Search Console は新ドメインのドメインプロパティにサイトマップを送り、旧プロパティ（URL プレフィックス）からアドレス変更（転送は180日以上＝ずっと残す）。DMM は「サイトの追加申請」（審査は3営業日ほど。審査のあいだも旧サイトの登録は残る）。**sitemap の lastmod は 2026-10-27 より古くしない**（`config.js` の `SITE_URL_SINCE`・`items.js` の `buildSitemap`。2026-11-02）: 正式な住所にした 10/27 17:17 より前、本番のページの canonical は旧 pages.dev を指していたので、10/24〜25 に読まれたページは「代替ページ（適切な canonical タグあり）」のまま読み直されず、旧 pages.dev の301と行ったり来たりになって 10/30 から検索にほぼ出なくなった（表示 1日 500〜1,100 → 4。URL 検査のライブテストでは今のページは登録できる）。全ページの canonical が 10/27 に本当に変わったので、それより古い lastmod をその日にそろえて Google に読み直しを促す（`tests/verify_dist.py` が古い日が無いかを検査）。

**検索エンジンへのお知らせ（IndexNow）**（2026-10-17。運営者の希望「本番に公開するたびに、中身の変わったページを検索エンジンへ自動で知らせて」。サクッと計算の作りを、このサイトに合わせて直した。`scripts/indexnow.py`・`tests/test_indexnow.py`）。知らせる先は `https://api.indexnow.org/indexnow` の1か所（Bing・Yandex・Naver・Seznam・Yep で共有。Yahoo!（米国）・DuckDuckGo の多くは Bing の結果）。**Google は入っていない**ので、sitemap と Search Console（10/3 登録）のまま。鍵は公開してよい値で `site/public/<鍵>.txt`（中身は鍵だけ。`_headers` で noindex。`tests/verify_dist.py` が1つあるかを点検）。`deploy.yml` の本番（main）のときだけ: 全ページの点検のあと `indexnow.py prepare`（`site/dist/sitemap.xml` のページと lastmod を、本番の前回の記録 `/indexnow-pages.json`＝道 →［lastmod, 知らせた日］とくらべてえらび、今回の記録を dist に置いて、サイトといっしょに公開。**main にはコミットしない**）→ アップロード（`deploy_pages.sh` が成功したら印 `UPLOADED_MARK` を付ける）→ `indexnow.py send`（印があるときだけ。`if: always()` なので、あとの公開に止められても、アップロード済みなら知らせる。1万件ずつ・つながらない/429/5xx は1回だけやり直す・200/202 が受け付け。結果は注記に1行）。**えらび方**（運営者の「ランキングの数字が変わっただけのページを毎日ぜんぶ送らない。新しいページと、コメントやまとめ記事が入ったページが中心」）: sitemap にあるページだけ（noindex は送らない）。①前回の記録に無いページ（コメントが付いて sitemap に入った作品ページ・新しい週のまとめなど）→ すぐ ②lastmod が変わった作品ページ（lastmod＝コメントを書いた日）・`/weekly/`・`/about/`・月のまとめ記事が新しく入った月のページ（`monthly.json` の written が前に知らせた日より後）→ すぐ ③lastmod が変わった、そのほか（一覧・ランキング・セール。並びや数字が毎日変わる）→ 前に知らせてから7日たったら（それまでは前の記録のまま持ち越す）。④sitemap から消えたページの記録は、印 `gone` を付けて、知らせてから7日とっておく（issue #345。2026-12-25。`/archive/N/` のように出たり入ったりする一覧を、もどるたびに「新しいページ」として送らないため。もどった一覧は③と同じ7日待ち、作品ページ・週のまとめはすぐ）。はじめて（本番に記録が無い＝404）は sitemap の全部。前回の記録を読めない（404 以外）ときは、全部を送り直さずに今回は知らせない（注意書き）。どこで失敗しても公開は止めない（`continue-on-error`・いつも 0 で終わる）。**送り直し**（2026-10-17。はじめての公開で、鍵の確認が済む前に 1,591件が 403「SiteVerificationNotCompleted」で断られ、記録の上では送った扱いになったため）: 受け付けてもらえなかったページ（断られた・つながらない。1万件ずつのうち、失敗した回から後ろ）は `send --retry-out` が `.indexnow-retry.json`（URL → はじめて断られた日）に書き、`deploy.yml` が GitHub の Actions の置き場（`actions/cache/save`。名前は `indexnow-retry-<実行の番号>`）にとっておく。次の公開の `prepare --retry` が、いちばん新しいもの（`restore-keys: indexnow-retry-`）を読んで、もう一度えらぶ（sitemap に今もあって、はじめて断られてから14日まで。全部受け付けられたら空の一覧をとっておく。公開されなかったときは、とっておかない＝前のものを使い続ける）。記録の版 `v` が今の `VERSION`（2）でない記録は「まだ無い」とみなして全部を知らせ直す（v1 のときの初回のため）。

**Workers への引っ越し（連絡 C-012。2026-10-28）**: Cloudflare の有料プラン（Workers Paid・月5ドル）では、**Pages のファイル数は2万のまま**（PAGES_WRANGLER_MAJOR_VERSION=4 を入れても、2万5千ファイルのためしは「いまのプランは2万まで」で止まった。Pages の10万は Pro 以上のプラン）。**Workers の静的ファイルは10万まで**なので、Workers に引っ越す（運営者「A Workers に引っ越す」「つなぎかえは今」「ページは徐々に9万まで」）。`workers/wrangler.jsonc`（静的ファイルだけの Worker `av-sale-guide`。`site/dist`・末尾の / と 404 は Pages と同じ扱い・`_headers`・`_redirects` もそのまま効く）を `scripts/deploy_workers.sh production` が `wrangler deploy` する（deploy.yml の main のとき。鍵は Secrets の `CLOUDFLARE_WORKERS_TOKEN`＝Workers Scripts・Workers Routes の編集）。出したあと workers.dev の `__served-by.txt`（どこから出ているかの印。コミットの印つき）で新しい中身を確かめる。本番の URL は、`workers/wrangler.jsonc` に `routes`（`av-sale-guide.com/*`）を足すと Workers が前に立つ（DNS の CNAME → Pages はそのまま。**戻すときは routes を消して公開**）。routes のあとは、Workers の失敗・鍵が無いのは「公開の失敗」になり、`https://av-sale-guide.com/__served-by.txt` でも確かめる。テストは `tests/test_deploy.py` の「Workers への公開」

**Workers の続き（issue #188。2026-10-28 夜）**: ①**PR のプレビューも Workers**（`workers/wrangler.jsonc` の `"preview_urls": true`・ci.yml の「Preview on Cloudflare Workers」が `deploy_workers.sh preview "$HEAD_REF" HEAD^1`＝`wrangler versions upload --preview-alias <名前>`。名前はブランチ名を英小文字・数字・ハイフンにして40文字まで・英字ではじめる。URL は `<名前>-av-sale-guide.juice-juice-0402.workers.dev` で、check の注釈と要約に出る。サイトの作りが変わらないPRには作らない＝Pages のときと同じ。deploy.yml を main 以外で手で動かしたときも同じプレビュー）。②**Pages には本番を出さない**（deploy.yml の Pages のアップロードをやめた。2万をこえると失敗するため。IndexNow の印 `UPLOADED_MARK` は `deploy_workers.sh` が wrangler deploy の成功のあとに付ける）。Pages のプロジェクト `fanza-ranking` は消さない（fanza-ranking.pages.dev → av-sale-guide.com の Bulk Redirects の301に使う）。`scripts/deploy_pages.sh` と Secrets の `CLOUDFLARE_API_TOKEN`（Pages の鍵）も戻すときのために残す。③**ファイル数の上限**: `config.js` の `FILE_BUDGET` を 19,500 → 40,000、`tests/verify_dist.py` の `FILE_LIMIT` を 20,000 → 100,000（Workers の上限）にし、「`FILE_BUDGET` が `FILE_LIMIT` より少ない」「ファイル数が `FILE_BUDGET`＋`FIXED_FILES` をこえない」を点検する。次に上げる（6万→9万）かは、11/10 の Search Console の見直しで、公開の時間と増えたページが検索に出ているかを見て決める（運営者）。末尾の / が無い URL の転送は、Workers は 307（Pages は 308）。wrangler の設定では変えられないので、そのまま（サイトの中のリンクは / 付き）。
**Pages に戻すときの手順**: (1) `site/src/config.js` の `FILE_BUDGET` を 19,500（2万より下）に、`tests/verify_dist.py` の `FILE_LIMIT` を 20000 に戻す。(2) `workers/wrangler.jsonc` の `routes` の行を消す（av-sale-guide.com は DNS の CNAME で Pages に戻る）。(3) deploy.yml のアップロードを `bash scripts/deploy_pages.sh production`（main）・`preview "$REF_NAME"`（ほか）に、ci.yml のプレビューを `bash scripts/deploy_pages.sh preview "$HEAD_REF" HEAD^1`・鍵を `secrets.CLOUDFLARE_API_TOKEN` に戻す（2026-10-28 のコミットの前の形。`tests/test_deploy.py` も）。(4) この3つを1つの PR で Merge する（Pages に2万をこえるファイルを送ると失敗するので、(1) を先に入れる）。

#### `.github/workflows/`

`update.yml`（毎日の更新。保存したら `deploy.yml` で公開）、`ten-yen.yml`（10円セールの確認。1日に4回。変わったときだけ保存して公開）、`sale-refresh.yml`（10時のセールの入れかわりに合わせた読み直し。10:17 と 0:35。動画は `get_new_releases.py --sales-only`＝`refresh_sales`、ほかの売り場は `scripts/doujin_game.py --update`（10:17 だけ）、素人・アニメ・成人映画のキャンペーンごとは `scripts/floor_sales.py --update`（0:35 だけ。動画のセールを保存・公開したあとに読み、もう一度保存・公開）。変わったときだけ保存して公開）、`ci.yml`（PRごとの自動確認。コード・デザインのPRはプレビューも）、`deploy.yml`（公開。上の行）、`refresh-data.yml`（取り直しだけを手動で動かす。保存したら `deploy.yml`（main なら本番、ブランチならプレビュー）。Geminiは使わない。女優のイベント情報も毎回集め直す。ブランチを選んで実行すると、本物のAPIでの確認に使える。「名簿の一覧を取る回数」を増やすと、女優検索の名簿を、「過去作品の一覧を取る回数」（上位1,000本より下を取る回数。最大500。5千本なら40回で一回り）を増やすと、過去作品を一気に集められる。「同人・ゲームだけ」を 1 にすると、ほかのデータには触らずに、同人・ゲームだけを集める（新しい機能のブランチで本物のデータを入れるとき））、`probe-api.yml`（APIの応答の形を調べる道具。`scripts/probe_api.py`。結果は個人情報を伏せて注釈に出す）

### サイト（site/）

#### `site/src/lib/reviews.js` / `components/RatedShelf.astro` / `site/src/pages/ranking/review.astro`・`[floor]/ranking/review.astro`

**FANZAのレビューの評価**（運営者の希望「APIで使えるものは全部。SEO対策も徹底」。2026-10-10。部品は `tests/test_reviews.mjs`・集める道具は `tests/test_reviews.py`）。動画は `reviews.json`（`get_new_releases.py` の `note_reviews`＝どの取得でも見かけた評価をためる・`update_reviews`＝見かけなかった毎日の更新の作品を品番で `REVIEW_REFETCH_PER_RUN`＝30件ずつ取り直す・このサイトに無い作品の評価は消す）、売り場は各データの `review`（`[平均×100, 件数]`）。カードと作品ページに「★4.71（31件）」（作品ページは「FANZAのレビュー」「○日の時点」・高評価ランキングの順位へのリンク）、**高評価ランキング**（`/ranking/review/`＝レビュー10件以上の発売済みの作品を、件数でならした評価（ベイズ平均。`REVIEW_PRIOR`＝10）の高い順にTOP100＋最近30日の発売で評価が高い作品。売り場ごとは5件以上で `/<売り場>/ranking/review/`。10本に満たなければ作らない）、女優・メーカー・シリーズ・ジャンルのページに「評価の高い作品」の棚（3件以上で3本から）、作品検索の「評価が高い順」（索引の `s`・`sc`／売り場は `v`・`vc`）。**検索結果の星マーク（構造化データの AggregateRating）には使わない**（Googleの決まりで、ほかのサイトの評価を集めたものは星マークにできない）。こちらから勧める欄なので、未成年を連想させるタイトルの作品は入れない

#### `site/`

サイト本体（Astro 7 / 静的出力）。GitHub Actions（`deploy.yml`）でビルドして、できあがった `site/dist` を Cloudflare Pages に直接アップロードする

#### `site/src/config.js`

**サイト名・URL・表示件数の設定はここだけ**（独自ドメイン化もここ）。月・ジャンルのページの最低本数と、ページを作るジャンルの一覧（`TAG_PAGE_GENRES`）もここ。サイト全体のファイル数の上限（`FILE_BUDGET`＝40,000。2026-10-28 に19,500から（issue #188。Workers に引っ越して、Workers の静的ファイルは10万まで。運営者「徐々に9万まで」のまず4万）。その前は 2026-10-12 に19,000から19,500（素人を1,000本にする分））と、出演者・メーカーのページ・一覧に並べる最大数（`ENTITY_LIST_LIMIT`・`INDEX_LIST_LIMIT`。女優検索の、JavaScriptが使えないとき用の一覧は `ACTRESS_FALLBACK_LIMIT`＝150人。ふだんは隠れるので少なめ）もここ。一覧のカードに出す出演者は3名まで（`CAST_LIMIT`。オムニバスなどは「ほか○名」。`items.js` の `castLine`。作品検索・お気に入りの画面も同じ3名）

#### `site/src/lib/floors.js` / `site/src/pages/[floor]/` / `site/src/components/FloorCard.astro`・`FloorMiniShelf.astro`・`FloorImg.astro`

**FANZA同人（`/doujin/`）・FANZAゲーム（`/game/`）などの売り場のページ**（2026-10-09。部品は `tests/test_floors.mjs`）。**新しい売り場**（2026-10-10）: `/anime/`（FANZAアニメ）・`/amateur/`（FANZA素人）・`/cinema/`（FANZA成人映画）・`/comic/`（FANZAコミック）・`/photo/`（FANZA写真集）・`/vr/`（FANZA VR見放題）。同人・ゲームと同じページ・同じしくみ（コレクション・ランキング・高評価・セール・検索・運命の作品）で、違いは `FLOORS` の設定だけ（`maker`＝メーカー/出版社・`makerUnit`・`kind`・`frame`＝一覧の表紙の枠（同人は横長・素人は正方形＝`is-wide is-square`・ほかは縦長）・`detail`＝作品ページの大きな表紙（アニメ・成人映画・VRは見開き 800×538）・`authors`・`people`＝出演者を出す・`noPrice`＝見放題は価格・「セールはいつ？」を出さない）。表紙は `FloorImg.astro`（横長・正方形は `<picture>` でスマホは縮めた版＝`framedThumb`、ほかは `Thumb.astro`。ブックスの表紙は ebook-assets で縮めた版が無いので、カードは元の表紙・小さな表紙は …ps.jpg）。カードの1行は、出演者のいる売り場は出演者を先に（`makerLine`）。作品ページに「出演」（動画の出演者のページがあればリンク）・サンプル動画（`SampleMovie`）・「立ち読みする（FANZA）」。**素人ならでは**（運営者の希望「素人のページを1,000本に。公式サイトの日刊女の子ランキング・女の子のタイプから探すのように」。2026-10-12。`FLOORS` の `girls`）: FANZA公式のAPIには、素人の年齢・身長・スリーサイズ・カップ・日刊/週間/月間のランキングが無い（`scripts/probe_api.py` の 17。公式ページの自動取得は禁止）ので、①**女の子検索**（`/amateur/girls/`＝`girls.astro`。女優検索のような別のページ。運営者の希望「女の子のタイプから探すは、女の子検索みたいに別ページに」。2026-10-12）＝FANZAのジャンルを「属性・雰囲気・体型」のタイプとして組ごとのボタンに並べ（`GIRL_TYPES`＝`floor_data.py` と同じ。どれも `FLOOR_GENRE_OK` にあり、ジャンルのページがある。`girlSearchGroups`）、いくつ選んでも全部に当てはまる女の子だけを、名前・メーカーのキーワード・並び順（人気・新しい・評価・安い）と合わせて探す（作品検索と同じ索引・同じ `public/floor-search.js`。本数は `data-unit="人"`。はじめの一覧＝`floorSearchFirstRows`。コメントのある作品があれば検索エンジンに出す＝`girlsIndexable`）。いちばん下に、タイプごとのページへのチップ（`girlTypeGroups`）。入り口は、売り場のトップの「作品を探す」の「女の子ランキング｜女の子検索」（半分ずつの幅＝`.chip-link-half`）と、タイプのページの「女の子検索」。タイプのジャンルのページは、見出し「「○○」タイプの女の子」・タイトル「FANZA素人「○○」の女の子・人気ランキング」・**「FANZA素人で人気の「○○」TOP20」**（`floor_genre_tops.json`＝`normalizeFloorGenreTops`。このサイトの作品は作品ページへ、ほかはFANZAへ直接＝`FloorCard` の `external`）・ほかのタイプのチップ。②**女の子ランキング**: 人気ランキングを「女の子ランキング（日刊）」と呼び（`floorRankingName`。作品のタイトルが女の子の名前のため）、**週間・月間**（`/amateur/ranking/weekly/`・`monthly/`＝`FloorPeriodRanking.astro`・`floorPeriodRanking`）は、このサイトの人気の動きの記録（毎日の上位300本の順位）から、その期間の毎日の順位に「301−順位」の点を足した順（数えた事実だけ。期間の日数ぶんの記録がそろうまでは、そろった日数を書いて noindex・sitemap なし＝`floorPeriodIndexable`）。ランキングの切りかえ（`FloorMoreNav`）は「日刊・週間・月間」。作品ページに「レーベル」（メーカーと違う名前のときだけ）・「収録時間」。売り場へのリンクは**フッターだけ**（運営者の判断「作品を探すに並べず、フッターに置くだけでいい」。2026-10-10。トップ・売り場のトップの「作品を探す」には並べない）。10円セールは同人・ゲームのまま（`tenYenFloors`）。売り場のトップ（人気ランキング12本・セール中12本・新作で人気（最近30日）・予約（ゲーム）・サークル/ブランド）、人気ランキング（`/…/ranking/`。TOP100）、セール（`/…/sale/`。同人は値引きの分かる作品を人気順に120本・最大○%OFF。ゲームは「値下げのセール」の札（`isSaleTag`）ごとに24本、クーポン・ポイント還元はほぼ全部に付くので名前と本数だけ）、作品ページ（`/…/item/<品番>/`。表紙・ひとこと・発売日・サークル/ブランド・作家・シリーズ・ジャンル・価格（○日の時点）・セールの札・サンプル画像・同じサークル/ブランドの作品・「○○で人気の同人作品」）、サークル/ブランドのページ（`/…/maker/<id>/`。2本以上）と一覧。**コレクション**（運営者の希望「動画と同じレベルのコレクションを同人とゲームにも。SEO対策も徹底的に」。2026-10-09。`floorCollections`）: ジャンル（`/…/genre/<印>/`。おだやかなジャンル `FLOOR_GENRE_OK` で3本以上）・シリーズ（`/…/series/<FANZAの id>/`。3本以上）・作家（`/…/author/<印>/`。2本以上）・発売月（`/…/month/YYYY-MM/`。5本以上）のページと、それぞれの一覧（`/…/genre/` など）。中身は、本数・セール中・最大○%OFF・いっしょに多いジャンル→人気の高い順に60本→おもなサークル/ブランド（発売月は前後の月へ）。入り口は、売り場のトップの「ジャンルから探す」・タブ・作品ページのジャンル/シリーズ/作家/発売日・サークル/ブランドのページのジャンル。並べる60本にコメントのある作品が無いページは noindex・sitemap なし（`collectionIndexable`）。構造化データは CollectionPage＋ItemList（`floorItemListLd`。トップ・ランキング・サークル/ブランドのページにも）。**同人ならでは・ゲームならでは**（運営者の希望「人気の作家さんとか独自のランキング」「同人ならでは、ゲームならではのコレクション」「ルーレット」「検索」「パソコンはパソコン版用のレイアウトに」。2026-10-09）: **形式**（同人。表紙の置き場所 `/digital/<comic|cg|voice|game>/` で分かる＝`normalizeFloor` の `type`。`/doujin/type/voice/`＝「同人音声・ASMRの人気ランキング」など。`DOUJIN_TYPES`）・**特集**（`/…/theme/<印>/`。`FLOOR_THEMES`＝同人: コミケの回ごと（`comiketTheme`）・FANZA専売・アニメーション・KU100・体験版あり・500円以下・ロングセラー（発売から1年以上）／ゲーム: 体験版あり・ブラウザで遊べる・Windows11対応・DL版独占販売・セット商品・BEST PRICE版・2,000円以下・アニメーション・名作（発売から5年以上）。3本以上。`tests/verify_dist.py` が同じ条件で数える）。どちらもコレクションの種類（`floorCollections` の `type`・`theme`）で、作品ページの「形式」「特集」から入れる。**人気サークル/ブランド・作家ランキング**（`/…/ranking/maker/`・`/game/ranking/author/`。`floorEntityRanking`＝人気ランキングの上位300本の順位から点数（1位＝300点）を足した順・50まで・前日からの動き（人気の動きの記録から）・作家は10人以上いるときだけ）。ランキングの切りかえ（`FloorRankingNav.astro`＝作品・サークル/ブランド・作家・同人の形式）。**運命の作品**（動画と同じ `GachaCorner.astro`・`public/gacha.js`。候補は `floorGachaPool`＝人気の上から80本。トップはページの中、作品ページは `/data/<売り場>-gacha.json`。`data-nofilter` で VR・単体の絞り込みを使わない。同人は横長の窓）。**作品検索**（`/…/search/`。noindex。`public/floor-search.js`・索引 `/data/<売り場>-index.json`＝`floorSearchIndex`。**本数は、絞り込んだときだけ**＝条件なし・並び順だけのときは「ーー本」（女の子検索は「ーー人」。`isNarrowed`・`floorCountBlankNote`。動画の作品検索と同じ。索引には全部の作品が入っていて、このサイトに載っている数になるため。運営者の希望。2026-10-12）。キーワード・並び順（人気・新しい・安い・割引）・セール中/予約・形式（同人）・特集・ジャンル。はじめの一覧（人気順30本）はページに入れておく。行は `FloorRow.astro`＝`floorSearchRow` と同じ形で、テストで突き合わせ）。**見た目は動画のページと同じ形・同じ CSS**（運営者の希望「動画のページは完成度が高いので、ほぼ同じ要領で」「ボタンが大量に並んでいるのが見づらい」「改行・高さをそろえて」「説明文は短く」。2026-10-09）: 売り場のトップは動画のトップと同じ `.home.has-side`（見出し `today-head` → きょうの人気TOP3（`FloorTop3.astro`＝動画の `.medals`。前の日からの動き `floorMove`）→ 右の欄に 作品を探す（検索バー＋`.hero-jump`）・きょうの話題（`FloorTopics.astro`＝`floorTopics`。急上昇・新作で人気・セールで人気・予約で人気）・いま人気のサークル/ブランド・作家（`FloorHotSquares.astro`＝動画の人気のジャンルの形）・特集のタイル（いちばん新しいコミケ → 決めた順の6つ。`hubThemes`）→ 左に セール中（`FloorSaleCards.astro`＝動画の「セール中の特集」のカード）・人気ランキング（4位から）・形式別ランキング（同人。形式ごとの上位3本を、TOP3と同じメダルの3つ並び（`FloorTop3.astro` の `eager={false}`）＝大きさもTOP3と同じく画面の幅に合わせて変わる。運営者の指摘「端末によってはものすごく小さく見える」。2026-10-09）・新作で人気・予約。運命の作品は、動画と同じく、パソコンでは右の欄へ移す）。ほかのページも、見出し＋1行の数字（`page-facts`）→ チップ（`.sale-jump.genre-chips`）→ 作品の棚、の動画のページの形。**ページの上にボタンを並べた案内（タブ）は使わない**（戻り道はパンくず。ランキングのページのいちばん下に「ほかのランキング」＝`FloorMoreNav.astro`）。同人の横長の表紙の札のある棚は、どのカードもタイトルを同じだけ下げる（高さをそろえる）。データが無い売り場はページを作らない（`activeFloors`）。同人の表紙は横長（560×420）なので横長の枠（`is-wide`・`.floor-img`。札（順位・割引・セール中）は、顔に重ねないよう表紙の左下のふちに半分かける（運営者の指摘「値札がキャラクターの顔面にもろ被り」。2026-10-09。TOP3のメダルと同じ考え方）。スマホは `<picture>` で縮めた版＝`doujinThumb`。読めなければ元の画像、それも読めなければ doujin-assets に1回だけ＝`DOUJIN_THUMB_ONERROR`）、ゲームは動画と同じ縦長の枠（スマホはパッケージを幅300に縮めた版）。未成年を連想させる作品は、画面でも念のため外す（`normalizeFloor`）。見出し・「多いジャンル」に出すジャンルは、おだやかなものだけ（`FLOOR_GENRE_OK`＝`claude_comments.py` の `FLOOR_COMMENT_GENRES`）。コメントの無いページは noindex・sitemap なし（動画と同じ決まり）。入り口は、フッター・`/sale/`・このサイトについて。作品ページ・サークル/ブランドのページは、ファイル数の計画で動画の作品ページより先に枠を取る（`floorFileCount`）。`tests/verify_dist.py` が、ページの数・タイトルと見出しに未成年を連想させる言葉が無いこと・FANZAへのリンクの属性・sitemap を検査

#### `site/src/lib/plan.js`

**サイトのファイル数の計画**（画面に依存しない。`tests/test_plan.mjs`）。過去作品（カタログ）が増えても上限（`FILE_BUDGET`＝4万。`tests/verify_dist.py` の `FILE_LIMIT`＝Workers の10万より下）をこえないよう、作品ページは「①毎日の更新で載せた作品 ②コメントのある過去作品 ③そのほかの過去作品、同じ中では、過去作品は人気順の順位が上の作品から（`catalog_rank.json`。順位が分からなければ新しい順）」に、残りの枠の数だけ作る（`planPages`）。**作品ページの無い作品は、一覧からFANZAへ直接リンクする**（`itemHref`）。コメントの無い作品ページ・コメントのある作品が1本も無い一覧は noindex で sitemap にも入れない（`itemIndexable`・`listIndexable`。FANZAの情報を並べただけのページを検索エンジンに出さないため）。出演者・メーカーの発売日カレンダー（.ics）は、新作・予約が載っている人だけ（`hasCalendar`）。
**コメントの無い作品ページは `/w/<作品ID>/`（売り場は `/<売り場>/w/<作品ID>/`）**（案A。2026-11-10。運営者「今やろう」）: noindex のページを Google が読みに来て捨てていた（10/28〜11/3 の1,223回のうち少なくとも593回。作品のデータ約1万7,800本のうちコメントありは約1,100本）ので、robots.txt（`buildRobots`）で `/w/`・`/*/w/` を止める（Google の「クロールの予算」の説明: noindex は読みに来てから捨てるので時間がむだ・読ませたくない住所は robots.txt で止める）。住所は `items.js` の `itemPagePath`（`hasComment` で /item/ か /w/）・`floors.js` の `floorItemPagePath`、ページの中身は `components/ItemPage.astro`・`FloorItemPage.astro`（`pages/item/[cid].astro` と `pages/w/[cid].astro`、`pages/[floor]/item/[cid].astro` と `pages/[floor]/w/[cid].astro` が同じものを出す）。作品検索の索引は、コメントのある作品の行だけ `k: 1`（`public/search.js`・`floor-search.js` がそれで /item/ か /w/ を選ぶ）。コメントが付くと次のビルドから /item/ に移り、前の住所は 404（Google には「もう来なくていい」の合図）。人が古い住所（ブックマーク・お気に入り〔`public/favorites.js` は /item/ のまま〕）から開いたら、404 のページの `public/lost.js` が、もう一方の住所へ1回だけ送る（`#nf` の印で行ったり来たりしない）。`tests/verify_dist.py` が、/item/ と /w/ の分け方・/w/ が全部 noindex・robots.txt・404 のスクリプトを見る

#### `site/src/lib/popularity.js` / `site/src/pages/ranking/`

**人気ランキング**（画面に依存しない部品は `tests/test_popularity.mjs`）。`/ranking/`＝新着の人気ランキング（最近1週間に発売された作品を、その日の人気順に100本）。**「全体の人気ランキング」（`/ranking/all/`）のページは、運営者の判断でやめた**（2026-10-05。古いURLは `public/_redirects` で `/ranking/` へ。全体の人気順の順位は、作品検索の並べ替えにだけ使う）。トップからの入り口は「作品を探す」の1つ目の「新着の人気ランキング」（横いっぱいのボタン。前は「予約○本」があった所）と、ヘッダーの「人気順」。TOP3の欄の中には、ランキングへのボタンを置かない（運営者の希望）。順位は、過去作品は `catalog_rank.json`、毎日の更新の作品は `popularity.json`（`popAll`・`popNew`）。作品検索（`/search/`）でも「人気順（新着）」「人気順（全体）」で並べ替えられる（索引の `r`・`n`。索引には全体の人気順の上位1,000本を先に入れる）。FANZAの「デイリーランキング」のページそのものはAPIに無く、自動で読むのも禁止なので使わない。トップのTOP3は、新着の人気順の先頭（下の `topics.js`）

#### `site/src/lib/topics.js` / `site/src/components/TopThree.astro`・`HotActresses.astro`・`HotGenres.astro`・`TopicList.astro`・`PickCorner.astro`

**トップの「きょうの〜」**（運営者の希望「訪れるたびに新しい情報を」。2026-10-04 夜。画面に依存しない部品は `tests/test_topics.mjs`）。トップは「きょうのFANZA新作」の見出し（更新した日付）→ **きょうの新着人気TOP3**（`topEntries`＝新着の人気順の先頭6本。画面に出すのは3本。🥇🥈🥉のメダルで、スマホでも横に3本。**メダルは小さく、表紙の左下のふちに半分かける**（顔を隠さない。2026-10-05）。発売日はメダルの横、前の日からの順位の動き `rankMove`＝▲3・▼1・→・初登場は、表紙の右上のふちの小さな札。新着の人気順がまだ無いあいだは `ranking.json` の売れ筋で代わりにする）→ **作品を探す**（スマホでもTOP3のすぐ下。運営者の希望。2026-10-05。右の欄の中のいちばん上 `order: -2`）→ **いま人気の女優**（`hotActresses`。この1週間の発売で新着の人気順100位までの作品（出演者4人までの作品だけ）に「101−順位」の点を足した上位3人。**顔写真がある人だけ**（順位は繰り上がる）。顔写真の丸と名前だけで、選んだ理由（本数・順位）は書かない（運営者の希望）。「顔」という言葉は運営者の希望で使わない。VR作品を隠すときは、VR作品を数えない並びに入れかえる。2026-10-05）→ **人気のジャンル**（`hotGenres`。いま人気の女優と同じ点を、ジャンルごとに足して上から3つ。数えるのは `TAG_PAGE_GENRES`（ベスト・総集編は除く）のジャンルだけ。表紙を四角く切り出した札・順位・名前。**札の表紙は、上のジャンルで使った作品を使わず、人気順に次の作品へ繰り下げる**。**切り出しは、見開きのパッケージは表紙の上のほう、見開きでない形（VRなどの横長・表紙だけの縦長）は、読み込んだあとに印 `is-flat` を付けて画像の全体から（横長は右・縦長は上から1割）**（`items.js` の `COVER_SHAPE_ONLOAD`。運営者の指摘「1位と3位が同じ」「右上しか写ってない」。2026-10-07）。タップでジャンルのページ。運営者の希望。2026-10-05）→ **きょうの話題**（`buildTopics`。急上昇・きょう発売・予約で人気・予約に初登場・**イベント**（`events.js` の `eventTopics`。2件まで）・**セールで人気**（いまセール中で値引きの分かる発売済みの作品の中で、人気のいちばん高い作品。「○%OFF ○円〜｜いつまで」。未成年を連想させるタイトルは入れない。運営者の希望「毎日の訪問に価値を」。2026-10-05）・週のまとめ・セール開始（きのう・きょう始まった特集で、このサイトの作品が3本以上）・もうすぐ終わるセール。セールの話題は `/sale/#sale-番号`（その特集の見出し）へ。最大10件（`TOPICS_LIMIT`。多ければ2つ目の急上昇から外す）。画像は表紙か出演者の顔。文はデータで決まった形だけで、評価の言葉は書かない。TOP3の作品は出さない。**話題の作品がVR作品なら、同じ種類のVRでない次の作品（`alt`→`.topic-alt`）も入れておき、「VR作品を隠す」のときはそれに繰り上げる**）→ セール中の特集 → 発売中（**いちばん新しい日付のすぐ下に、おすすめのコーナー**＝`PickCorner.astro`: 今週のデビュー作（`weekDebuts`。7日間の「デビュー作品」を人気順に3本。VR・単体の絞り込みで差し替え）→ 誕生日の近い女優（`birthdaySoon`。このサイトに作品があり、顔写真と誕生日が分かる人で、14日のうちに誕生日が来る人を近い順に3人。月日だけ出す）。**スマホ・タブレット（〜959px）では、誕生日の近い女優 → 今週のデビュー作 の順**（運営者の希望「逆がいい」。2026-10-06。HTMLの順はそのままで、CSS の `order`。パソコンの右の欄は今週のデビュー作が先）。**囲みの枠は付けない**（運営者の希望「黄色の点線で囲む必要はない」。2026-10-05 夜）。**発売中のいちばん下（「過去の作品をすべて見る」の下・予約受付中の真上）に、運命の作品**＝`GachaCorner.astro`（運営者の希望。2026-10-05 夜））→ 予約（**発売日が近い12本（`config.js` の `HOME_UPCOMING_SHOWN`）だけを先に見せ、残りは「もっと見る（あと○本）」**。残りもHTMLには全部入れる（予約の一覧ページが無いため）。たたんだ作品は、JavaScript が使えるとき（`html.js`）だけ隠れ、開くまで画像を読まない。運営者の「下のほうが重い」。2026-10-07。トップを下まで見たときの画像が約9MB→約5MB）。**パソコン（960px〜）は2列**（運営者の希望「右のカラム（きょうの話題）の下に全て並べる」「作品を探すも右のカラムの上に」「週のまとめは概要だけ・月のまとめはバックナンバー形式で」。2026-10-05）: 見出しは横いっぱい、左に「TOP3 → セール中の特集 → 発売中 → 予約」、右の欄（`.home-side`）に「作品を探す → きょうの話題 → いま人気の女優 → 人気のジャンル → **週のまとめ**（`SideWeekly.astro`。いちばん新しい週の、はじめの1文 `roundupSummary` と注目の作品の表紙3枚 `roundupCovers`（VRでない作品）だけ。くわしくは記事のページ。前の3週はリンク）→ 運命の作品 → 今週のデビュー作 → 誕生日の近い女優 → **月のまとめ**（`SideMonths.astro`。きょうの月までの月のページを、新しい月から12か月のバックナンバー）」。週のまとめ・月のまとめの欄（`.side-only`）はパソコンだけで、スマホは「作品を探す」の「週のまとめ」「月のまとめ」のリンク（`.only-narrow`。パソコンでは隠す）。作品を探すのボタンは「新着の人気ランキング」（横いっぱい）→「ジャンル検索・女優検索・メーカー検索」→「週のまとめ（左）・月のまとめ（右）」（運営者の希望。2026-10-05）。きょうの話題の「週のまとめ」も、パソコンでは隠す（専用の欄があるため）。右の欄の3つ並びは、どれも同じ3列で縦の線がそろう（欄の間は細い線）。右の欄は、左の欄の行をまたいで伸ばす（`.home` の `--side-span`＝左の欄の欄の数。`index.astro` が数える）。**おすすめのコーナー（`#pick-corner`）と運命の作品（`#gacha`）は、HTMLではスマホの場所（`#corner-home`＝発売中のいちばん新しい日付の下・`#gacha-home`＝発売中のいちばん下）にあり、パソコンのときだけ、それぞれのすぐ後ろの小さなスクリプト（`moveJs`。`CORNER_MOVE_JS`・`GACHA_MOVE_JS`）が右の欄の `#side-corner` へ移す**（運命の作品は先頭に入れるので、右の欄では運命の作品 → 今週のデビュー作 → 誕生日の近い女優の順。読みながら動かすので表示がずれない。幅が変われば戻す）。スマホの並びは「TOP3 → 作品を探す → いま人気の女優 → 人気のジャンル → きょうの話題」（右の欄の中の並びは CSS の `order`）。左の欄の棚は3列（1100px〜は4列）。「きょうの数字」（発売本数の欄）は、運営者の判断で外した（2026-10-05。`today.json` の本数は集め続けているが、画面には出さない）

#### `site/src/lib/gacha.js` / `site/public/gacha.js` / `site/src/components/GachaCorner.astro`

**運命の作品**（スマホはトップの発売中の新作のいちばん下＝予約受付中の真上（運営者の希望。2026-10-05 夜）、パソコンは右の欄の、今週のデビュー作の上。運営者の希望「上から見ていって、作品が決まらなかった人にオススメしたい」「スロットマシンみたいに3本」。2026-10-05。部品は `tests/test_gacha.mjs`）。候補は、ひとことコメントと作品ページのある発売済みの作品を、人気の高い順に80本（`gachaPool`。ページの中の `#gacha-data` に小さなJSONで入れる）。「まわす」で3つの窓の表紙が回り、左から順に止まって3本が決まる（動きを減らす設定なら、すぐ出す）。直前の9本は続けて出さない。「VR作品を隠す」のときはVR作品を、「単体作品のみ表示」のときは単体でない作品を外す。**未成年を連想させるタイトルの作品は候補に入れない**（こちらから勧める欄のため。判定は `claude_comments.py` の `title_block_reason` と同じ言葉の一覧で、テストで突き合わせている）。JavaScript が使えないときは欄ごと出さない

**学生を思わせる設定の作品は前に出さない**（2026-12-02 運営者 OK）。判定は `isSchoolSetting(item)`＝未成年を連想させるタイトル（`isMinorTitle`）か、ジャンル `SCHOOL_GENRES`（女子校生・学園もの・制服・学生服・セーラー服・ブレザー・体操着・ブルマ・スクール水着・ルーズソックス・家庭教師・女教師）。Python は `claude_comments.py` の `is_school_setting`・`SCHOOL_GENRES`（一覧は `tests/test_gacha.mjs` で突き合わせ）。外す所: トップ（TOP3・売れ筋の代わり・きょうの話題・今週のデビュー作・人気のジャンルの表紙・発売中/予約受付中の棚・セールのカードの表紙・週のまとめの表紙・運命の作品）・/ranking/・/ranking/review/・売り場の人気/週間/月間/高評価/サークルのランキングとトップの棚・作品ページの棚（次の新作・同じシリーズ・同じ出演者/メーカー・ジャンルで人気・人気の順に〔開いている作品だけは位置を出す〕・ほかの売り場から）・女優/メーカー/シリーズ/レーベル/ジャンルのページの次の新作・セール中・人気作・評価の高い作品・セールの目立つ棚と表紙（/sale/ のハブの棚とトップの特集のカード＝`saleGroups` の `front`・売り場のセールの棚 `floorSaleShelf` とカードの表紙・10円セールの案内の表紙 `heroCovers`・開催していないときの割引の大きい作品。本数・割引・メーカーは全部から）・読み物（`isExcludedWork`）・週/月のまとめの注目の作品と傾向の人気作・RSS・道具の候補（`no_pick`・`is_excluded`）。外さない所: 作品ページそのもの・一覧（月・ジャンル・メーカー・シリーズ・レーベル・過去作品・女優の全出演作）・作品を全部ならべるセールの一覧（特集ごとのページ・今週終わるセール・10円セールの作品の一覧と本数・売り場のセールのページとそのページを作る条件）とそのデータ（`normalizeSale` と売り場の extras・`normalizeTenYen`）・作品検索・お気に入り・カレンダー・sitemap。`tests/verify_dist.py` がトップと /ranking/ の作品カードを点検

#### `site/src/lib/sale.js` / `site/src/pages/sale/` / `site/public/sale.js`

**セール・キャンペーン**（部品は `tests/test_sale.mjs`）。`/sale/`＝はじめに特集（キャンペーン）への目次、特集ごとに、終わりが近い順、**このサイトの作品から数えた「おもなメーカー・よく出ている女優（出演者4人までの作品で2本以上）・多いジャンル（`contentGenres`＝`TAG_PAGE_GENRES` からベスト・総集編を除いたもの）」**（`campaignSummary`。運営者の希望「何の特集で、どういう関連作品がセールなのか知りたい」。2026-10-05）と、人気の高い作品から12本（札は「○%OFF」、価格は「1,884円〜（通常2,692円〜）」）。見出しの id は `sale-キャンペーンの番号`（`saleAnchor`）。トップの「作品を探す」の下に**「セール中の特集」**（`SaleCampaigns.astro`。特集ごとのカード＝名前・いつまで（きょう・あすなら札）・本数・おもなメーカー・人気作品の表紙を3枚重ねた束・名前にある「○%OFF」の赤札。先頭4枚を見せ、終わった特集が隠れたら次が繰り上がる＝`data-sale-show`・`sale-more`）、フッターにリンク。データは `sale.json`（その日の 0:05 ごろの情報なので、「○日の時点」「くわしくはFANZAの作品ページで」を必ず添える。動画のセールは10時に入れかわることが多いので、10:17 にも読み直す＝`sale-refresh.yml`。2026-10-10）。**このサイトに無いセール中の作品**（`sale.json` の `extra`。日中の読み直しが、人気順の上位5万本から特集ごとに48本まで集めたもの。`normalizeSale` の `extras`＝作品の形・`popAll` はその日の人気順・`offsite`。`data.js` の `saleWorks`＝このサイトの作品＋これ）も、特集のまとまり・特集ごとのページ・トップの特集のカードに並べる（作品ページが無いのでFANZAへ直接。運営者の「日替わりセールはFANZAで51本なのに、サイトは1本」。2026-10-10）。特集の本数は、人気順の上位5万本で数えた本数（`n`→`count`）があればそちら（`saleGroups` の `total`・`counted`）。毎日の更新が `sale.json` を書き直すときも、まだ期間中の `extra` と本数は残す（`active_extras`）。終わりの時刻（`data-sale-end`）をすぎたキャンペーンは、ブラウザで隠す（`public/sale.js`。ビルドは1日1回のため）。FANZAのAPIが教えてくれるのは特集の名前・期間・価格だけで、特集の説明文やニュース（新人・専属・引退など）は無い（ページの自動取得も禁止）ので載せない。**検索の入り口（運営者の希望「SEOを上位に」→ ①セールを検索の入り口に。2026-10-06）**: `/sale/` のタイトルは「FANZAセール開催中の作品一覧【○月○日更新】最大○%OFF・特集○件」（毎日の数字）、特集の見出しから**特集ごとのページ** `/sale/<印>/`（`[slug].astro`。`campaignPages`。印は特集の名前から `campaignSlug`＝NFKC・空白を除いて sha1 の10文字。**名前ごとに1ページ**で、同じ名前の特集がまた開かれたら同じページ。開催中は「○○の対象作品【○月○日まで】最大○%OFF」・人気の高い48本・おもなメーカーなど（`CampaignFacts.astro`）・これまでの開催の表。開催していないあいだは「いまは開催していません」で noindex。最後に見かけてから90日でページを消す。未成年を連想させる名前の特集には作らない。終わりの時刻をすぎたら、ブラウザで作品を隠して「終わりました」を出す（`data-sale-over`））。トップの「セール中の特集」のカードと、きょうの話題のセールの話題も、特集ごとのページへ（`campaignHref`）。**「FANZAのセールはいつ？」** `/sale/history/`（`history.astro`。`sale_history.json` から `saleHistoryFacts`。**データから数えた事実だけで、予想は書かない**（`tests/verify_dist.py` が検査）。記録は 2026-10-05 から。昔の履歴をほかのサイトから写さない）。**見やすさ**（運営者の希望「文字が多くて見づらい。見やすい工夫を」。2026-10-06）: 文字の表をやめて、**1日を1マスにした帯のグラフ**（`SaleBars.astro`。赤＝開いている日・しま模様＝これから・黄色の線＝きょう。位置は `nowChart`・`monthChart`・`barSpan`・`splitAtToday`・`dayTicks`）。並びは「いま開催中の帯（終わりが近い順・帯の下は「あと○日」だけ）→ よくある質問（答えの数字 `.faq-key` を先に大きく。パソコンは2列）→ 月ごとのカレンダー（`historyMonths`。同じ名前の特集は1行に回ごとの帯。帯の下は3回までなら期間、それより多ければ回数。いまの月だけ開き、前の月はたたむ `details.month-fold`）→ よく開かれるセール（回数の札）→ 注記」。パソコン（960px〜）は、名前を左の列・帯を右に並べる（ガントチャートの形）。帯の読み上げ（`aria-label`）に全部の回の期間を入れる（verify が、記録したすべての回が月の帯にあるかを検査）。特集ごとのページの「これまでの開催」は表のまま（スマホでは1回ごとの行。`data-label`）

**今週終わるセール**（2026-10-27。運営者の希望「ライバルのよい所を載せよう」。部品は `lib/sale.js` の `weekEndDay`・`endingThisWeek`、テストは `tests/test_sale.mjs`）。`/sale/ending/`＝`/sale/` と同じ特集のうち、今週の日曜までに終わるものだけ（特集ごとに `SALE_ENDING_ITEMS` 本、全部は特集のページへ）。タイトルに件数・日曜の日付・更新日。無い・コメントのある作品が無いあいだは noindex で sitemap にも入れない。`/sale/` の上の案内からリンク。

**品番の見方**（2026-10-27。同じ希望。部品は `lib/hinban.js`、テストは `tests/test_hinban.mjs`）。`/hinban/`＝品番を入れる欄（作品検索 `/search/?q=` へ送るだけ）・品番のしくみ（実例は、いちばん本数の多い記号の新しい作品と、先頭に数字などが付く作品IDから、ビルドのたびに選ぶ）・頭の英字（`productCode` の英字の部分）ごとの「メーカー・レーベル（多い順に2つ）・本数・いちばん新しい発売月」の一覧（このサイトに `HINBAN_MIN_ITEMS` 本以上ある記号だけ。A〜Z の目次）。記号が `HINBAN_INDEX_MIN` より少ないあいだは noindex。全ページのフッターからリンク。数字はどれもデータから数える（手で打ちこまない）

#### `site/src/pages/maker/`

**メーカーのページ**（運営者の希望「メーカーのページも女優のページと同じように。素晴らしいサイトを目指して完璧に」。2026-10-06）: タイトル `makerPageTitle(g, today)`＝「○○の新作・予約・作品一覧【2026年10月】（120本）」、説明文 `entityDescription`（女優のページと共通）、「○月○日更新」、**次の新作**（`NextWorks.astro`。6本）・**セール中の作品と入っているセール**（`OnSaleWorks.astro`。6本＋特集ごとのページへのチップ `saleCampaignsOf`。女優のページも同じ部品）・**よく出ている女優**（`CastFaces.astro`。顔の丸の3つ並びで6人まで。出演者4人までの作品で2本以上。`campaignSummary` と同じ数え方）・**多いジャンル**（ジャンルのページへのチップ。8つまで）・`CollectionPage`（about: Organization）の構造化データ。上の「出演」の名前は15人まで。メーカー一覧（`/maker/`）のタイトルは「FANZAのメーカー一覧（○社）新作・予約作品【2026年10月】」

#### `site/src/lib/stay.js` / `site/src/components/MiniShelf.astro` / `site/src/pages/data/gacha.json.js`

**作品ページの「次に見るもの」**（運営者の希望「サイト滞在時間を伸ばしたい」。2026-10-06。部品は `tests/test_stay.mjs`）: セール中なら札（`.sale-strip`。割引・価格・いつまで・特集のページへ。終わったらブラウザで隠す）→ 出演者の**次の新作**（`nextWorksOf`。出演者4人までの作品・近い順に3本。1人なら見出しの横に**お気に入りのボタン**）→ **同じ出演者・メーカーの作品**は小さな表紙の棚（`MiniShelf.astro`・`relatedForPage`。6本。スマホ3列・広い画面6列。FANZAのボタンは付けない）→ この作品のデータ（**短い形**「6本（うちムーディーズ 6本）」「一覧を見る」。`facts.js`）→ **運命の作品**（トップと同じ部品。候補は `/data/gacha.json` を読む＝作品ページごとに同じデータを入れない。その作品は除く）。こちらから案内する欄なので、**未成年を連想させるタイトルの作品は入れない**（きょうの話題・今週のデビュー作・人気のジャンルの表紙・出演者/メーカーの次の新作とセール中の作品・RSS も同じ。2026-10-06。TOP3・ランキング・一覧には出る）

**いま買う理由と、ほかの売り場から**（2026-11-06 運営者「品番で来た人に同じ女優の作品や人気作を見せて、サイトに迷い込ませる」「動画好きな人は同人とかブックスでも絶対に釣れる」。連絡 C-025「買いに来る理由がある人を集める」。2案の絵から案A）: ①見出しの下の「品番｜出演」のすぐ下に1行（`.buy-reason`）＝セール中の札といつまで（10円セールも。終わったら `/sale.js` が札だけ隠し、セールだけの行は行ごと隠す）・出演者の予約の本数といちばん近い発売日（`#next-title` へ。本数は `nextWorksOf` を上限なしで数える）。②**次の新作**は FANZA のボタンのすぐ下（前はページの下のほう）。③そのすぐ下に**ほかの売り場から**（`floorPicksFor`。見た目は売り場の作品検索と同じ横長の行＝`FloorRow`・`floorPickRow`で、題名・作り手〔サークル/出版社/メーカーと作家・出演者3人まで〕・売り場と値段。選んだ理由〔「○○の写真集」「「熟女」で人気」〕は画面に出さない＝運営者 11/6 夕方「選定理由は書かなくていいから、しっかりタイトルとか表示させて」「タイルじゃなくて、横広で」。前は2列の箱）＝出演者のいる売り場（写真集・VR見放題・成人映画）は同じ出演者のいちばん人気の1本、出演者のいない売り場（同人・コミック・アニメ）は作品のジャンルの順に、おだやかなジャンル名（`FLOOR_GENRE_OK`）でいちばん人気の1本。どの売り場も1本・全部で4本・出演者の売り場が先。出演者が5人以上の作品は出演者で選ばない。押すとこのサイトの売り場の作品ページへ。売り場ごとの索引は1回だけ作る（作品ページごとに売り場の全作品を見直さない）。サンプル画像・この作品のデータ・人気の動き・同じシリーズ・同じ出演者/メーカー・ジャンルで人気・運命の作品は、そのあと前のとおり

**沼を深くする：順に見る道**（2026-11-12 運営者「深掘りして、関連に派生して、サイト沼に入れる方針が完璧。もっと伸ばしたい」。11/12 に、女優のページ → 作品 → 女優のページに戻る、をくり返して2時間で5人ほど渡り歩いた人がいた。2案から案B。部品は `tests/test_stay.mjs`）: ①作品ページの FANZA のボタンのすぐ下（次の新作の上）に「○○の作品を人気の順に」（`castWalksOf`。見出しの右に「3本め／32本」＝`.walk-pos`）＝その女優の作品を人気の順（`byPopularity`＝FANZA全体の人気の順位と新着の人気の順位の上のほう＝`bestRank`・順位の無い作品はそのあと新しい順）に並べて、前の作品・次の作品の2行（`WorkRows`）。発売前の作品・未成年を連想させるタイトル・総集編（出演者5人以上。写真で「ほか50名」が前の作品に出たため）は並べない（その作品だけは発売前でも入れて位置を出す＝`walkList`）。出演者の並び順の先頭から、作品が2本以上ある人を2人まで（`WALK_MAX_CAST`）。出演者が5人以上の作品には出さない。**いちばん最後の作品では、次は「次に見る女優」の先頭の人のいちばん人気の作品へ**（`nextActressWork`。行の文は「次は△△の作品」。前の作品と同じ作品は選ばない）＝女優をまたいで、戻らずに進みつづけられる。②女優のページの出演作品のあとに「次に見る女優」（`nextActressesOf`・6人＝顔の丸の3つ並び×2段・`CastFaces` の `ranked={false}`＝順位の数字なし。顔の下は「共演○本」か「同じメーカー」＝`nextActressNote`）。**検索に出せるページの人が先**（女優のページの noindex と同じ `listIndexable`。Google が検索に出せないページを読みに行く回数をふやさない。運営者 11/12「検索に出せる人を先に」）→ 共演（出演者4人までの作品で数える）→ 同じメーカー（その人にいちばん多いメーカー2つの順）→ 本数の多い順。名簿の人のページには出さない。顔や雰囲気が「似ている」は FANZA のデータに無く推測になるので出さない（女優名鑑の決まり。似たジャンルでも選ばない）。つながりの索引はビルドのはじめに1回だけ作る（`lib/data.js` の `actressLinks`＝`actressLinkIndex(actressGroups)`。結果は名前ごとに覚える）。`tests/verify_dist.py` が、人気の順に（2人ぶんまで・何本めか・前と次の1〜2行・その作品自身へのリンクなし・未成年を連想させるタイトルなし）と次に見る女優（6人まで・自分のページなし・順位なし・顔の下の文）を点検する。見る数字は1訪問あたりのページ数（Web Analytics の表示÷訪問・日本から）＝「沼の深さ」。11/5〜11 は 1.57（74÷47）、検索に出ていた 10/26〜28 は 1.09（目安）
**次のページへの棚**（2026-12-02 司令塔の頼み「1ページで帰る人を減らす」「セールと VR を厚く」。11月に買われた単品14本のうち VR が7本・カテゴリーの13件はみな100円のセール作品。`lib/more-shelves.js`・`components/MoreShelf.astro`・`tests/test_more_shelves.mjs`）: 作品ページの並びは「FANZA へのボタン → 人気の順に → 次の新作 → **出演者のセール中の作品**（`castSaleShelf`。出演者の順に見て、セール中の作品がある最初の人・人気の順に6本・「◯%OFF・◯円」・終わったらブラウザで隠す）→ **同じシリーズの作品**（前はページの下のほう）→ VR作品のページだけ **VR の棚と VR見放題の入口**（`vrShelf`。出演者の発売済みの VR 作品、なければセール中の VR 作品。ボタン「VR見放題の作品を見る」＝/vr/）→ ほかの売り場から → サンプル画像 … → **100円のセール**（`cheapSaleShelf`。110円以下が3本以上、少なければ「300円以下のセール」）→ VR作品ではないページの VR の棚 → 同じ出演者・メーカーの作品 → 同じジャンルで人気 → 運命の作品」。先の棚に出た作品は後の棚から除く。セール中の作品の一覧は全作品から1回だけ作る（ページごとに全作品を見ない）。VR の棚は「VR作品を隠す」で棚ごと隠す（section に data-vr）。トップは TOP3 のすぐ下（スマホも）に「セール中の特集」と **VR作品**（`topVrShelf`。セール中の VR 作品が3本以上ならそれ、少なければ最近30日の VR 作品を人気の順に6本＋「VR見放題の作品を見る」）。「作品を探す」に「VR作品」「VR見放題」のリンク。どの棚も学生を思わせる設定の作品（`isSchoolSetting`）は出さない。1,800円のサービス新規報酬（12/2）のサービスは DMM の画面に名前が出ないので、しょーくんと VR見放題 の入口にした（DMM のリンクのIDを分けたあと、次のサービス新規がどの種類のページからかで見なおす）

**身長とカップが近い女優**（2026-11-12 運営者「OK」。女優のページの「次に見る女優」の下。`lib/stay.js` の `bodyIndex`・`bodyNeighborsOf`・`bodyNote`・`bodySearchHref`、`data.js` の `bodyNear`・`bodyProfileOf`＝出演者データ → 名簿の順）: FANZA公式のプロフィールの身長とカップが、同じカップで身長±3cm の人を6人（検索に出せる人が先 → 身長の近い順 → 作品の多い順。「次に見る女優」に出た人は除く。名簿の人のページには出さない）。顔の下は「158cm・Eカップ」。下に「身長155〜161cm・Eカップの女優をもっと見る」＝女優検索を `?height=155-161&cup=E` で開く。条件つきの女優検索の住所はいくらでも増えるので robots.txt で `Disallow: /actress/?`（`buildRobots`。/actress/<名前>/ は止めない）。「似ている」とは書かない（公式の数字が近い、だけ）

#### `site/src/lib/feed.js` / `site/src/pages/feed.xml.js`・`weekly/feed.xml.js` / `site/public/site.webmanifest`・`install.js`・`icon-*.png`

**リピーターの仕組み**（運営者の希望「リピーターをつけたい」。2026-10-06）: **RSS**（`/feed.xml`＝最近7日の新作。ひとことと作品ページのある作品を新しい順に50本・`/weekly/feed.xml`＝週のまとめ。`tests/test_feed.mjs`）、**ホーム画面に追加**（`site.webmanifest`。`display: minimal-ui`＝iPhone では Safari のまま開く（戻るボタンが使える）。アイコンは favicon から作った 192・512・maskable）。フッターのいちばん下に「このサイトについて・RSS・ホーム画面に追加」（`install.js`。Android・パソコンの Chrome は追加の画面を開く、iPhone は共有ボタンからのやり方を1行出す。どちらでもなければ出さない）。出演者・メーカーのページのお気に入りは黄色のボタン（`FavButton` の `size="lead"`。「お気に入り（新作をお知らせ）」）

#### `site/src/pages/about.astro`

**このサイトについて**（`/about/`。運営者の希望「SEOの対策として。フッターのいちばん下に小さくリンク」。2026-10-06）。できること・情報の出どころ（FANZA公式のAPI・所属事務所の公式サイト）・更新のしかた・自動で作成の注記・掲載の方針（18歳以上・広告・おすすめ欄に未成年を連想させる作品を出さない）・お気に入りの保存先。「AI」という言葉・人が書いたと受け取れる言い方は使わない。フッターのいちばん下（クレジットの下）に小さなリンク（`.foot-about`）。sitemap の lastmod は `items.js` の `ABOUT_UPDATED`（中身を変えたら日付も変える）。`AboutPage` の構造化データ

#### `site/src/lib/events.js` / `site/src/pages/event/` / `site/src/components/EventList.astro`

**女優のイベント情報**の部品（画面に依存しない。`tests/test_events.mjs`。種類の一覧 `EVENT_KINDS` と日数は `agency_events.py` とテストで突き合わせ）。`normalizeEvents`（決まった事務所・事務所のサイトの中のURL・知っている種類だけ。行の印 `id` は中身から決まる `ev-日付-ハッシュ`）、`upcomingEvents`（きょうから60日）、`eventTopics`（**きょうの話題の「イベント」**: 14日のうちのイベントを近い順に2件・同じ人は1件・顔写真の人を先に。画像は顔写真、無ければその人の作品の表紙、どちらも無ければカレンダーの印。札は黄色。タップで `/event/#ev-…` の、そのイベントの行へ）。`/event/`＝日付ごとの一覧（「きょう」「あす」の札・時刻・顔・種類・名前（出演者のページがあればリンク）・見出し・会場・事務所・「公式サイトで見る」＝`rel="nofollow noopener noreferrer"`・新しいタブ。広告ではないので sponsored は付けない。パソコンは2列）。「○日の時点」「参加のしかたや最新の情報は、各事務所の公式サイトで確かめて」を必ず添える。イベントが1件も無いあいだは noindex・sitemap・フッターのリンクなし。出演者のページに「イベントの予定」（5件まで。いっしょに出る人だけ名前を出す）。トップのきょうの話題の下に「女優のイベントの予定（○件）」のリンク

#### `site/src/lib/agencies.js`

所属事務所とSNSの部品（画面に依存しない。`tests/test_agencies.mjs`）。事務所の名前・公式サイトは `AGENCIES` だけ（`agency_links.py` の `SITES` とテストで突き合わせ）。`normalizeAgencies`（出どころが事務所の公式サイトでない行・アカウント名の形が違うSNSは捨てる。同じ名前が2行なら使わない）、`withAgencies`（女優検索の索引の `g`・`agencies`）。出演者のページに「所属」（事務所のページへのリンク）と「SNS」（`x.com/…`・`instagram.com/…/` の「X（公式）」「Instagram（公式）」。`rel="nofollow noopener noreferrer"`）と、出どころの注記（「○月○日時点」）。女優検索に「所属事務所」の絞り込みと、結果の「所属：○○」

#### `site/src/lib/items.js` / `site/src/lib/assets.js`

並べ替え・日付・sitemap/robots・出演者/メーカーのまとめ・構造化データ（JSON-LD）など、テストできる部品（画面に依存しない）。**出演者のページ**（運営者の希望「SEOを上位に」→ ②女優のページを強く。2026-10-06）: タイトル `actressPageTitle(g, today)`＝「○○の新作・予約・出演作品一覧【2026年10月】（42本）」（予約があるときだけ「予約」）、説明文 `actressDescription`＝「次の新作は○月○日発売。いまセール中の作品が○本（最大○%OFF）。」＋紹介文（作品タイトルは入れない）、ページの中に「○月○日更新」（sitemap の lastmod と同じ `listLastmod`）・**次の新作**（予約受付中を近い順に3本）・**セール中の作品**（`sale.js` の `onSaleItems`。人気の高い順に6本・価格といつまで）・`ProfilePage`（Person・顔写真・公式SNSの `sameAs`）の構造化データ。次の新作・セール中の作品はメーカーのページと共通の部品（`NextWorks.astro`・`OnSaleWorks.astro`。小さな行の一覧は `WorkRows.astro`）。**小さな表紙** `smallImage`（FANZAの …pl.jpg → 表紙だけの …ps.jpg。きょうの話題・セール中の特集・今週のデビュー作・運命の作品・作品検索の結果に使う。無ければ `SMALL_IMG_ONERROR` でパッケージ画像に戻す）。**スマホのサムネは、さらに軽い画像**（運営者の希望「スマホの低速な回線だと画像が重い。サムネだけ画素数を落として最高速化。開いたときは元のまま」。2026-10-07）: 画面の幅が `THUMB_MEDIA`（`(max-width: 480px)`）のときだけ、`components/Thumb.astro` の `<picture>` の `<source>` で小さい版を読む（`thumbSources`）。**小さい版は、FANZA の「縮めて返す版」**（`awsimgsrc.dmm.co.jp/pics_dig/`＋pics.dmm.co.jp と同じ道すじ＋`?w=幅&q=75`。`resizedImage`。運営者の「さすがに少し粗すぎた。もう少しだけ画質を上げて。同じしくみを同人とゲームにも」。2026-10-09。前は …ps.jpg 147×200・…pt.jpg 90×122 で、スマホのカード（約170px）より画像の点が少なかった）: 動画のカード・TOP3 は表紙（ps。そこでは元が 1032×1467 ほど）を幅300（約25KB）＝`cardImage`、小さな表紙・人気のジャンルは幅200（約13KB）＝`tinyImage`、ゲームのカードはパッケージ（pl）を幅300（表紙だけの版が125×200と小さいため。切り出しはパソコンと同じで、印 `has-small` を付けない＝`thumbSources` の `cover`）、ゲームの小さな表紙は ps（125×200）。同人は `floors.js` の `doujinThumb`（カード幅300・小さな棚幅240）。パソコン・タブレットは今までどおり。読めなければ `<source>` を外して元の画像に戻す（`THUMB_ONERROR`）。印 `has-small` は CSS が、スマホのときだけ切り出しを変える目印。ブラウザで作るサムネ（作品検索の結果・運命の作品・お気に入り）も同じ幅で切りかえる（`search.js`・`gacha.js`・`favorites.js` の `tinyImageUrl`。縮めた版が読めなければ、もとの置き場所の ps に戻す `unresizedUrl`。テストで `items.js` と突き合わせ）。**作品ページの大きな表紙・パッケージ写真・サンプル画像・拡大表示は、スマホでも元の画像のまま**（サンプル画像の小さい版 …-N.jpg は、縦長・横長の写真に白い余白を足して 120×90 にしてあり、暗い背景で白い帯が目立つので使わない）。新しく一覧のサムネを足すときも `Thumb.astro` を通す（`tests/verify_dist.py` が、一覧のパッケージ画像が `<picture>` の外に無いかを検査）。`assets.js` の `assetUrl` は、`public/` のスクリプトのURLに中身から作った印（`/vr-filter.js?v=1a2b3c4d`）を付ける（`_headers` で1年キャッシュにするため。スクリプトを読むときは必ずこれを通す。`tests/verify_dist.py` が全ページで印と中身を突き合わせる）。

**絵の説明の文字（alt）**（issue #344。2026-12-25。Bing の URL 検査「Alt attribute for images is missing」は、`alt=""` も数えるため）: 作品の表紙・サムネは作品名（`workAlt`。60字をこえたら「…」）、女優の写真（`Face.astro`）は女優名、サンプル画像は「<作品名> のサンプル画像 <番号>」。`Thumb.astro`・`FloorImg.astro` には `title` を必ず渡す。きょうの話題は `imageName`。画面のスクリプト（`public/` の search・floor-search・favorites・gacha・recent）にも同じ `workAlt`。空でよいのは拡大表示の枠（`.lightbox-img`）だけで、`tests/verify_dist.py` が全ページで見る。読みこむ前や読めないときに文字が出て見た目が変わらないよう、サムネの字は透明（site.css）

**サンプル画像**（2026-11-06 #235）: `sampleImagesOf` が保存の2つの形（`sample_count`・`sample_images`）を住所の一覧に。`splitSamples` が作品ページのはじめの8枚（`SAMPLES_SHOWN`）と残りに分ける。並べるのは `components/SampleGallery.astro`（動画の作品ページと売り場の作品ページ。売り場は `FLOOR_SAMPLES`）: 9枚以上の作品だけ、8枚の下に `<details class="samples-more">` の帯「残り◯枚を見る」（`.btn-quiet` の枠と地）。押すと帯は消えて残りが同じ並び（スマホ2列・パソコン4列）で続く。JS なしでも開け、閉じているあいだ残りの画像は読みこまない（`loading="lazy"`）。`verify_dist.py` が、拡大表示のリンクが全部の枚数ぶんあること・帯が9枚以上の作品だけにあることを見る

**作品ページの品番と出演者**（issue #174。運営者「世界一を目指す。できる限りSEO上位に」。2026-10-28）: 品番で調べて出演者を知りたい人に、作品ページがすぐ答えるための作り。名前は FANZA のデータにあるものだけ（守ること9）で、**出演者がいない作品には何も足さない**。①説明文の頭（`castLead`。describe.js の節）②見出しのすぐ下の1行「MKMP-761｜出演 ○○さん・△△さん」（`castHead`＝3人までは全員・4人以上は先頭の2人と「ほか○人」。名前は女優のページがあればリンク。`.detail-code`）。基本情報の「出演」（顔の写真・女優のページ・☆）は、いちばん上の行に。「品番」の行には FANZA の品番（作品ID。例 mkmp00761）も「（FANZAの品番 mkmp00761）」で出す ③構造化データ `movieLd`（schema.org の Movie。name・identifier＝品番（作れなければ作品ID）・datePublished・image・url・actor＝Person（`MOVIE_ACTOR_LIMIT` 10人まで。女優のページがあれば url）・productionCompany＝メーカー（「不明」なら無し））。パンくず（BreadcrumbList）はそのまま。未成年を連想させるタイトル（`gacha.js` の `isMinorTitle`）の作品は、題名を新しい場所に出さないよう Movie を付けない ④OGP: 作品ページの og:type は `video.movie`（`Base.astro` の `ogType`・`ogMeta`。ほかのページは website のまま）・`itemOgMeta` が video:actor（出演者。いなければ出さない）・video:release_date（発売日）・video:tag（おだやかなジャンルだけ・ジャンルのページがあるものを先に・`OG_TAG_LIMIT` 4つまで）。og:description は説明文と同じ。品番のゆれ（mkmp761・MKMP761・MKMP-761・mkmp00761）は、作品検索の索引の p（品番）と c（作品ID）で、もとから全部見つかる（`tests/test_search.mjs` で確かめている）。テストは `tests/test_seo.mjs`。`tests/verify_dist.py` が、出演者のいる作品ページで説明文・og:description の頭・見出しの下の1行・Movie の actor・video:actor がそろっていること、いない作品に出演の話が無いこと、Movie と OGP の項目を検査。⑤**タイトル**（C-018・運営者「タイトルAにしよう」。2026-11-08）: 「MKMP-761 南日菜乃・皆月ひかるほか出演｜題名…｜FANZAセール情報」（`itemPageTitle`・`itemTitleCast`）。前は「品番 題名（出演者）」で名前が48字めからになり、検索結果（PCで30字ほど）で切れていた。題名のはじめ20字（`TITLE_NAME_SEEN`）に名前がある人は前にくり返さない・2人まで（`TITLE_CAST_MAX`）・多ければ「ほか」・出演者がいなければ「品番 題名」。題名は品番ありで32字（出演者が前にいないときは38字）。タイトルが変わった作品の sitemap の lastmod は `config.js` の `ITEM_TITLE_SINCE`（2026-11-08）より古くしない（`itemLastmod`。読み直してもらうため。前の住所のサイトマップにも同じ日）。`tests/verify_dist.py` が全作品ページのタイトルと lastmod を検査

#### `site/src/lib/describe.js`（検索結果に出る説明文）

司令塔の連絡 C-003（2026-10-26。プロジェクトの `claude/site-principles.md` の「検索結果での見え方」）。説明文（meta description）は、**そのページのデータの数字から作る**（全角80〜120文字＝`DESC_MIN`・`DESC_MAX`。`fit` は先頭の文を必ず入れ、あとの文は入るものだけ足す）。トップ＝更新日・きょう発売の本数・予約受付中の本数と最後の発売日・人気1位・セール中の特集の数（`homeDescription`）、新着の人気ランキング（`rankingDescription`）、過去の作品の一覧（`archiveDescription`＝期間・本数・ページ・多いメーカーと出演者）、月ごと・ジャンル・週のまとめ・イベント・女優検索の一覧（`…IndexDescription`）。作品ページ（`items.js` の `itemPageDescription`）は、出演者がいれば頭に「MKMP-761の出演は○○さん・△△さん。」（`castLead`。4人以上は「○○さん・△△さんほか」。品番を作れなければ「出演は…」。品番はこの文に入るので後ろではくり返さない。issue #174）→ コメント → メーカー・発売日（・品番） → 収録時間。長いときはコメントを縮める。**出演者がいない作品には出演の話を何も書かない**（「記載はありません」とも書かない。運営者の判断。2026-10-27）。コメントの無い作品（noindex）は、出演者の文・メーカー・発売日・収録時間・おだやかなジャンル（`calmVideoGenres`＝ジャンルのページがあるもの・形式）・レーベル。売り場の作品ページ（`floors.js` の `floorItemDescription`）の値段は「1,000円台から」の幅（`priceBand`。検索結果に古い値段が残るため）。名前（メーカー・レーベル・作家）は、行為・暴力・未成年を連想させる言葉を含むものは入れない（`calmName`）。使わない言葉（おすすめ・お得・便利・簡単・安心・ぜひ・ポイント・コツ・しましょう）は書かない。サイト名は、トップの WebSite の構造化データの `name`・`alternateName`（`config.js` の `SITE_ALT_NAMES`）・`og:site_name`・タイトルの頭でそろえる。`tests/verify_dist.py` が、トップ・一覧のページは使わない言葉・長さ（60〜120）で止め、全ページの長さ・重複・使わない言葉（「」の中の題名は数えない）は注意で出す。テストは `tests/test_describe.mjs`

#### `site/src/lib/insights.js` / `site/src/components/RankTrend.astro`・`EntryRoute.astro`・`EntryCollection.astro`・`EntryIndex.astro`・`EntryChips.astro` / `site/src/pages/series/`・`label/`

**独自の価値を足す部品**（運営者の希望「Googleは中身の薄いページを大量に作っていないかを見る。自動化はそのままで、独自の価値を足す」→「1〜5を徹底的に。無料の枠・読み込みの重さに気をつけて」。2026-10-07。画面に依存しない部品は `tests/test_insights.mjs`）。①**発売後の人気の動き**（作品ページ。`rank_history.json` の新着の人気順の毎日の順位を、1日1点の線のグラフ（対数の目盛り・1位が上・SVG を画面を作るときに描く。点にふれると順位・読み上げ用の一覧も）と、「新着の人気順で最高3位（10月6日）・500位以内に5日」の文。順位の分かる日が2日に満たなければ文だけ。`trendChart`・`trendLines`）。②**新着の人気ランキング**のカードの下に「前日から▲3｜最高2位」（`rankNote`。`ItemCard` の `noteKind="rank"`＝セールの赤と分けた控えめな色）。③**シリーズ・レーベルのページ** `/series/<FANZAの id>/`・`/label/<id>/` と一覧 `/series/`・`/label/`（`groupByEntry`。作品が3本以上・名前が未成年を連想させない・レーベルはいちばん多いメーカーと違う名前のものだけ。作品数の多い順に `config.js` の `SERIES_PAGE_MAX`＝800・`LABEL_PAGE_MAX`＝300 まで（ファイル数の計画 `plan.js` に入れてある）。中身はメーカーのページと同じ形＝掲載作品・メーカー・出演・形式・次の新作・セール中・人気の作品（人気順の順位がある作品から6本。7本以上のときだけ）・よく出ている女優・多いジャンル・作品の一覧。コメントのある作品が無いページは noindex・sitemap なし。フッターに「シリーズから探す」「レーベルから探す」）。④**内部リンク**: 作品ページの基本情報に「シリーズ」「レーベル」（メーカーと同じ名前なら出さない。ページがあればリンク）・「同じシリーズの作品」（発売日の近い順に6本・`sameSeries`）→「同じ出演者・メーカーの作品」→「○○で人気の作品」（作品のいちばん目立つ中身のジャンルで、FANZAの人気順の上のほうから6本。`genreTopLists`・`popularInGenre`）。3つの棚に同じ作品は出さない。「この作品のデータ」に「週のまとめ」（その作品の発売週の記事。注目の作品なら「（注目の作品として紹介）」。`roundupFor`）。メーカーのページに「シリーズ」「レーベル」、出演者のページに「出演しているシリーズ」のチップ（`entryChips`）。ジャンルのページに「このジャンルで人気の作品」「よく出ている女優」「いっしょに付いていることが多いジャンル」（`relatedGenres`）。月のページに「この月の週のまとめ」（`roundupsInMonth`）、週のまとめの記事に、その月のページへのリンク。こちらから案内する欄には、未成年を連想させるタイトル・名前を出さない。`tests/verify_dist.py` が、ページの形・リンク先が実在すること・人気の動きの記録とグラフの出し分けを検査

#### `site/src/lib/monthly.js` / `site/src/components/TrendFacts.astro`・`PickCards.astro`

**月のまとめ記事**の部品（`normalizeMonthly`・`monthlyLd`・`monthLastDay`。`tests/test_monthly.mjs`）。月のページ（`month/[ym].astro`）のいちばん上に「○月のまとめ」（導入文・この月の傾向・注目の作品）を出し、説明文・構造化データ（Article）・sitemap の lastmod にも使う。**傾向の表**（`TrendFacts.astro`。週・月で共通）: 発売・VR作品・デビュー作の本数の札と前の期間との増減（▲▼。前の期間の作品が無いときは比べない）→ ジャンルの横棒（いま＝黄色・前＝控えめな色の2本。凡例・本数は文字で）→ 新着の人気順で上位に入った作品（`WorkRows`。最高順位・10位以内の日数。未成年を連想させるタイトルは入れない）。数字は記事と一緒に保存した `facts`（`roundups.js` の `normalizeTrendFacts`・`genreBars`・`deltaLabel`）。**注目の作品のカード**（`PickCards.astro`。週・月で共通）に「新着の人気順 最高○位」「デビュー作」の札

#### `site/src/lib/roundups.js`

週のまとめ記事の部品（週の計算・集計・読み込み（傾向の文 `trend`・数字 `facts` も）・Article構造化データ・トップの右の欄の概要 `roundupSummary`・表紙 `roundupCovers`・短い期間 `weekRangeShort`。画面に依存しない）。記事のページに「この週の傾向」（`TrendFacts.astro`）。記事のページ（`weekly/[week].astro`）の注目の作品は、横長のカード（`.pick-card`。小さな表紙・タイトル・出演者/メーカー/発売日・ひとこと・FANZAへ。運営者の指摘「とても読みづらい」。2026-10-05）、その週の全作品は作品検索の結果と同じ行（`.ws-row`）。集計は `claude_roundups.py` の `week_stats` と同じ数え方（`tests/test_roundups.mjs` で突き合わせている）

#### 読み物（`/yomimono/`）: `scripts/claude_yomimono.py` / `site/src/lib/yomimono.js` / `site/src/pages/yomimono/` / `site/src/data/yomimono.json`

2026-10-28 #181（運営者「ちょっとした調べ物はAIがすぐ答えるので、読み物で情報の価値を増やしたい」）。ジャンル・テーマごとのブログ調の記事＋厳選5本＋自動の棚（読み物兼セールスページ）。2026-11-04 #220 から「調べてまとめる記事」: 芯は WebSearch で調べて確かめた情報（公式・ニュース・事典で2つ以上一致した事実）で、このサイトが毎日集めている数字（本数・人気の順位・レビュー・セール）は話を支える材料。
- **テーマ**＝`{genres, keywords}`。作品のジャンルに1つでも入っているか、題に言葉が入っていれば、そのテーマ（Python と JS で同じ決まり）。最初の4本は `hard`（淫乱・ハード系）・`gensaku`（原作コラボ＋題に「実写」）・`ai-remaster`（題に「AIリマスター」）・`vr`（VR専用）
- **出さない作品**: `isMinorTitle`・学生を思わせる設定の作品（`isSchoolSetting`。2026-12-02。`isExcludedWork`）と、`site/src/lib/yomimono-exclude.json` の題の言葉（無理やり・犯罪を思わせる言葉。伏せ字の ●○〇◯× の形も）。言葉の一覧はこのファイルだけに置き、道具とサイトの両方が読む。数には入れてよいが、棚・厳選・道具の候補には出さない
- **道具** `claude_yomimono.py`: `themes`（書き直し＝`checked` から90日・まだ書いていない最初の4本・100本以上のジャンル。未成年や無理やりを思わせるジャンルは出さない）→ `list --slug`（`facts` と選べる作品 `candidates` 30本。作品の題は出さない）→ Claude が書く → `apply`（facts に無い数字・1段落に数字4つ以上・本文の数字が合わせて11個以上・見出しの数字・5本の理由の順位/★/件数/割引・資料 `sources` が2つ未満や形の違い・使わない言葉・体験談・題の写し・候補に無い作品・長さ 全角2,500〜4,000文字を断る）。手順・調べ方・書き方の決まり（「## 調べ方」の節・流れ・「こんな人に向いています」「選ぶ前に知っておきたいこと」）は `docs/claude-yomimono.md`。毎週月曜 0:50 の予約タスクが1本ずつ。テストは `tests/test_claude_yomimono.py`
- **データ** `yomimono.json` = `{updated, articles: {slug: {theme, title, description, lead, sections[{h, text, chart?}], picks_h, picks[{cid, why}], sources[{title, site, url, checked}], years?, total, written, checked}}}`（`sources` は #220 から。無い古い記事は資料の欄を出さない）。`apply` だけが書く（書き直しでも `written` はそのまま）
- **ページ**: `normalizeYomimono` で読み、`buildYomimonoPages` が棚（人気・評価の高い・いまセール中・新作と予約。各6本）を1つ以上持つ読み物だけページにする。見出し → 「この読み物の数字は◯月◯日に数えました」→ 導入 → 節（`chart: "years"` の節に年ごとの本数の棒。女優の歩みと同じ `.hist-*`）→ 厳選 → 調べた資料（題とサイトの名前のリンクを小さく。新しいタブ・nofollow noopener。FANZA・DMM のページは広告の印 `sourceRel`）→ 棚（下に続きへの1行）→ ほかの読み物・ジャンル。構造化データは Article・ItemList（厳選）・BreadcrumbList。0本のあいだ、一覧は noindex でサイトマップにも入れない
- **入口**: フッターの「読み物」（`Base.astro`。記事があるときだけ）・テーマのジャンルのページ（/tag/…）と VR見放題の売り場のトップ（/vr/）の見出しの下の1行
- ファイル数は `plan.js` の `yomimono`（記事＋一覧）。点検は `tests/test_yomimono.mjs` と `verify_dist.py` の「■ 読み物」（棚がある・数えた日の行・未成年を思わせる題が出ない・構造化データ）

#### `site/src/lib/favorites.js` / `site/src/lib/calendar.js`

お気に入りの索引（`/data/favorites-index.json`。発売日が30日前からの作品と予約＝ブラウザの「最近発売」の日数 `RECENT_DAYS` と同じ。2026-11-21 に60日から〔使わない作品まで運んで300KBをこえ、公開が止まった〕）・推しの棚のセールの索引（`/data/favorites-sale.json`。`buildFavoritesSale`。セール中で作品ページがある作品を、☆を付けられる名前から番号で引く形。決まった形の画像は省く。300KB 以内を `verify_dist.py` が見る）と、発売日カレンダー（`.ics`）の部品（画面に依存しない。`tests/test_calendar.mjs`）。カレンダーの予定の**題名に作品タイトルを入れない**（「【発売】○○の新作」。タイトル・品番・リンクは説明に入れる）。`escapeIcsText` は `;` `,` `\` 改行を書き換える

**セールのカレンダー**（`/calendar/sale.ics`。issue #239）: 材料は `data.js` の `saleCalendarSources`（動画のセール特集〔10円セールの特集も〕・売り場の名前のあるセール）、並べ方は `saleEvents`（始まりと終わりの時刻があり終わっていないもの・同じ売り場の同じ名前は1つ・終わりの近い順に50まで）、中身は `buildSaleIcs`（`TZID=Asia/Tokyo` の時刻つき。予定の名前は「セールの名前（FANZA動画）」）。ten_yen.json だけにある10円セールは始まりの時刻が分からないので入れない。新しく始まったセールの RSS（`/sale/feed.xml`）は `feed.js` の `saleFeedItems`（いま開いているものを始まりの新しい順。guid はセールごと）。購読の入口は /sale/ と /calendar/、/sale/ の head に RSS の link（`Base.astro` の `feeds`）。`verify_dist.py` が形と入口を見る

#### `site/public/favorites.js` / `site/public/lightbox.js`

ブラウザで動く小さなスクリプト（ビルドを通さずそのまま配信）。`lightbox.js` はサンプル画像・パッケージ写真の拡大表示（ページの `a.sample-link` を全部拾うので、「残り◯枚を見る」が閉じたままでも全部の画像を順に送れる。#235。前・次のボタンと枚数は、画像に重ならないよう、画像の下の帯 `.lightbox-bar` に。運営者の希望。2026-10-05）。`favorites.js` は ☆ の付け外しと「お気に入り」ページ・トップの推しの棚（`pickOshi`。2026-10-31。docs/design.md の「トップの推しの棚」）（**保存先は端末の localStorage だけ。サーバーには送らない**）。部品は node でテストできる（`tests/test_favorites.mjs`）。DOM は `textContent` で作り、保存データの HTML は実行しない

#### `site/public/recent.js`（トップの「つづきから」。2026-11-12 #256）

女優のページ（`actress/[slug].astro`）・作品ページ（`components/ItemPage.astro`。/item/ と /w/）を開くと、ページの終わりの `<script src="/recent.js?v=…" defer data-recent-type="actress|work" …>` の印から、この端末の localStorage（キー `fanza-recent-v1`。形は `{v:1, a:[{n 名前, p 住所, f 顔の画像, at}], w:[{c 作品ID, t 題（40文字まで）, i 表紙, p 住所, at}]}`）に記録する。女優は最後に見た6人・作品は3本。同じ人・作品は先頭に移すだけで重ねない。こわれた記録は読むときに捨てる。**どこにも送らない**。題を隠す作品（`lib/gacha.js` の `isMinorTitle`）のページには印を付けない（記録しない）。トップでは、`index.astro` の `#recent-shelf` のすぐ下に、同じファイルの中身をそのまま入れ（`inlineScript`。`<script id="recent-early">`）、読みこむそばに顔の丸の3つ並び（`CastFaces.astro` と同じ形）と作品の行（作品検索の結果と同じ形）・「記録を消す」を入れる。記録がある端末には、`Base.astro` の `recent` のときだけ `<head>` で `html.has-recent` を付け、CSS で場所をはじめから出す。スマホは TOP3 のすぐ下（推しの棚より上・`order: -4`）、パソコンは右の欄のいちばん上。作品の住所は記録のあとに /item/ と /w/ が入れかわっても、404 の `public/lost.js` が送る。部品は `tests/test_recent.mjs`、全ページの点検は `tests/verify_dist.py`

#### `site/src/lib/search.js` / `site/public/search.js`

作品検索（`/search/`。**2026-10-06 に見た目を刷新**（運営者の希望「スタイリッシュじゃない。ほかの雰囲気と合わせて」）: 紙の色の**検索バー**（`.search-bar`。虫めがね・赤い「探す」。トップの検索欄・女優検索も同じ）→ 発売・並び順は押して選ぶ丸いボタン（`.seg`。中身はラジオボタン `name="status"`・`name="sort"`。選んだものは黄色）→ ジャンル（スマホは横に流れる1行・「すべてのジャンル」で全部。`.ws-tag-list.is-open`）→ 本数を大きく（`.ws-num`。**本数は、キーワード・ジャンル・発売の状態で絞り込んだときだけ**出し、条件なし・並び順だけのときは「ーー本」＝`SEARCH_COUNT_BLANK`。索引は最大3,000本なので、条件なしの本数が掲載している作品の数と誤解されるため。運営者の希望。2026-10-09）→ 結果は箱で囲まない罫線の行（`.ws-row`。週のまとめ・出演者/メーカーの行・女優検索の結果も同じ）。たためる欄（details）はやめた）。**検索の部品と、条件なしの「はじめの一覧」（新しい順に24本）・本数・ジャンルのボタンは、索引を待たずにページを開いたときから見える**（ページを作るときに `lib/search.js` の `searchFirstPage`・`searchCardView` で入れておく。索引は `data.js` の `itemsIndex()` を索引のファイルと共用。ブラウザの部品と同じ決まりで、テストと `verify_dist.py` で突き合わせ。ブラウザは索引が届いたら、入っている一覧が同じなら作り直さない。キーワードは打ち終わって0.18秒たってから探す。ジャンルの本数は見つかった作品から数える `genreCounts`。変わったボタンだけ書きかえる。本数のカンマは Intl を使わない。索引を読めないときは「ほかの探し方」`#ws-fallback`（`html.js` のときは CSS ではじめから隠し、`is-fallback` で出す）。運営者の「ほかのページでも同じ現象を直して」。2026-10-07）。`search.js`（lib）は索引 `/data/items-index.json`（キー: c 作品ID / p 品番（例 DLDSS-566。作れないときは無い）/ t タイトル（文節の区切り U+200B 入り）/ d 発売日 / a 出演者 / m メーカー / g ジャンルの番号 / v VRなら1 / i 画像（決まった形 `digital/video/作品ID/作品IDpl.jpg` なら項目ごと省く。ブラウザの `rowImage` が戻す。索引を軽くするため）。新しい順に最大3000本）を作る。**載っているそのほかの作品（作品ページの無い、FANZAへ直接リンクする過去作品も）は、続きのファイル `/data/items-more/N.json`**（`buildSearchIndexes`。3,000本ずつ・人気の高い順。行の形は索引と同じで、作品ページの無い作品は `x:1`（リンク先はファイルの `fanza`＝作品IDの所が `{cid}` のFANZAのURL）か `u`（そのURL）。ジャンルの番号は、はじめの索引のジャンルの一覧＝続きの作品も入れて数えたもの）。検索ページの `data-more` に場所を入れ、ブラウザは、キーワード・ジャンルで絞り込んだとき・古い順・全体の人気順・評価が高い順のときだけ、全部を並べて後ろで読んで結果に足す（`needsMore`・`loadMore`・`moreRows`。読んでいるあいだは「○本〜 ほかの作品も探しています…」。FANZAへのリンクは新しいタブ・広告の属性。運営者の希望「直リンクの作品も含めて、たくさんの作品から探せるように」→「①の方法で」。2026-10-11。ふだんの重さは今までどおり（はじめの索引は圧縮して約220KB、続きは全部で約1MB）。ファイル数の計画には `search` で入れてある。`tests/verify_dist.py` が、載っている作品がすべて、はじめの索引か続きのどちらかに1回だけあることを検査）。`public/search.js` は、キーワード（タイトル・出演者・メーカー・品番（「-」の有無は問わない）・ジャンル）・ジャンル（タグ。複数はAND。足すと0本になるものは押せない）・発売の状態で端末の中で絞り込み、条件を URL（`?q=&tag=&st=&sort=`）にも書く（トップの検索欄は `?q=` を送るふつうのフォーム）。ジャンル・発売・並び順は `details` にたたむ（スマホでは閉じる）。結果は、小さな表紙＋タイトル・出演者・発売日の行（`.ws-row`。スマホ1列・640px〜2列）。パソコン（960px〜）は、左に条件（画面に固定 `.search-side`）・右に結果（`.search-layout`。女優検索も同じ）。説明は1文だけ（運営者の希望「スマホで説明・情報が多すぎる」。2026-10-05）。`noindex`・sitemap なし。DOM は `textContent` で作る。部品は `tests/test_search.mjs`

#### `site/public/vr-filter.js` / `site/src/components/VrToggle.astro`

「VR作品を隠す」「単体作品のみ表示」スイッチ（2つ並べる。単体作品のみは運営者の希望。2026-10-05。単体作品＝ジャンル「単体作品」、ジャンルがまだ無い作品は出演者1人。`items.js` の `isSoloWork`。一覧のマスに `data-solo`（`filterAttrs`）、`html.only-solo` のとき `data-solo` の無いマスを隠す。状態は localStorage（`only-solo`）。作品検索は索引の `o:1`。きょうの話題・いま人気の女優には効かない）。**スイッチの文字は、押しても変えない**（「VR作品を隠す」「単体作品のみ」のまま。押した状態は黄色い枠と印。文字が変わって幅が変わり、急に改行したため。運営者の指摘。2026-10-05）。以下は「VR作品を隠す」の説明（単体作品のみも同じ仕組みで、TOP3・今週のデビュー作の差し替え・日付ごとの本数「（単体作品のみ）」にも効く）。**「もっと見る」でたたむ一覧**（`[data-fold]`。トップの予約受付中）も、このスクリプトが、絞り込みで隠れないマスを先頭から数えて、たたむ所（`fold-off`・全部たたまれた日付は `fold-empty`）とボタンの「あと○本」を付け直す（`foldLayout`。サーバーでも `DaySection` の `fold` で先に印を付けておく。2026-10-07）。一覧の1マス（`li.shelf-cell`）の `data-vr`（`filterAttrs(item)`）を、`html.hide-vr` のとき CSS で隠す。状態は localStorage（`hide-vr`）だけ。`Base.astro` の `<head>` で先に印を付けてチラつきを防ぐ。VR判定は `items.js` の `isVrWork`（タイトルの【VR】・形式タグ・ジャンルの「VR」のどれか）。トップ・過去の作品・出演者/メーカー・検索にスイッチがある。VR作品のページ（`/tag/`）では隠さない（`DaySection` の `keepVr`）。全部がVRになりうるまとまり（作品ページの「同じ出演者・メーカーの作品」など）には `data-vr-group` を付け、全部隠れたら見出しごと隠す。トップのTOP3は、データに6本あり、画面に出すのは先頭の3本（`config.js` の `RANKING_SHOWN`。残りは `rank-off` で隠してある）。隠すときは `rankLayout` が、VRを除いた先頭3本に差し替える（順位の数字も1・2・3にふり直し、見出しに「VRを除く」と出す）。`.rank-podium` の `data-visible`（見えている本数）と、メダルの色の `data-place`（見えている中で1 金・2 銀・3 銅）も付け直す（`tests/test_search.mjs`）。きょうの話題は、VR作品の話題が隠れ、すぐ後ろの繰り上げ（`.topic-alt`。ふだんは隠れている）が出る

#### `site/src/lib/profiles.js`

出演者のプロフィール（顔写真・年齢・体型・誕生日の月日 `birthMD`）・女優検索の索引（`/data/actresses-index.json`。名簿＋このサイトの出演者。`{generated, img, list, actresses:[{n,r,id,s,k,i,a,h,b,c,wa,hi,l,bt,bp,fy,ft}]}`、空の値は書かない。2026-10-27 #172 から bt 血液型・bp 出身地（`prefectureOf` で47都道府県に読めたときだけ）・fy FANZAで最初の作品の年・ft FANZAの作品数（fy・ft は年表 `actress_history.json` の id と名前が同じ行だけ）。趣味は入れない）・売れ筋ランキングの表示用の整え方（画面に依存しない。`tests/test_profiles.mjs`）。生年月日は年齢と誕生日の月日にだけ変えて、生まれた年は持ち出さない。URLは FANZA(DMM) の https だけ通す

#### `site/src/lib/phrase.js` / `site/src/integrations/phrase-breaks.js` / `site/src/lib/budoux-ja.js`

**日本語の文章を文節で改行させる**仕組み（運営者が見つけた「あ／り」のような語の途中の改行を、全ページ・全箇所で防ぐ）。iPhone/iPadのSafari系には、CSSの `word-break: auto-phrase` が無い（2026-10に確認）ため、**ビルドの最後に（Astro の拡張 `phraseBreaks`、`astro:build:done`）、できあがった全HTMLの日本語の文章へ、文節の区切り `<wbr>` を足し、`<span class="ph">` で包む**。CSS（`site.css` の `.ph`）が `word-break: keep-all`・`line-break: strict`・`overflow-wrap: anywhere`。文節はBudouX（Google・Apache-2.0。モデルは `budoux-ja.js`、ライセンスは `budoux-LICENSE.txt`）で決め、禁則・英数字・中黒・かっこ・長すぎる文節（8文字超は分ける）を足してある。script・style・title・textarea・button・pre・code・noscript・svg・select は触らない。**ページに手で印を付ける必要は無い**（コメントなど、あとから増える文章も自動）。**出演者名・メーカー名（作品データ・過去作品から集める。数万あっても速いよう、`namesPattern` は先頭2文字と長さで引く表）の途中には区切りを入れず、10文字までの名前は `<span class="nb">`（nowrap）で包む。伏せ字（○●）・数字と単位も離さず、「～」は前の1文字と一緒に包む。** ブラウザで作る文章（検索結果・お気に入り）は、索引のタイトルに U+200B（区切り）・U+2060/U+00A0（「～」の前の改行止め）を入れて `.ph-js` で表示（`phraseZwsp`）。出演者検索の結果は対象外。開発サーバー（`npm run dev`）では動かない（ビルドしたときだけ）。`tests/test_phrase.mjs`、`tests/verify_dist.py`（`read()` は区切りを外して読み、区切りそのものは専用の検査）。画面に出る文字は変えない

#### `site/src/lib/affiliate.js`（DMM のリンクのID。2026-12-02）

**DMM（FANZA）のリンクのアフィリエイトIDを、ページの種類で分ける**。DMM のレポートの「アフィリエイトID」で、どの種類のページから買われたかを見るため（司令塔の頼み）。API 用のIDは末尾 990〜999 の10個だけ（API の下調べ 24 で、10個とも使え、989・900 は断られるのを確かめた）。データ（API の affiliateURL）は末尾 990 のまま保存し、ビルドの最後に `phrase-breaks.js` が全ページを回るついでに、HTMLの中の `af_id=…-990` だけを書きかえる（`rewriteAfIds`。ほかの末尾・手で作ったリンクの 004 はさわらない）。`<html data-af="99X">` も付け、ブラウザで作るリンク（`public/search.js`・`public/actress-search.js` の `afUrl`）も同じ末尾にする。JSON のデータ（/data/…）は 990 のまま。住所は上から順に見て、最初に当てはまったもの（`AF_KINDS`。`tests/test_affiliate.mjs` がこの表と照らす。変えるときは両方）:

| 末尾 | ページ |
| --- | --- |
| 991 | トップ（/） |
| 994 | セール（/sale/ 以下〔10円セール・終わりまぢか・履歴〕と、各売り場の /〈売り場〉/sale/ 以下） |
| 992 | 作品ページ（動画の /item/・/w/） |
| 993 | 女優（/actress/ 以下。女優ページ・年表・女優検索） |
| 995 | VR見放題の売り場（/vr/ 以下。セールは 994） |
| 996 | 同人の売り場（/doujin/ 以下。セールは 994） |
| 997 | ほかの売り場（/game/・/anime/・/amateur/・/cinema/・/comic/・/photo/ 以下。セールは 994） |
| 998 | 読み物・週と月のまとめ（/yomimono/・/weekly/・/month/） |
| 999 | ランキング（/ranking/ 以下） |
| 990 | そのほか（作品検索・メーカー・シリーズ・レーベル・ジャンル・過去作品・カレンダー・お気に入りなど。いままでのID） |

DMM の「商品別レポート」でも、どの作品が買われたか（VR かどうか）は分かる。`verify_dist.py` は、ページの種類ごとに末尾が表のとおりか・末尾 990 のリンクが残っていないかを見る（ほかの点検は、末尾を 990 にもどして作品のデータの URL とくらべる＝`tags()`）。

#### `site/public/actress-search.js` / `site/public/movie.js`

ブラウザで動く小さなスクリプト。`actress-search.js` は `/actress/` の「条件で探す」（名前・年齢・身長を下限〜上限の数字で・**スリーサイズは幅（〜79・80〜84 など。`profiles.js` の `SIZE_BUCKETS`）をタップで、いくつでも**（運営者の希望「何センチと言われてもサイズ感が分からない」。2026-10-05。見出しの下に、いちばん人数の多い幅を目安として出す）・カップは複数選択・所属事務所（`ag`）・**女優名鑑の絞りこみ（2026-10-27 #172）: 年代（`era`。20代前半などの幅）・血液型（`bt`）・出身地（`bp`）・FANZAで最初の作品の年（`first`。「デビュー」とは書かない）・FANZAの作品数（`total`）と、並び順 `fanza`・`first_new`・`first_old`。血液型・出身地・年表の欄と並び順は、データのある人が索引にいるときだけページに出す**・作品がある人/顔写真がある人だけ・並び順11通り。索引を読んで、端末の中で絞り込み、条件を URL にも書く。**約1万人を、文字を入れるたび・条件を変えるたびに並べ替え直していて、スマホで1回0.1〜0.25秒かかっていたので、照らし合わせ用の文字は1人1回だけ作り（`$keys`。行の見える項目には足さない）、並べ替えた一覧は並び順ごとに覚えておく**（`sortedRows`。結果は前と同じ。運営者の「女優検索が少し重い」。2026-10-07）。**検索欄と、条件なしの「はじめの一覧」（作品の多い順に30人＝`PAGE_SIZE`・`profiles.js` の `ACTRESS_PAGE_SIZE`）は、索引を待たずにページを開いたときから見える**（ページを作るときに `profiles.js` の `actressFirstPage`・`actressRowView` で入れておく。ブラウザの `rowView`・`normalizeText` と同じ決まりで、テストと `verify_dist.py` で突き合わせ。ブラウザは索引が届いたら、入っている一覧が同じなら作り直さない）。1回に出すのは30人（前は60人）、名前の欄は打ち終わって0.18秒たってから絞り込む（`TYPING_WAIT_MS`）、索引が届いたあと手のあいたときに照らし合わせ用の文字を作っておく（`warmUp`）。条件つきURLで開いたときは「読み込み中…」。索引を読めないときは、JavaScript が使えないとき用の一覧（`#actress-static`。`html.js` のときは CSS ではじめから隠し、`is-fallback` で出す）に切りかえる（2026-10-07））。`movie.js` は作品ページのサンプル動画の枠の拡大・縮小（FANZAの再生ページの iframe を、ページを開いたときから入れておく。「押してから読み込む」形は、iPhone で2回押しになったのでやめた。画質は変えられない → `docs/design-notes.md`）。部品は node でテストできる（`tests/test_profiles.mjs` / `tests/test_movie.mjs`）。DOM は `textContent` で作る

#### `site/public/_headers` / `site/public/_redirects` / アイコン

`_redirects` は古いURLの移し先（`/ranking/all/` → `/ranking/`）。`_headers` は Cloudflare Pages の応答ヘッダー（nosniff・フレームへの埋め込み禁止など。CSP は最小限。`/_astro/*` と `/*.js`（`assetUrl` で中身の印 `?v=` を付けて読む）は1年キャッシュ、アイコンは1週間）と、サイトのアイコン（`favicon.svg` / `favicon.ico` / `apple-touch-icon.png` / ホーム画面用の `icon-192.png`・`icon-512.png`・`icon-maskable-512.png`）。2026-10-23 から、赤い値札に白い「％」（四角の器に入れず、値札の形そのもの。運営者が3案から選んだ。前は暗い角丸の四角に赤札＝AIっぽさゼロの決まり「色つきの四角に入れたアイコン」に近かった）。「％」は字ではなく、2つの点と斜めの線で描いてある（どの端末でも同じ形）。PNG・ICO は SVG を Chromium で512pxに描いて縮めたもの。ページからは、中身から作った印つきの URL（`/favicon.svg?v=…`。`lib/assets.js` の `assetUrl`。ホーム画面の設定 `/site.webmanifest` も）で読むので、アイコンを変えると URL も変わり、ブラウザが前のアイコンを覚えていても次に開いたときに取り直す（2026-10-23。運営者の「ファビコンの更新を自動で」。Google の検索結果の小さなアイコンは、Google が取り直すまで前のまま）。iPhone・maskable は地を夜の棚の色（`--ink`）にする（透けた所が黒くぬられるため）。`tests/verify_dist.py` が、全ページの `<head>`・ヘッダーの広告ラベル（`pr-chip`）とフッターの広告文・18歳確認・クレジット・FANZAへのリンクの属性と一緒に検査する

#### `site/src/components/`

画面の部品。`Face`（出演者の顔の丸。写真が無い・読み込めないときは頭文字）、`SampleMovie`（FANZAのサンプル動画の枠）、`TopThree`（トップのメダルのTOP3）など

#### `site/src/lib/facts.js` / `site/src/lib/collections.js`

SEOのための部品（画面に依存しない。`tests/test_seo.mjs`）。`facts.js` は作品ページの「この作品のデータ」欄（掲載データを数えた事実だけ。評価の言葉は書かない。収録時間の長さくらべは、運営者の判断で出さない。収録時間そのものは作品ページの基本情報に出す）と、作品IDから作る**品番**（`productCode`。形がはっきりしたものだけ。作れないときは出さない）。メーカー・ジャンル・月の一覧のタイル（`.name-grid`・`.name-link`）は、名前の長さにかかわらず同じ高さ（名前は2行まで。スマホ2列。運営者の指摘「文字数の差でボコボコ」。2026-10-05）。`collections.js` は月ごとのページ（`/month/YYYY-MM/`。5本以上の月）とジャンルのページ（`/tag/<ハッシュ>/`。3本以上。**作るのは `config.js` の `TAG_PAGE_GENRES` にあるジャンルと「VR作品」だけ**。過激・未成年を連想させる名前は入れない）

#### `site/src/lib/data.js`

JSON読み込み。`curated`（毎日の更新で載せた作品）/`catalog`（過去作品）/`all`（両方）/`released`/`upcoming`（curated だけ）/`allReleased`/`paged`（作品ページを作る作品）/`roundups`/`ranking`/`profilesByName`/`actressSearchIndex` などを各ページに渡す。トップ・月/ジャンルのページ・お気に入り・まとめ記事は curated だけ、過去の作品の一覧・出演者/メーカーのページ・「この作品のデータ」欄は all を使う。`actresses.json`・`ranking.json`・`actress_directory.json` は、まだ無くてもビルドが止まらない（`import.meta.glob` で任意に読む）

#### `site/src/pages/`

トップ、`item/[cid]`（作品）、`archive/[page]`（過去作品）、`actress/`（出演者別。2本以上の人だけ）、`maker/`（メーカー別。2本以上だけ）、`month/`（月ごと）、`tag/`（ジャンルごと）、`weekly/`（週のまとめ記事。1本も無いあいだは一覧が noindex・sitemap にも入らず、リンクも出さない）、`favorites`（お気に入り。noindex）、`calendar/`（使い方のページ＋購読用の `.ics`。使い方は noindex）、`data/favorites-index.json.js`、`data/favorites-sale.json.js`（推しの棚のセール）、`data/actresses-index.json.js`（出演者検索の索引）、404、`sitemap.xml.js`、`robots.txt.js`（作品検索の画面 `/search/`・`/*/search/` は Disallow。noindex で条件ごとに住所が増えるため。2026-11-08）

### データ（site/src/data/。自動更新のデータは手で編集しない）

#### `site/src/data/new_releases.json`

**自動更新のデータ。手で編集しない**（作品IDごとに蓄積。`updated` は、その作品のコメントを最後に変えた日で、sitemap の `lastmod` に使う。**シリーズ・レーベル**は `series_id`・`series`・`label_id`・`label`（APIの iteminfo の先頭。無ければ 0 と空。レーベルの「----」（id 99999）は無し。`get_new_releases.py` の `clean_entry`・JS の `items.js` の `entryOf` が同じ決まり。2026-10-07 から。過去作品も同じ形））

サンプル画像は `sample_count`（枚数だけ。決まった形の住所）か `sample_images`（住所の一覧）のどちらか（#235。`get_new_releases.py` の節。`tests/test_data.py` が、一覧のほうに枚数だけにできる形が残っていないことも見る）

#### `site/src/data/doujin.json` / `site/src/data/game.json`

**自動更新のデータ。手で編集しない**（FANZA同人・FANZAゲーム。`scripts/doujin_game.py` が毎日集め直し、コメントは `claude_comments.py apply` だけが書く。形は `scripts/floor_data.py`: `{updated, scanned, skipped, ranks: {cid: 順位}, items: [{cid, title, url, image_url, sample_images, date, maker, maker_id, authors, series, series_id, genres, formats, sales, price, list_price, campaign, comment, comment_kind, updated}]}`・1作品1行・品番の順。`tests/test_data.py` が形・未成年を連想させる作品が無いことを見張る）

#### `site/src/data/anime.json`・`amateur.json`・`cinema.json`・`comic.json`・`photo.json`・`vr.json`

**自動更新のデータ。手で編集しない**（新しい売り場。2026-10-10。形は `doujin.json` と同じ。`scripts/doujin_game.py` が毎日集め直す）

#### `site/src/data/reviews.json`

**自動更新のデータ。手で編集しない**（動画のレビューの評価。`{updated, cursor, items: {cid: [平均×100, 件数]}}`・1作品1行。`get_new_releases.py` だけが書く。2026-10-10 から）

#### `site/src/data/readings.json` / `site/src/data/genre_tops.json` / `site/src/data/floor_genre_tops.json`

**自動更新のデータ。手で編集しない**（読みがな＝`scripts/readings.py`・ジャンルの「FANZA全体で人気の作品」＝`scripts/genre_tops.py`。2026-10-10 から。素人の女の子のタイプごとの人気作品＝`floor_genre_tops.json`（`{updated, amateur: {タイプ: {id, date, items: [{c, t, d, m, i, u}]}}}`・1作品1行。2026-10-12 から）も `genre_tops.py`。`tests/test_data.py` が形を見張る）

#### `site/src/data/floor_sale.json`

**自動更新のデータ。手で編集しない**（売り場のセール（キャンペーン）ごと。`scripts/floor_sales.py` だけが書く。`{checked: "YYYY-MM-DD HH:MM", <素人・アニメ・成人映画>: {date, full: 5万本まで読んで本数を数えた日, scanned, campaigns: [{title, begin, end, n}], extra: [{cid, title, url, image_url, date, maker, maker_id, actress, genres, price, list_price, campaign: {title, begin}, rank}]}}`・1行に1件。`tests/test_data.py` が形を見張る。2026-10-12 から）

#### `site/src/data/ten_yen.json`

**自動更新のデータ。手で編集しない**（10円セール。`scripts/ten_yen.py` だけが書く。`{checked: "YYYY-MM-DD HH:MM", video: [作品], doujin: [作品], game: [作品], runs: [{floor, first, last, count, end, titles}]}`・1作品・1回を1行に。作品は、動画は new_releases.json と同じ名前の項目、同人・ゲームは doujin.json と同じ名前の項目に、`price`（10）・`list_price`・`sale_title`・`sale_end`（同人・ゲームは `rank` も）。`tests/test_data.py` が形を見張る）

#### `site/src/data/actresses.json`

**自動更新のデータ。手で編集しない**（出演者のプロフィール。`{actresses:[…], unmatched:{名前:探した日}}`。体型は数字・生年月日は年齢と誕生日の月日の計算用で、画面に出すのは**年齢と、トップの「誕生日の近い女優」の月日だけ**。血液型（A・B・O・AB）・出身地（30文字まで）・趣味（100文字まで。画面では50文字ほど）は、入っているときだけ書く（`profile_extras`。未成年を連想させる言葉・露骨な言葉があれば、その項目は書かない。2026-10-27「女優名鑑」から。前に取った人は、名簿の一覧で見かけた日に `fill_profile_extras` が写すので、APIの回数は増えない）。名前の完全一致が1人だけのときだけ採用し、推測で選ばない）

#### `site/src/data/agencies.json`

**自動更新のデータ。手で編集しない**（`scripts/agency_links.py --update` だけが書く。`{updated, sites:[{key, checked, profiles}], rows:[{name: FANZAの名前, id, agency, x, instagram, source: 出どころのページ, seen}]}`・1人1行。事務所のページにある生年月日・出身地・画像・文章は保存しない）

#### `site/src/data/events.json`

**自動更新のデータ。手で編集しない**（`scripts/agency_events.py --update` だけが書く。`{updated, sites:[{key, checked, found}], rows:[{date, time, names: [FANZAの名前], agency, kind, title, place, url, seen}]}`・1行に1件。住所・電話・料金・画像・本文は保存しない）

#### `site/src/data/actress_directory.json`

**自動更新のデータ。手で編集しない**（女優検索の名簿。FANZA公式の出演者検索の一覧から、`{cursor, cycle_done, cycle_start, prev_cycle_start, rows:[…]}`。1人1行・id の順。持つのは id・名前・読み・顔写真のファイル名・体型・身長・生年月日・最後に見かけた日（seen）と、あれば血液型・出身地・趣味（2026-10-27 から）だけ。約5日の一回りを2回続けて見かけなかった人（FANZAから消えた・数字が消された人）は外す。体型も身長も生年月日も無い人は入れない。18歳未満・80歳をこえる生年月日は捨てる）

#### `site/src/data/catalog/YYYY-MM.json`

**過去作品（カタログ）。自動更新のデータ。手で編集しない**（`get_new_releases.py` の `update_catalog`。発売月ごとのファイル・1作品1行。作品の形は `new_releases.json` と同じで、コメントは無し（`comment_kind: "none"`・空）か、あとから Claude が書いたもの（`"claude"`）だけ。サンプル画像は8枚まで。まだ無くてもビルドは止まらない。同じ作品が `new_releases.json` にあれば、そちらを使う（毎日の更新が、過去作品から外す）。続きの場所は `catalog_state.json`（`{cursor, cycle, cycle_done, limit, items}`）。作品ごとの人気順の順位は `catalog_rank.json`（`{cid: [順位, 最後に見かけた一回りの番号]}`・1作品1行。毎日書きかわるのは、こちらの小さな行だけ））

サンプル画像は `new_releases.json` と同じ形（`sample_count` か `sample_images`。8枚で切るのは 2026-11-06 #235 でやめた）

#### `site/src/data/popularity.json` / `site/src/data/sale.json`

**自動更新のデータ。手で編集しない**。`popularity.json`＝`{date, new: {cid: 新着の人気順の順位}, all: {毎日の更新の作品の cid: 全体の人気順の順位}, prev_date, prev: {前の日の新着の人気順（上位200本）}}`（1作品1行。取れなかった日は前の日のまま）。`today.json`＝`{date, daily: [{d, n: その日の発売本数}×7], upcoming_total, upcoming: [{c, t, d, a, m, i, u, r, v}×30（予約の人気順）], prev_upcoming: [前の日の予約の人気順の作品ID]}`。`sale.json`＝`{date, full?: {date: 5万本まで読んだ日, next_end: そのとき数えた特集のうち、いちばん早く終わる日時}, campaigns: [{title, begin, end, n?: 人気順の上位5万本のうちの本数, top?: そのときのいちばん上の順位}], items: [{c, k: キャンペーンの番号, p: 価格, l: 定価}], extra?: [{c, k, p, l, r: その日の人気順, t, u, i, d, m, a, g}]}`（FANZA公式のAPIの `campaign`・`prices` から、その日に見かけたセール中の作品。今日が期間に入っているキャンペーンだけ。値引きが確かめられないときは価格を入れない。`extra` はこのサイトに無い作品＝特集ごとに48本まで・未成年を連想させる作品は入れない）

#### `site/src/data/sale_history.json`

**自動更新のデータ。手で編集しない**（`get_new_releases.py` の `save_sale_history` だけが書く。`{updated, campaigns:[{title, begin, end, first: 最初に見かけた日, last: 最後に見かけた日, count: このサイトの作品の本数（いちばん多い日）, max_off: 最大の割引（%）}]}`・1行に1回・新しい順。「名前と始まり」で1回。終わりが延びたら新しくする。400日より前に最後に見かけた回は消す。前の履歴が壊れていたら上書きしない（毎日の更新は止めない）。`tests/test_data.py` が形を見張る）

#### `site/src/data/price_history.json` / `site/src/lib/price-history.js` / `components/PriceRecord.astro`

**作品ごとの値段の記録**（issue #183。2026-10-29 から。競合に無い「値下がりの記録」＝このサイトにしか無い数字。**自動更新のデータ。手で編集しない**）。`get_new_releases.py` の `save_price_history` だけが書く: sale.json を書くたび（毎日の更新 0:05 の `save_catalog` と、`sale-refresh.yml` 0:35・10:17 の `refresh_sales` が保存したとき。APIの回数は増やさない）に、sale.json のセール中の作品（`items` と `extra`。価格が定価より安い作品だけ。null・0 は書かない）を足す。形は `{since: 記録を始めた日, updated, items: {cid: [定価, いちばん安い値段, その日, セールに入った回数, 今のセールが始まった日, 最後に見かけた日]}}`（1行に1作品・品番の順。値段は sale.json と同じ「いちばん安い配信形式の価格」）。
- 回数: 見かけない日をはさんで、また見かけたら +1（同じ日に何回読んでも1回・続けて見かけている間は同じ回）。**ただし、その日のキャンペーンが、前に見かけた日より前から始まっていれば同じ回の続き**（日中の読み直しはふだん上位1万本だけ読むので、それより下の作品はセール中でも見かけない日がある。それで回数がふくらまないように）
- いちばん安い値段は、それより安くなった日に新しくする（同じ値段なら、はじめての日のまま）。定価は、いつも今の定価。最後に見かけてから365日（`PRICE_HISTORY_DAYS`）をこえた作品は消す
- ファイルが無ければ、その日を since にして作る。前の記録が読めない・形が違うときは上書きしない（知らせるだけ。毎日の更新・読み直しは止めない）。`sale-refresh.yml` は、ファイルがあるときだけ `git add` する（はじめて書く日まで無いため）
- 大きさ: 1作品 65バイトほど（2026-10-28 の sale.json の981本で 64KB）。1万本で 640KB ほど
- **画面**（`lib/price-history.js`・`PriceRecord.astro`。テストは `tests/test_price_history.mjs`）: 作品ページのセールの札の下に「このサイトの記録（2026年10月29日から）：いちばん安かったのは11月3日の1,884円・セールは2回目」の1行（いまセール中でなければ「セールは2回」）。**since から30日（`PRICE_RECORD_MIN_DAYS`）たった日のビルドから自動で出る**（それまでは集めるだけ）。DMMアフィリエイト参加規約 第4条（景品表示法の有利誤認）にあたらないよう、いつからの記録かを必ず書き、史上最安・過去最安・最安値・底値・今が買い時・今だけ・見逃す などは書かない（`PRICE_RECORD_NG`）。今の値段は sale.json のセールの札のまま（記録の値段を今の値段にしない。今の値段が記録より安ければ1行を出さない）。構造化データには入れない。`tests/verify_dist.py` が、30日前に出ていないこと・数字が記録のとおり・使わない言葉・JSON-LD を見張る。`tests/test_data.py` が形を見張る

#### `site/src/data/rank_history.json`

**自動更新のデータ。手で編集しない**（**人気の動き**。運営者の希望「独自の価値を足す」。2026-10-07。`get_new_releases.py` の `merge_rank_history`・`save_rank_history` だけが書く。`{updated, items: {cid: {d: 記録を始めた日, n: [新着の人気順], a: [全体の人気順]}}}`・1作品1行。新着の人気順（上位500本）に出てきた日から記録を始め、n は8日分・a（毎日取り直す上位1,000本）は30日分。0＝圏外、null＝その日に取れなかった（同じ日に動き直したら新しい順位にするが、取れた順位を null で上書きしない）。毎日の更新・過去作品のどちらにも無くなった作品は30日で、ほかも400日で消す。壊れていたら空から記録し直す（ほかに元のデータが無いので）。2026-10-05〜07 の分は、git の記録に残っていた popularity.json から作った。画面では `lib/popularity.js` の `normalizeRankHistory`（いちばん上の順位 `bestNew`・`bestAll`・出ていた日数 `daysIn`）。`tests/test_data.py` が形を見張る）

#### `site/src/data/ranking.json`

**自動更新のデータ。手で編集しない**（売れ筋ランキング上位6本。トップのTOP3は、新着の人気順がまだ無いときだけ、これで代わりにする。各行の `vr` は、取得のときにジャンルなどから判定した「VR作品か」。取得に失敗したら前回のものを残す）

#### `site/src/data/roundups.json`

**Claude が毎週書き足す記事のデータ。手で編集しない**（`claude_roundups.py apply` だけが書く。新しい週が先頭。`{week_start, lead, trend, picks, written, facts}`）

#### `site/src/data/monthly.json`

**Claude が毎月書き足す記事のデータ。手で編集しない**（`claude_monthly.py apply` だけが書く。新しい月が先頭。`{month, lead, trend, picks, written, facts}`。`facts` は週のまとめと同じ形）

### テスト・手順書

#### `tests/`

テスト一式。`fixtures/` は固定データ（本番データには依存しない）

#### `scripts/check.sh` / `scripts/quiet_step.sh`

テストをまとめて実行（`--build` でビルドと点検まで）。**ふだんは静か**（2026-10-13。運営者の希望「クロードのトークンをできるだけ節約したい。サイトが確実に運用されることが優先」）: 成功したテストは「✅ 名前」の1行だけ、失敗したテストだけ ❌ の行（20行まで）と出力の後ろ25行を出す（前は全部で25万文字ほど出ていて、Claude が毎回3万文字ほど読んでいた）。`--verbose` で前と同じく全部。GitHub Actions（環境変数 `CI`）では、いつも全部出す（CI の「Show why it failed」の注釈・記録のため）。テストを足したら `run "名前" コマンド` の1行を足す（`tests/test_tools.py` が、tests/ のテストがすべて入っているかを見る）

#### `scripts/health.py` / `.github/workflows/health.yml`

**週1回の見張り番**（2026-10-13。運営者の希望「週1回の点検にしよう。タイミングは日曜日から月曜日に日付が変わるとき」。前は Claude の予約タスク（過去作品の点検・毎月のまとめの半年ごとのリポジトリの大きさ）が見ていた。Claude を使わない＝トークンの節約）。毎週月曜 0:01（日本時間）に、この7日（前の月曜〜日曜）を見る: 「データ更新: 日付」の記録がそろっているか・main の `deploy.yml`・`update.yml`・`sale-refresh.yml`・`ten-yen.yml` のいちばん新しい実行が失敗していないか（`mihari.yml` が動いていなかったときの念のため。プレビューは数えない）・公開が30分をこえていないか（7日の失敗の回数は表に書くだけ。失敗はそのたびに `mihari.yml` が issue にして次の成功で閉じるので、直った失敗で毎週知らせない。2026-11-02 に「3回以上で注意」をやめた。引っ越しの日の失敗を数えて4週続けて失敗になっていたため）・コメントの仕上げ（`claude/comments-…`）が Merge された日が5日以上あるか・過去作品を外すしくみ（`prune_catalog`）が止まっていないか（一回りの番号 `cycle` が変わった最初のコミット＝外し終わった直後の `catalog_state.json` の本数を、git の記録から一回りごとに読む `pruned_points`。外したあとのコメントの無い作品が limit の1.5倍をこえ、外したあとの本数が3回続けて300本以上ずつふえていたら注意。人気順は毎日入れかわるので本数は一回りのあいだにふくらみ外した日にへる＝のこぎりの歯。2026-11-02 に直した。前は「いま」と「7日前」をくらべていて、山と谷のどちらに当たるかで注意が出たり出なかったりした。10/18 の止まっていたころの本数 14,754→18,466→20,629→23,010 なら注意になる）・リポジトリが500MB 以上か。注意は `::warning title=見張り番::…` の注釈にして、実行を失敗にする（`mihari.yml` が issue「【見張り】…」にする。次の週に問題が無ければ閉じる）。問題が無ければ `::notice`。実行の要約に表。サイトのデータには書かない。`python3 scripts/health.py --last` は、いちばん新しい見張りの注釈を1行ずつ出す（毎週月曜 0:50 の Claude の予約タスクが報告に書く）。`tests/test_health.py`

#### `scripts/mihari.py` / `.github/workflows/mihari.yml`

**見張り**（2026-11-02 司令塔「見張りをサイトのプログラムにする」。前は Claude の予約タスク「FANZA 公開の失敗の見張り」が1日2回見ていた。Claude を使わない＝トークンの節約）。main の `deploy.yml`・`update.yml`・`sale-refresh.yml`・`ten-yen.yml`・`health.yml` が終わるたび（`workflow_run`）に動く。failure・timed_out なら issue（題「【見張り】公開が失敗した」など・ラベル `mihari`）を作る。本文は、何が止まったか・いつ・失敗した実行の URL・最後にうまくいった時刻とそのあとの失敗の回数・失敗したジョブとステップ・失敗の注記（はじめの3つ・200字まで）・見張り番のときは `見張り番` の注意（ログの全体は貼らない）。同じ題の開いた issue があれば作らず、その日（日本時間）にまだなら「まだ続いている」を1つだけ。成功なら、同じ題の開いた issue に「直った」とコメントして閉じる。cancelled は無視。見張る workflow を足す・name を変えるときは、`WATCH` と `mihari.yml` の `workflows:` の両方を直す（`tests/test_mihari.py` が突き合わせる）。手で試すときは「Run workflow」（`dry_run`・`run_id`）。権限は issues の書き込みと読むだけ（新しい Secrets は使わない）。サイトのデータには書かない。`tests/test_mihari.py`

#### `scripts/wait_run.py`

**GitHub の実行が終わるまで待って、結果を1行で出す道具**（2026-10-13。トークンの節約）。Claude が「終わった？」と何度も見に行くと、そのたびに会話の全部を読み直すので、待つのはこの中（30秒ごと・1回に540秒まで＝Claude の Bash の上限10分より短く）。`update`（今日のデータ更新の記録が main にあるか＝`already_updated.sh`。まだなら、動いている `update.yml` を待つ。動いていなくて、今日の実行も無ければ、1回だけ動かす。今日の実行が成功で終わっていれば、記録が無くても動かし直さない＝Gemini を二重に使わない。失敗していれば ❌）・`ci <sha>`（そのコミットの check。失敗なら注釈＝失敗の理由を10行まで）・`deploy <sha>`（main の `deploy.yml`。cancelled＝あとの Merge の公開に含まれたときは、いちばん新しい公開の結果。失敗なら失敗した手順の名前）。終わりの印: 0 成功・1 失敗・3 まだ（もう一度）・2 使い方の間違い／GitHub に3回続けて聞けない。予約タスクの手順書（`docs/claude-*.md`）が使う。標準ライブラリだけ。`tests/test_tools.py`（GitHub への問い合わせは、にせものに差しかえる）

#### 一覧の出力（`claude_comments.dumps_lines`）

`claude_comments.py`・`claude_roundups.py`・`claude_monthly.py` の `list` は、1行に1件の JSON（字下げの空白なし。読みこめば前と同じ中身。2026-10-13。トークンの節約。`tests/test_tools.py`）

#### `docs/claude-comments.md`

毎日の予約タスク（Claude がコメントを書く）の手順書と書き方のルール

#### `docs/claude-roundups.md`

毎週月曜の予約タスク（Claude が週のまとめ記事を書く）の手順書と書き方のルール

#### `docs/claude-monthly.md`

月のまとめ記事（毎週月曜の予約タスクが、月が変わって最初の月曜に書く）の書き方のルール

#### `docs/design-notes.md`

デザインの考え方、API/Geminiで学んだ注意点、今後やりたいこと

（変更のしかた・デザインの決まりは CLAUDE.md の「変更のしかた（例）」）
