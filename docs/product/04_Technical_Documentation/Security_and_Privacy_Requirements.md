# Security and Privacy Requirements

**Owner:** Security owner (named owner requires founder input) · **Audience:** Engineering, operations, legal, QA · **Status:** Source controls present; formal review and live validation outstanding · **Version:** 1.0 / 2026-11-24

| ID | Requirement | Current evidence / gap |
|---|---|---|
| SEC-01 | Hash passwords; use strong secret, pinned JWT algorithm/expiry and revocation | bcrypt/JWT, current role/token version lookup; production startup guards |
| SEC-02 | Enforce least privilege and account/vendor/order ownership on every protected route | Middleware and route checks; targeted security/isolation tests exist |
| SEC-03 | Validate inputs, parameterize SQL, constrain upload type/size/content | Express validation patterns, parameterized queries, multer caps and magic bytes |
| SEC-04 | Protect browser/API transport and avoid unsafe framing/script injection | Helmet CSP, HSTS production defaults and CORS allow-list checks in code |
| SEC-05 | Protect private user images and credentials | Signed garden links and server-streamed storage; external bucket unverified |
| SEC-06 | Limit abuse, brute force and resource exhaustion | Rate limits and upload/AI budgets; several limits use in-memory state, not shared |
| PRIV-01 | Define purpose, minimization, consent, retention, export/deletion and incident response | Cookie/consent code and privacy docs exist; complete account lifecycle/legal policy requires review |
| SEC-07 | Review dependencies and production headers against current advisories/configuration | Offline audit in this review reported 0 production vulnerabilities; online current scan not run |

No comprehensive penetration test, privacy impact assessment, legal opinion, live secret audit, or incident drill is claimed. Never store raw passwords, payment credentials, provider tokens, or unnecessary exact location in analytics. Assign a named security/privacy owner before launch.
