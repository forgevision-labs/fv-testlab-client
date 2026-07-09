# fv-test-lab 環境構築指示書テンプレート

fvtl-setup が生成する指示書（既定 `e2e/fvtl-setup.md`）の構成。`<...>` を実値で置換し、
チェック状態（`[ ]`/`[x]`）は MCP で取得した現状を反映する。--offline 時は全項目 `[ ]` とし
冒頭に「現状未確認（オフライン生成）」と明記する。

````markdown
# fv-test-lab 環境構築指示書 — <プロジェクト名>

生成日: <日付> ／ 現状確認: <MCP で確認済み | オフライン生成（未確認）>

この指示書は fv-test-lab の Web UI で行う環境設定のチェックリストです。
全項目が完了すると、テスト仕様書の作成（fvtl-spec）と同期・実行（fvtl-sync）が可能になります。

## 0. 接続設定（作業リポジトリ側）

- [ ] API キーの発行: Web UI → 対象プロジェクト → 「API キー」→ 発行。
      平文キー（`fvtl_...`）は発行時のみ表示。環境変数 `FVTL_API_KEY` に設定（**直書き・コミット禁止**）。
- [ ] `.mcp.json` の作成（fv-testlab-client README 参照）。`FVTL_API_BASE_URL` = <API ベース URL（※要確認）>
- [ ] 疎通確認: Claude Code 再起動後、`list_apps` が応答すること。

## 1. アプリ登録

| # | アプリ名 | baseUrl（テスト環境） | 状態 |
|---|---------|---------------------|------|
| 1 | <アプリ名> | <http://...> | [ ] 未登録 / [x] 登録済み(appId: ...) |

- 手順: Web UI → アプリ → 新規登録。baseUrl はテスト環境の起点 URL（本番を指定しないこと）。
- 注意: fv-test-lab の実行環境（AWS Batch）から baseUrl に到達できること。
  <IP 制限・社内 NW 等の制約があればここに記載（※要確認）>

## 2. 認証アカウント登録 + verify

テストに必要なロール（テスト仕様書・認可定義から抽出）:

| # | ロール | 用途 | 状態 |
|---|--------|------|------|
| 1 | <管理者> | <IT 5.5 / ST 承認フロー> | [ ] 未登録 / [ ] 登録済み・**未verify** / [x] verified |

- 手順: Web UI → 認証アカウント → 登録（対象アプリ・ロール名・認証情報）→ **verify を実行**。
- **verify が `verified` になるまでテストに使わない**（未検証のまま進めるとログイン失敗で全滅する）。
- ロール名はテスト仕様書の「権限/アカウント」欄と**完全一致**させること（fvtl-sync が照合する）。
- 認証情報の実値はこの指示書に書かない。<値の所在: ...（※要確認）>
- 確認: `list_auth_accounts` で全ロールが `verifyStatus: verified` であること。

## 3. DB 接続設定（db_assert 用）

- [ ] DB 接続の登録: Web UI → Connections → 登録。
  - エンジン: <PostgreSQL / MySQL / DynamoDB のいずれか>（db_assert は PostgreSQL/MySQL が SELECT/WITH、
    DynamoDB が PartiQL の SELECT のみ）
  - 対象スキーマ: <スキーマ名>（主な検証対象テーブル: <...>）
  - 接続経路: <直接 / SSH トンネル / SSM 踏み台（`tunnel.hops[]` で多段可）（※要確認）>
  - 接続情報の実値はこの指示書に書かない。<値の所在: ...（※要確認）>
  - 権限: **読み取り専用ユーザを推奨**（db_assert は読み取り専用クエリのみ実行される）。
- [ ] （SSM 踏み台・クロスアカウントの場合のみ）顧客側スイッチロールの deploy:
  MCP `get_ssm_role_template` で CloudFormation テンプレート・externalId・deployCommand を取得
  → 顧客アカウントで deploy → 出力 `SwitchRoleArn` を接続の `assumeRoleArn` に、`ExternalId` を
  `externalId` に登録する。
- 確認: 登録後、簡単な db_assert（`SELECT 1`）を含むケースで疎通を確認する。

## 4. テストファイル登録（upload ステップ用）

テスト仕様書が要求するファイル:

| # | 論理名 | fileName（登録名） | 内容・作成方法 | 状態 |
|---|--------|-------------------|--------------|------|
| 1 | <正常CSV> | <master_valid.csv> | <取込仕様に沿った正常データ N 行> | [ ] |

- 手順（いずれか）:
  - MCP `upload_test_file(path)` でローカルファイルを直接登録（最大5MB。同名既存は 409）。
  - Web UI → テストファイル → アップロード。
  いずれも fileName はテストの upload ステップの `value` と一致させる。
- 確認: `list_test_files` に全ファイルが現れること。

## 5. 推奨（任意）

- [ ] サイトマップ生成: Web UI → サイトマップ → 生成。`get_site_knowledge` が使えるようになり、
      セレクタ特定の精度が上がる（無くてもローカル実サイト探索で代替可）。

## 完了確認

- [ ] 上記 0〜4 が全て完了
- [ ] `list_apps` / `list_auth_accounts` / `list_test_files` の結果が本指示書の表と一致

完了後の次ステップ: `/fvtl-spec it <group>` でテスト仕様書を作成 → `/fvtl-sync --dry-run` で同期差分を確認。
````
