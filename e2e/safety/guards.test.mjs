// Automated safety tests for the browser suite's database guard.
//
// These run with `node --test` (no database needed) and deliberately feed the
// guard wrong configurations: the development database, a remote host, a
// different port, production, and malformed values. Every one must be refused
// before any connection is opened.
import test from 'node:test';
import assert from 'node:assert/strict';
import { validateTestDbUrl, TEST_DB, DEV_DB } from '../lib/db.mjs';

const env = { NODE_ENV: 'test' };

test('accepts the dedicated disposable database', () => {
  const r = validateTestDbUrl(TEST_DB, { env });
  assert.equal(r.ok, true);
  assert.equal(r.name, 'niva_e2e');
  assert.equal(r.port, '5433');
  assert.equal(r.host, '127.0.0.1');
});

test('refuses the development database by name', () => {
  const r = validateTestDbUrl(DEV_DB, { env });
  assert.equal(r.ok, false);
  assert.match(r.reason, /protected development database/);
});

test('refuses a different database name on the same cluster', () => {
  const r = validateTestDbUrl('postgres://niva:niva@127.0.0.1:5433/niva_test_other', { env });
  assert.equal(r.ok, false);
  assert.match(r.reason, /database must be niva_e2e/);
});

test('refuses production regardless of the URL', () => {
  const r = validateTestDbUrl(TEST_DB, { env: { NODE_ENV: 'production' } });
  assert.equal(r.ok, false);
  assert.match(r.reason, /production/);
});

test('refuses a remote / hosted host', () => {
  for (const host of ['db.example.com', '10.0.0.5', 'postgres.internal']) {
    const r = validateTestDbUrl(`postgres://niva:niva@${host}:5433/niva_e2e`, { env });
    assert.equal(r.ok, false, host);
    assert.match(r.reason, /not loopback/);
  }
});

test('refuses the wrong port (including the unrelated default 5432)', () => {
  for (const port of ['5432', '4000', '5434']) {
    const r = validateTestDbUrl(`postgres://niva:niva@127.0.0.1:${port}/niva_e2e`, { env });
    assert.equal(r.ok, false, port);
    assert.match(r.reason, /port/);
  }
});

test('refuses missing, malformed, or non-postgres URLs', () => {
  assert.equal(validateTestDbUrl(undefined, { env }).ok, false);
  assert.equal(validateTestDbUrl('   ', { env }).ok, false);
  assert.equal(validateTestDbUrl('not a url', { env }).ok, false);
  assert.equal(validateTestDbUrl('mysql://niva:niva@127.0.0.1:5433/niva_e2e', { env }).ok, false);
});

test('accepts localhost and IPv6 loopback spellings', () => {
  assert.equal(validateTestDbUrl('postgres://niva:niva@localhost:5433/niva_e2e', { env }).ok, true);
  assert.equal(validateTestDbUrl('postgres://niva:niva@[::1]:5433/niva_e2e', { env }).ok, true);
});
