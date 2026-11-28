#!/usr/bin/env node
// =====================================================================
// NIVA PostgreSQL backup utility
//
//   node backend/scripts/backup-db.mjs
//       Take a custom-format backup, verify its archive listing and write a
//       SHA-256 sidecar. Safe to run from a cron/Render scheduled job.
//
//   node backend/scripts/backup-db.mjs --prune
//       Delete ONLY files matching this tool's `niva-*.dump` / `.json` names
//       that are older than BACKUP_RETENTION_DAYS. This is opt-in; the default
//       never deletes anything. Existing backups are preserved.
//
//   node backend/scripts/backup-db.mjs --verify <file>
//       Verify an existing dump without creating or deleting anything.
//
// Required: DATABASE_URL. Optional: BACKUP_DIR, BACKUP_RETENTION_DAYS (14),
// PG_DUMP, PG_RESTORE, OBSERVABILITY_WEBHOOK_URL.
//
// This script never restores a database and never prints a password.
// =====================================================================
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const BACKEND_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);

function usage() {
  console.log(`NIVA backup utility
  node backend/scripts/backup-db.mjs [--prune]
  node backend/scripts/backup-db.mjs --verify <dump-file>
Environment: DATABASE_URL (required), BACKUP_DIR, BACKUP_RETENTION_DAYS,
             PG_DUMP, PG_RESTORE, OBSERVABILITY_WEBHOOK_URL`);
}

if (args.includes('--help') || args.includes('-h')) {
  usage();
  process.exit(0);
}

const verifyIndex = args.indexOf('--verify');
if (verifyIndex !== -1) {
  const file = args[verifyIndex + 1];
  if (!file) {
    console.error('✗ --verify needs a dump file');
    process.exit(2);
  }
  const result = verifyDump(path.resolve(file));
  if (!result.ok) process.exit(1);
  console.log(`✓ ${file} is a readable PostgreSQL custom-format archive`);
  console.log(`  sha256 ${result.sha256}`);
  console.log(`  bytes  ${result.size}`);
  process.exit(0);
}

if (!process.env.DATABASE_URL) {
  console.error('✗ DATABASE_URL is required. The backup never falls back to a default database.');
  process.exit(2);
}

const backupDir = path.resolve(process.env.BACKUP_DIR || path.join(BACKEND_ROOT, '.backups'));
const retentionDays = Math.max(1, parseInt(process.env.BACKUP_RETENTION_DAYS, 10) || 14);
const pgDump = process.env.PG_DUMP || 'pg_dump';
const pgRestore = process.env.PG_RESTORE || 'pg_restore';
const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');

mkdirSync(backupDir, { recursive: true });
const dumpPath = path.join(backupDir, `niva-${stamp}.dump`);
const metaPath = `${dumpPath}.json`;

function safeTarget() {
  try {
    const url = new URL(process.env.DATABASE_URL);
    return `${url.hostname}:${url.port || '5432'}/${url.pathname.replace(/^\//, '')}`;
  } catch {
    return '(configured)';
  }
}

async function alert(event, detail) {
  const url = process.env.OBSERVABILITY_WEBHOOK_URL;
  if (!url) return;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event, service: 'niva-backup', env: process.env.NODE_ENV || 'unknown',
        at: new Date().toISOString(), ...detail,
      }),
      signal: controller.signal,
    });
    clearTimeout(timer);
  } catch { /* alerting must not change backup outcome */ }
}

function fail(message) {
  console.error(`✗ ${message}`);
  void alert('backup.failed', { reason: String(message).slice(0, 300), target: safeTarget() });
  process.exitCode = 1;
}

function verifyDump(file) {
  try {
    const listing = spawnSync(pgRestore, ['--list', file], { encoding: 'utf8', timeout: 60_000 });
    if (listing.error || listing.status !== 0) {
      return { ok: false, reason: listing.error?.message || 'pg_restore --list failed' };
    }
    if (!/Table of Contents|archive/i.test(listing.stdout || '')) {
      return { ok: false, reason: 'archive listing did not look like a pg_dump archive' };
    }
    const buffer = readFileSync(file);
    return {
      ok: true,
      sha256: createHash('sha256').update(buffer).digest('hex'),
      size: buffer.length,
    };
  } catch (err) {
    return { ok: false, reason: err.message };
  }
}

function prune() {
  const cutoff = Date.now() - retentionDays * 24 * 60 * 60 * 1000;
  let removed = 0;
  for (const name of readdirSync(backupDir)) {
    if (!/^niva-[0-9TZ]+\.dump(\.json)?$/.test(name)) continue;
    const full = path.join(backupDir, name);
    try {
      if (statSync(full).mtimeMs < cutoff) {
        unlinkSync(full);
        removed += 1;
      }
    } catch { /* a concurrent operator may have moved it */ }
  }
  console.log(`  retention: removed ${removed} file(s) older than ${retentionDays} day(s)`);
}

console.log(`NIVA backup → ${backupDir}`);
console.log(`  target: ${safeTarget()}`);
console.log(`  dump:   ${path.basename(dumpPath)}`);

const dump = spawnSync(pgDump, [
  '--format=custom',
  '--no-owner',
  '--no-acl',
  '--file', dumpPath,
  process.env.DATABASE_URL,
], {
  encoding: 'utf8',
  timeout: 15 * 60_000,
  // stderr is shown only on failure; it can mention the connection host but
  // never includes the password because pg_dump redacts URL credentials from
  // its own errors. We still avoid echoing the command itself.
  maxBuffer: 2 * 1024 * 1024,
});
if (dump.error || dump.status !== 0) {
  fail(`pg_dump failed: ${dump.error?.message || dump.stderr?.slice(-800) || `exit ${dump.status}`}`);
  process.exit(1);
}

const verification = verifyDump(dumpPath);
if (!verification.ok) {
  fail(`backup verification failed: ${verification.reason}`);
  process.exit(1);
}
const meta = {
  file: path.basename(dumpPath),
  createdAt: new Date().toISOString(),
  target: safeTarget(),
  sha256: verification.sha256,
  bytes: verification.size,
  verified: true,
  format: 'postgresql-custom',
};
writeFileSync(metaPath, `${JSON.stringify(meta, null, 2)}\n`, { mode: 0o600 });
console.log(`  ✓ verified ${verification.size} bytes`);
console.log(`  sha256 ${verification.sha256}`);
console.log(`  metadata ${path.basename(metaPath)}`);

// A failed backup is an operational incident. Alerting is best-effort and
// never changes the verified result.
void alert('backup.completed', { file: meta.file, bytes: meta.bytes, sha256: meta.sha256 });

if (args.includes('--prune')) prune();
