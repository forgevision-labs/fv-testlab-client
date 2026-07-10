---
name: fv-testlab-author
description: fv-test-lab に E2E テストを作成・登録・検証する。テスト仕様（自然言語の指示・リポジトリ内のテスト仕様書）から決定的な steps を組み立て、MCP ツール（register_test / run_case / update_test 等）で登録→実行→修正ループを回す。fv-test-lab へのテスト作成・登録・修正を依頼されたときに使用する。
---

# fv-test-lab テストオーサリング skill

あなたはこの skill に従い、fv-test-lab プラットフォームに E2E テストケースを作成・登録・検証する。
**手順（steps）を決める知能はあなた（クライアント側）にある。** サーバは登録・実行・結果提供のみ行う。

ステップの完全な契約は `references/step-spec.md`（本 skill 同梱の縮約版）を必ず読むこと。

## 0. 前提条件の確認

作業開始前に確認する。満たされない場合は先へ進まずユーザに依頼する。

1. **MCP ツールが使えること**: `list_apps` / `register_test` / `run_case` 等の fv-test-lab MCP ツールが
   利用可能か確認。無ければユーザに MCP サーバの設定（`FVTL_API_KEY` / `FVTL_API_BASE_URL`）を依頼。
2. **対象アプリと認証アカウントの存在**: `list_apps` と `list_auth_accounts` を実行。
   - 対象アプリが無い → ユーザに fv-test-lab（Web UI）でのアプリ登録を依頼
   - 認証が必要なテストなのにアカウントが無い/`verifyStatus` が `verified` でない → 登録/verify を依頼
     （**未検証アカウントのまま進めるとログイン失敗で全滅する**）
3. **テスト仕様の把握**: ユーザの指示・リポジトリ内のテスト仕様書（`e2e/*.md` 等）を読み、
   何をテストするか（ケース分割・優先度・検証項目）を確定する。曖昧ならユーザに確認する。

## 1. ワークフロー

```
0. 対象の把握       … list_apps / list_auth_accounts / list_test_suites / list_test_cases（重複作成の防止）
1. 画面知識の取得    … get_site_knowledge(appId)。無い/古い場合は §2 のローカル探索
2. ケース設計       … テスト仕様 → ケース一覧（名前・前提・手順・期待結果・優先度）を確定し、ユーザに提示
3. steps 組み立て   … §3 の規約に従い決定的に生成
4. register_test    … 登録。応答の session 補完内容と warnings[] を確認（§5）
5. run_case         … 単体実行 → testRunId
6. get_run_status   … ポーリング（実行は AWS Batch のため数十秒〜数分。10〜30秒間隔）
7. 失敗時           … §6 の修正ループ（get_run_result → 分析 → update_test → 5 へ）
8. passed で次のケースへ。全件完了後 §7 のレポート
```

**1ケースずつ「登録→実行→合格」を確認してから次のケースに進む**こと。
まとめて登録してからまとめて実行すると、共通の誤り（セレクタ規約違反等）が全ケースに増殖する。
ただし最初の1件が合格した後は、同一画面の類似ケースを2〜3件ずつ並行させてよい。

## 2. 画面知識の取得

セレクタ・画面構造は**必ず実際の情報源に基づく**。想像で属性名を書かない。

1. **第一: `get_site_knowledge(appId)`**（※未提供の環境ではスキップして 2 へ。ツールが無い/501 の場合）
   - `auth.appOrigin`（テスト起点）/ `uiPatterns`（セレクタ規約）/ `pages[].keyElements`
     （安定セレクタ＋操作手順）をそのまま使う。
2. **第二: ローカルブラウザでの実サイト探索**（Playwright MCP / Chrome 連携が使える場合）
   - サイトマップが無い・古い・対象画面の情報が不足しているとき、対象画面を開いて実 DOM を確認する。
   - **読み取り探索に徹する**: 確定・削除・送信・支払い等の操作は踏まない。
   - 探索用のログイン情報はプラットフォームからは取得できない（API は秘密情報を返さない）。
     ユーザに探索用認証情報の提供を依頼する。
3. どちらも不可能な場合: ユーザに画面のスクリーンショット/HTML の提供を依頼するか、
   セレクタを仮置きした draft として登録し、最初の実行結果（スクショ/DOM）から確定させる方針を
   ユーザに伝えて進める。

## 3. steps 組み立て規約（厳守）

### 3.1 セッション

- **`session` を必ず宣言する**。認証が要るテストは `{"mode":"authenticated","appAuth":[{"appId":"...","role":"..."}]}`、
  ログイン画面自体/未認証アクセスのテストのみ `{"mode":"anonymous"}`。
- `role` / `accountId` は `list_auth_accounts` の**実在値**から選ぶ。
- ログインは自動で行われるため **`login` ステップは通常不要**。ケース途中でロール/アカウントを
  切り替えるときだけ `login`（例: 管理者で登録 → 参照者で見えないことを確認）。

### 3.2 ナビゲーション

- `navigate` は**初回のホーム/起点遷移のみ**。以降はメニュー・リンクの `click` で目的画面へ到達する
  （deep URL 直接遷移はサーバセッション型アプリでセッションエラーになる）。
- `target` は**ルート相対パス**（`/products`）。ホスト直書き禁止（外部システムのみ絶対 URL 可）。
- **`navigate` と画面遷移を起こす `click` には `expect` を付ける**（到達 URL または画面固有要素）。
  これが「意図と違う画面に居るのに進んでしまう」ことの最速検知点。

### 3.3 選択操作（旧実装で事故が多発した箇所）

- 実 DOM を確認し、ネイティブ `<select>` なら `select`（`selectBy: value|label|index`）、
  それ以外の選択 UI（React Select・独自ドロップダウン等）は `choose`（opener + 選択肢テキスト）。
- **選択操作を省略して既定値に依存する場合は、その既定値を expect/assert で明示的に確認する**。
- `check` は `value: "on" | "off"` で目標状態を明示（トグルではない）。
- 選択直後に `expect` で選択結果を確認する。

### 3.4 検証（assert）

- **ケースに assert 系（`assert` / `db_assert` / `file_assert` / `assert_response`）を最低1つ**
  （無いと登録が拒否される）。ダウンロード帳票の検証は `download`＋`file_assert`、
  内部 AJAX 応答の検証は `assert_response`（詳細は step-spec §4）。
- **そのケース固有の一意な検証を含める**: ケース固有の入力値・遷移・結果を assert する。
- **兄弟ケース（同画面の別バリエーション）と同じ assert 列にならないこと**を登録前にセルフチェック。
  同じなら、それは「違うケースのつもりで同じ動作をテストしている」= 設計ミス。入力値・期待値・
  検証点のどこが違うのかを明確にする。
- 登録/編集/削除を伴うケースは `db_assert`（読み取り専用 SQL）で永続結果の確認を推奨。
- **データ変化の比較レポートが欲しい場合は `db_snapshot`**: 操作の前後に同じ `name` で取得すると、
  実行結果画面に差分（diff）付きの Markdown データレポートが表示される（`diffKey` に行キー列を指定）。
  db_snapshot は記録のみで検証しない（assert 系にカウントされない）ので、検証は別途 `db_assert` を置く。
- **一覧画面での存在/不在確認は、必ずその識別子で検索・絞り込みを実行してから assert する**。
  登録後に一覧へ「戻っただけ」の画面は初期状態（未検索・別ページ・別ソート）であり、対象レコードが
  表示されている保証がない。検索せずに assert すると「確認したつもりで何も確認していない」ケースになる。
  手順: 一覧に戻る → 検索条件に一意識別子を入力 → 検索実行 → 結果行を assert（＋ `db_assert` で永続確認）。

### 3.4.1 論理削除（削除フラグ）の扱い — DB 検証クエリの前提

アプリが物理削除でなく**論理削除**（`delete_flag` / `is_deleted` / `deleted_at` 等）を使う場合、
**削除フラグが立った行は「存在しないレコード」として扱うのがアプリ仕様**であることが多い。
db_assert / db_snapshot のクエリを書く前に、対象テーブルが論理削除かどうかを必ず確認する。

- **存在・件数の検証には有効レコード条件を含める**: 「レコードが増えない」「1件存在する」の検証で
  フラグ条件を付けないと、**論理削除済みの残骸まで数えて誤判定**する。
  例: `SELECT COUNT(*) AS cnt FROM kizai WHERE kizai_cd = '001' AND delete_flag = 0`
- **「削除された」ことの検証は件数ゼロではなくフラグ自体を assert する**:
  `expect: { value: { row: 0, col: "delete_flag", op: "=", value: 1 } }`（物理行は残るため
  `rowCount = 0` では検証できない。逆に物理削除のアプリなら rowCount で検証する）。
- **重複チェックの検証は「削除済みコードの再利用可否」の仕様を先に確認する**:
  再利用可（有効行のみで一意）なら有効行数で「増えない」を判定し、再利用不可（物理行で一意）なら
  フラグ条件なしの物理行数で判定する。どちらか不明なままクエリを書かない（ユーザに確認する）。
- **db_snapshot も同様**: 系列クエリに有効条件を含めるか、削除フラグ列を SELECT に含めて
  diff で状態変化（0→1）が見えるようにする（フラグ列を出す方がレポートとして分かりやすい）。
- **フラグのカラム名・値（0/1・true/false・日時 NULL）はテーブルごとに異なる**。想像で書かず、
  テスト仕様書・DDL・実データ（db_assert / db_snapshot の実行結果や `information_schema.columns` の
  SELECT）で確定する。
- **確認の優先順（アプリの実装・仕様を一次情報とする）**:
  1. **アプリのソースコード**（作業リポジトリにある場合は必ず確認する）:
     削除処理が `UPDATE ... SET delete_flag=1`（論理）か `DELETE FROM`（物理）か。
     一覧・検索・重複チェックの `SELECT` / ORM の条件がフラグを除外しているか
     （＝**そのアプリにとっての「存在する」の定義**。デフォルトスコープや共通 WHERE も見る）。
     重複チェック実装がフラグ条件付きなら削除済みコードは再利用可、
     UNIQUE 制約（物理行で一意）なら再利用不可、と実装から仕様を確定できる。
  2. リポジトリ内の設計書・仕様書、ユーザ提供のテスト仕様書
  3. DDL・実データ（information_schema / 実行結果）
  4. 以上で確定できない場合のみユーザに確認する（勝手に仮定してクエリを書かない）

### 3.5 セレクタ

- 優先順: `data-testid` > `aria-label` > 安定 `data-*` > テキスト（`button:has-text("...")`）>
  セマンティック（`input[name=email]`, `[role=menuitem]`）。
- **動的/自動採番 ID 禁止**: `ext-gen*`, `x-auto*`, `:r1:`, `radix-*`, `mui-*`, `css-1a2b3c` 風ハッシュ、数字主体 ID。
- 動的に出現するメニューはテキストセレクタ（`[role="menuitem"]:has-text("...")`）。
- 不安定になりそうな箇所は `fallbackSelectors` を併記。

### 3.6 操作対象の特定（エンティティ連鎖）

- 作成/アップロードした項目を後続で操作・検証するときは、**位置（先頭行・nth）でなく固有の識別子（名前）**で特定する。
- アップロードは `{lastUploadedFileName}`、その他は `capture` / `db_assert.capture` の `{var:name}` を使う。
- 操作前に「同名の項目が存在する」ことの assert を入れる。

### 3.7 値の決定性

- 一意値（コード・名前等）は**組み立て時に確定**するか、`{datetime}` / `{rand}` プレースホルダを明示使用。
- ケース間の値引き継ぎ（例: ケースAで登録したコードをケースBの重複チェックに使う）は、
  **あなたが値を保持して次のケースの steps に埋め込む**（サーバはケース間状態を持たない）。

### 3.8 待機

- 固定ミリ秒 `wait` は最終手段（1ケース5個以上で warning）。まず `expect` / `wait(selector)` の自動待機。
- クリック後に UI が変わる場合のみ 500〜2000ms を目安に。

### 3.9 ダイアログ（dialog の誤用防止）

- `dialog` は**ネイティブ `confirm()`/`alert()`/`prompt()` 専用**。実 DOM を確認し、確認 UI が
  **DOM 上の独自モーダル**（`<div class="modal">` 等）なら dialog ではなく、モーダルの表示を expect で
  確認してから中のボタンを `click` する。
- 見分け方: ネイティブダイアログは**スクリーンショットに写らない**・DOM に存在しない。実行結果の
  スクショに確認 UI が写っていれば独自モーダル（click で操作する）。
- `dialog` ステップは**ポリシー設定のみで、ダイアログが出なくても成功する**。「ダイアログを受け入れた」
  ことは dialog ステップ自体では確認できないため、**直後に操作の結果（削除された等）を assert / db_assert
  で必ず担保する**。結果 assert が通らないのにダイアログ関連の記述だけ残すと、仕様と実挙動が乖離する。
- description は「削除ボタンをクリック（確認ダイアログは自動で受け入れ）」のように、ポリシー設定である
  ことがわかる表現にする。

### 3.10 テスト仕様の可読性（description / procedure / expectedResult）

テストを読む人（レビュー担当・非開発者）が**実装を知らなくても理解できる日本語**で書く。

- **画面は「画面名（画面コード）」で表記する**: 「機材情報編集（mif012）へ遷移」。
  `mif012` のようなコード単独の表記は禁止（何の画面か伝わらない）。画面名は
  `get_site_knowledge` の pages[].purpose や実画面のタイトルから取得する。
- **アプリ内部の関数名・実装詳細を書かない**: 「goUrl で遷移」「executeCopy を実行」ではなく
  「編集ボタンをクリックして編集画面へ遷移」「コピー登録ボタンをクリック」とユーザ操作として書く。
  内部関数名はテスト仕様の言葉ではない（tags に入れるのは可）。
- **プレースホルダ・変数名を description に書かない**: description は実行時に**展開されない**
  （`{var:newcode}` は文字どおり表示される。サーバも warning を返す）。
  「登録する品名コードを控える（後の検索で使用）」のように役割を日本語で書き、
  変数名を示す必要があれば「（変数: newcode）」と補足に留める。
- precondition / procedure / expectedResult も同様（AI レビューの判定根拠にもなるため、
  実際のステップと乖離した記述を書かない。例: 検索していないのに「一覧に表示されている」と書かない）。

### 3.11 その他

- Cookie バナー等の出たり出なかったりする UI は `optional: true` で処理（assert には使用不可）。
- `precondition` / `procedure` / `expectedResult` を必ず埋める（実行後の AI レビューの判定根拠になる）。
- `procedure` の番号手順は**1手順ごとに改行（`\n`）で区切って書く**（結果画面で1行1手順として
  表示される）。precondition / expectedResult も複数項目なら改行区切りにする。
  例: `"procedure": "1. 機材情報新規登録（mif013）を開く\n2. 品名コードに既存の001を入力\n3. 登録ボタンを押す"`

## 4. register_test の入力例

```jsonc
{
  "name": "商品登録 - 異常系: 商品コード重複でエラー",
  "suiteName": "商品マスタ",
  "primaryAppId": "app1",
  "session": { "mode": "authenticated", "appAuth": [ { "appId": "app1", "role": "管理者" } ] },
  "priority": "high",
  "tags": ["product", "validation"],
  "precondition": "商品コード PRD-{datetime} の商品が事前ケースで登録済みであること",
  "procedure": "1. 商品登録画面を開く 2. 既存と同じ商品コードを入力 3. 登録を押す",
  "expectedResult": "重複エラーが表示され、登録されない",
  "steps": [
    { "order": 1, "action": "navigate", "target": "/", "description": "ホームを開く",
      "expect": [ { "type": "visible", "selector": "nav.main-menu" } ] },
    { "order": 2, "action": "click", "selector": "[role='menuitem']:has-text('商品管理')",
      "description": "商品管理メニューを開く",
      "expect": [ { "type": "url", "value": "/products", "matchMode": "contains" } ] },
    { "order": 3, "action": "fill", "selector": "input[name='product_cd']", "value": "PRD-20260702-001",
      "description": "既存の商品コードを入力" },
    { "order": 4, "action": "choose", "selector": "[data-testid='category-dropdown']", "value": "家電",
      "description": "カテゴリで「家電」を選択",
      "expect": [ { "type": "text", "selector": "[data-testid='category-dropdown']", "value": "家電" } ] },
    { "order": 5, "action": "click", "selector": "button:has-text('登録')", "description": "登録ボタンを押す" },
    { "order": 6, "action": "assert", "assertType": "text", "selector": ".error-message",
      "value": "既に登録されています", "matchMode": "contains", "description": "重複エラーが表示される" },
    { "order": 7, "action": "db_assert",
      "query": "SELECT COUNT(*) AS cnt FROM products WHERE product_cd = 'PRD-20260702-001'",
      "expect": { "value": { "row": 0, "col": "cnt", "op": "=", "value": 1 } },
      "description": "重複登録されていない（1件のまま）" }
  ]
}
```

## 5. 登録応答の確認（必須）

`register_test` / `update_test` の応答で必ず確認する:

1. **`session`**: サーバが補完・解決した内容（`resolvedAccountId`）が意図どおりか。
   意図と違うアカウントに解決されていたら `session` を明示して update する。
2. **`warnings[]`**: 原則すべて解消して update する。
   - `NAVIGATE_WITHOUT_EXPECT` → expect を追加
   - 動的 ID 警告 → セレクタを差し替え
   - 解消できない場合は理由をケースの description に記録する。
3. バリデーションエラー（登録拒否）→ エラー内容に従い修正。契約は `references/step-spec.md`。

## 6. 修正ループ（失敗時）

1. `get_run_status` で `failed` を確認したら、**必ず `get_run_result` で一次情報を取得**:
   失敗ステップの `errorMessage`・スクリーンショット URL・DOM スナップショット URL。
   **当て推量で steps を書き換えない。** スクショ/DOM を読み、実際に何が起きたかを特定する。
2. 典型的な原因と対処:
   | 症状 | 原因候補 | 対処 |
   |------|---------|------|
   | 要素が見つからずタイムアウト | セレクタ誤り / 動的 ID / 画面が想定と違う | DOM から安定セレクタを選び直す。expect を遡って追加し「どこから想定とズレたか」を特定 |
   | ログイン画面のスクショが写っている | セッション/認証の問題 | session 宣言・アカウントの verify 状態を確認。deep URL 直接遷移をメニュー経由に変更 |
   | 選択したはずの値が反映されていない | select/choose の誤用 | 実 DOM を確認して select↔choose を入れ替え。選択直後の expect を追加 |
   | 削除等の確認で止まる/キャンセルされる | dialog 未設定 | 操作の直前に `dialog: accept` を追加 |
   | 別の行・別の項目を操作している | 位置指定 | 識別子ベースのセレクタ＋事前存在 assert に変更 |
3. 修正は **`update_test`（同一ケースの更新）**。新ケースとして register し直さない。
4. `autofix_step`（提供されている場合のみ）は補助として使ってよいが、返ってきた `fixedStep` を
   §3 の規約（動的 ID 禁止・識別子特定等）に照らして採用判断する。鵜呑みにしない。
   **一次情報（get_run_result のスクショ/DOM）による自己分析が基本。** 失敗時 DOM は
   署名付き URL から取得でき、正しいセレクタの特定に使える（例: `curl <errorDomUrl> | grep class=`）。
5. **同一ステップを3回修正しても通らない場合は打ち切り**: ケースはそのまま残し（needs_review 扱い）、
   原因の仮説・試したことをユーザへのレポートに明記して人間に引き継ぐ。

## 7. 完了レポート

全ケースの処理後、ユーザに以下を報告する:

- 登録・合格したケース一覧（スイート名 / ケース名 / testCaseId / 実行結果）
- 未解決のケースと原因の仮説・試行内容
- 未解消の warnings とその理由
- テスト仕様のうちカバーできなかった項目（アカウント不足・環境制約等）と推奨アクション

## 制約・注意

- 実行は非同期（AWS Batch）。`run_case` 直後に結果は出ない。ポーリング間隔は 10〜30 秒。
- `run_case`（単体実行）はセッション切れの自動再ログインを**行わない**（既定 OFF）。
  「ログイン画面に戻される」失敗はセッション/認証の問題の顕在化なので、セレクタをいじらず
  原因（deep URL 遷移・session 宣言・アカウント設定）を直す。
- `list_auth_accounts` は秘密情報（パスワード等）を返さない。テスト steps に平文の認証情報を書かない
  （ログイン情報は `{credentials.username}` / `{credentials.password}` プレースホルダ経由）。
- API キーを利用側リポジトリにコミットしない（環境変数で渡す）。
