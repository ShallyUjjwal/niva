# Data Flow Documentation

**Owner:** Technical product / engineering (proposed) · **Audience:** Engineering, security, QA · **Status:** Current implementation map · **Version:** 1.0 / 2026-11-24

| Flow | Path | Persistence / trust boundary |
|---|---|---|
| Sign-in | Browser → `/api/auth` → bcrypt/JWT → protected API rereads current role/token version | PostgreSQL users; token held client-side; bearer secret must never be logged |
| Browse | React API client → plants/vendors/categories routes → parameterized SQL → JSON | PostgreSQL listing state; static editorial/mock data can coexist in UI |
| Checkout | Cart → authenticated order API → transaction locks/validates rows → orders/items/events/financials → receipt | Server prices and stock authoritative; stable client reference enables retry |
| Payment | API creates provider attempt → provider → signed raw webhook or server fetch → payment/ledger state | External provider boundary; live account/secret acceptance unverified |
| Upload | Browser multipart → MIME/size/magic-byte validation → local/S3 adapter → API streams `/uploads` | Catalog media public path; garden/reference image needs owner-signed expiring capability |
| Services/exchange | Browser → domain API → authorization/state rules → booking or lend data → Socket.IO messages where applicable | PostgreSQL; actor/participant access required |
| AI Garden | Authenticated image and answers → provider adapter → object storage → generation history → signed image URL | Image provider and bucket external; privacy/retention and provider result are unverified |

No event bus, CDC pipeline, or durable async job queue was identified. Define deletion propagation for media and personal data, operational trace IDs and reconciliation across provider/database state before scale.
