#!/usr/bin/env bash
# =====================================================================
#  NIVA — Batch E isolated test run
#
#  What it does:
#    1. generates test credentials in shell memory (never written to a file)
#    2. snapshots the DEVELOPMENT database (read-only)
#    3. creates one disposable database named niva_test_<timestamp>
#    4. provisions it (schema -> seeds -> migrations -> extra catalogs)
#    5. starts a test API on port 4300 pointed at that database
#    6. runs every suite, asserting the isolation guard first each time
#    7. stops the test API, drops ONLY the niva_test_* database
#    8. re-snapshots the development database and proves it is unchanged
#
#  Nothing here ever targets `niva` (development) or port 4000 (dev API):
#  test/isolation-guard.mjs aborts the run before any suite executes.
#
#  Usage:   bash test/run-isolated.sh
# =====================================================================
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
BACKEND="$ROOT/backend"
cd "$BACKEND" || exit 1

STAMP="$(date +%Y%m%d-%H%M%S)"
# Unquoted identifiers only: PostgreSQL needs no quoting and every cleanup
# statement in this harness stays a plain `drop database if exists <name>`.
DB_STAMP="$(date +%Y%m%d%H%M%S)"
TEST_DB="niva_test_${DB_STAMP}"
TEST_API_PORT=4300
# The documented local development instance — used ONLY for the read-only
# before/after snapshot. It is never a test target.
DEV_DB="postgres://niva:niva@127.0.0.1:5433/niva"
DEV_LOG="/tmp/niva-dev.log"
REPORT_DIR="/tmp/niva-batch-e-${STAMP}"
mkdir -p "$REPORT_DIR"

rand() { node -e "process.stdout.write(require('node:crypto').randomBytes($1).toString('$2'))"; }

export DATABASE_URL="postgres://niva:niva@127.0.0.1:5433/${TEST_DB}"
export API_BASE="http://127.0.0.1:${TEST_API_PORT}"
export PORT="${TEST_API_PORT}"
export NODE_ENV="test"
export PAYMENTS_DEMO_MODE="false"
# High enough that the ~40 throwaway signups in one battery never throttle
# each other; login/signup limiters themselves are still asserted by the
# auth suite on its own server with its own tight limits.
export AUTH_SIGNUP_RATE_LIMIT="400"
export JWT_SECRET="$(rand 32 hex)"
export DEMO_ACCOUNT_PASSWORD="$(rand 18 base64url)"
export ADMIN_EMAIL="niva-test-admin@example.com"
export ADMIN_PASSWORD="$(rand 18 base64url)"
# Payment adapter is configured with throwaway test credentials so the
# signature/webhook tests exercise the real Razorpay signing path. Live mode
# stays OFF; no provider HTTP request is made by these suites.
export PAYMENT_PROVIDER="razorpay"
export RAZORPAY_KEY_ID="rzp_test_niva_isolated"
export RAZORPAY_KEY_SECRET="$(rand 24 hex)"
export RAZORPAY_WEBHOOK_SECRET="$(rand 24 hex)"
export APP_PUBLIC_URL="http://127.0.0.1:${TEST_API_PORT}"
# Test-only email outbox: the server process writes messages here and the
# suite reads the token that a real provider would have delivered.
export EMAIL_PROVIDER="file"
export EMAIL_TEST_OUTBOX="$REPORT_DIR/email-outbox.jsonl"
export REQUIRE_EMAIL_VERIFICATION="false"

SERVER_PID=""
declare -a RESULTS=()

log() { printf '\n\033[1m%s\033[0m\n' "$1"; }

guard() {
  node test/isolation-guard.mjs
}

# --------------------------------------------------------------- snapshot
snapshot() { # $1 = connection string, $2 = output file
  node -e '
    const pg = require("pg");
    (async () => {
      const c = new pg.Client({ connectionString: process.argv[1], connectionTimeoutMillis: 8000 });
      await c.connect();
      const t = await c.query("select table_name from information_schema.tables where table_schema = $1 order by table_name", ["public"]);
      const out = {};
      for (const { table_name } of t.rows) {
        const r = await c.query(`select count(*)::int n from "${table_name}"`);
        out[table_name] = r.rows[0].n;
      }
      const p = await c.query("select coalesce(sum(quantity),0)::int n from plants");
      out.__plants_quantity_total = p.rows[0].n;
      const a = await c.query("select email, role from users where role = $1 order by email", ["admin"]);
      out.__admins = a.rows.map((r) => `${r.email}:${r.role}`);
      await c.end();
      require("node:fs").writeFileSync(process.argv[2], JSON.stringify(out, null, 2) + "\n");
    })().catch((e) => { console.error(e.message); process.exit(1); });
  ' "$1" "$2"
}

drop_test_db() {
  node -e '
    const pg = require("pg");
    (async () => {
      const c = new pg.Client({ connectionString: process.argv[1], connectionTimeoutMillis: 8000 });
      await c.connect();
      await c.query(`drop database if exists ${process.argv[2]}`);
      await c.end();
      console.log("  dropped " + process.argv[2]);
    })().catch((e) => { console.error("  drop failed: " + e.message); process.exit(1); });
  ' "postgres://niva:niva@127.0.0.1:5433/postgres" "$TEST_DB"
}

cleanup() {
  if [ -n "$SERVER_PID" ] && kill -0 "$SERVER_PID" 2>/dev/null; then
    kill "$SERVER_PID" 2>/dev/null
    wait "$SERVER_PID" 2>/dev/null
  fi
}
trap cleanup EXIT

# --------------------------------------------------------------- preflight
log "PREFLIGHT"
case "$TEST_DB" in niva_test_*) ;; *) echo "✗ harness bug: bad test db name"; exit 1;; esac
guard || exit 1
echo "  test database : $TEST_DB"
echo "  test API      : $API_BASE"
echo "  report dir    : $REPORT_DIR"

log "DEVELOPMENT DATABASE SNAPSHOT (read-only)"
snapshot "$DEV_DB" "$REPORT_DIR/dev-before.json" || { echo "✗ cannot snapshot development database — stopping"; exit 1; }
echo "  captured $(node -e 'process.stdout.write(String(Object.keys(JSON.parse(require("node:fs").readFileSync(process.argv[1],"utf8"))).length))' "$REPORT_DIR/dev-before.json") tables"

if [ -f "$DEV_LOG" ]; then
  DEV_LOG_BEFORE=$(wc -l < "$DEV_LOG")
else
  DEV_LOG_BEFORE=0
fi

# --------------------------------------------------------------- create + provision
log "CREATE DISPOSABLE DATABASE"
node -e '
  const pg = require("pg");
  (async () => {
    const c = new pg.Client({ connectionString: process.argv[1], connectionTimeoutMillis: 8000 });
    await c.connect();
    await c.query(`create database ${process.argv[2]}`);
    await c.end();
    console.log("  created " + process.argv[2]);
  })().catch((e) => { console.error("✗ create failed: " + e.message); process.exit(1); });
' "postgres://niva:niva@127.0.0.1:5433/postgres" "$TEST_DB" || exit 1

log "PROVISION 1/5 — schema baseline (0001)"
node ../database/migrations/runner.mjs apply --through=0001_schema_baseline --url="$DATABASE_URL" \
  > "$REPORT_DIR/provision-01-schema.log" 2>&1 \
  || { tail -20 "$REPORT_DIR/provision-01-schema.log"; echo "✗ schema baseline failed"; exit 1; }
tail -3 "$REPORT_DIR/provision-01-schema.log"

log "PROVISION 2/5 — base seed (catalog, societies, demo accounts, test admin)"
ENABLE_DEMO_ACCOUNTS=true NODE_ENV=development node ../database/seeds/seed.mjs \
  > "$REPORT_DIR/provision-02-seed.log" 2>&1 \
  || { tail -25 "$REPORT_DIR/provision-02-seed.log"; echo "✗ seed failed"; exit 1; }
grep -cE '✓|•' "$REPORT_DIR/provision-02-seed.log" | sed 's/^/  seed steps ok: /'

log "PROVISION 3/5 — migrations 0002..0010 (vendor services, areas, orders, waitlist, lend, shop categories)"
node ../database/migrations/runner.mjs apply --url="$DATABASE_URL" \
  > "$REPORT_DIR/provision-03-migrations.log" 2>&1 \
  || { tail -25 "$REPORT_DIR/provision-03-migrations.log"; echo "✗ migrations failed"; exit 1; }
grep -E 'applied|pending' "$REPORT_DIR/provision-03-migrations.log" | tail -2 | sed 's/^/  /'

log "PROVISION 4/5 — seeds/pots categories + scarce-stock fixture"
node ../database/seeds/seed-seeds-pots.mjs > "$REPORT_DIR/provision-04-seeds-pots.log" 2>&1 \
  || { tail -20 "$REPORT_DIR/provision-04-seeds-pots.log"; echo "✗ seeds/pots seed failed"; exit 1; }
echo "  seeds/pots: $(grep -c '✓' "$REPORT_DIR/provision-04-seeds-pots.log" || true) rows"
# The extra demo catalog (seed-more-plants) is deliberately NOT run: it
# re-lists the same slug under several vendors, and the slug-based API suites
# (and the product's own slug lookup — see the Batch E bug report) are
# ambiguous when that happens. It is one-off developer demo data, not a
# precondition of any suite.
#
# Fixture instead: exactly one approved, uniquely-slugged plant in the scarce
# band (3–12 units) so checkout-integrity's concurrency scenario has a real
# target. This is the state the development database happens to be in after a
# few order runs, so it is what the suites were written against.
node -e '
  const pg = require("pg");
  (async () => {
    const c = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await c.connect();
    const t = await c.query(`
      select p.id, p.slug, p.quantity
        from plants p join vendors v on v.id = p.vendor_id
       where v.verification_status = $1
         and p.quantity > 12
         and (select count(*) from plants x where x.slug = p.slug) = 1
       order by p.quantity asc limit 1`, ["approved"]);
    if (!t.rows[0]) { console.log("  · no candidate plant for the scarce fixture"); await c.end(); return; }
    // availability is a DB enum (availability_status): 5 units sits in the
    // low_stock band that availabilityForQty defines, never the UI label.
    await c.query("update plants set quantity = 5, availability = $1 where id = $2", ["low_stock", t.rows[0].id]);
    console.log(`  scarce fixture: ${t.rows[0].slug} → 5 units (was ${t.rows[0].quantity})`);
    await c.end();
  })().catch((e) => { console.error("✗ scarce fixture failed: " + e.message); process.exit(1); });
' || exit 1

log "PROVISION 5/6 — ambiguous-slug fixture (two nurseries, one slug)"
# The catalog is multi-vendor and a slug is only an alias, so the identity
# suite needs a slug that genuinely belongs to two approved listings. Both
# rows are new inserts owned by the two lowest-slug approved vendors; no
# existing listing is touched.
node -e '
  const pg = require("pg");
  (async () => {
    const c = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await c.connect();
    const v = await c.query(
      `select id, slug from vendors where verification_status = $1 order by slug limit 2`, ["approved"]);
    if (v.rows.length < 2) { console.error("✗ need two approved vendors for the shared-slug fixture"); process.exit(1); }
    const prices = [701, 902];
    const qtys = [11, 7];
    for (let i = 0; i < 2; i++) {
      await c.query(
        `insert into plants (vendor_id, name, slug, description, price, quantity, availability, rating, reviews_count, attributes)
         values ($1,$2,$3,$4,$5,$6,$7,4.5,3,$8)
         on conflict (vendor_id, slug) do update
           set price = excluded.price, quantity = excluded.quantity, availability = excluded.availability`,
        [v.rows[i].id, `Shared Calathea (${v.rows[i].slug})`, "shared-calathea",
         "Fixture: the same product listed by two nurseries under one slug.",
         prices[i], qtys[i], qtys[i] <= 5 ? "low_stock" : "in_stock", JSON.stringify({})]);
    }
    const n = await c.query("select count(*)::int n from plants where slug = $1", ["shared-calathea"]);
    console.log(`  shared-calathea listings: ${n.rows[0].n} (${v.rows.map(r => r.slug).join(", ")})`);
    await c.end();
  })().catch((e) => { console.error("✗ ambiguous fixture failed: " + e.message); process.exit(1); });
' || exit 1

log "PROVISION 6/6 — fixture verification (read-only)"
node -e '
  const pg = require("pg");
  const checks = [];
  const ok = (name, cond, extra = "") => { checks.push([cond ? "PASS" : "FAIL", name, extra]); };
  (async () => {
    const c = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await c.connect();
    const v = await c.query("select id, verification_status from vendors where slug = $1", ["green-leaf-nursery"]);
    ok("green-leaf-nursery exists and is approved", v.rows[0]?.verification_status === "approved", v.rows[0]?.verification_status || "missing");
    const areas = await c.query("select count(*)::int n from service_areas a join vendors v on v.id = a.vendor_id where v.slug = $1", ["green-leaf-nursery"]);
    ok("demo vendor has 4 service areas", areas.rows[0].n === 4, `got ${areas.rows[0].n}`);
    const svc = await c.query("select service_key, price, service_type, is_active from vendor_services s join vendors v on v.id = s.vendor_id where v.slug = $1 order by price asc", ["green-leaf-nursery"]);
    const cheapest = svc.rows.find((r) => r.is_active);
    ok("cheapest active service is not a home visit (tracking suite precondition)", cheapest && cheapest.service_type !== "home_visit", cheapest ? `${cheapest.service_key}/${cheapest.service_type}` : "none");
    const plant = await c.query("select id, quantity from plants where slug = $1", ["money-plant-golden"]);
    ok("money-plant-golden fixture exists", !!plant.rows[0], "missing");
    const soc = await c.query("select count(*)::int n from societies");
    ok("societies seeded", soc.rows[0].n > 0, `got ${soc.rows[0].n}`);
    const users = await c.query("select count(*)::int n from users where role = $1", ["admin"]);
    ok("test admin provisioned", users.rows[0].n >= 1, `got ${users.rows[0].n}`);
    const cats = await c.query("select count(*)::int n from categories where slug in ($1, $2)", ["seeds", "pots"]);
    ok("seeds + pots categories present", cats.rows[0].n === 2, `got ${cats.rows[0].n}`);
    const mp = await c.query("select count(*)::int n from plants where slug = $1", ["money-plant-golden"]);
    ok("money-plant-golden resolves to exactly one row (slug-lookup precondition)", mp.rows[0].n === 1, `got ${mp.rows[0].n}`);
    const shared = await c.query("select count(*)::int n from plants where slug = $1", ["shared-calathea"]);
    ok("shared-calathea belongs to exactly two listings (ambiguity fixture)", shared.rows[0].n === 2, `got ${shared.rows[0].n}`);
    const scarce = await c.query(`
      select count(*)::int n
        from plants p join vendors v on v.id = p.vendor_id
       where v.verification_status = $1 and p.quantity between 3 and 12
         and (select count(*) from plants x where x.slug = p.slug) = 1`, ["approved"]);
    ok("a scarce (3-12 unit) plant with a unique slug exists", scarce.rows[0].n >= 1, `got ${scarce.rows[0].n}`);
    const inStock = await c.query(`
      select count(*)::int n
        from plants p join vendors v on v.id = p.vendor_id
       where v.verification_status = $1 and p.quantity >= 5
         and (select count(*) from plants x where x.slug = p.slug) = 1`, ["approved"]);
    ok("an in-stock plant with a unique slug exists", inStock.rows[0].n >= 1, `got ${inStock.rows[0].n}`);
    await c.end();
    for (const [s, name, extra] of checks) console.log(`  ${s === "PASS" ? "✓" : "✗"} ${name} ${extra}`);
    process.exit(checks.some((x) => x[0] === "FAIL") ? 1 : 0);
  })().catch((e) => { console.error("✗ fixture check error: " + e.message); process.exit(1); });
' || { echo "✗ fixture verification failed — stopping before any test runs"; exit 1; }

# --------------------------------------------------------------- test API
log "START TEST API ON ${API_BASE}"
node src/index.js > "$REPORT_DIR/api.log" 2>&1 &
SERVER_PID=$!
ready=""
for _ in $(seq 1 60); do
  code=$(curl -s -m 3 -o /dev/null -w '%{http_code}' "$API_BASE/health" || echo 000)
  if [ "$code" = "200" ]; then ready=yes; break; fi
  sleep 1
done
if [ "$ready" != "yes" ]; then
  echo "✗ test API did not become healthy — last log lines:"
  tail -20 "$REPORT_DIR/api.log"
  exit 1
fi
echo "  healthy (pid $SERVER_PID) — $(curl -s -m 3 "$API_BASE/health")"
# Prove the test API is really backed by the disposable database.
node -e '
  const pg = require("pg");
  (async () => {
    const c = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await c.connect();
    const r = await c.query("select current_database() as db");
    console.log("  test API database:", r.rows[0].db);
    await c.end();
  })().catch(() => {});
'

# --------------------------------------------------------------- suites
run_suite() {
  local name="$1"; shift
  printf '\n--- %s\n' "$name"
  if ! guard; then
    RESULTS+=("BLOCKED $name (isolation guard)")
    return 1
  fi
  "$@" > "$REPORT_DIR/$name.log" 2>&1
  local code=$?
  local summary
  summary=$(grep -oE '[0-9]+ passed, [0-9]+ failed|# pass [0-9]+|# fail [0-9]+|=== RESULTS: [0-9]+ passed, [0-9]+ failed|LEND & BORROW CHECK: [0-9]+ passed, [0-9]+ failed|REALTIME \(SOCKET\.IO\) CHECK: [0-9]+ passed, [0-9]+ failed' "$REPORT_DIR/$name.log" | tail -4 | tr '\n' '; ')
  [ -z "$summary" ] && summary="(no summary line; exit $code)"
  if [ $code -eq 0 ]; then
    RESULTS+=("PASS    $name — $summary")
    echo "  ✓ PASS  $summary"
  else
    RESULTS+=("FAIL    $name (exit $code) — $summary")
    echo "  ✗ FAIL (exit $code) — $summary"
    tail -12 "$REPORT_DIR/$name.log" | sed 's/^/      /'
  fi
}

log "SUITE 1 — server-independent unit checks"
run_suite demo-seed-guard node test/demo-seed-guard.test.mjs
run_suite garden-service   node test/garden-service.test.mjs
run_suite storage          node test/storage.test.mjs

log "SUITE 2 — read-only API checks"
run_suite locations-api node test/locations-api.test.mjs
run_suite guest-api     node test/guest-api.test.mjs
run_suite waitlist-api  node test/waitlist-api.test.mjs

log "SUITE 3 — data-integrity checks"
run_suite checkout-integrity node test/checkout-integrity.test.mjs
run_suite order-totals       node test/order-totals.test.mjs
run_suite commerce-finance   node test/commerce-finance.test.mjs
run_suite payment-webhook    node test/payment-webhook.test.mjs

log "SUITE 3a — account verification and password recovery"
run_suite email-recovery     node test/email-recovery.test.mjs

log "SUITE 3a — persistent AI garden generation history"
run_suite garden-history node test/garden-history.test.mjs

log "SUITE 3b — generated image privacy (private serving + signed links)"
run_suite image-privacy node test/image-privacy.test.mjs

log "SUITE 3b — catalog identity + availability mapping (Batch F)"
run_suite catalog-identity    node test/catalog-identity.test.mjs
run_suite availability-mapping node test/availability-mapping.test.mjs

log "SUITE 4 — community + realtime"
run_suite lend-api   node test/lend-api.test.mjs
run_suite lend-socket node test/lend-socket.test.mjs

log "SUITE 5 — auth / orders / services / tracking (credential-gated)"
run_suite auth-security node test/auth-security.test.mjs
run_suite token-revocation node test/token-revocation.test.mjs
run_suite orders-api    node test/orders-api.test.mjs
run_suite services-api  node test/services-api.test.mjs
run_suite tracking-api  node test/tracking-api.test.mjs

log "SUITE 6 — security hardening"
run_suite security-hardening node test/security-hardening.test.mjs

log "SUITE 6b — admin safety + audit trail (Batch H1)"
run_suite admin-safety node test/admin-safety.test.mjs
run_suite admin-audit  node test/admin-audit.test.mjs

log "SUITE 6c — nearby vendor count excludes archived listings (Batch H1.1)"
run_suite archive-nearby node test/archive-nearby.test.mjs

log "SUITE 7 — end-to-end API journey"
run_suite e2e bash e2e_test.sh

log "SUITE 8 — migration runner (self-contained scratch cluster)"
run_suite migration-runner-test node ../database/migrations/runner.test.mjs

# Run the mock-provider integration suite on a fresh API process with no
# Razorpay credentials in its environment. The same disposable test database
# remains in use; COD and real-provider suites above ran under their original
# configuration.
log "SUITE 9 — isolated mock payment demo"
log "RESTART TEST API WITH MOCK PROVIDER"
cleanup
SERVER_PID=""
export PAYMENT_PROVIDER="mock"
export PAYMENTS_LIVE="false"
export PAYMENTS_DEMO_MODE="true"
unset RAZORPAY_KEY_ID RAZORPAY_KEY_SECRET RAZORPAY_WEBHOOK_SECRET PAYMENT_API_BASE
node src/index.js > "$REPORT_DIR/mock-api.log" 2>&1 &
SERVER_PID=$!
ready=""
for _ in $(seq 1 60); do
  code=$(curl -s -m 3 -o /dev/null -w '%{http_code}' "$API_BASE/health" || echo 000)
  if [ "$code" = "200" ]; then ready=yes; break; fi
  sleep 1
done
if [ "$ready" != "yes" ]; then
  echo "✗ mock API did not become healthy — last log lines:"
  tail -20 "$REPORT_DIR/mock-api.log"
  exit 1
fi
run_suite mock-payment-api node test/mock-payment-api.test.mjs

# --------------------------------------------------------------- teardown
log "STOP TEST API"
cleanup
SERVER_PID=""

log "DEVELOPMENT DATABASE SNAPSHOT AFTER (read-only)"
snapshot "$DEV_DB" "$REPORT_DIR/dev-after.json" || { echo "✗ cannot re-snapshot development database"; exit 1; }
if diff -q "$REPORT_DIR/dev-before.json" "$REPORT_DIR/dev-after.json" >/dev/null 2>&1; then
  echo "  ✓ development database is byte-for-byte unchanged (all table counts, plant stock total, admin list)"
  DEV_UNCHANGED=1
else
  echo "  ✗ DEVELOPMENT DATABASE CHANGED:"
  diff "$REPORT_DIR/dev-before.json" "$REPORT_DIR/dev-after.json" | sed 's/^/      /'
  DEV_UNCHANGED=0
fi

log "DEVELOPMENT API TRAFFIC CHECK (:4000)"
# The only reliable check here is whether anything is listening on the
# development API port at all: with no listener, no request from this run can
# have reached it. (The Postgres cluster log is not an API log and is not
# used for this — creating the scratch database writes to it by design.)
if netstat -ano 2>/dev/null | grep -qE '[:.]4000[[:space:]].*LISTENING'; then
  echo "  · something is listening on :4000 (a development API is running)"
  if [ -f "$DEV_LOG" ]; then
    DEV_LOG_AFTER=$(wc -l < "$DEV_LOG")
    NEW=$((DEV_LOG_AFTER - DEV_LOG_BEFORE))
    echo "  · dev log grew by ${NEW} line(s); inspect $DEV_LOG if that is unexpected"
  fi
  echo "  · every suite ran against $API_BASE and was guarded, so this is informational only"
else
  echo "  ✓ nothing is listening on :4000 — the development API cannot have been targeted"
fi

log "DROP DISPOSABLE DATABASE"
drop_test_db
node -e '
  const pg = require("pg");
  (async () => {
    const c = new pg.Client({ connectionString: "postgres://niva:niva@127.0.0.1:5433/postgres" });
    await c.connect();
    const r = await c.query("select datname from pg_database where datname like $1 order by 1", ["niva_test_%"]);
    await c.end();
    console.log("  remaining niva_test_* databases:", r.rows.length ? r.rows.map((x) => x.datname).join(", ") : "none");
  })().catch((e) => console.error(e.message));
'

# --------------------------------------------------------------- report
log "BATCH E RESULTS"
for r in "${RESULTS[@]}"; do echo "  $r"; done
PASS_N=$(printf '%s\n' "${RESULTS[@]}" | grep -c '^PASS' || true)
FAIL_N=$(printf '%s\n' "${RESULTS[@]}" | grep -c '^FAIL' || true)
BLOCK_N=$(printf '%s\n' "${RESULTS[@]}" | grep -c '^BLOCKED' || true)
echo
echo "  suites: ${#RESULTS[@]}  passed: $PASS_N  failed: $FAIL_N  blocked: $BLOCK_N"
echo "  dev database unchanged: $([ "$DEV_UNCHANGED" = 1 ] && echo yes || echo NO)"
echo "  logs: $REPORT_DIR"
[ "$FAIL_N" = 0 ] && [ "$BLOCK_N" = 0 ] && [ "$DEV_UNCHANGED" = 1 ] || exit 1
