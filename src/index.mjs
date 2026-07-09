#!/usr/bin/env node
/**
 * fv-test-lab MCP サーバ（stdio）。
 * クライアント側オーサリング（doc/client-authoring-design.md §3.2）のツールを提供する。
 * 典型ループ: list_apps/list_auth_accounts → register_test → run_case → get_run_status
 *            →（失敗時）get_run_result → update_test → run_case → passed
 */
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { fileURLToPath } from 'node:url';
import { realpathSync, readFileSync } from 'node:fs';
import { basename, extname } from 'node:path';
import { loadConfig } from './config.mjs';
import { api } from './client.mjs';

/** 拡張子から代表的な Content-Type を推定（不明は octet-stream） */
function guessContentType(name) {
  const ext = extname(name).toLowerCase();
  return (
    {
      '.csv': 'text/csv',
      '.txt': 'text/plain',
      '.json': 'application/json',
      '.tsv': 'text/tab-separated-values',
      '.xml': 'application/xml',
      '.pdf': 'application/pdf',
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
    }[ext] ?? 'application/octet-stream'
  );
}

const MCP_UPLOAD_MAX = 5 * 1024 * 1024; // サーバ側と揃える（Lambda ペイロード上限）

function jsonResult(data) {
  return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
}

function errorResult(err) {
  const body = { error: err.message, status: err.status, details: err.details };
  return { isError: true, content: [{ type: 'text', text: JSON.stringify(body, null, 2) }] };
}

/** ツールハンドラの共通ラッパ（API エラーを MCP エラー結果に変換） */
function tool(fn) {
  return async (args) => {
    try {
      return jsonResult(await fn(args ?? {}));
    } catch (err) {
      return errorResult(err);
    }
  };
}

// steps はサーバ側で厳密にバリデーションされる（doc/test-step-spec.md §9）ため、
// MCP 側は形だけ検証してパススルーする
const stepSchema = z.record(z.any());
const sessionSchema = z
  .object({
    mode: z.enum(['authenticated', 'anonymous']),
    appAuth: z.array(z.object({ appId: z.string(), role: z.string().optional(), accountId: z.string().optional() })).optional(),
  })
  .optional();

const caseFields = {
  name: z.string().describe('テストケース名'),
  steps: z.array(stepSchema).describe('テストステップ配列（doc/test-step-spec.md 準拠）'),
  session: sessionSchema.describe('セッション宣言。省略時は既定アカウントで補完される（応答で確認すること）'),
  suiteName: z.string().optional().describe('スイート名（find-or-create）。testSuiteId と排他'),
  testSuiteId: z.string().optional().describe('既存スイート ID'),
  description: z.string().optional(),
  precondition: z.string().optional().describe('前提条件（テスト仕様。AI レビューの判定根拠になるため推奨）'),
  procedure: z.string().optional().describe('手順（人間可読のテスト仕様）'),
  expectedResult: z.string().optional().describe('期待結果（テスト仕様）'),
  priority: z.enum(['low', 'medium', 'high']).optional(),
  tags: z.array(z.string()).optional(),
  primaryAppId: z.string().optional().describe('step.appId 未指定時の既定アプリ'),
  variables: z.record(z.string()).optional().describe('{var:name} の固定値'),
};

export function createServer() {
  const server = new McpServer({ name: 'fv-testlab', version: '0.2.0' });

  server.tool(
    'list_apps',
    '対象アプリ一覧を取得する（primaryAppId / step.appId の選択に使用）',
    {},
    tool(() => api('GET', '/v1/apps')),
  );

  server.tool(
    'list_auth_accounts',
    '認証アカウント一覧を取得する（session 宣言・login ステップの role/account 参照用。秘密情報は含まれない）',
    {},
    tool(() => api('GET', '/v1/auth-accounts')),
  );

  server.tool(
    'list_test_suites',
    'テストスイート一覧を取得する',
    {},
    tool(() => api('GET', '/v1/test-suites')),
  );

  server.tool(
    'list_test_cases',
    'スイート内のテストケース一覧（メタデータのみ）を取得する',
    { testSuiteId: z.string() },
    tool(({ testSuiteId }) => api('GET', `/v1/test-suites/${testSuiteId}/cases`)),
  );

  server.tool(
    'get_test_case',
    'テストケース詳細（steps 含む）を取得する。update_test の前に現状を確認する用途',
    { testSuiteId: z.string(), testCaseId: z.string() },
    tool(({ testSuiteId, testCaseId }) => api('GET', `/v1/test-suites/${testSuiteId}/cases/${testCaseId}`)),
  );

  server.tool(
    'update_test_suite',
    'テストスイートの名前・説明を変更する（name は 1〜100 文字）',
    {
      testSuiteId: z.string(),
      name: z.string().optional().describe('新しいスイート名'),
      description: z.string().optional().describe('新しい説明'),
    },
    tool(({ testSuiteId, ...body }) => api('PUT', `/v1/test-suites/${testSuiteId}`, body)),
  );

  server.tool(
    'delete_test_suite',
    'テストスイートを削除する。**配下のテストケースも全て削除される**（不可逆）。対象を list_test_suites で確認してから実行すること',
    { testSuiteId: z.string() },
    tool(({ testSuiteId }) => api('DELETE', `/v1/test-suites/${testSuiteId}`)),
  );

  server.tool(
    'delete_test_case',
    'テストケースを削除する（不可逆）。スイートの testCaseCount は自動修復される。対象を list_test_cases で確認してから実行すること',
    { testSuiteId: z.string(), testCaseId: z.string() },
    tool(({ testSuiteId, testCaseId }) => api('DELETE', `/v1/test-suites/${testSuiteId}/cases/${testCaseId}`)),
  );

  server.tool(
    'list_test_files',
    '登録済みテストファイル一覧を取得する（upload ステップの value 参照用）',
    {},
    tool(() => api('GET', '/v1/test-files')),
  );

  server.tool(
    'upload_test_file',
    'ローカルファイルを static テストファイルとして登録する（upload アクションの value に使う）。ファイル名は既定でローカルファイル名を維持。最大5MB。同名が既にあれば 409。',
    {
      path: z.string().describe('アップロードするローカルファイルの絶対パス'),
      fileName: z.string().optional().describe('登録名（省略時はローカルのファイル名を維持）'),
      contentType: z.string().optional().describe('Content-Type（省略時は拡張子から推定）'),
    },
    tool(({ path, fileName, contentType }) => {
      const bytes = readFileSync(path); // 存在しなければ例外→エラー結果に変換される
      if (bytes.byteLength === 0) throw new Error('ファイルが空です');
      if (bytes.byteLength > MCP_UPLOAD_MAX) {
        throw new Error(`ファイルサイズは最大 ${MCP_UPLOAD_MAX / 1024 / 1024}MB です（${bytes.byteLength} bytes）`);
      }
      const name = fileName ?? basename(path);
      return api('POST', '/v1/test-files', {
        fileName: name,
        contentType: contentType ?? guessContentType(name),
        contentBase64: bytes.toString('base64'),
      });
    }),
  );

  server.tool(
    'get_site_knowledge',
    'アプリの画面知識（最新サイトマップの siteAnalysis: capabilities / uiPatterns / pages[].keyElements）を取得する。セレクタ・操作手順の特定に使う。未生成の場合は available:false が返るので実サイト探索にフォールバックする',
    { appId: z.string().optional().describe('対象アプリ。省略時はプロジェクトに1つだけのアプリ') },
    tool(({ appId }) => api('GET', `/v1/site-knowledge${appId ? `?appId=${encodeURIComponent(appId)}` : ''}`)),
  );

  server.tool(
    'get_ssm_role_template',
    'SSM 踏み台（クロスアカウント）用の顧客側スイッチロール CloudFormation テンプレートを取得する。応答に template(YAML)・trustedRoleArn(fv-test-lab の JobRole)・externalId(プロジェクト毎)・deployCommand・bastionTag(fvtl:bastion=<projectId>) が含まれる。顧客アカウントで deploy 後、出力の SwitchRoleArn を接続の access.assumeRoleArn / SSM hop の assumeRoleArn に、ExternalId を externalId に登録する。SSM hop は remoteHost 指定で踏み台の先のホスト（プライベートサブネットの SSH/DB ホスト等）へ直接ポート転送できる',
    {},
    tool(() => api('GET', '/v1/ssm-role-template')),
  );

  server.tool(
    'register_test',
    '新規テストケースを登録する。バリデーションエラー時は登録されず errors が返る。warnings は原則解消すること。応答の session（サーバが解決した認証）を必ず確認すること。各 step の description は実装を知らない人が読めるテスト仕様として書く: 画面は「画面名（画面コード）」表記・内部関数名（goUrl 等）や {var:...} プレースホルダを書かない（description は実行時に展開されない）',
    caseFields,
    tool((args) => api('POST', '/v1/tests/register', args)),
  );

  server.tool(
    'update_test',
    '既存テストケースを更新する（修正ループはこれを使い、新規ケースを増殖させないこと）',
    { testSuiteId: z.string(), testCaseId: z.string(), ...caseFields },
    tool(({ testSuiteId, testCaseId, ...body }) => api('PUT', `/v1/test-suites/${testSuiteId}/cases/${testCaseId}`, body)),
  );

  server.tool(
    'run_case',
    'テストケースを実ブラウザで単体実行する（AWS Batch・非同期）。返却された testRunId を get_run_status でポーリングする（10〜30秒間隔）。autoRelogin は既定 OFF（セッション切れを失敗として顕在化）',
    {
      testSuiteId: z.string(),
      testCaseId: z.string(),
      autoRelogin: z.boolean().optional().describe('セッション切れ時の自動再ログイン（既定 false）'),
    },
    tool(({ testSuiteId, testCaseId, autoRelogin }) =>
      api('POST', `/v1/test-suites/${testSuiteId}/cases/${testCaseId}/run`, autoRelogin === undefined ? {} : { autoRelogin }),
    ),
  );

  server.tool(
    'get_run_status',
    'テスト実行の状態を取得する（pending → running → passed/failed/error）',
    { testRunId: z.string() },
    tool(({ testRunId }) => api('GET', `/v1/test-runs/${testRunId}`)),
  );

  server.tool(
    'get_run_result',
    '実行結果の詳細を取得する: ステップ別結果（実行時ページURL=pageUrl・db_snapshot の結果JSON=snapshotUrl 含む）・errorMessage・スクリーンショット/失敗時DOMの署名付きURL（1時間有効）。失敗の修正は必ずこの一次情報を確認してから行うこと',
    { testRunId: z.string() },
    tool(({ testRunId }) => api('GET', `/v1/test-runs/${testRunId}/result`)),
  );

  return server;
}

export async function start() {
  loadConfig(); // 設定不備は起動時に fail fast
  const server = createServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

// CLI として起動されたか判定する。
// npx は node_modules/.bin/fv-testlab-mcp（実体 src/index.mjs へのシンボリックリンク）経由で
// 起動するため、process.argv[1] はリンクのパス、import.meta.url は実体のパスになり単純比較では
// 一致しない。process.argv[1] 側も realpath で解決してから比較する。
function isMainModule() {
  const entry = process.argv[1];
  if (!entry) return false;
  const self = fileURLToPath(import.meta.url);
  if (entry === self) return true;
  try {
    return realpathSync(entry) === self;
  } catch {
    return false;
  }
}

if (isMainModule()) {
  start().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
