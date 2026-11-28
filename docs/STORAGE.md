# NIVA image storage

**Status:** local adapter verified; S3 adapter unit-tested against a fake. **No real bucket has been provisioned or tested.** Do not claim cloud storage works until the upload test in this document passes.

## Architecture

All image persistence goes through one adapter interface
(`backend/src/storage/`):

| Operation | Meaning |
| --- | --- |
| `put(key, buffer, {contentType})` | store an object, return `{size, sha256}` |
| `getBuffer(key)` / `getStream(key)` | read the object |
| `exists(key)` | existence check |
| `delete(key)` | delete (idempotent) |
| `sha256(key)` | hash of the stored object |
| `validateObjectKey` | flat, random, image-extension-only key check |

Adapters: **local** (default, `UPLOAD_DIR`) and **S3-compatible** (private
bucket). Routes, garden services and the migration utility never import an SDK
directly.

Objects are referenced in the database as `/uploads/<key>` in both modes, so
switching storage drivers requires **no schema or data change**. Keys are
generated server-side from random bytes; client filenames are never used.

The S3 adapter uses `PutObject`, `GetObject`, `HeadObject` and `DeleteObject`.
It does **not** set an ACL, does **not** generate public URLs, and does **not**
require bucket CORS.

## Privacy model

- `garden-*` — AI-generated designs — private.
- `gardenref-*` — customer reference photos — private.
- everything else (catalog/vendor imagery) — public-read *through the API*, not through the bucket.

The `/uploads/:name` route streams bytes from the adapter. Private objects
require a short-lived HMAC capability (`?exp=&uid=&sig=`, 1 hour) that the API
issues only for rows owned by the requesting user. The bucket is never public
and needs **no CORS rule** because browsers never talk to it directly.

## Environment

```bash
STORAGE_DRIVER=local            # local | s3
UPLOAD_DIR=/tmp/niva-uploads    # local driver only; ephemeral in a container

# s3 driver
S3_BUCKET=niva-images-private
S3_REGION=auto                  # R2: auto; AWS: your region
S3_ENDPOINT=https://<account>.r2.cloudflarestorage.com   # omit for AWS
S3_FORCE_PATH_STYLE=false
S3_ACCESS_KEY_ID=...            # server-side secret
S3_SECRET_ACCESS_KEY=...        # server-side secret

# optional: separate key for image links (falls back to JWT_SECRET)
GARDEN_IMAGE_SIGNING_SECRET=...
```

`S3_BUCKET` is the only value the adapter strictly requires at construction;
without credentials the AWS SDK may fall back to an instance role, which is not
the intended Render setup. Set an explicit least-privilege key.

## Creating the bucket (private)

### AWS S3

1. S3 → **Create bucket** → choose a region close to Render.
2. Block **all** public access.
3. Disable ACLs (Bucket owner enforced).
4. Enable default encryption (SSE-S3 or SSE-KMS).
5. Create an IAM user/role for NIVA; do not use the root account.
6. Attach the policy below, scoped to this bucket.
7. Create an access key and store it in the Render secret panel.

`S3_REGION` = your bucket region. `S3_ENDPOINT` may be omitted (the SDK uses the
regional endpoint) or set to `https://s3.<region>.amazonaws.com`.

### Cloudflare R2

1. R2 → **Create bucket** → private (do not attach a public custom domain).
2. Create an R2 API token with **Object Read & Write** limited to this bucket.
3. Record the Access Key ID and Secret Access Key.
4. `S3_REGION=auto`; `S3_ENDPOINT=https://<account-id>.r2.cloudflarestorage.com`;
   `S3_FORCE_PATH_STYLE=false`.

### MinIO / Backblaze B2

Use the provider’s S3 endpoint, region and a bucket-scoped key. Some MinIO
deployments require `S3_FORCE_PATH_STYLE=true`; try `false` first and change only
if path-style is required.

### Minimal credential policy

```json
{
  "Version": "2012-10-17",
  "Statement": [{
    "Effect": "Allow",
    "Action": ["s3:PutObject", "s3:GetObject", "s3:DeleteObject"],
    "Resource": "arn:aws:s3:::niva-images-private/*"
  }]
}
```

`HeadObject` is authorized by `GetObject`. No `ListBucket`, no bucket-policy
write, no `s3:*`. If your provider requires a separate `HeadObject` action,
add only that action; do not broaden to `s3:*`.

## Bucket settings

| Setting | Required |
|---|---|
| Public access | **Blocked** (no public bucket policy, no public custom domain) |
| Object ACLs | Do not grant `public-read`; ACLs disabled where possible |
| Encryption | Enabled (SSE-S3/provider-managed or SSE-KMS) |
| CORS | Not required; the browser never calls the bucket |
| Versioning | Recommended for recovery |
| Lifecycle | Expire incomplete multipart uploads after 1 day; do **not** auto-expire images |
| Region | Same broad region as Render for latency; must match `S3_REGION` |
| Credentials | Bucket-scoped key with only Put/Get/Delete |

## Upload testing (required before claiming success)

The adapter has not been tested against a real bucket. Run this against the
deployed API after setting the S3 variables:

1. Sign in as an approved vendor and obtain a token (or use the browser’s
   Network tab to copy the Bearer token for a manual test; do not paste it into
   a shared terminal or chat).
2. Upload a small PNG/JPEG through the vendor product-image UI, or:

```bash
BASE='https://<render-service>.onrender.com'
curl -fsS -X POST "$BASE/api/uploads/plant" \
  -H "Authorization: Bearer <token>" \
  -F "image=@/path/to/test.png"
```

Expected: `201` with `{"ok":true,"url":"/uploads/<key>"}`.

3. Read it back through the API:

```bash
curl -fsS -o /tmp/niva-test.png -w '%{http_code}\n' "$BASE/uploads/<key>"
```

Expected: `200` and a valid image.

4. Prove it is in the bucket, not the container:

```bash
aws s3api head-object --bucket <bucket> --key <key> --region <region>
```

Expected: object metadata (`ContentType: image/png`, size matching). For R2,
use the S3-compatible endpoint/credentials. If `head-object` is denied, the key
lacks `GetObject`/`HeadObject`; fix the policy, do not make the bucket public.

5. Redeploy/restart Render and read the same URL again. It must still return
   `200`; this proves the object is not relying on the ephemeral filesystem.

6. Test a private garden image if AI is configured: an unsigned request must
   return `403`; the owner’s signed link must return `200`; another account must
   be denied.

If any step fails, report storage as **not verified**. Do not infer success from
a green `/health` check; health does not probe storage.

## Image delivery strategy

- The browser always requests `/uploads/<key>` on the API origin.
- The API reads from local disk or S3 and streams the bytes.
- Public catalog images are served with an image content type and `nosniff`.
- Private images require the HMAC capability; the bucket is never exposed.
- No CDN is configured. Vercel’s CDN does not proxy `/uploads`; those requests
  go to Render. Add a CDN later only with a signed-URL design for private
  objects.

## Migration from local disk

```bash
# 1. Inventory only (default; writes a report, changes nothing)
node backend/scripts/migrate-storage.mjs --dry-run

# 2. Apply (requires STORAGE_DRIVER=s3; copies + verifies SHA-256)
STORAGE_DRIVER=s3 S3_BUCKET=... node backend/scripts/migrate-storage.mjs --apply
```

- Dry-run is the default and is read-only.
- Existing identical objects are skipped, so an interrupted run resumes safely.
- Source files are **never deleted or modified**; keep the local directory as a
  rollback copy until the deployment has been verified.
- Reports land in `backend/.storage-migration/` (git-ignored).
- Since keys are unchanged, no database updates are needed.
- Do not run `--apply` during a migration window without explicit approval.

## Lifecycle, backup and rotation

- **Lifecycle:** expire incomplete multipart uploads after 1 day. Do not expire
  image objects automatically — deleted generations are removed synchronously
  by the API.
- **Backup:** enable bucket versioning and replicate to a second bucket/region,
  or snapshot on the same schedule as PostgreSQL. Local disk keeps the source
  copy until the migration is signed off.
- **Retention:** images referenced by a deleted generation are removed when no
  surviving row references them; there is no background sweeper yet, so a
  rare orphan (crash between DB delete and object delete) must be handled by a
  periodic reconciliation job (not implemented).
- **Rotation:** create a new access key, deploy it, verify upload/read, then
  disable the old one. Rotating `GARDEN_IMAGE_SIGNING_SECRET` invalidates
  outstanding image links only (sessions stay valid).

## Operational checks

- `GET /health` does not probe storage; a storage outage surfaces as 503 on
  upload/read, never as a 500 with provider details.
- API responses and logs never include bucket names, endpoints, credentials or
  stored paths beyond the public `/uploads/<key>` reference.
- A missing object returns 404; a provider/permission failure returns a generic
  503. Check Render logs and the bucket policy, not the browser error alone.
