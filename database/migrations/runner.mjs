#!/usr/bin/env node
// =====================================================================
//  NIVA — migration runner with a real ledger
// =====================================================================
//  Replaces "run these nine scripts in this order and remember what you
//  did" with one tracked, repeatable path:
//
//    npm run db:migrate:status    read-only: what is applied / pending / drifted
//    npm run db:migrate -- --dry-run
//                                 print the plan, write nothing
//    npm run db:migrate           apply pending migrations (never re-applies)
//    npm run db:migrate:verify    assert the schema matches expected-schema.mjs
//    npm run db:migrate:baseline -- --through 0009_lend_borrow --confirm
//                                 adopt an existing database WITHOUT running SQL
//
//  Guarantees
//    • A row in public.schema_migrations is written only after the migration
//      succeeded. A failed SQL migration rolls back and records nothing.
//    • Applied migrations are skipped by id, and a changed checksum is a hard
//      error instead of a silent re-run (that is how drift is caught).
//    • Order comes from ./registry.mjs, never from directory listing order.
//    • SQL migrations run inside one transaction. Script migrations cannot
//      (ALTER TYPE ... ADD VALUE), so they are marked transactional=false in
//      the ledger and must remain idempotent — see the files themselves.
//    • Nothing runs automatically at server start. This is an explicit,
//      operator-invoked command.
//    • A database that already has tables but no ledger is NEVER migrated
//      automatically; it must be verified and baselined deliberately.
//
//  Connection: --url=postgres://… or DATABASE_URL (a backend/.env value is
//  honoured when the command runs from backend/). There is no implicit
//  fallback to the embedded development database.
// =====================================================================

import 'dotenv/config';
import pg from 'pg';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { LEDGER_TABLE, MIGRATIONS_DIR, ledgerSql, loadRegistry } from './registry.mjs';
import {
  ARCHIVED_AWARE_FUNCTIONS,
  OPTIONAL_EXTENSIONS,
  REQUIRED_CATEGORIES,
  REQUIRED_COLUMNS,
  REQUIRED_ENUMS,
  REQUIRED_EXTENSIONS,
  REQUIRED_FOREIGN_KEYS,
  REQUIRED_FUNCTIONS,
  REQUIRED_INDEXES,
  REQUIRED_TABLES,
  REQUIRED_TRIGGERS,
} from './expected-schema.mjs';

export const RUNNER_VERSION = '1.0.0';

// ---------------------------------------------------------------------------
// Connection helpers
// ---------------------------------------------------------------------------

/** host/port/database only — never the password. */
export function describeTarget(connectionString) {
  try {
    const u = new URL(connectionString);
    return `${u.hostname}:${u.port || '5432'}/${u.pathname.replace(/^\//, '')} (user ${u.username}, password redacted)`;
  } catch {
    return '(unparseable connection string)';
  }
}

export async function connect(connectionString) {
  const client = new pg.Client({ connectionString });
  await client.connect();
  return client;
}

export async function tableExists(client, table) {
  const { rows } = await client.query(
    `select to_regclass($1) is not null as present`,
    [`public.${table}`],
  );
  return rows[0].present;
}

export async function readLedger(client) {
  if (!(await tableExists(client, 'schema_migrations'))) return null;
  const { rows } = await client.query(
    `select migration_id, filename, checksum, applied_at, duration_ms, transactional, runner_version
       from public.schema_migrations
      order by migration_id`,
  );
  return new Map(rows.map((r) => [r.migration_id, r]));
}

export async function ensureLedger(client) {
  await client.query(ledgerSql());
}

async function recordApplied(client, migration, durationMs) {
  await client.query(
    `insert into public.schema_migrations
       (migration_id, filename, checksum, duration_ms, transactional, runner_version)
     values ($1, $2, $3, $4, $5, $6)`,
    [migration.id, migration.label, migration.checksum, durationMs, migration.transactional, RUNNER_VERSION],
  );
}

// ---------------------------------------------------------------------------
// Apply
// ---------------------------------------------------------------------------

export class MigrationError extends Error {
  constructor(message, { code = 'MIGRATION_FAILED', hint = null } = {}) {
    super(message);
    this.name = 'MigrationError';
    this.code = code;
    this.hint = hint;
  }
}

/**
 * Apply pending migrations in registry order.
 * @returns {Promise<{applied: string[], skipped: string[], pending: string[], dryRun: boolean}>}
 */
export async function applyMigrations(client, migrations, {
  connectionString,
  log = console.log,
  dryRun = false,
  through = null,
} = {}) {
  if (through && !migrations.some((m) => m.id === through)) {
    throw new MigrationError(`Unknown --through migration id: ${through}`, {
      code: 'UNKNOWN_MIGRATION',
      hint: 'Use `npm run db:migrate:status` to see the registry ids.',
    });
  }
  const selected = through
    ? migrations.slice(0, migrations.findIndex((m) => m.id === through) + 1)
    : migrations;

  const ledgerPresent = (await readLedger(client)) !== null;
  const schemaPresent = await tableExists(client, 'users');

  if (!ledgerPresent && schemaPresent && !dryRun) {
    throw new MigrationError(
      'This database already contains the NIVA schema but has no migration ledger. '
      + 'Refusing to run migrations against it.',
      {
        code: 'ADOPTION_REQUIRED',
        hint: 'Verify it, then adopt it explicitly:\n'
          + '  npm run db:migrate:verify\n'
          + '  npm run db:migrate:baseline -- --through <last-applied-id> --confirm\n'
          + 'Baseline records checksums WITHOUT executing anything. See database/README.md.',
      },
    );
  }

  if (dryRun) {
    const appliedRows = ledgerPresent ? await readLedger(client) : new Map();
    log(`\nDRY RUN — ${describeTarget(connectionString)}`);
    log(ledgerPresent ? '' : 'No ledger yet; `db:migrate` would create it.');
    if (!ledgerPresent && schemaPresent) {
      log('! This database already contains the NIVA schema, so a real `db:migrate` would STOP here');
      log('  and ask for an explicit `db:migrate:baseline` adoption. Nothing would be executed.');
    }
    for (const m of selected) {
      const row = appliedRows.get(m.id);
      const state = !row ? 'would apply' : row.checksum === m.checksum ? 'already applied' : 'CHECKSUM MISMATCH';
      log(`  ${m.id.padEnd(30)} ${state}  (${m.kind}${m.transactional ? ', transactional' : ''})`);
    }
    return { applied: [], skipped: [], pending: selected.filter((m) => !appliedRows.has(m.id)).map((m) => m.id), dryRun: true };
  }

  if (!ledgerPresent) {
    await ensureLedger(client);
    log('• created ledger table public.schema_migrations');
  }

  const appliedRows = await readLedger(client);
  const applied = [];
  const skipped = [];

  for (const migration of selected) {
    const row = appliedRows.get(migration.id);
    if (row) {
      if (row.checksum !== migration.checksum) {
        throw new MigrationError(
          `Checksum mismatch for already-applied migration ${migration.id} (${migration.label}).\n`
          + `  ledger:   ${row.checksum}\n  on disk:  ${migration.checksum}\n`
          + `  applied:  ${new Date(row.applied_at).toISOString()}`,
          {
            code: 'CHECKSUM_MISMATCH',
            hint: 'The file changed after it was applied. Restore the file, or add a NEW migration for the change. '
              + 'Never edit an applied migration — existing databases would silently miss the edit.',
          },
        );
      }
      skipped.push(migration.id);
      log(`  · ${migration.id} already applied (${new Date(row.applied_at).toISOString()})`);
      continue;
    }

    log(`\n→ ${migration.id}  ${migration.description || ''}`);
    if (migration.note) log(`  note: ${migration.note}`);
    const startedAt = Date.now();

    if (migration.kind === 'sql') {
      const sql = readFileSync(migration.file, 'utf8');
      await client.query('begin');
      try {
        await client.query(sql);
        await recordApplied(client, migration, Date.now() - startedAt);
        await client.query('commit');
      } catch (err) {
        await client.query('rollback').catch(() => {});
        throw new MigrationError(
          `Migration ${migration.id} failed and was rolled back — nothing was recorded.\n  ${err.message}`,
          { code: 'SQL_MIGRATION_FAILED', hint: 'Fix the migration, then re-run `npm run db:migrate`.' },
        );
      }
    } else {
      const child = spawnSync(process.execPath, [migration.file], {
        cwd: MIGRATIONS_DIR,
        env: { ...process.env, DATABASE_URL: connectionString },
        stdio: 'inherit',
      });
      if (child.error) {
        throw new MigrationError(
          `Migration ${migration.id} could not start: ${child.error.message}`,
          { code: 'SCRIPT_SPAWN_FAILED' },
        );
      }
      if (child.status !== 0) {
        throw new MigrationError(
          `Migration ${migration.id} exited with status ${child.status ?? 'signal ' + child.signal} — nothing was recorded.\n`
          + '  Script migrations are not transactional; they are written to be safely re-runnable. '
          + 'Fix the cause, re-run, and inspect the database if the script wrote anything before failing.',
          { code: 'SCRIPT_MIGRATION_FAILED' },
        );
      }
      await recordApplied(client, migration, Date.now() - startedAt);
    }

    applied.push(migration.id);
    log(`  ✓ recorded ${migration.id}`);
  }

  return { applied, skipped, pending: [], dryRun: false };
}

// ---------------------------------------------------------------------------
// Verify
// ---------------------------------------------------------------------------

const asSet = (rows, key) => new Set(rows.map((r) => r[key]));

/**
 * Read-only assertion that the database matches expected-schema.mjs, and (unless
 * skipLedger) that every registered migration is applied with a matching checksum.
 */
export async function verifySchema(client, { migrations = loadRegistry(), skipLedger = false } = {}) {
  const checks = [];
  const add = (name, status, detail = '') => checks.push({ name, status, detail });

  const { rows: extRows } = await client.query('select extname from pg_extension');
  const extensions = asSet(extRows, 'extname');
  for (const ext of REQUIRED_EXTENSIONS) {
    add(`extension ${ext}`, extensions.has(ext) ? 'PASS' : 'FAIL',
      extensions.has(ext) ? 'installed' : 'missing — required for gen_random_uuid()/trigram search');
  }
  for (const ext of OPTIONAL_EXTENSIONS) {
    add(`extension ${ext}`, extensions.has(ext) ? 'PASS' : 'WARN',
      extensions.has(ext) ? 'installed (exact geo distance)' : 'not installed; haversine fallback is used');
  }

  const { rows: tableRows } = await client.query(
    `select table_name from information_schema.tables where table_schema = 'public'`,
  );
  const tables = asSet(tableRows, 'table_name');
  const missingTables = REQUIRED_TABLES.filter((t) => !tables.has(t));
  add(`required tables (${REQUIRED_TABLES.length})`, missingTables.length ? 'FAIL' : 'PASS',
    missingTables.length ? `missing: ${missingTables.join(', ')}` : 'all present');
  // During `baseline` (skipLedger) the ledger legitimately does not exist yet.
  add('ledger table public.schema_migrations', tables.has('schema_migrations') ? 'PASS' : (skipLedger ? 'WARN' : 'FAIL'),
    tables.has('schema_migrations')
      ? 'present'
      : skipLedger
        ? 'not created yet — baseline will create it'
        : 'missing — run `npm run db:migrate` or baseline this database');

  const { rows: columnRows } = await client.query(
    `select table_name, column_name from information_schema.columns where table_schema = 'public'`,
  );
  const columns = new Set(columnRows.map((r) => `${r.table_name}.${r.column_name}`));
  const missingColumns = REQUIRED_COLUMNS.filter((c) => !columns.has(`${c.table}.${c.column}`))
    .map((c) => `${c.table}.${c.column}`);
  add(`migration-added columns (${REQUIRED_COLUMNS.length})`, missingColumns.length ? 'FAIL' : 'PASS',
    missingColumns.length ? `missing: ${missingColumns.join(', ')}` : 'all present');

  const { rows: enumRows } = await client.query(
    `select t.typname, e.enumlabel
       from pg_type t join pg_enum e on e.enumtypid = t.oid
      where t.typtype = 'e'`,
  );
  const enumLabels = new Map();
  for (const r of enumRows) {
    if (!enumLabels.has(r.typname)) enumLabels.set(r.typname, new Set());
    enumLabels.get(r.typname).add(r.enumlabel);
  }
  for (const [typeName, required] of Object.entries(REQUIRED_ENUMS)) {
    const present = enumLabels.get(typeName);
    if (!present) {
      add(`enum ${typeName}`, 'FAIL', 'type missing');
      continue;
    }
    const missing = required.filter((v) => !present.has(v));
    add(`enum ${typeName}`, missing.length ? 'FAIL' : 'PASS',
      missing.length ? `missing values: ${missing.join(', ')}` : `${required.length} values present`);
  }

  const { rows: indexRows } = await client.query(
    `select indexname from pg_indexes where schemaname = 'public'`,
  );
  const indexes = asSet(indexRows, 'indexname');
  const missingIndexes = REQUIRED_INDEXES.filter((i) => !indexes.has(i));
  add(`required indexes (${REQUIRED_INDEXES.length})`, missingIndexes.length ? 'FAIL' : 'PASS',
    missingIndexes.length ? `missing: ${missingIndexes.join(', ')}` : 'all present');

  const { rows: fkRows } = await client.query(
    `select conrelid::regclass::text as tbl, pg_get_constraintdef(oid) as def
       from pg_constraint
      where contype = 'f'
        and connamespace = 'public'::regnamespace`,
  );
  const fks = new Set();
  for (const r of fkRows) {
    const match = /FOREIGN KEY \(([^)]+)\) REFERENCES ([\w."]+)\(([^)]+)\)/.exec(r.def);
    if (!match) continue;
    const tbl = r.tbl.replace(/^public\./, '').replace(/"/g, '');
    const cols = match[1].replace(/"/g, '');
    const refTable = match[2].replace(/^public\./, '').replace(/"/g, '');
    const refCols = match[3].replace(/"/g, '');
    fks.add(`${tbl}.${cols}->${refTable}.${refCols}`);
  }
  const missingFks = REQUIRED_FOREIGN_KEYS.filter((fk) =>
    !fks.has(`${fk.table}.${fk.column}->${fk.refTable}.${fk.refColumn}`),
  ).map((fk) => `${fk.table}.${fk.column} → ${fk.refTable}.${fk.refColumn}`);
  add(`foreign keys (${REQUIRED_FOREIGN_KEYS.length})`, missingFks.length ? 'FAIL' : 'PASS',
    missingFks.length ? `missing: ${missingFks.join(', ')}` : 'all relationships present');

  const { rows: fnRows } = await client.query(
    `select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'`,
  );
  const functions = asSet(fnRows, 'proname');
  const missingFunctions = REQUIRED_FUNCTIONS.filter((f) => !functions.has(f));
  add(`functions (${REQUIRED_FUNCTIONS.length})`, missingFunctions.length ? 'FAIL' : 'PASS',
    missingFunctions.length ? `missing: ${missingFunctions.join(', ')}` : 'all present');

  // A function can exist with a stale body (e.g. one that still counts
  // archived listings), which the name check above cannot see.
  const { rows: bodyRows } = await client.query(
    `select p.proname as name, pg_get_functiondef(p.oid) as def
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public'
        and p.proname = any($1::text[])`,
    [ARCHIVED_AWARE_FUNCTIONS.map((f) => f.name)],
  );
  const bodies = new Map(bodyRows.map((r) => [r.name, r.def]));
  const staleBodies = [];
  for (const fn of ARCHIVED_AWARE_FUNCTIONS) {
    const def = bodies.get(fn.name);
    if (!def) staleBodies.push(`${fn.name} (missing)`);
    else if (!fn.requires.every((frag) => def.includes(frag))) staleBodies.push(`${fn.name} (body not archived-aware)`);
  }
  add(`archived-aware functions (${ARCHIVED_AWARE_FUNCTIONS.length})`, staleBodies.length ? 'FAIL' : 'PASS',
    staleBodies.length ? `stale: ${staleBodies.join(', ')}` : 'both bodies hide archived listings');

  const { rows: triggerRows } = await client.query('select tgname from pg_trigger where not tgisinternal');
  const triggers = asSet(triggerRows, 'tgname');
  const missingTriggers = REQUIRED_TRIGGERS.filter((t) => !triggers.has(t));
  add(`triggers (${REQUIRED_TRIGGERS.length})`, missingTriggers.length ? 'FAIL' : 'PASS',
    missingTriggers.length ? `missing: ${missingTriggers.join(', ')}` : 'all present');

  if (tables.has('categories')) {
    const { rows: catRows } = await client.query('select slug from public.categories');
    const slugs = catRows.map((r) => r.slug);
    const missing = REQUIRED_CATEGORIES.filter((c) => !slugs.includes(c));
    const dupes = slugs.filter((s, i) => slugs.indexOf(s) !== i);
    const extra = slugs.filter((s) => !REQUIRED_CATEGORIES.includes(s));
    const ok = missing.length === 0 && dupes.length === 0;
    add(`shop categories (${REQUIRED_CATEGORIES.length})`, ok ? 'PASS' : 'FAIL',
      ok
        ? `${slugs.length} rows, no duplicates${extra.length ? `, extra: ${extra.join(', ')}` : ''}`
        : `missing: ${missing.join(', ') || 'none'}${dupes.length ? `, duplicates: ${[...new Set(dupes)].join(', ')}` : ''}`);
  } else {
    add('shop categories', 'FAIL', 'categories table missing');
  }

  if (!skipLedger) {
    const ledger = await readLedger(client);
    if (!ledger) {
      add('migration ledger coverage', 'FAIL', 'no schema_migrations table');
    } else {
      const notApplied = migrations.filter((m) => !ledger.has(m.id)).map((m) => m.id);
      const drifted = migrations
        .filter((m) => ledger.has(m.id) && ledger.get(m.id).checksum !== m.checksum)
        .map((m) => m.id);
      const unknown = [...ledger.keys()].filter((id) => !migrations.some((m) => m.id === id));
      const ok = !notApplied.length && !drifted.length && !unknown.length;
      add('migration ledger coverage', ok ? 'PASS' : 'FAIL',
        ok
          ? `${migrations.length} migrations applied with matching checksums`
          : [
              notApplied.length ? `not applied: ${notApplied.join(', ')}` : null,
              drifted.length ? `checksum drift: ${drifted.join(', ')}` : null,
              unknown.length ? `ledger has unknown ids: ${unknown.join(', ')}` : null,
            ].filter(Boolean).join('; '));
    }
  }

  const failed = checks.filter((c) => c.status === 'FAIL').length;
  const warned = checks.filter((c) => c.status === 'WARN').length;
  return { checks, failed, warned, ok: failed === 0 };
}

// ---------------------------------------------------------------------------
// Baseline (adopt an existing database without executing anything)
// ---------------------------------------------------------------------------

export async function baseline(client, migrations, { through = null, confirm = false, log = console.log } = {}) {
  if (!confirm) {
    throw new MigrationError('baseline rewrites migration history and requires --confirm.', {
      code: 'CONFIRM_REQUIRED',
      hint: 'It records checksums only; it does not run or change schema. Re-run with --confirm once you have reviewed the plan.',
    });
  }
  if (!(await tableExists(client, 'users'))) {
    throw new MigrationError('This database does not look like NIVA — `users` is missing. Use `db:migrate` for a fresh database.', {
      code: 'NOT_NIVA_DATABASE',
    });
  }

  const existing = await readLedger(client);
  if (existing && existing.size > 0) {
    throw new MigrationError(`The ledger already has ${existing.size} row(s); baseline is only for an unadopted database.`, {
      code: 'ALREADY_BASELINED',
    });
  }

  // Adoption is only allowed when the schema actually matches the migration
  // list, so a half-migrated database can never be marked "done".
  const verification = await verifySchema(client, { migrations, skipLedger: true });
  if (!verification.ok) {
    const failures = verification.checks.filter((c) => c.status === 'FAIL');
    throw new MigrationError(
      'Refusing to baseline: the database does not match the expected schema.\n'
      + failures.map((f) => `  ✗ ${f.name}: ${f.detail}`).join('\n'),
      { code: 'SCHEMA_MISMATCH', hint: 'Apply the missing migration(s) manually first, then re-run baseline.' },
    );
  }

  const selected = through
    ? migrations.slice(0, migrations.findIndex((m) => m.id === through) + 1)
    : migrations;
  if (through && !migrations.some((m) => m.id === through)) {
    throw new MigrationError(`Unknown --through migration id: ${through}`, { code: 'UNKNOWN_MIGRATION' });
  }

  await ensureLedger(client);
  log(`\nBaselining ${selected.length} migration(s) as already applied (no SQL executed):`);
  for (const migration of selected) {
    await client.query(
      `insert into public.schema_migrations
         (migration_id, filename, checksum, duration_ms, transactional, runner_version)
       values ($1, $2, $3, null, $4, $5)`,
      [migration.id, migration.label, migration.checksum, migration.transactional, RUNNER_VERSION],
    );
    log(`  + ${migration.id}  ${migration.checksum.slice(0, 12)}…`);
  }
  return { baselined: selected.map((m) => m.id) };
}

// ---------------------------------------------------------------------------
// Status
// ---------------------------------------------------------------------------

export async function migrationStatus(client, migrations) {
  const schemaPresent = await tableExists(client, 'users');
  const ledger = await readLedger(client);
  const rows = migrations.map((m) => {
    const row = ledger?.get(m.id);
    if (!row) return { id: m.id, state: 'PENDING', appliedAt: null, checksum: m.checksum };
    const state = row.checksum === m.checksum ? 'APPLIED' : 'DRIFT';
    return { id: m.id, state, appliedAt: row.applied_at, checksum: row.checksum };
  });
  const unknown = ledger ? [...ledger.keys()].filter((id) => !migrations.some((m) => m.id === id)) : [];
  return { schemaPresent, ledgerPresent: Boolean(ledger), rows, unknown };
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

function parseArgs(argv) {
  const args = { command: argv[0] ?? 'status', url: null, through: null, confirm: false, dryRun: false, skipLedger: false };
  for (const arg of argv.slice(1)) {
    if (arg === '--confirm') args.confirm = true;
    else if (arg === '--dry-run') args.dryRun = true;
    else if (arg.startsWith('--url=')) args.url = arg.slice('--url='.length);
    else if (arg.startsWith('--through=')) args.through = arg.slice('--through='.length);
    else if (arg === '--help' || arg === '-h') args.help = true;
    else throw new MigrationError(`Unknown argument: ${arg}`, { code: 'BAD_ARGS' });
  }
  return args;
}

const USAGE = `NIVA migration runner

  node database/migrations/runner.mjs status [--url=…]
      Read-only: applied / pending / drifted migrations.

  node database/migrations/runner.mjs apply [--dry-run] [--through=<id>] [--url=…]
      Apply pending migrations in registry order. Never re-applies, never resets.

  node database/migrations/runner.mjs verify [--url=…]
      Assert tables, enums, columns, indexes, foreign keys, functions, triggers,
      categories and ledger coverage. Exit code 1 on any FAIL.

  node database/migrations/runner.mjs baseline [--through=<id>] --confirm [--url=…]
      Adopt an existing, verified database by recording checksums only.

  Connection: --url=… or DATABASE_URL. Defaults to neither — never the embedded dev DB.
  From backend/, \`npm run db:migrate\`, \`db:migrate:status\`, \`db:migrate:verify\`,
  \`db:migrate:baseline\` wrap these commands.`;

export async function runCli(argv = process.argv.slice(2), log = console.log) {
  const args = parseArgs(argv);
  if (args.help) {
    log(USAGE);
    return 0;
  }

  const connectionString = args.url || process.env.DATABASE_URL || '';
  if (!connectionString) {
    console.error('✗ No database target. Pass --url=postgres://… or set DATABASE_URL.');
    console.error('  (The embedded development database is never used implicitly by this runner.)');
    return 2;
  }

  const migrations = loadRegistry();
  const client = await connect(connectionString);

  try {
    log(`\nNIVA migrations — ${args.command}`);
    log(`target: ${describeTarget(connectionString)}`);
    log(`runner: ${RUNNER_VERSION} · registry: ${migrations.length} migrations\n`);

    if (args.command === 'status') {
      const status = await migrationStatus(client, migrations);
      if (!status.ledgerPresent) {
        log('No ledger table — this database has not been migrated by this runner.');
        if (status.schemaPresent) {
          log('It DOES contain the NIVA schema. Adopt it deliberately:');
          log('  npm run db:migrate:verify');
          log('  npm run db:migrate:baseline -- --through <last-id> --confirm');
        }
      }
      for (const row of status.rows) {
        const when = row.appliedAt ? new Date(row.appliedAt).toISOString() : '—';
        log(`  ${row.state.padEnd(8)} ${row.id.padEnd(30)} ${when}`);
      }
      for (const id of status.unknown) log(`  UNKNOWN  ${id}  (in ledger, not in registry)`);
      const pending = status.rows.filter((r) => r.state === 'PENDING').length;
      const drift = status.rows.filter((r) => r.state === 'DRIFT').length;
      log(`\n${status.rows.length - pending - drift} applied · ${pending} pending · ${drift} drifted · ${status.unknown.length} unknown`);
      return 0;
    }

    if (args.command === 'apply') {
      const result = await applyMigrations(client, migrations, {
        connectionString,
        log,
        dryRun: args.dryRun,
        through: args.through,
      });
      if (result.dryRun) {
        log(`\nDry run — ${result.pending.length} migration(s) pending, nothing written.`);
      } else {
        log(`\n✓ Done — ${result.applied.length} applied, ${result.skipped.length} already applied, 0 failed.`);
      }
      return 0;
    }

    if (args.command === 'verify') {
      const result = await verifySchema(client, { migrations });
      for (const check of result.checks) {
        const mark = check.status === 'PASS' ? '✓' : check.status === 'WARN' ? '!' : '✗';
        log(`  ${mark} ${check.name.padEnd(38)} ${check.status.padEnd(4)} ${check.detail}`);
      }
      log(`\n${result.checks.length > 0 ? '' : ''}${result.checks.filter((c) => c.status === 'PASS').length} passed · `
        + `${result.warned} warning(s) · ${result.failed} failed`);
      return result.ok ? 0 : 1;
    }

    if (args.command === 'baseline') {
      const result = await baseline(client, migrations, {
        through: args.through,
        confirm: args.confirm,
        log,
      });
      log(`\n✓ Baselined ${result.baselined.length} migration(s). Nothing was executed or deleted.`);
      return 0;
    }

    log(USAGE);
    console.error(`✗ Unknown command: ${args.command}`);
    return 2;
  } finally {
    await client.end().catch(() => {});
  }
}

const invokedDirectly = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (invokedDirectly) {
  runCli()
    .then((code) => process.exit(code))
    .catch((err) => {
      console.error(`\n✗ ${err.message}`);
      if (err.hint) console.error(`\n${err.hint}`);
      process.exit(1);
    });
}
