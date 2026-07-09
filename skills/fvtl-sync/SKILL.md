---
name: fvtl-sync
description: e2e/ 下の IT/ST テストケース md（fvtl-spec が生成、UUID 付き）を fv-test-lab と同期する。ケース毎の UUID をキーに register_test（新規）/ update_test（更新）を判定し、登録後は run_case → get_run_status → 失敗時修正ループまで回す。ユーザが「テストを testlab に同期/登録して」「ITケースを fv-test-lab に反映して」「仕様書の変更を testlab に反映して」等と指示したときに使う。
---

# fvtl-sync — UUID ベースで md ⇄ fv-test-lab を同期するスキル

`fvtl-spec` が生成したテストケース md（`e2e/it/**/*.md` / `e2e/st/*.md`）を読み、ケース毎の
**UUID をキーに fv-test-lab へ register（新規）/ update（更新）を判定して同期**し、実行・修正まで回す。

**前提として必ず読むこと**:
- ケースブロックの書式・UUID 規則: `fvtl-spec` スキルの `references/case-format.md`
- steps[] の組み立て規約・セッション宣言・セレクタ規約・修正ループ: **`fv-testlab-author` スキル本体と
  その `references/step-spec.md`**。本スキルは同期判定のみを定義し、steps の作り方・失敗時の直し方は
  fv-testlab-author の §0〜§7 に完全に従う（規約をここに再掲しない）。

## 引数

`/fvtl-sync <path|all> [--dry-run] [--no-run] [--force] [--max-fix N]`

- `<path|all>`: 同期対象。ディレクトリ（`e2e/it/02-product-master/`）、個別ファイル、`all`（`e2e/it/` と `e2e/st/` 全体）。
- `--dry-run`: 同期せず、ケース毎の判定（register / update / skip / 要uuid採番）の一覧を提示して終了。
  初回・大量同期時はまず dry-run で合意を取ることを推奨。
- `--no-run`: 登録/更新のみ（run_case 以降を行わない）。既定は登録/更新＋実行＋修正ループ。
- `--force`: contentHash が一致していても update_test を強制する。
- `--max-fix N`: 失敗時修正ループの最大反復（既定 3。fv-testlab-author §6 の打ち切り規則と同じ）。

## UUID → testCaseId 対応の3層保持

| 層 | 場所 | 役割 |
|----|------|------|
| 1. md の `uuid` フィールド | 各ケースブロック | **正**。人間が編集する側の同期キー |
| 2. サーバ側 `tags` の `uuid:<uuid>` | fv-test-lab のケース | マニフェスト消失時の復元用。register/update 時に**必ず**付与・維持する |
| 3. ローカルマニフェスト | `e2e/.fvtl/sync.json` | 高速差分判定用のキャッシュ（仕様は `references/sync-manifest.md`） |

マニフェストはコミット対象（チームで共有）。秘密情報を含めてはならない。

## 同期判定フロー

```
対象 md を解析 → ケースブロック毎に uuid と contentHash（sync-manifest.md 参照）を算出
  ├ uuid が無いブロック → UUID を採番して md に書き戻してから同期（fvtl-spec 以外で手書きされたケース対応）
  ├ マニフェストに uuid あり & hash 一致 → skip（--force 時は update）
  ├ マニフェストに uuid あり & hash 変化 → update_test → マニフェスト更新
  └ マニフェストに uuid なし
       → list_test_suites / list_test_cases で全ケースの tags から `uuid:<uuid>` を検索
         ├ 見つかる   → マニフェストに復元 → hash 比較して update / skip
         └ 見つからず → register_test（tags に uuid を付与）→ マニフェストに記録
```

- **update_test の前に必ず `get_test_case` で現状を取得**し、サーバ側にしかない修正
  （前回の修正ループで直したセレクタ等）を上書きで消さないこと。手順・期待結果（仕様）が変わった
  場合は steps を作り直してよいが、仕様が同じで文言だけの変更なら既存 steps を温存して
  メタデータ（precondition / procedure / expectedResult 等）のみ更新する。
- **md から消えたケース**（マニフェストにあるが今回の解析に現れない uuid）は勝手に削除せず、
  「md に存在しないケース（削除候補）」として報告に列挙する。**ユーザが削除に合意した場合のみ**
  `delete_test_case`（不可逆）で削除し、マニフェストからもエントリを除去する。
  スイートごと不要になった場合は `delete_test_suite`（**配下ケースも全削除・不可逆**）。
  いずれも実行前に `list_test_cases` で対象を提示して確認を取る。
- 同名スイート・同名ケースでも判定は **uuid のみ**で行う（名前は変わり得る）。

## 登録・更新の内容（register_test / update_test の引数）

- `name`: ケースブロックの見出し（`IT-PRD-001 商品登録 - ...`）。
- `suiteName`: **ID接頭辞付き**で命名する（fv-test-lab 上でグループを識別しやすくするため。単なる「商品マスタ」ではなく ID を前置する）。
  - IT: `IT-<NN>-<略号> <機能グループ名>`（例: `IT-02-PRD 商品マスタ`）
  - ST: `ST-<NN>-<略号> <シナリオ名>`（例: `ST-01-ORD 受注から請求まで`）
  - `<NN>` は `e2e/it|st/<NN>-<slug>/` のディレクトリ番号、`<略号>` はケースID `<IT|ST>-<略号>-NNN` の略号。**ディレクトリ番号・ケースID略号・スイート名接頭辞の3者を常に一致**させる。
  - find-or-create。既存スイートが ID 無しの旧名（例:「商品マスタ」）で残っている場合は、ID付き名の新スイートを増やさず、旧スイートを **`update_test_suite`（スイート名変更）で改名**する（未提供環境では Web UI での改名をユーザに依頼）。uuid 同期はスイート名に依存しないため改名は安全。
- `tags`: **`uuid:<uuid>`（必須）**、`id:<ケースID>`、`観点:<5.x|3.x>`、`区分:<正常系等>`、`it|st`。
- `priority`: ケースブロックの優先度。
- `precondition` / `procedure` / `expectedResult`: ケースブロックの前提条件/手順/期待結果をそのまま。
- `session` / `steps[]`: **fv-testlab-author の規約（§3）に従って組み立てる**。
  「権限/アカウント」は `list_auth_accounts` の実在値に照合し、照合できないケースは
  `blocked: アカウント未登録（<ロール>）` として**登録をスキップ**し報告する
  （既定アカウントで握り潰さない。特に権限系ケースは検証にならない）。

## 実行・修正ループ（--no-run でない場合）

fv-testlab-author §1 のワークフロー（run_case → get_run_status ポーリング → 失敗時
get_run_result → 分析 → update_test → 再実行、§6 の修正ループ規約）に従う。本スキル固有の追加規則:

- **修正ループの update_test でも tags の `uuid:<uuid>` を維持する**（消すと同期が壊れる）。
- 修正でセレクタ等 steps が変わっても md 側の手順（日本語仕様）は変えない。
  仕様レベルの誤り（手順自体が間違い）が判明した場合のみ md を修正し、contentHash を再計算して
  マニフェストを更新する（次回同期での不要な update を防ぐ）。
- 実行結果（passed/failed/blocked）をマニフェストの `lastRunStatus` に記録する。

## 完了報告

- ケース毎の同期結果一覧: uuid / ケースID / 判定（registered・updated・skipped・blocked・要手動）/ testCaseId / 実行結果
- md に存在しないサーバ側ケース（削除候補）の一覧
- uuid を新規採番して md に書き戻したケースの一覧
- 未解消の warnings・修正ループ打ち切り（needs_review）ケースと原因の仮説

## 安全・運用上の注意

- 初回・大量同期はまず `--dry-run` で差分を提示し、合意の上で本同期する。
- 大量登録はスイート単位・観点ファイル単位で小さく回し、共通の誤り（セレクタ規約違反等）の増殖を防ぐ
  （fv-testlab-author §1「1ケースずつ合格を確認」の原則に従う）。
- マニフェストの手編集はしない（壊れた場合は削除すれば tags から復元される）。
- API キー・認証情報を md・マニフェスト・報告に書かない。
