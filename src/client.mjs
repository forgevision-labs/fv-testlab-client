import { loadConfig } from './config.mjs';

/** fv-test-lab `/api/v1` クライアント（x-api-key 認証） */

let _config = null;
function config() {
  if (!_config) _config = loadConfig();
  return _config;
}

export async function api(method, path, body) {
  const { apiKey, baseUrl } = config();
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      'x-api-key': apiKey,
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let parsed = {};
  try {
    parsed = text ? JSON.parse(text) : {};
  } catch {
    parsed = { raw: text };
  }
  if (!res.ok) {
    const err = new Error(parsed.message ?? `API エラー (${res.status})`);
    err.status = res.status;
    err.details = parsed.details;
    throw err;
  }
  return parsed;
}
