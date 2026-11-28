#!/usr/bin/env node
// =============================================================================
// Local → object-storage migration utility
//
//   node backend/scripts/migrate-storage.mjs --dry-run
//   node backend/scripts/migrate-storage.mjs --apply
//
// What it does
//   • Scans UPLOAD_DIR for stored image objects (flat filenames only).
//   • Hashes each file with SHA-256.
//   • If the object already exists in the target bucket, compares hashes and
//     skips it (resume after interruption); a mismatch is reported, never
//     overwritten silently.
//   • With --apply, uploads the object and reads it back to verify the hash.
//   • Writes a JSON report under backend/.storage-migration/.
//
// Safety
//   • Dry-run is the default. --apply is required to write anything.
//   • The source file is NEVER deleted, moved or modified.
//   • Requires STORAGE_DRIVER=s3 with a private bucket; refuses otherwise.
//   • Object keys are unchanged, so no database update is required and the
//     running application keeps resolving the same `/uploads/<key>` references.
//   • Prints counts and key names only — never credentials, endpoints or bodies.
// =============================================================================
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createStorageFromEnv, DEFAULT_UPLOAD_DIR } from '../src/storage/index.js';
import { IMAGE_EXT_RE, validateObjectKey } from '../src/storage/keys.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BACKEND = path.resolve(HERE, '..');
const REPORT_DIR = path.join(BACKEND, '.storage-migration');

const args = process.argv.slice(2);
const apply = args.includes('--apply');
const dryRun = !apply || args.includes('--dry-run');
const limitArg = args.find((a) => a.startsWith('--limit='));
const limit = limitArg ? Math.max(1, Number(limitArg.split('=')[1]) || 0) : 0;
const sourceDir = path.resolve(process.env.UPLOAD_DIR || DEFAULT_UPLOAD_DIR);

const report = {
  startedAt: new Date().toISOString(),
  mode: apply ? 'apply' : 'dry-run',
  sourceDir,
  driver: process.env.STORAGE_DRIVER || 'local',
  scanned: 0,
  planned: 0,
  uploaded: 0,
  skippedExisting: 0,
  mismatched: 0,
  failed: [],
  items: [],
};

function fail(message) {
  console.error(`✗ ${message}`);
  process.exit(1);
}

if (!fs.existsSync(sourceDir)) fail(`source directory does not exist: ${sourceDir}`);
if (apply) {
  if ((process.env.STORAGE_DRIVER || 'local') !== 's3') {
    fail('--apply requires STORAGE_DRIVER=s3 (refusing to migrate local → local).');
  }
  if (process.env.NODE_ENV === 'production') {
    fail('refusing to run a migration write with NODE_ENV=production.');
  }
}

const storage = createStorageFromEnv();

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

const files = fs.readdirSync(sourceDir, { withFileTypes: true })
  .filter((e) => e.isFile() && IMAGE_EXT_RE.test(e.name))
  .map((e) => e.name)
  .sort();
const selected = limit ? files.slice(0, limit) : files;

console.log(`[storage-migrate] ${dryRun ? 'DRY RUN' : 'APPLY'} · ${selected.length} file(s) in ${sourceDir} → ${report.driver}`);

for (const name of selected) {
  report.scanned += 1;
  const valid = validateObjectKey(name);
  if (!valid.ok) {
    report.failed.push({ key: name, error: valid.reason });
    continue;
  }
  const abs = path.join(sourceDir, name);
  let buffer;
  try {
    buffer = fs.readFileSync(abs);
  } catch (err) {
    report.failed.push({ key: name, error: `read failed: ${err.code || 'unknown'}` });
    continue;
  }
  if (!buffer.length) {
    report.failed.push({ key: name, error: 'empty source file' });
    continue;
  }
  const hash = sha256(buffer);

  let exists = false;
  try {
    exists = await storage.exists(name);
  } catch (err) {
    report.failed.push({ key: name, error: `existence check failed: ${err.code || 'unknown'}` });
    continue;
  }

  if (exists) {
    try {
      const remoteHash = await storage.sha256(name);
      if (remoteHash === hash) {
        report.skippedExisting += 1;
        report.items.push({ key: name, size: buffer.length, sha256: hash, status: 'skipped-existing' });
        continue;
      }
      report.mismatched += 1;
      report.items.push({ key: name, size: buffer.length, sha256: hash, status: 'mismatch-kept-source' });
      continue;
    } catch {
      report.mismatched += 1;
      report.items.push({ key: name, size: buffer.length, sha256: hash, status: 'existing-unreadable' });
      continue;
    }
  }

  report.planned += 1;
  if (dryRun) {
    report.items.push({ key: name, size: buffer.length, sha256: hash, status: 'planned' });
    continue;
  }

  try {
    const result = await storage.put(name, buffer, { contentType: undefined });
    if (result.sha256 !== hash) throw new Error('upload hash mismatch');
    const readBack = await storage.getBuffer(name);
    if (sha256(readBack) !== hash) throw new Error('verification hash mismatch');
    report.uploaded += 1;
    report.items.push({ key: name, size: buffer.length, sha256: hash, status: 'uploaded-verified' });
  } catch (err) {
    report.failed.push({ key: name, error: err.code || err.message || 'upload failed' });
  }
}

report.finishedAt = new Date().toISOString();
fs.mkdirSync(REPORT_DIR, { recursive: true });
const reportPath = path.join(REPORT_DIR, `report-${Date.now()}.json`);
fs.writeFileSync(reportPath, JSON.stringify(report, null, 2) + '\n');

console.log(`[storage-migrate] scanned=${report.scanned} planned=${report.planned} uploaded=${report.uploaded} already-present=${report.skippedExisting} mismatch=${report.mismatched} failed=${report.failed.length}`);
console.log(`[storage-migrate] source files were not modified; report: ${path.relative(BACKEND, reportPath)}`);
if (!dryRun && report.failed.length) process.exitCode = 1;
