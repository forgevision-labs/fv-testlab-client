/**
 * MCP サーバ設定（doc/client-authoring-design.md §3.1）。
 * - FVTL_API_KEY: fv-test-lab の API キー（fvtl_ プレフィックス）。プロジェクト境界そのもの
 * - FVTL_API_BASE_URL: `/api/v1` を含まないベース URL（例 https://xxx.execute-api.ap-northeast-1.amazonaws.com/api）
 */

export function loadConfig(env = process.env) {
  const apiKey = env.FVTL_API_KEY;
  const baseUrl = env.FVTL_API_BASE_URL;
  if (!apiKey) {
    throw new Error('FVTL_API_KEY が設定されていません');
  }
  if (!apiKey.startsWith('fvtl_')) {
    throw new Error('FVTL_API_KEY の形式が不正です（fvtl_ で始まる必要があります）');
  }
  if (!baseUrl) {
    throw new Error('FVTL_API_BASE_URL が設定されていません');
  }
  let parsed;
  try {
    parsed = new URL(baseUrl);
  } catch {
    throw new Error(`FVTL_API_BASE_URL が URL として不正です: ${baseUrl}`);
  }
  if (parsed.protocol !== 'https:' && parsed.hostname !== 'localhost' && parsed.hostname !== '127.0.0.1') {
    throw new Error('FVTL_API_BASE_URL は https である必要があります（localhost を除く）');
  }
  return {
    apiKey,
    baseUrl: baseUrl.replace(/\/+$/, ''),
  };
}
