#!/bin/bash
# =====================================================================
#  NIVA — end-to-end API test suite.
#  Requires: curl + node (JSON parsing via node, no python needed).
#  Batch E: this suite is isolation-guarded — it only runs against a
#  disposable niva_test_* database and the test API on port 4300.
# =====================================================================

# ---- isolation guard (fails closed, before a single request) ---------------
guard_fail() {
  echo "✗ ISOLATION GUARD: $1" >&2
  echo "  Refusing to run against a non-disposable target. Nothing was executed." >&2
  exit 1
}
[ -n "${API_BASE:-}" ] || guard_fail "API_BASE is not set — there is no fallback to the development API."
[ -n "${DATABASE_URL:-}" ] || guard_fail "DATABASE_URL is not set — there is no fallback to the development database."
case "$API_BASE" in
  http://127.0.0.1:4300|http://localhost:4300) ;;
  http://127.0.0.1:4000*|http://localhost:4000*) guard_fail "API_BASE points at the development API on port 4000." ;;
  *) guard_fail "API_BASE must be http://127.0.0.1:4300 (got ${API_BASE})." ;;
esac
case "$DATABASE_URL" in
  *127.0.0.1:5433/niva_test_*|*localhost:5433/niva_test_*) ;;
  */niva) guard_fail "DATABASE_URL targets the development database niva." ;;
  *:5432/*) guard_fail "DATABASE_URL targets port 5432 (a different, unrelated PostgreSQL instance)." ;;
  *) guard_fail "DATABASE_URL must be postgres://<host>:5433/niva_test_<run>." ;;
esac

echo "✓ isolation guard: API_BASE=$API_BASE, DATABASE_URL database=$(node -e 'process.stdout.write(new URL(process.env.DATABASE_URL).pathname.slice(1))')"

BASE="${API_BASE}"
pass=0
fail=0

# The demo vendor password is deliberately not in the repository: the seed reads
# it from DEMO_ACCOUNT_PASSWORD. Fail fast rather than falling back to a
# published default that would also mask the missing configuration.
if [ -z "${DEMO_ACCOUNT_PASSWORD:-}" ]; then
  echo "✗ DEMO_ACCOUNT_PASSWORD is not set."
  echo "  The cross-vendor check signs in as the seeded demo vendor, whose password"
  echo "  is not stored in the repository. Seed once with the same value, then run:"
  echo "    DEMO_ACCOUNT_PASSWORD=<your password> npm run test:e2e"
  exit 1
fi

# Admin credentials for the vendor-approval step, also absent from the repo.
if [ -z "${ADMIN_PASSWORD:-}" ]; then
  echo "✗ ADMIN_PASSWORD is not set."
  echo "  The suite approves a store through the admin API and the admin password is"
  echo "  not stored in the repository. Provision one, then run:"
  echo "    ADMIN_PASSWORD=<password> DEMO_ACCOUNT_PASSWORD=<password> npm run test:e2e"
  exit 1
fi
ADMIN_EMAIL="${ADMIN_EMAIL:-admin@niva.com}"

# jget '<path>' — extract a value from JSON on stdin, e.g. jget 'user.id'
jget() {
  node -e "
    let raw='';process.stdin.on('data',c=>raw+=c).on('end',()=>{
      try { const d=JSON.parse(raw);
        const v = process.argv[1].split('.').reduce((o,k)=>o==null?o:o[k], d);
        console.log(v===undefined||v===null?'':v);
      } catch { console.log(''); }
    });
  " "$1"
}

check() {
  local desc="$1" expected="$2" actual="$3"
  if [ "$expected" == "$actual" ]; then
    echo "  ✓ $desc"
    pass=$((pass+1))
  else
    echo "  ✗ $desc (expected $expected, got $actual)"
    fail=$((fail+1))
  fi
}

# Unique run-stamp so the suite can be re-run against the same database.
STAMP=$(date +%s)

echo "=== SIGNUP: customer Ananya ==="
R=$(curl -s -w "\n%{http_code}" -X POST $BASE/api/auth/signup -H "Content-Type: application/json" \
  -d "{\"email\":\"ananya.$STAMP@example.com\",\"password\":\"password123\",\"fullName\":\"Ananya Rao\"}")
CODE=$(echo "$R" | tail -1); BODY=$(echo "$R" | sed '$d')
check "signup returns 201" "201" "$CODE"
CUSTOMER_TOKEN=$(echo "$BODY" | jget token)
CUSTOMER_ID=$(echo "$BODY" | jget user.id)

echo "=== LOGIN: correct password ==="
CODE=$(curl -s -o /dev/null -w "%{http_code}" -X POST $BASE/api/auth/login -H "Content-Type: application/json" \
  -d "{\"email\":\"ananya.$STAMP@example.com\",\"password\":\"password123\"}")
check "login returns 200" "200" "$CODE"

echo "=== LOGIN: wrong password ==="
CODE=$(curl -s -o /dev/null -w "%{http_code}" -X POST $BASE/api/auth/login -H "Content-Type: application/json" \
  -d "{\"email\":\"ananya.$STAMP@example.com\",\"password\":\"WRONG\"}")
check "wrong password returns 401" "401" "$CODE"

echo "=== /me without token ==="
CODE=$(curl -s -o /dev/null -w "%{http_code}" $BASE/api/auth/me)
check "unauthenticated /me returns 401" "401" "$CODE"

echo "=== /me with token ==="
BODY=$(curl -s $BASE/api/auth/me -H "Authorization: Bearer $CUSTOMER_TOKEN")
check "authed /me returns correct email" "ananya.$STAMP@example.com" "$(echo "$BODY" | jget email)"

echo "=== VENDOR ONBOARDING: signup + create store ==="
R=$(curl -s -w "\n%{http_code}" -X POST $BASE/api/auth/signup -H "Content-Type: application/json" \
  -d "{\"email\":\"ramesh.$STAMP@example.com\",\"password\":\"password123\",\"fullName\":\"Ramesh Iyer\"}")
VT=$(echo "$R" | sed '$d' | jget token)
R=$(curl -s -w "\n%{http_code}" -X POST $BASE/api/vendors -H "Authorization: Bearer $VT" -H "Content-Type: application/json" \
  -d "{\"businessName\":\"Ramesh Plant Depot $STAMP\",\"phone\":\"+91 98$STAMP\",\"address\":\"Shop 9, Sector 44\",\"area\":\"Sector 44\",\"city\":\"Noida\",\"pincode\":\"201303\",\"latitude\":28.5700,\"longitude\":77.3800,\"deliveryAvailable\":true}")
CODE=$(echo "$R" | tail -1); BODY=$(echo "$R" | sed '$d')
check "vendor store creation returns 201" "201" "$CODE"
VENDOR_SLUG=$(echo "$BODY" | jget slug)
# Becoming a vendor re-issues the JWT with role:'vendor' — persist it
# exactly like the frontend does (src/lib/vendorsApi.js registerVendor).
VT=$(echo "$BODY" | jget token)
check "store response carries refreshed vendor token" "vendor" "$(echo "$VT" | node -e "let raw='';process.stdin.on('data',c=>raw+=c).on('end',()=>{try{console.log(JSON.parse(Buffer.from(raw.trim().split('.')[1],'base64').toString()).role)}catch{console.log('')}})")"

echo "=== second store for same user should fail ==="
CODE=$(curl -s -o /dev/null -w "%{http_code}" -X POST $BASE/api/vendors -H "Authorization: Bearer $VT" -H "Content-Type: application/json" \
  -d "{\"businessName\":\"Ramesh Plant Depot 2\",\"phone\":\"+91 98$STAMP\"}")
check "duplicate store returns 409" "409" "$CODE"

echo "=== PLANT CRUD (owner only) ==="
R=$(curl -s -w "\n%{http_code}" -X POST $BASE/api/my-plants -H "Authorization: Bearer $VT" -H "Content-Type: application/json" \
  -d '{"name":"String of Pearls","price":449,"quantity":15,"description":"Trailing succulent","light":"Bright Indirect Light","watering":"Biweekly","difficulty":"Moderate","size":"Small"}')
CODE=$(echo "$R" | tail -1); BODY=$(echo "$R" | sed '$d')
check "plant creation returns 201" "201" "$CODE"
PLANT_ID=$(echo "$BODY" | jget id)

check "public plant detail shows qty 15" "15" "$(curl -s "$BASE/api/plants/$PLANT_ID" | jget quantity)"

R=$(curl -s -w "\n%{http_code}" -X PATCH $BASE/api/my-plants/$PLANT_ID -H "Authorization: Bearer $VT" -H "Content-Type: application/json" \
  -d '{"price":399,"quantity":20}')
CODE=$(echo "$R" | tail -1)
check "owner edit returns 200" "200" "$CODE"

echo "=== cross-account edit: another vendor tries to edit (should 404) ==="
G=$(curl -s -X POST $BASE/api/auth/login -H "Content-Type: application/json" -d "{\"email\":\"greenleaf@niva.com\",\"password\":\"$DEMO_ACCOUNT_PASSWORD\"}")
GT=$(echo "$G" | jget token)
CODE=$(curl -s -o /dev/null -w "%{http_code}" -X PATCH $BASE/api/my-plants/$PLANT_ID -H "Authorization: Bearer $GT" -H "Content-Type: application/json" -d '{"price":1}')
check "cross-vendor edit returns 404" "404" "$CODE"

echo "=== unverified store hidden from nearby search ==="
R=$(curl -s "$BASE/api/vendors?lat=28.5700&lng=77.3800&radiusKm=10")
COUNT=$(echo "$R" | node -e "let raw='';process.stdin.on('data',c=>raw+=c).on('end',()=>{try{const d=JSON.parse(raw);console.log(d.filter(v=>v.slug==='$VENDOR_SLUG').length)}catch{console.log(0)}})")
check "pending store not in nearby results" "0" "$COUNT"

echo "=== ADMIN: approve the store ==="
A=$(curl -s -X POST $BASE/api/auth/login -H "Content-Type: application/json" -d "{\"email\":\"$ADMIN_EMAIL\",\"password\":\"$ADMIN_PASSWORD\"}")
AT=$(echo "$A" | jget token)
CODE=$(curl -s -o /dev/null -w "%{http_code}" -X PATCH "$BASE/api/admin/vendors/$VENDOR_SLUG/status" -H "Authorization: Bearer $AT" -H "Content-Type: application/json" -d '{"status":"approved"}')
check "admin approval returns 200" "200" "$CODE"

echo "=== NEARBY VENDORS SEARCH (distance ordered) ==="
R=$(curl -s "$BASE/api/vendors?lat=28.5700&lng=77.3800&radiusKm=10")
COUNT=$(echo "$R" | node -e "let raw='';process.stdin.on('data',c=>raw+=c).on('end',()=>{try{const d=JSON.parse(raw);console.log(d.filter(v=>v.slug==='$VENDOR_SLUG').length)}catch{console.log(0)}})")
check "approved store appears in nearby search" "1" "$COUNT"
DIST=$(echo "$R" | node -e "let raw='';process.stdin.on('data',c=>raw+=c).on('end',()=>{try{const d=JSON.parse(raw);const v=d.find(v=>v.slug==='$VENDOR_SLUG');console.log(v?typeof v.distance_km:'')}catch{console.log('')}})")
check "distance is numeric" "number" "$DIST"

echo "=== ENQUIRY: customer contacts vendor ==="
CODE=$(curl -s -o /dev/null -w "%{http_code}" -X POST $BASE/api/enquiries -H "Authorization: Bearer $CUSTOMER_TOKEN" -H "Content-Type: application/json" \
  -d "{\"vendorSlug\":\"$VENDOR_SLUG\",\"message\":\"Do you deliver String of Pearls today?\"}")
check "enquiry submission returns 201" "201" "$CODE"

echo "=== VENDOR DASHBOARD STATS ==="
R=$(curl -s "$BASE/api/vendors/$VENDOR_SLUG/dashboard-stats" -H "Authorization: Bearer $VT")
check "dashboard shows 1 enquiry" "1" "$(echo "$R" | jget enquiries)"
check "dashboard shows 1 total plant" "1" "$(echo "$R" | jget totalPlants)"

echo "=== Customer tries to read vendor's dashboard stats (should 403/404) ==="
CODE=$(curl -s -o /dev/null -w "%{http_code}" "$BASE/api/vendors/$VENDOR_SLUG/dashboard-stats" -H "Authorization: Bearer $CUSTOMER_TOKEN")
if [ "$CODE" == "403" ] || [ "$CODE" == "404" ]; then CODE_OK="403"; else CODE_OK="$CODE"; fi
check "cross-account dashboard access blocked" "403" "$CODE_OK"

echo "=== REVIEW: customer reviews vendor -> rating auto-updates ==="
CODE=$(curl -s -o /dev/null -w "%{http_code}" -X POST $BASE/api/reviews -H "Authorization: Bearer $CUSTOMER_TOKEN" -H "Content-Type: application/json" \
  -d "{\"vendorSlug\":\"$VENDOR_SLUG\",\"rating\":5,\"comment\":\"Beautiful, healthy plants!\"}")
check "review creation returns 201" "201" "$CODE"
R=$(curl -s "$BASE/api/vendors/$VENDOR_SLUG")
check "vendor rating updated to 5 via trigger" "5.0" "$(echo "$R" | jget rating)"

echo "=== ORDER: customer orders the plant ==="
PLANT_ID=$(curl -s "$BASE/api/vendors/$VENDOR_SLUG/plants" | jget 0.id)
# A delivery order must name a REAL society row (deliverySocietyId): the API
# rejects guessed/free-text locations so nothing can be "delivered" to an
# unserved area. The vendor above is in Noida, so use a seeded Noida society.
SOCIETY_ID=$(curl -s "$BASE/api/locations/societies?q=Noida" | jget 0.id)
R=$(curl -s -w "\n%{http_code}" -X POST $BASE/api/orders -H "Authorization: Bearer $CUSTOMER_TOKEN" -H "Content-Type: application/json" \
  -d "{\"items\":[{\"plantId\":\"$PLANT_ID\",\"quantity\":2}],\"deliveryType\":\"delivery\",\"deliveryAddress\":\"Flat 12, Sector 44\",\"deliverySocietyId\":\"$SOCIETY_ID\",\"paymentMethod\":\"cod\"}")
CODE=$(echo "$R" | tail -1); BODY=$(echo "$R" | sed '$d')
check "checkout returns 201" "201" "$CODE"
ORDER_ID=$(echo "$BODY" | jget orders.0.id)
check "order stock decremented to 18" "18" "$(curl -s "$BASE/api/plants/$PLANT_ID" | jget quantity)"

echo "=== vendor sees the order, updates status ==="
CODE=$(curl -s -o /dev/null -w "%{http_code}" -X PATCH "$BASE/api/orders/$ORDER_ID/status" -H "Authorization: Bearer $VT" -H "Content-Type: application/json" -d '{"status":"accepted"}')
check "vendor accepts order returns 200" "200" "$CODE"
CODE=$(curl -s -o /dev/null -w "%{http_code}" -X PATCH "$BASE/api/orders/$ORDER_ID/status" -H "Authorization: Bearer $VT" -H "Content-Type: application/json" -d '{"status":"pending"}')
check "invalid transition returns 409" "409" "$CODE"
CODE=$(curl -s -o /dev/null -w "%{http_code}" -X PATCH "$BASE/api/orders/$ORDER_ID/status" -H "Authorization: Bearer $CUSTOMER_TOKEN" -H "Content-Type: application/json" -d '{"status":"preparing"}')
check "customer cannot set vendor statuses" "403" "$CODE"
CODE=$(curl -s -o /dev/null -w "%{http_code}" -X PATCH "$BASE/api/orders/$ORDER_ID/status" -H "Authorization: Bearer $CUSTOMER_TOKEN" -H "Content-Type: application/json" -d '{"status":"cancelled"}')
check "customer cancels own order returns 200" "200" "$CODE"
check "cancel restocks to 20" "20" "$(curl -s "$BASE/api/plants/$PLANT_ID" | jget quantity)"

echo "=== admin API: customer forbidden ==="
CODE=$(curl -s -o /dev/null -w "%{http_code}" $BASE/api/admin/stats -H "Authorization: Bearer $CUSTOMER_TOKEN")
check "customer blocked from admin API" "403" "$CODE"

echo "=== DELETE plant as owner ==="
CODE=$(curl -s -o /dev/null -w "%{http_code}" -X DELETE $BASE/api/my-plants/$PLANT_ID -H "Authorization: Bearer $VT")
check "owner delete returns 200" "200" "$CODE"

echo "=== GARDEN AI: auth + validation guards ==="
# Relative path on purpose: mingw curl cannot resolve MSYS /tmp paths in -F @file.
GIMG=".garden-e2e-upload.tmp"
printf 'not-a-real-image' > "$GIMG"
CODE=$(curl -s -o /dev/null -w "%{http_code}" -X POST $BASE/api/garden/recreate \
  -F "image=@$GIMG;type=image/jpeg" -F "spaceType=Balcony")
check "unauthenticated garden generation returns 401" "401" "$CODE"
CODE=$(curl -s -o /dev/null -w "%{http_code}" -X POST $BASE/api/garden/recreate -H "Authorization: Bearer $CUSTOMER_TOKEN" \
  -F "image=@$GIMG;type=image/jpeg")
check "garden generation without answers returns 400" "400" "$CODE"
rm -f "$GIMG"

CODE=$(curl -s -o /dev/null -w "%{http_code}" $BASE/api/garden/generations -H "Authorization: Bearer $CUSTOMER_TOKEN")
check "garden history returns 200" "200" "$CODE"
CODE=$(curl -s -o /dev/null -w "%{http_code}" $BASE/api/garden/generations)
check "garden history without token returns 401" "401" "$CODE"

echo ""
echo "=== RESULTS: $pass passed, $fail failed ==="
if [ $fail -eq 0 ]; then
  echo "✅ ALL TESTS PASSED"
  exit 0
else
  echo "❌ SOME TESTS FAILED"
  exit 1
fi
