# SANTA BINGO

さんたがスマートフォンから進行する、忘年会用の75球ビンゴです。参加者はQRコードを読み、ニックネームで自分のカードを受け取ります。司会者が抽選すると、全員の画面で同じ番号のルーレットが回ります。

| 使う人 | 本番の入口 |
| --- | --- |
| 参加者 | [参加画面](https://santa-bingo.vercel.app/) |
| 司会者 | [司会者ページ](https://santa-bingo.vercel.app/#/host) |
| 自己紹介 | [さんたの自己紹介](https://santa-bingo.vercel.app/#/profile) |
| QRコードから参加 | 参加URLの末尾が `#/room/ルームコード`。司会画面で生成します。 |

当日はVercelのURLに統一してください。参加者50人と司会者1人は、それぞれ独立したLTE・4G・5G・Wi-Fiから参加できます。参加者はSafariかChromeで開き、画面を閉じた場合も最初と同じブラウザで同じURLを開いてください。

[GitHub Pages](https://santa-s4nt4.github.io/santa-bingo/) からは [poin7s.com](https://poin7s.com/santa-bingo/) に転送されます。両サイトが同じSupabaseに接続していてもログイン情報はドメインごとに保存されます。司会画面のQRには開いているドメインが使用されます。途中でドメインを切り替えると別のカードが作られることがあります。

## まずデモで遊ぶ

Node.js 24 LTS と npm を使用します。リポジトリのルートで実行してください。

```sh
npm ci
npm run dev
```

ターミナルに表示された `/santa-bingo/` のURLを開きます。Supabaseの環境変数が両方空ならデモモードになります。

1. ルームコード `SANTA75` にニックネームを入力し、「ビンゴカードを受け取る」を押します。このサンプルルームは8球抽選済みです。
2. 「デモ抽選を試す」で演出を再生します。過去の番号も、カードをタップして開けられます。設定で未開封の抽選済みマスを強調できます。
3. 「司会者ページ」から新しいルームを作れば、全員が待機する状態から進行できます。デモの司会者ページではテスト参加者を5人ずつ追加できます。

抽選中は、[さんたのプロフィール](https://poin7s.com/about.html)や[自己紹介](src/Profile.tsx)をもとにした[75本の自己紹介](src/profileFacts.ts)を、1球につき1つ表示します。全員の画面に同じ一言が出て、数字が決まると参加者のカードに合わせて列と番号または「残念！」に切り替わります。

司会画面では「次の数字を抽選」のすぐ下に直近の抽選番号と一言が残ります。再読み込みや一時停止をしても確認でき、次の抽選が終わると更新されます。ゲームをリセットすると表示が消えます。次のゲームでは第1〜3球と第23〜72球の開始位置がそれぞれ変わります。第4球の入社の話、第11球と第22球のアルバイトの話、最後の3球は毎回同じ位置で表示されます。

デモは同じブラウザ・同じオリジンのタブ間で共有されます。ゲームの進行とカードをIndexedDBのトランザクションで保存し、参加者ID・接続時刻・タブ間の更新通知にlocalStorageを使います。デモ専用ルーム・参加者・抽選操作はSupabaseに送信されません。Supabase設定済みでも、URLのハッシュの前に `?demo=1` を付けるとデモを選べます。スマートフォン間で同期する場合は、以下の本番設定とHTTPSの参加URLを使用します。

## Supabaseのセットアップ

### 1. プロジェクトとAuth

1. [Supabase Dashboard](https://supabase.com/dashboard) で **New project** を選び、組織、プロジェクト名、データベース用パスワード、会場に近いリージョンを設定します。日本の会場なら東京が候補です。
2. **Authentication → Sign In / Providers** で **Email** と **Anonymous Sign-Ins** を有効にします。参加者には匿名認証を使います。司会者には次節で個別に作成するメールアドレスとパスワードを使います。
3. **Authentication → URL Configuration** の **Site URL** を実際の公開先に合わせます。Vercelの場合は `https://santa-bingo.vercel.app/` です。匿名認証とパスワードログインはリダイレクトを使いません。
4. **Authentication → Rate Limits** の匿名サインイン上限を確認します。既定値は1つのグローバルIPにつき30件/時です。会場Wi-Fiの出口が1つで100人が初参加する場合は、再試行・予備端末も含め、例として120件/IP/時を設定します。リハーサルで上限に達した場合も同じ設定を確認してください。終了後は元の値に戻せます。[Authの公式上限](https://supabase.com/docs/guides/auth/rate-limits)
5. **Data API** を有効にし、公開スキーマに `public` を含めます。内部の許可リストを格納する `bingo_private` は公開スキーマに追加しません。

### 2. SQL、RLS、Realtime

新規プロジェクトの **SQL Editor → New query** で [マイグレーション](supabase/migrations/202612020001_bingo.sql) の内容を一度実行します。テーブル・RPC・権限・RLSポリシー・Realtime publicationを1トランザクションで作成します。

**Database → Publications → supabase_realtime** で `public.rooms`、`public.draws`、`public.winners` が対象になっていることを確認します。参加者カードの変更は配信対象から外しています。次のSQLでも確認できます。

```sql
select schemaname, tablename from pg_publication_tables
where pubname = 'supabase_realtime' order by tablename;

select schemaname, tablename, rowsecurity from pg_tables
where (schemaname = 'public' and tablename in ('rooms','participants','draws','winners'))
   or (schemaname = 'bingo_private' and tablename = 'hosts');
```

該当する5テーブルの `rowsecurity` はすべて `true` です。管理対象ルームの司会者と、参加済みルームの本人に読み取り範囲を限定します。フロントエンドの書き込みには認証と検証を行うRPCを使います。

### 3. 司会者を登録

1. **Authentication → Users → Add user → Create new user** で、司会者のメールアドレスと強いパスワードを設定し、メール確認済みにします。
2. 作成したユーザーの **User UID** をコピーします。
3. **SQL Editor** で次を実行します。引用符内を実際のUIDに置き換えてください。

```sql
insert into bingo_private.hosts (user_id)
values ('ここに司会者のUser UID') on conflict do nothing;
```

司会者URLでログイン後、自分が作成したルームを管理できます。参加者の入力項目はニックネームだけです。同じブラウザで司会者と参加者を開いた場合も、ログイン情報の保存先を分けています。

### 4. ローカルを接続

```sh
cp .env.example .env.local
```

Dashboard の **Connect** または **Settings → API Keys** からProject URLと **Publishable key** を取得して入力し、開発サーバーを再起動します。

```dotenv
VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
```

従来形式の公開用 `anon` JWTも使用できます。ビルドに入る2つの値は、ブラウザから閲覧できます。DBパスワード・司会者パスワード・`service_role`・`sb_secret_` はこの設定に入れません。Vite設定は公開用キーの形式とURLを確認してから起動します。[Supabase APIキー](https://supabase.com/docs/guides/api/api-keys)

## Vercelに公開

1. Vercelのプロジェクトで **Settings → Environment Variables** を開き、Productionに上記2つの公開用変数を設定します。Previewでも同じ会場に接続する場合は、Previewの設定も確認してください。
2. リポジトリのルートで `npx vercel link` を実行し、既存の `santa-bingo` を選びます。以後は `npx vercel deploy --prod` で本番を更新します。GitHub Pagesのワークフローとは独立した公開手順です。
3. Vercel上ではViteのbaseは `/` です。本番URLで「オンライン」と表示され、司会者がログインできることを確認します。環境変数の変更後は再デプロイしてください。

## GitHub Pagesに公開

1. GitHubのリポジトリで **Settings → Pages → Build and deployment → Source → GitHub Actions** を選びます。
2. **Settings → Secrets and variables → Actions → Variables → New repository variable** で、上記2つの環境変数名と値を登録します。Repository secretsにも対応し、同名のVariableがある場合はVariableを使います。
3. `main` にpushします。[Pages workflow](.github/workflows/pages.yml) が依存関係のインストール、型チェック、テスト、本番ビルドを実行し、成功した `dist/` をPagesに公開します。**Actions → SANTA BINGO Pages → Run workflow** から再実行できます。
4. **Actions** のdeployジョブが成功したら、参加画面と `#/host` の両方を開きます。本番設定済みの参加画面には「オンライン」が表示されます。環境変数を変更したときは再ビルドしてください。両方空ならデモが公開されます。

Pages用のViteのbaseは `/santa-bingo/`、画面遷移にはハッシュを使用します。各ルームや司会画面を直接開いたり、リロードしたりできます。ゲームを配信する独自サーバーは不要です。[GitHub Pagesの公式手順](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)

## 当日の進め方

1. スマートフォンで司会者ページにログインし、ルーム名を入力して作成します。「参加用QRコード・URL」を開いて配布します。別のネットワークからも同じURLで参加できます。
2. 参加者はSafariまたはChromeでQRコードを開き、ニックネームを入力して待機します。ルームコードはQRから引き継ぎます。開始後も途中参加できます。
3. 司会者が「ゲーム開始」「次の数字を抽選」を押します。抽選番号は全員共通です。各スマホには、その番号がカードにあれば列と番号、なければ「残念！」と表示します。演出後もカードの上に案内が残ります。参加者は自分でマスをタップします。過去の番号も有効です。音は初期設定でOFFです。
4. リーチしたラインに枠が付き、ビンゴすると全画面のお祝いが出ます。司会者には成立者名・順位が届きます。名前からカードを確認し、景品を渡したら「景品済み」をチェックしてください。他の人はそのまま続けられます。
5. 「一時停止」で次の抽選を止めます。すでに確定した数字のマークは続けられます。「ゲーム終了」でカードを確定します。
6. 「リセット」は同じルームに次のラウンドのカードを配ります。参加者IDとニックネームを引き継ぎ、マーク・現在の順位・表示履歴を初期化します。別の会場や別の参加者名簿には新しいルームを作ってください。

**接続中目安** は直近90秒以内に参加・通信した人数です。画面を開いている端末は約26〜33秒間隔で生存通知を送ります。スリープ直後などは端末数との差が一時的に出ます。

## 同期と保存の仕組み

| 保存先 | 内容 |
| --- | --- |
| `rooms` | ルームコード、所有者、進行状態、ラウンド |
| `participants` | ルーム内の匿名ユーザー、ニックネーム、固定の25マス、マーク、リーチ・完成ライン数、最終通信時刻 |
| `draws` | ラウンド内の抽選順・番号・サーバー基準の開始時刻・再生時間・seed |
| `winners` | ラウンドごとの初ビンゴ順位、成立時刻、景品引き渡し |
| `bingo_private.hosts` | 管理者が登録した司会者のAuth UID |

- 抽選RPCはルーム行をロックし、ラウンド、直前の抽選回数、進行状態、前回演出の終了時刻を確認します。未使用の番号を選び、約1.8秒先の開始時刻と3.8秒の再生時間を保存します。ラウンド内の番号と抽選順には一意制約があります。
- 各端末は初回の時刻取得に成功した段階で演出を有効にします。RPCを計3回呼び、往復時間が最短のサンプルの中点からサーバー時刻との差を推定します。受信時はseedと補正済み経過時間から表示番号を計算します。全サンプル失敗時は2〜3秒後に再試行します。途中受信なら現在位置から再生し、終了済みなら確定番号を表示します。
- 参加者は抽選行の挿入をRealtimeで受け取り、ルーム・ラウンド・抽選順で重複を除きます。番号が大きく表示され、演出が終了するとマークが可能になります。DBでも開始時刻＋再生時間を検証します。過去のラウンドの遅延操作は拒否します。
- 参加者のマークと12ラインの判定、初ビンゴの順番を同じトランザクションで確定します。全員のタップを全員に配信する処理はありません。司会者の抽選プレビューはRPCの戻り値で開始し、Realtimeでは成立通知を購読します。
- 購読成功時・ページ復帰時・再接続時にDBのスナップショットと時刻を取り直します。画面復帰・回線復旧後の30秒間は、WebSocketが接続中でもHTTPで進行状態を照合します。一時的な通信エラーなどでタップが届かなかった場合は1回だけ再試行します。同じマスの再送はDB上で重複処理されません。イベント欠落に備えて参加者は約14〜17秒、司会者は約7〜10秒間隔でも再取得します。Realtime再接続中にHTTPが使える場合は約1.1〜1.4秒間隔でラウンド・進行状態・最新の抽選回数を確認し、変更分があれば復元します。Wake Lock対応端末ではゲーム中に画面ロック抑止を要求します。
- 匿名セッションは同じブラウザのストレージに保存されます。QRを再度開くと同じID・カード・マークを復元します。プライベートブラウズやサイトデータの削除では別の匿名参加者になることがあります。

## テストとリハーサル

```sh
npm run typecheck
npm test
npm run build
npm run preview
```

ユニットテストはカード生成、全方向のリーチ・ビンゴ、演出の時間境界、重複・逆順のイベントを検証します。PGliteでは実際のマイグレーションを適用し、Auth UIDとDBロールを切り替えて権限、早押し拒否、75球の一意性、再参加、順位、リセットを検証します。

```sh
npx playwright install chromium webkit
npm run test:e2e
```

ブラウザテストはデモの独立したテスト用ストレージを使い、複数タブの抽選、連打、抽選中の再読み込み、オフライン表示の復帰、ビンゴ通知、景品状態の保存まで操作します。Chromeがインストール済みなら `PLAYWRIGHT_CHROME_CHANNEL=chrome npm run test:e2e -- --project=Chromium` も使用できます。

### 一人での操作確認

開発サーバーで同じ参加用URLを `?player=a#/room/コード` と `?player=b#/room/コード` の2タブで開きます。デモを明示するときは `?demo=1&player=a#/room/SANTA75` のように指定します。各タブで別のニックネームとカードを使用でき、再読み込み後も復元されます。`player` の切り替えは開発ビルドだけで有効です。本番ビルドの確認には異なるブラウザプロファイルか複数端末を使います。

### 実PostgreSQLでの競合試験

`tests/postgres-race.mjs` は純粋なPostgreSQLの検証用新規クラスタで実行できます。psqlをPATHに置き、管理ユーザーで空の `santa_race_*` データベースに接続できるよう `PGHOST`、`PGPORT`、`PGUSER`、`PGDATABASE` を設定し、`node tests/postgres-race.mjs` を実行します。試験がAuth代替ロールとスキーマを作成します。24接続の同時抽選が1球だけになること、100人のビンゴ申告（25並列）に重複のない順位が付くことを確認します。

### 50人の接続確認結果

2026年12月18日、フランクフルトのSupabaseで専用の検証ルームを使い、1台のPCから司会1接続と参加者50人分の独立したセッションで確認しました。初回の試験では検証PCからのHTTP通信が停滞したため、検証プログラムのHTTP接続を最大12本に制限し、WebSocketを別にしました。アプリ側では通信復帰時の再取得を追加し、マスを開く操作は一時的な失敗時に1回再送します。

最終試験は匿名セッション50件を再利用し、受信時刻に0〜150msのランダムな遅延を加算しました。5回の抽選すべてで50人分の通知が開始予定時刻に間に合い、受信漏れ・重複は0件でした。履歴は全件一致し、対象81マスの保存を確認しました。各回の受信時刻の最大差は141〜213msでした。実機の画面表示のずれや、会場の電波状況は別途確認してください。

### Supabaseを使った30〜100人の通信試験

本番とは別のSupabase検証プロジェクトに同じSQLと司会者を用意します。Git管理外の `.env.rehearsal.local` に次の4項目を設定します。

```dotenv
STAGING_SUPABASE_URL=https://YOUR_TEST_PROJECT.supabase.co
STAGING_PUBLISHABLE_KEY=sb_publishable_...
STAGING_HOST_EMAIL=検証用司会者のメールアドレス
STAGING_HOST_PASSWORD=検証用司会者のパスワード
```

```sh
npm run rehearse -- --players=30 --draws=5
npm run rehearse -- --players=50 --draws=5 --jitter-ms=150
npm run rehearse -- --players=100 --draws=20
```

既定は参加者50人と司会者1人、5回抽選、受信時刻に0〜150msのランダムな遅延を加えた集計です。スクリプトは実行ごとに専用ルームと独立した匿名セッションを作成し、段階的に購読します。抽選ごとに受信数、開始予定時刻までに受信した数、到着時刻の最大差、未受信と重複、DBの全履歴が一致した人数、タップの再送と保存結果を出力します。該当するカードはマークし、最後にルームを終了します。匿名ユーザーと終了済みルームは検証プロジェクトに残ります。同じIPで上記を続けて実行する場合、合計180の新規匿名登録を見込んで上限・実行間隔を設定してください。

参加端末が開始前にイベントを受け取れていれば、受信時刻に差があっても同じ予定時刻に再生できます。このスクリプトが測るのは通信とDB整合性です。描画のずれは会場のWi-Fi、4G/5Gを混ぜ、iPhoneとAndroidの画面を同じ60fps動画に収めて測定します。20回程度抽選し、演出開始と確定番号の表示が最も早い端末と遅い端末の差を記録します。6フレームが100ms、12フレームが200msです。Dashboardの **Realtime Reports** とLogsで接続数、イベント数、切断、Auth 429も確認してください。[Realtime Reports](https://supabase.com/docs/guides/realtime/reports)

## コストと無料枠

2026年12月18日に確認したSupabase Freeの主な上限です。共有プロジェクトでは他の利用分も含まれます。[公式料金表](https://supabase.com/pricing)・[Realtimeの公式上限](https://supabase.com/docs/guides/realtime/limits)

| 項目 | 無料枠 |
| --- | --- |
| 月額・DB容量・月間アクティブユーザー | $0、500 MB、50,000 MAU |
| 転送量 | 通常5 GB/月、キャッシュ分は別に5 GB/月 |
| Realtime | 同時200接続、月200万メッセージ |
| 短時間の上限 | 100メッセージ/秒、100チャネル参加/秒、Presence 20件/秒 |
| 休止 | 非稼働1週間で無料プロジェクトが休止することがあります |

**50人の忘年会**では司会者を含めて通常51接続です。75球の抽選配信は約3,750メッセージで、別途ルーム状態やビンゴ通知が加わります。多重タブは閉じ、参加者がそろってからゲームを開始します。

参加者100人と司会者1人では101接続、75球の抽選配信だけなら約7,500メッセージです。月間枠には余裕がありますが、100台への一斉配信は毎秒上限の境界です。購読者ごとにPostgres Changesの権限確認も発生します。30人規模から段階的に検証し、100人で開始前の受信漏れや `tenant_events` による切断が出る場合は、参加人数・接続数の調整やイベント期間のプラン変更を検討してください。通常時100〜200msの表示差は会場で検証する目標です。[メッセージの算定方法](https://supabase.com/docs/guides/platform/manage-your-usage/realtime-messages)・[Postgres Changesのスケーリング](https://supabase.com/docs/guides/realtime/postgres-changes#scaling-postgres-changes)

## 本番前のチェックリスト

- [ ] プロジェクトが稼働中で、公開画面に「オンライン」が表示される。
- [ ] 司会者のログインとルーム作成に成功する。参加者の権限で管理操作ができない。
- [ ] iPhone Safari、Android ChromeでQRから参加でき、スリープ、リロード、Wi-Fiからモバイル通信への切り替え後も同じカードに戻る。
- [ ] 司会者の連打・再読み込み、抽選中の途中参加を試し、全端末の履歴と確定番号がそろう。
- [ ] 手動でマスを開けてリーチ・ビンゴが出る。司会者が成立者・順位・景品済み状態を確認できる。
- [ ] 本番の参加予定人数の検証で配信率・接続数・表示差を記録する。会場と同じ出口IPで匿名登録の上限を確認する。
- [ ] 本番用の新規ルームを用意し、そのルームのQR・URLを配布する。

## トラブルシューティング

| 症状 | 確認と復帰 |
| --- | --- |
| デモモードが表示される | ビルド時の2変数と `?demo=1` の有無を確認し、Actionsを再実行します。 |
| 匿名認証に失敗する、429が出る | Anonymous Sign-Ins、プロジェクトの起動状態、Rate Limits、会場の共有IPを確認します。 |
| 司会者の権限がない | Authの確定済みユーザーと `bingo_private.hosts.user_id` が一致することを確認します。 |
| 演出が出ず、後から履歴だけ更新される | Realtimeのpublication、接続状態とRealtime Logsを確認します。復帰時に終了済みの演出は飛ばし、結果を反映します。 |
| 「サンタを見失いました。」と出る | 通信復帰後、画面に戻ると再同期します。「設定 → 状態を再取得」でも更新できます。 |
| QRから入ると別のカードになった | 最初に参加したブラウザ・プロファイルで同じルームを開きます。QRアプリ内ブラウザとSafariでは保存領域が異なる場合があります。 |
| ローカルのQRを他のスマホで開けない | localhostは端末自身を指します。端末間の検証にはHTTPSの公開URLと検証用Supabaseを使います。 |
| Pagesで404、古い画面が出る | PagesのSource、最新のActionsのdeploy結果、URLの `/santa-bingo/` と `#/` を確認します。 |
