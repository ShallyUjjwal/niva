# NIVA

**A hyperlocal plant marketplace.** NIVA connects apartment residents with
trusted nurseries nearby, for plants, pots, seeds, garden services and ideas.

**Live app:** <https://niva-yssi.onrender.com/#/>

> Status: working MVP, not yet launch-ready. See [Project status](#project-status)
> for what is verified and what is still open.

## What NIVA does

| For | What they can do |
|---|---|
| **Customers** | Pick a location and society, browse and search plants, seeds and pots, add to cart, check out with cash on delivery, track and cancel orders, book garden services, save a wishlist, keep a personal garden, post in the community, lend and borrow items with neighbours |
| **Nurseries (vendors)** | Register and get approved, manage listings, photos, prices and stock, accept and fulfil orders, offer garden services, see earnings and payout history |
| **NIVA admins** | Approve or suspend nurseries, oversee orders and customers, moderate the community, record refunds and payouts, review an audit log of admin actions |

Other parts of the product:

- **Build My Garden**: a guided wizard that turns a space and a style into a
  garden plan. AI image generation is built but needs provider keys; without
  them the API answers `503 AI_NOT_CONFIGURED` and the UI shows an honest
  notice.
- **AI plant assistant**: a chat assistant that answers plant-care questions
  from a curated knowledge base (retrieval-augmented generation) and looks up
  live product, price, stock and payment information, plus a signed-in user's
  own orders, through read-only tools. It uses Groq models with a fallback,
  local embeddings and pgvector. Without `GROQ_API_KEY` the endpoint answers
  `AI_NOT_CONFIGURED`. Design: [docs/AI_AGENT.md](docs/AI_AGENT.md). The
  knowledge base currently holds the plant-care documents only; policy
  documents are not ingested yet.
- **Money rules** are enforced on the server: delivery fee, free-delivery
  threshold, order discount, installation fee and a per-vendor commission
  calculated on item value. Ledger entries are immutable and payouts are
  recorded manually by an admin.
- **Realtime**: Socket.IO powers live updates such as neighbour lend and borrow.

## Project status

This README does not claim results that were not observed. The full evidence is
in the documents below.

- Live on Render; **cash on delivery is the only live payment**. Online
  payments via Razorpay are implemented in code (webhook verification, amount
  matching, idempotency, refunds) but switched off and never exercised against
  the live site.
- Many screens sit behind login and were reviewed from code and tests rather
  than driven end to end on the live site.
- Known open items: test nurseries in the live listing, marketing claims that
  have no data behind them, inconsistent cancellation wording, no Terms page,
  email delivery disabled.

| Document | Contents |
|---|---|
| [NIVA_PRD.md](NIVA_PRD.md) | Product requirements: users, features and their status, business rules, KPIs, risks, roadmap |
| [NIVA_Presentation.pdf](NIVA_Presentation.pdf) | 12-slide product overview (PowerPoint copy: [NIVA_Presentation.pptx](NIVA_Presentation.pptx)) |
| [docs/AI_AGENT.md](docs/AI_AGENT.md) | AI assistant architecture, tools, safety limits and model routing |
| [docs/NIVA-AI-EVALUATION-REPORT.md](docs/NIVA-AI-EVALUATION-REPORT.md) | How the assistant was evaluated, the results, and their limits (run locally, not against the live site) |
| [docs/NIVA_AI_Agent_Walkthrough.pptx](docs/NIVA_AI_Agent_Walkthrough.pptx) | 9-slide technical walkthrough of the assistant |
| [docs/](docs) | Deployment, Docker, storage, backup, security and route-map documentation |

## AI plant assistant (agentic RAG)

A chat assistant inside the app. It is an agent: for each question it decides
whether to search the knowledge base, call a tool, or both, then writes an
answer that the backend checks before the user sees it.

| Part | What it does |
|---|---|
| **Retrieval (RAG)** | Plant-care documents are split into chunks, embedded locally with `bge-small-en-v1.5` (384 dimensions) and stored in a pgvector table, `knowledge_chunks`. Questions are matched by cosine similarity (score at least 0.6, top 4). |
| **Tools (read-only)** | `search_knowledge_base`, `search_products`, `get_product_details`, `check_product_stock`, `get_product_price`, `get_payment_options` and, for signed-in users only, `get_my_orders`. No tool can change data and the model gets no SQL access. |
| **Models** | Groq `qwen/qwen3.8-27b`, with `openai/gpt-oss-120b` as a fallback for rate limits, timeouts and server errors. |
| **Answer checks** | A claim verifier compares prices, ratings and seller names with tool results; product answers are completed from tool data; product links are built by the backend. |

Safety: the user identity comes from the verified session, never from the
model; a request is limited to 6 model steps and 6 tool calls; input sizes are
capped; the endpoint is rate limited (30 messages per 10 minutes per account
or IP). Optional Langfuse tracing hashes user ids and is off unless both keys
are set.

Setup in short: set `GROQ_API_KEY` in `backend/.env`, create the table with
`node database/migrations/migrate-knowledge-base.mjs` (needs the pgvector
extension), then ingest the knowledge documents. Without a key the endpoint
answers `503 AI_NOT_CONFIGURED`. The knowledge base currently holds the five
plant-care documents; policy documents (payments, returns, shipping,
cancellation) are not ingested until the policy review is signed off, so those
questions are directed to support.

Evidence, not claims: the evaluation ran locally against a disposable database
(tool cases 46/46, security checks 63/63, retrieval Hit@4 39/40, MRR 0.883,
workflow scenarios 10/10, plus an LLM judge compared with one human reviewer).
These are separate measures on finite test sets, not an accuracy guarantee, and
they were not run against the live site. Details, method and limits:
[docs/NIVA-AI-EVALUATION-REPORT.md](docs/NIVA-AI-EVALUATION-REPORT.md).
Design: [docs/AI_AGENT.md](docs/AI_AGENT.md). The ingestion script, knowledge
documents and evaluation scripts are kept in the development workspace and are
not in this repository yet.

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | React 19, Vite, hash routing, React Context |
| Backend | Node.js 22, Express 5, ES modules |
| Database | PostgreSQL 14+ (`pg` pool); ordered migrations with a checksum ledger |
| AI assistant | Groq (`qwen/qwen3.8-27b`, fallback `openai/gpt-oss-120b`), local `bge-small-en-v1.5` embeddings, pgvector, optional Langfuse tracing |
| Realtime | Socket.IO on the same HTTP server as the API |
| Auth | bcrypt password hashing, HS256 JWTs, server-side token revocation |
| Storage | Local filesystem in development; private S3-compatible bucket in production |
| Payments | Disabled by default; Razorpay adapter available |
| Email | Disabled by default; Resend adapter available |
| Tests | Node test suites, isolated backend harness, Playwright |
| Deployment | Single-origin Docker image on Render; Docker Compose for local integration |

## Repository layout

```text
niva/
├── frontend/        React + Vite single-page app (components, context, lib, test)
├── backend/         Express API (routes, middleware, services, storage, orders, pricing)
├── database/        schema baseline, ordered migrations with runner, seeds
├── docs/            deployment, Docker, storage, security and route documentation
│   └── product/     product and UX documentation
├── e2e/             Playwright browser tests
├── scripts/         release orchestration
├── .github/workflows/ci.yml
├── docker-compose.yml   local four-service stack (postgres, migrate, backend, frontend)
├── render.yaml          production single-origin Render blueprint
├── NIVA_PRD.md          product requirements document
└── package.json         npm workspaces (frontend, backend)
```
