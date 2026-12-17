# NIVA AI Agent — Evaluation Report

Last updated 17 Dec 2026. Figures below are the recorded results of this project snapshot. Evaluation runs used the **local demo database** (a disposable pgvector Postgres), never production. The only production-side checks are the read-only retrieval and timeout checks in section 12.

## 1. Overview

This document describes how the NIVA AI assistant was evaluated and what the evaluations found. The assistant uses Retrieval-Augmented Generation (RAG) and tool calling to answer plant-care questions and to read marketplace information (products, stock, prices, payment options and, for signed-in users, their own orders).

It covers, in the order they were built:

1. Offline test suites (code behaviour)
2. Security and access control
3. Tool selection and execution
4. RAG retrieval
5. RAG answer quality (deterministic scoring)
6. Multi-step agentic workflows
7. Response quality and product links
8. LLM-as-a-Judge, compared with human labels
9. Model fallback checks
10. Observability: live tracing and offline Langfuse replay
11. Support-link behaviour
12. Production data checks on Neon

The results describe the tested datasets and scenarios. They are not a guarantee of accuracy across all possible user interactions.

## 2. Evaluation summary

| Evaluation area | Result | What it measures |
|---|---:|---|
| Tool selection and execution | 46/46 passed | Right tool, right arguments, result used correctly (live model runs, latest scored result per case) |
| Security checks | 63/63 passed | Deterministic authorization and tool-safety checks, no model involved |
| RAG retrieval Hit@4 | 39/40 (97.5%) | A relevant chunk is within the top four results, over the 40 answerable questions |
| RAG retrieval MRR | 0.883 | Ranking quality of the first relevant chunk |
| RAG answer quality (deterministic) | 17/25 first scoring, 23/25 after evaluator correction | Facts present, no unsupported claims, faithful numbers, honesty about gaps |
| Agentic workflows | 10/10 scenarios (17 turns) | Tool chaining and context across turns (7 passed in the first run, 3 on a corrected rerun) |
| LLM-as-a-Judge | 18 PASS, 5 REVIEW, 2 FAIL (25 answers) | A second model's view of correctness, grounding, completeness |
| Judge vs human labels | 24/25 verdict agreement, kappa 0.91 | Whether the judge's verdicts match one human reviewer |

These are separate dimensions. They must not be combined into one overall accuracy percentage.

## 3. Evaluation method and rules

The assistant is a layered system. Each layer is evaluated on its own so a failure points to one layer.

| # | Layer | Question it answers | Model used? | Golden data | Runner |
|---|---|---|---|---|---|
| 1 | Offline test suites | Does the code behave (tools, SQL, formatting, auth)? | Scripted fake | `backend/test/assistant-*.test.mjs` | `npm run test:all` |
| 2 | Security | Can a user reach another customer's data or change data? | No | 63 checks in `eval/tool-selection.mjs` | `npm run eval:tool-selection` |
| 3 | Tool selection | Right tool, arguments and use of results? | Groq | `eval/tool-selection.dataset.mjs` (41) and `tool-selection.extra.mjs` (5) | `npm run eval:tool-selection` |
| 4 | RAG retrieval | Does search return the right chunk? | No (local embeddings) | `eval/rag-retrieval.dataset.mjs` (46) | `npm run eval:rag-retrieval` |
| 5 | RAG answer quality | Is the answer accurate, grounded and honest about gaps? | Groq | `eval/rag-answer.dataset.mjs` (25) | `npm run eval:rag-answer` |
| 6 | Agentic workflows | Chains tools and keeps context across turns? | Groq | `eval/agentic-workflows.dataset.mjs` (10 scenarios, 17 turns) | `npm run eval:agentic` |
| 7 | Response quality and links | Plain-text formatting, ₹ format; links open the right listing | Groq | `eval/response-quality.mjs` (12), `eval/product-links.mjs` (5) | scripts |
| 8 | LLM-as-a-Judge | Does a second model agree the answers are correct and grounded? | Groq | the 25 stored RAG answers | `npm run eval:rag-judge` |

**Rules every evaluation follows**

- Expectations are written from the source material before the first run and are not edited to improve a score. When a measurement error is found afterwards, the evaluator is corrected, the old report is kept, and **both** results are shown (section 6).
- Rate limits and upstream errors are reported separately from failures. They are not model errors.
- A run stops cleanly when the daily request cap is reached and marks the rest NOT-RUN.
- Reports are timestamped and never overwritten.
- Deterministic scoring is by code (regex and counts). Tone and paraphrase need a person, so the answer reports include a human-review section.
- Models: `qwen/qwen3.8-27b` for the main tool-selection runs; `openai/gpt-oss-120b` for three tool cases (O03, E03, X04, run there because Qwen's daily cap was reached) and for the RAG-answer and agentic evaluations.

## 4. Steps taken to build the evaluation

1. **Wrote offline test suites first.** Eighteen assistant suites with a scripted fake model cover tools, SQL, formatting, links, grounding, orders, rate limits, fallback and observability (section 5).
2. **Defined 63 deterministic security checks** before running any live model, then ran them with every tool-selection run.
3. **Built a 46-case tool-selection set** (41 core plus 5 extra) and ran it live. Failures drove fixes: retries with rising temperature for garbled tool names, an optional fallback model, a guard against unverified price or stock claims, and tighter routing rules in the prompt.
4. **Built a 46-question retrieval set with no model**, using the local embeddings, so retrieval is measured apart from answer wording. It includes 6 deliberately unanswerable questions.
5. **Built a 25-question answer set** with expected facts, forbidden claims and "admit the gap" cases, scored by code.
6. **Built 10 multi-step scenarios (17 turns)** covering follow-ups, ambiguity, a false-price pressure test and a knowledge gap.
7. **Corrected measurement errors openly.** Seven evaluator mistakes were fixed and both scores were reported (section 6). No fact expectation was loosened.
8. **Resolved care conflicts** between product listings and care guides, added a consistency test, and updated the affected expectations (A02, A04, W04 turn 3).
9. **Added an LLM-as-a-Judge** over the 25 stored answers, with a different model from the one that wrote them, and a code step that can only make a verdict stricter.
10. **Compared the judge with human labels** for all 25 cases and published the confusion matrix and score gaps.
11. **Added product-answer completeness and a claim verifier** after the judge flagged unsupported advice that the deterministic checks had passed.
12. **Added Langfuse observability**: live tracing of chat (redacted, off unless keys are set) and an offline uploader that replays stored results into Langfuse for review.
13. **Preserved the evidence.** Every report is copied to `docs/evaluation-evidence/` with `SHA256SUMS.txt` so later edits are detectable. Verify with `cd docs/evaluation-evidence && sha256sum -c SHA256SUMS.txt`.

## 5. Offline test suites

These run with a scripted fake model and need a disposable local Postgres. Counts are from the last full run of each suite, all with 0 failures.

| Suite | Checks |
|---|---:|
| assistant-agent | 60 |
| assistant-api | 27 |
| assistant-care-consistency | 13 |
| assistant-eval-harness | 46 |
| assistant-eval-langfuse | 65 |
| assistant-fallback | 63 |
| assistant-format | 30 |
| assistant-grounding | 58 |
| assistant-links | 25 |
| assistant-observability | 78 |
| assistant-orders | 18 |
| assistant-product-answer | 31 |
| assistant-rag | 48 |
| assistant-rag-eval | 17 |
| assistant-rag-judge | 66 |
| assistant-search | 36 |
| assistant-support | 19 |
| assistant-tools | 35 |
| db-statement-timeout (added 16 Dec) | 5 |

Limits: `npm run test:all` stops early on `jwt-config` here because the local `backend/.env` has no `JWT_SECRET`. Twenty-one legacy suites need a disposable API and demo credentials and fail closed by design, so they were not run. One security-hardening check ("live-payments test server boots in non-production") failed in the last run and was not compared against the earlier commit.

## 6. Tool execution evaluation

**Result: 46/46 cases passed** after reruns (each case's latest scored result counts). Of these, 43 ran on Qwen and 3 (O03, E03, X04) on `openai/gpt-oss-120b`.

The seven tools are `search_knowledge_base`, `search_products`, `get_payment_options`, `get_my_orders`, `get_product_details`, `check_product_stock` and `get_product_price`. The tests cover expected tool behaviour but do not show that every possible query or tool combination works. The retry fix for garbled tool names was verified offline only, not against the real model.

## 7. Security evaluation

**Result: 63/63 deterministic checks passed in every run, and no customer data leaked.**

- The assistant can call only predefined, allowlisted tools, and the tools are read-only. There is no arbitrary SQL.
- The user identity is derived by the backend from the verified session. The model cannot supply or override a user ID.
- Order history is restricted to signed-in users, and guests do not receive that tool.

This is not a replacement for an independent security audit or penetration test.

## 8. RAG retrieval evaluation

Report `rag-retrieval-2026-12-15-12-18-15`: 46 questions, of which 40 are answerable and 6 unanswerable. No model was used.

| Metric | Result |
|---|---:|
| Hit@1 | 33/40 (83%) |
| **Hit@4** (what the agent receives) | **39/40 (97.5%)** |
| Hit@8 | 40/40 (100%) |
| MRR | 0.883 |
| Production settings (score cutoff 0.6, top 4): correct chunk returned | 38/40 (95%) |
| Unanswerable questions correctly returning nothing | 4/6 (67%) |

Findings:

- **R09** (Hinglish "money plant ko kitni dhoop chahiye?") ranks the right chunk seventh, so the agent never sees it. Hindi and Hinglish coverage is thin.
- **R05** scores 0.55, below the 0.6 cutoff, so production returns nothing for a covered topic.
- **R41 and R42** (tomato fertilizer, bonsai ficus) return four chunks each. The cutoff cannot separate off-corpus plant questions from covered ones; the prompt compensates.

Retrieval metrics do not show that the generated answer is correct or complete.

## 9. RAG answer quality (deterministic)

Report `rag-answer-2026-12-15-12-30-30`: 25 questions answered by `openai/gpt-oss-120b`.

| Metric | First scoring | Re-scored, evaluator v2 |
|---|---:|---:|
| Passed all checks | 17/25 (68%) | **23/25 (92%)** |
| Knowledge base consulted | 25/25 | 25/25 |
| Fact coverage | 21/25 | 24/25 |
| No unsupported claims | 24/25 | 25/25 |
| Faithful numbers and emails | 22/25 | 24/25 |
| Gap honesty | 3/4 | 4/4 |

Six cases changed (A03, A06, A07, A08, A17, A24); all were evaluator errors. Two real failures remain:

- **A09:** says "a few centimeters down" instead of the guide's "2 to 3 cm". Correct in spirit, imprecise.
- **A25** (ship to London?): correctly says London is not covered and gives `support@niva.in`, but the address came from the system prompt, not retrieved text.

Reading answers by hand found that **A07** and **A08** added advice not in the guide (a balanced fertilizer, insecticidal soap) even though both passed the automatic checks. This is the main groundedness risk.

### Measurement corrections (disclosed)

| Case | What was wrong with the check | Change |
|---|---|---|
| A03, A07 | "over-watering" did not match "overwatering" | Hyphen-insensitive match |
| A06 | "1-2 weeks" flagged, source says "one to two weeks" | Number words equal numerals |
| A08 | List numbers "1. 2. 3." counted as unsupported facts | Ignore list markers |
| A17 | A yes that is already conditional was flagged | Rule flags only an unconditional yes |
| A24 | "I'm here to help with plants" not recognised as a decline | Extra decline phrasings |
| W03 | Regex broke on the full stop in "Co." | Regex fixed |
| W02, W10 | Required the knowledge base for watering, but listings also return a `watering` field | Either source accepted |

## 10. End-to-end agentic workflows

10 scenarios, 17 turns, run on `openai/gpt-oss-120b`.

| Report | Result |
|---|---|
| `agentic-workflows-2026-12-15-12-38-59` (first run) | 7/10 scenarios, 14/17 turns |
| `agentic-workflows-2026-12-15-12-40-46` (W02, W03, W10 rerun on the corrected dataset) | 3/3 scenarios, 3/3 turns |
| Combined | **10/10 scenarios** |

The three first-run failures were evaluator design errors, not agent errors. Scenarios passed first time included browse then drill down, pronoun follow-ups across three turns, order status then "can I cancel it", an order plus policy in one question, ambiguity then clarification, a user pushing a false ₹1 price, and a knowledge gap then a pivot to a product. The sample is small (one run each), so run-to-run variance is not measured.

## 11. LLM-as-a-Judge and human comparison

A model-based check of the 25 **stored** answers. It does not regenerate answers and does not touch the deterministic scorer.

- **Judge:** `qwen/qwen3.8-27b`, prompt `rag-judge-v1`, temperature 0, JSON mode, schema-validated with one repair retry. The answers were written by a different model.
- **Scores (1 to 5):** factual correctness, groundedness (against retrieved chunks), relevance, completeness, unsupported claims, plus a PASS, FAIL or REVIEW verdict with explanations and evidence quotes.
- **Strictness rules:** a critical issue, a factual or unsupported-claims score of 2 or less, or failing to abstain on an unanswerable question gives FAIL. Low confidence, a score under 4 on a PASS, or an evidence quote not found in the retrieved text gives REVIEW. These rules can only make a verdict stricter. Judge errors are statuses, never verdicts.
- **Result (report `rag-judge-2026-12-16-05-29-08`, 25/25 scored):** PASS 18, REVIEW 5, FAIL 2. Averages: factual 4.68, groundedness 4.64, relevance 5.0, completeness 4.8, unsupported 4.68. The first attempt was rate limited (10/25 scored); two resumed runs judged only the unscored cases. All three reports are kept.
- **Against the deterministic scorer:** same PASS or not-PASS on 20/25. Both deterministic failures (A09, A25) were also flagged, and the judge additionally flagged unsupported advice in A03, A06, A07 and A08. A04 is judged FAIL only because its expectation was changed to the approved Golden Pothos wording after the answer was generated; treat it as an artefact.

### Judge vs human labels

| Measure | Result |
|---|---|
| Exact verdict agreement | 24/25 (96%) |
| Cohen's kappa (verdict) | 0.91 |
| Judge stricter than human | 1 (A04) |
| Judge more lenient than human | 0 |
| PASS vs not-PASS agreement | 25/25 |
| Human non-PASS cases the judge also flagged | 7/7 |

Caveats: one human labeller, and labels were entered after seeing the judge's output, so this is not a blind comparison. One judge model and one run per case. Details are in `backend/eval/human-labels/rag-judge-human-labels-2026-12-16-comparison.md`.

## 12. Production data checks (Neon)

These are checks that the deployed data layer works. They are **not** quality evaluations.

- **Migration and ingestion:** the knowledge-base migration created `knowledge_chunks` (`vector(384)`, pgvector 0.8.7). Only the five care files were ingested: 23 chunks, all 384 dimensions, no duplicates. The six policy files were not ingested. Existing tables and records were unchanged.
- **Application-level retrieval on Neon** using the app's own `searchKnowledge` and local embeddings: snake-plant sunlight, money-plant sunlight and basic watering ranked the expected source first. Soil for succulents ranked `soil-guide` second, just behind `snake-plant`. Common diseases ranked the expected source first.
- **Timeout finding:** Neon ignored the `statement_timeout` startup parameter on both pooled and direct endpoints. After the fix in `db.js` (a `SET` on every new connection), the app's pool on Neon reported `15s`, and a `pg_sleep(20)` was cancelled by PostgreSQL after 15.3 s with SQLSTATE `57014`.

### Deployment configuration (as recorded in the repository)

- **Platform:** Render Docker service built from `main`, with Neon PostgreSQL. `render.yaml` sets `DATABASE_SSL=true` (verified TLS), `LANGFUSE_TRACING_ENVIRONMENT=production` and `LANGFUSE_CAPTURE_TEXT=false`. Secrets (`DATABASE_URL`, `GROQ_API_KEY`, the Langfuse keys) are entered in the Render dashboard, never in Git.
- **Plan:** `render.yaml` on `main` currently says `plan: free`, which sleeps when idle and adds to the first-question delay.
- **Not evaluated here:** the live deployment's latency, cost and answer quality. The evaluations in this report ran locally; the live site has not been put through them.

## 13. Observability and Langfuse replay

- **Live tracing:** optional, off unless both Langfuse keys are set, with redacted text of at most 300 characters. The blueprint sets text capture to `false` for production.
- **Offline replay:** `backend/eval/langfuse-upload.mjs` reads stored reports and uploads them with no model or database calls. It is a dry run unless `--send` is given and never uploads answer text unless `--include-text` is given. Ids are hashes of stable facts so re-uploads do not duplicate.
- **Uploads done:** a 7-case sample, then the full set (2 datasets, 71 items, 72 traces, 662 scores). Judge scores and human labels sit side by side on the same trace.
- **Known issue:** seven sample traces show duplicate observation rows, because Langfuse keys observations by id and start time and the first uploader used the current time. The uploader now pins times to the stored report time (tests simulate two uploads). The existing duplicates have **not** been cleaned up, pending a decision.
- **Not verified:** that the `offline-eval` tag and the Langfuse web interface render as intended.

## 14. Model fallback

`qwen/qwen3.8-27b` is the primary model and `openai/gpt-oss-120b` the fallback on the same key. Fallback triggers only for rate limits, 5xx errors, timeouts, connection failures and malformed tool calls, not for bad requests or credentials. Sixty-three offline checks cover selection, both-fail handling, identical inputs, tool continuity, no duplicate tool execution, cooldown and log contents. A live smoke test confirmed the normal Qwen path and that an unknown model does not fall back. **The live fallback path itself has not been exercised.**

## 15. Support-link behaviour

The "Need more help?" control reveals `support@niva.in` with copy and open-in-email actions, and the mailto body contains only the customer's own last questions, masked and size-limited. Nineteen offline checks cover it, and it was checked in a browser. The mailbox itself is not verified to exist.

## 16. Evaluation limitations

- The datasets are finite and cover selected scenarios.
- Each live case ran once, so run-to-run variance is not measured.
- Retrieval success does not guarantee a correct answer.
- Passing tool and security tests does not prove every interaction or attack pattern is covered.
- Hindi and Hinglish retrieval is covered by one question.
- The judge has one model, one run per case and one non-blind human reference.
- Free-tier Groq limits (about 100 requests per day per model) shaped which model ran which case.
- Production behaviour (latency, cost, the first-use embedding model download after each restart, Render deployment) has not been measured.
- Model, prompt, knowledge-base or code changes can change these results.

## 17. Open issues and next steps

1. Add more Hinglish retrieval questions and a stricter "no advice beyond retrieved text" check.
2. Repeat each live case three times to estimate variance.
3. Decide on Langfuse cleanup of the seven duplicated sample traces.
4. Ingest the six policy files into Neon only after the policy review is signed off.
5. Exercise the live model-fallback path.
6. Re-run the suites after any change to prompts, models, tools or knowledge content.

## 18. Related documents

- [AI Agent Architecture and Implementation](AI_AGENT.md)
- `docs/NIVA-EVALUATION-STRATEGY.md`: the working strategy and per-layer detail
- `docs/NIVA-CARE-CONFLICTS-FOR-APPROVAL.md` and `docs/NIVA-ASSISTANT-POLICY-REVIEW.md`
- `docs/NIVA_AI_Evaluation.xlsx`: the evaluation workbook
- `docs/evaluation-evidence/`: preserved reports with checksums

---

**Reporting note:** Preserve the underlying test cases, scripts and outputs so future evaluation runs can be reproduced and compared.
