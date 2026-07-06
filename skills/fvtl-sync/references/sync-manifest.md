# 同期マニフェスト仕様（e2e/.fvtl/sync.json）

fvtl-sync が管理する、md ケース ⇄ fv-test-lab ケースの対応キャッシュ。
**正は md の uuid とサーバ側 tags の `uuid:<uuid>`** であり、マニフェストは高速差分判定用の
キャッシュにすぎない。消失・破損した場合は削除してよい（次回同期時に tags から復元される）。

## 形式

```jsonc
{
  "version": 1,
  "cases": {
    "550e8400-e29b-41d4-a716-446655440000": {
      "caseId": "IT-PRD-001",                        // 人間向けケースID（参考情報）
      "file": "e2e/it/02-product-master/06-error.md", // 最後に見つけたファイル（参考情報。同期はファイル位置に依存しない）
      "testSuiteId": "ts_abc123",
      "testCaseId": "tc_def456",
      "contentHash": "sha256:6a0f...",
      "lastSyncedAt": "2026-07-06T10:00:00+09:00",
      "lastRunStatus": "passed"                       // passed | failed | blocked | needs_review | null(未実行)
    }
  }
}
```

- キーは uuid（小文字 UUIDv4）。
- `caseId` / `file` は報告・デバッグ用の参考情報。判定には使わない。
- 秘密情報（API キー・アカウント情報・接続情報）を**絶対に含めない**。コミット対象。

## contentHash の算出

ケースブロックの**正規化テキスト**の SHA-256（`sha256:` プレフィックス付き 16進小文字）。

正規化手順:
1. ケースブロック全体（`###` 見出し行から、次の `###` 見出しまたはファイル末尾の直前まで）を取り出す。
2. `- **uuid**: ...` の行を**除外**する（uuid 採番の書き戻しで hash が変わるのを防ぐ）。
3. 各行の末尾空白を除去し、連続する空行を1行に畳み、先頭・末尾の空行を除去する。
4. 改行を LF に統一して SHA-256 を取る。

```bash
# 例（ブロックを block.txt に切り出した後）
grep -v '^\- \*\*uuid\*\*:' block.txt | sed -e 's/[[:space:]]*$//' | cat -s | sha256sum
```

hash はケースの**仕様（名前・観点・前提・手順・期待結果）の変更検知**が目的。
steps（サーバ側の実装）の変更は hash に影響しない。

## 更新タイミング

| イベント | マニフェスト操作 |
|---------|----------------|
| register_test 成功 | エントリ新規作成（testSuiteId / testCaseId / contentHash / lastSyncedAt） |
| update_test 成功（同期起因） | contentHash / lastSyncedAt 更新 |
| update_test 成功（修正ループ起因） | lastSyncedAt のみ更新（md が変わっていなければ hash は不変） |
| md 修正（修正ループで仕様誤りを訂正） | contentHash 再計算して更新 |
| run 完了 | lastRunStatus 更新 |
| tags からの復元 | list_test_cases の `uuid:<uuid>` 一致からエントリ再構築（contentHash は現 md から算出） |

## 復元手順（マニフェスト消失時）

1. `list_test_suites` → 各スイートで `list_test_cases`。
2. 各ケースの tags から `uuid:` プレフィックスのタグを抽出。
3. md 側の uuid と突き合わせてエントリを再構築。contentHash は現在の md から算出する
   （＝復元直後の同期では、サーバ側が古い可能性を考慮し `get_test_case` で内容比較してから update を判断する）。
4. md に無い uuid がサーバ側にあれば「md に存在しないケース」として報告する。
