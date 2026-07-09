# ステップ契約リファレンス（縮約版）

fv-test-lab の `steps[]` 契約の縮約版。skill 利用時はこのファイルを正とする。
（完全版はプラットフォームリポジトリの `doc/test-step-spec.md`。乖離があれば完全版が正）

## 1. ステップ共通フィールド

| フィールド | 必須 | 説明 |
|----------|------|------|
| `order` | ✓ | 1始まりの連番（欠番・重複不可） |
| `action` | ✓ | 下記 §2 のいずれか |
| `description` | ✓ | 人間可読の説明（テストと同じ言語）。**実行時に展開されない**ためプレースホルダ（`{var:...}` 等）・内部関数名・画面コード単独表記を書かない（SKILL §3.10） |
| `stepId` | - | 省略時サーバ採番 |
| `selector` / `selectorType` / `fallbackSelectors` | action依存 | §3 |
| `target` | action依存 | navigate の URL パス（ルート相対） |
| `value` | action依存 | 入力値/期待値/待機ms 等 |
| `appId` | - | このステップの対象アプリ（未指定はケースの primaryAppId） |
| `expect` | - | **事後条件**。assert 形式のオブジェクト配列。不成立ならこのステップは failed |
| `timeout` | - | 待機上限 ms（既定 10000） |
| `optional` | - | true なら失敗しても続行（warning）。**assert には使用不可** |

## 2. アクション一覧

### ナビゲーション
| action | 指定 | 備考 |
|--------|------|------|
| `navigate` | `target` | ルート相対パス。実行時に App.baseUrl を前置。**expect を原則付与** |
| `reload` / `back` | - | 再読み込み / ブラウザバック |

### 操作
| action | 指定 | 備考 |
|--------|------|------|
| `click` / `dblclick` / `hover` | `selector` | |
| `press` | `value`（キー。例 `"Enter"`, `"Control+A"`）, 任意 `selector` | |
| `scroll` | `selector`（要素まで）or `value`（`"down:500"`） | |
| `fill` | `selector`, `value` | 標準 input/textarea（クリア→入力） |
| `type` | `selector`, `value` | contenteditable 等 fill が効かない非標準入力 |
| `clear` | `selector` | 入力値クリア |
| `select` | `selector`, `value`, 任意 `selectBy: value(既定)\|label\|index` | **ネイティブ `<select>` 専用** |
| `choose` | `selector`(opener), `value`(選択肢テキスト), 任意 `optionSelector` | **カスタムドロップダウン用**。opener クリック→選択肢探索（既定 `[role=option]`→`[role=menuitem]`→`li`）→クリック |
| `check` | `selector`, `value: "on"\|"off"` | 目標状態を明示（冪等。トグルではない） |
| `upload` | `selector`（file input か filechooser を開く可視 UI）＋ `value`（登録済み Test File 名）/ `fixtureId`（テンプレート）/ `uploadMode:"generate"`（`fileName`/`fileSize`/`fileExt`/`randomName`） | 実ファイル名は `{lastUploadedFileName}` に格納 |

### セッション
| action | 指定 | 備考 |
|--------|------|------|
| `login` | `role` / `account`(名前) / `accountId` のいずれか、任意 `appId` | ロール切替時のみ使用（通常のログインは session 宣言で自動） |
| `logout` | 任意 `appId` / `target` | セッション破棄 |
| `dialog` | `value: "accept"\|"dismiss"`, 任意 `promptText` | **ネイティブ confirm/alert 専用のポリシー設定のみ**（出なくても成功。独自モーダルは click で操作）。**confirm を伴うクリックの直前**に置く（既定は全 dismiss）。効果は後続の結果 assert で担保 |

### 検証
| action | 指定 | 備考 |
|--------|------|------|
| `assert` | `assertType` 等（§4） | **ケースに assert か db_assert が1つ以上必須** |
| `db_assert` | `query`, `expect`, 任意 `capture`/`connectionId` | SELECT/WITH のみ。複文・書込は拒否 |
| `screenshot` | 任意 `value`（名前） | |
| `db_snapshot` | `name`, `query`, 任意 `diffKey`/`connectionId` | SQL 結果を**検証せず記録**（§4.1）。assert 系にカウントしない |

### 制御・変数
| action | 指定 | 備考 |
|--------|------|------|
| `wait` | `value`（ms）or `selector`（出現待ち。任意 `state: visible(既定)\|hidden\|attached`） | 固定 ms は最終手段 |
| `capture` | `selector`, `value`（変数名）, 任意 `attribute` | 要素のテキスト/属性を `{var:変数名}` へ |

> 廃止済み: `custom_script`, `db_query`（使わない）

## 3. selectorType

`css`（既定）/ `text` / `role`（`button::ログイン` 形式）/ `label` / `placeholder` / `testid` / `xpath`。
`fallbackSelectors` は形式自動判別（`//`→xpath, `text=`→テキスト, `tag::名前`→role, その他→css）。

## 4. assert（expect も同形式）

```jsonc
{ "action": "assert", "assertType": "text", "selector": "...", "value": "...", "matchMode": "contains" }
```

| assertType | 検証 | フィールド |
|------------|------|-----------|
| `text`（既定） | 要素テキスト | selector, value, matchMode |
| `url` / `title` | 現在URL / タイトル | value, matchMode |
| `visible` / `hidden` | 表示 / 非表示・不在 | selector |
| `enabled` / `disabled` | 操作可否 | selector |
| `checked` | チェック状態 | selector, value(`"on"`/`"off"`) |
| `value` | input 値 | selector, value, matchMode |
| `count` | 要素数 | selector, value(整数), 任意 op(`=`,`>=`,`<=`,`>`,`<`) |
| `attribute` | 属性値 | selector, attribute, value, matchMode |

`matchMode`: `contains`（既定）/ `equals` / `regex`

### db_assert の expect / capture

```jsonc
{ "expect": { "rowCount": {"op":"=","value":1},
              "value": {"row":0,"col":"delete_flag","op":"=","value":true},
              "contains": "..." },       // いずれか1つ以上
  "capture": { "var":"kizaiId","row":0,"col":"id" } }
```

### 4.1 db_snapshot（SQL 結果の記録・データレポート）

**検証せず**に読み取り専用クエリ結果を記録する。**同じ `name` で操作の前後に取得すると系列**になり、
実行結果画面の「データレポート」で変化（diff）と各時点のデータが Markdown 表示される（コピー/.md DL 可）。

```jsonc
{ "order": 4, "action": "db_snapshot", "name": "stock",       // name: 英数・-_ で 1〜50 文字
  "query": "SELECT id, qty FROM stock WHERE kizai_cd = '{var:kizaiCd}'",
  "diffKey": ["id"],                                           // 任意: 差分比較の行キー列
  "description": "操作前の在庫を記録" }
// …画面操作…（操作後に同じ name でもう一度取得）
```

- クエリ規則・接続・行数上限（1000行）は db_assert と同一。`expect` は指定不可（検証は db_assert で行う）
- `diffKey` 指定時はキー一致で追加/削除/変更（列単位）を検出。未指定は行全体一致で追加/削除のみ
- **assert 系にカウントしない**（ケースには別途 assert / db_assert が必要）
- データ変化の目視確認を依頼された場合（比較レポートが欲しい場合）に使う。大量データの全件取得には使わない

## 5. 実行時変数（value/target/selector/expect 内で置換）

| プレースホルダ | 内容 |
|--------------|------|
| `{datetime}` `{date}` `{time}` `{ts}` | JST 日時 / UNIX 秒 |
| `{rand}` `{rand:N}` `{seq}` | ランダム英数字 / 連番 |
| `{lastUploadedFileName}` | 直近 upload の実ファイル名 |
| `{var:name}` | capture / db_assert.capture / ケース variables |
| `{credentials.username}` `{credentials.password}` | 現セッションの認証情報（実行時解決・ログはマスク） |

変数スコープは1ケース実行内。ケース間の引き継ぎはオーサリング側が値を確定して埋め込む。

## 6. session 宣言（ケースレベル・必須）

```jsonc
"session": { "mode": "authenticated",
             "appAuth": [ { "appId": "app1", "role": "管理者" } ] }   // または accountId 直指定
// もしくは
"session": { "mode": "anonymous" }
```

- `authenticated`: 各アプリへの最初のアクセス時に自動ログイン。role はアプリ内で登録時に解決される。
- `anonymous`: ログインしない（ログイン画面/未認証アクセスのテスト用）。セッション切れの自動復旧もしない。
- 省略時: 対象アプリの既定アカウントで補完される（応答で内容確認。既定が無ければ登録エラー）。

## 7. サーバ側バリデーション

**エラー（登録拒否）**: 未知 action / 必須フィールド欠落 / order 不連続 / assert・db_assert ゼロ /
assert への optional 付与 / session 解決不能 / login の role・account 不実在 / appId 不実在 /
db_assert・db_snapshot の読み取り専用違反 / db_snapshot の name 不正・expect 付与 / 100 ステップ・300KB 超過

**警告（warnings[] で返却。原則解消する）**: navigate に expect なし / 動的 ID パターン /
navigate が別ホスト絶対 URL / 固定 wait 多用（5個以上）/ session をサーバが補完した /
optional 多用（5個以上）/ description にプレースホルダ（`{var:...}` 等。展開されないため人間可読の表現へ）

## 8. 適応的動作の原則

- **expect / assert は「検証」であり「分岐」ではない。** 不成立＝そのステップ failed・ケース失敗。
  結果によって実行される操作列が変わることはない（代替経路の探索は存在しない）。
- 実行時に挙動が変わる機構は次の3つだけで、いずれも発動時に結果へ記録される:
  1. `optional: true` — 失敗しても続行（warning 記録。assert には使用不可）
  2. `fallbackSelectors` — 代替ロケータの試行（発動時 note 記録）
  3. セッション切れの自動再ログイン — **単体実行（run_case）では既定 OFF**・スイート実行では既定 ON。
     発動時 note 記録。anonymous では常に無効
- run_case が「ログイン画面に戻される」失敗をしたら、それはセッション/認証の問題が
  顕在化したもの（自動復旧で隠されない）。セレクタ修正ではなく原因（deep URL 遷移・
  アカウント設定等）を直すこと。
