# Technical Dependencies

**Owner:** Engineering lead (proposed) · **Audience:** Engineering, release manager, SRE · **Status:** Repository inventory · **Version:** 1.0 / 2026-11-24

## Runtime dependencies

Frontend: React/React DOM, Vite/plugin, lucide, canvas-confetti, Socket.IO client and oxlint. Backend: Express, PostgreSQL `pg`, bcryptjs, jsonwebtoken, CORS, Helmet, Multer, Socket.IO, dotenv, AWS SDK S3, Google GenAI/Hugging Face libraries. Playwright is used for browser E2E; embedded Postgres packages are optional for local development. Exact versions are in the workspace lockfiles.

## External operational dependencies

PostgreSQL service and backup tooling; persistent private object storage for hosted uploads; optional Razorpay, Resend, Leonardo/Hugging Face accounts; production DNS/TLS and hosting; observability endpoint; CI runner/Chromium. No external service connection was verified by this document task.

## Risk controls

Pin/review lockfile changes, run fresh online dependency advisories during release, minimize optional/native production packages, test Node/runtime compatibility, document provider quotas and rotation. `npm audit --offline --omit=dev` reported zero vulnerabilities in the available offline state; treat this as limited evidence, not a current full advisory result.
