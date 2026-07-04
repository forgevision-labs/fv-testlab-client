import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../src/config.mjs';

const VALID = { FVTL_API_KEY: 'fvtl_abc123', FVTL_API_BASE_URL: 'https://example.com/api' };

test('正常な設定を読み込める', () => {
  const config = loadConfig(VALID);
  assert.equal(config.apiKey, 'fvtl_abc123');
  assert.equal(config.baseUrl, 'https://example.com/api');
});

test('末尾スラッシュを除去する', () => {
  const config = loadConfig({ ...VALID, FVTL_API_BASE_URL: 'https://example.com/api///' });
  assert.equal(config.baseUrl, 'https://example.com/api');
});

test('API キー欠落・形式不正を拒否する', () => {
  assert.throws(() => loadConfig({ FVTL_API_BASE_URL: VALID.FVTL_API_BASE_URL }), /FVTL_API_KEY/);
  assert.throws(() => loadConfig({ ...VALID, FVTL_API_KEY: 'wrong_prefix' }), /fvtl_/);
});

test('ベース URL 欠落・不正・非 https を拒否する', () => {
  assert.throws(() => loadConfig({ FVTL_API_KEY: VALID.FVTL_API_KEY }), /FVTL_API_BASE_URL/);
  assert.throws(() => loadConfig({ ...VALID, FVTL_API_BASE_URL: 'not a url' }), /URL として不正/);
  assert.throws(() => loadConfig({ ...VALID, FVTL_API_BASE_URL: 'http://example.com' }), /https/);
});

test('localhost は http を許可（ローカル開発用）', () => {
  const config = loadConfig({ ...VALID, FVTL_API_BASE_URL: 'http://localhost:3000/api' });
  assert.equal(config.baseUrl, 'http://localhost:3000/api');
});
