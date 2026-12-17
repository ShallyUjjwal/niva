# NIVA AI Agent — Architecture & Implementation

## 1. Overview

NIVA's AI assistant is designed to help users with plant-care questions and marketplace tasks. It combines retrieval-augmented generation (RAG) with backend-controlled tool calling.

The assistant uses the knowledge base for relevant guidance and read-only application tools for current product, payment, stock, price and authenticated order information. Access to user-specific information is enforced by the backend.

## 2. System Architecture

```mermaid
flowchart TD
    U[User / NIVA frontend] --> API[Express assistant API]
    API --> AG[Agent orchestration]
    AG --> LLM[Groq LLM provider]
    AG --> TOOLS[Allowlisted read-only tools]
    TOOLS --> DB[(PostgreSQL / Neon)]
    AG --> RAG[Knowledge retrieval]
    RAG --> EMB[Query embeddings]
    EMB --> KB[(pgvector knowledge_chunks)]
    RAG --> AG
    AG --> OBS[Langfuse tracing]
    AG --> API
    API --> U
```

## 3. Technology Stack

| Layer | Implementation |
|---|---|
| Frontend | React |
| Backend API | Node.js and Express 5 |
| Database | PostgreSQL / Neon |
| Vector search | pgvector |
| Embeddings | Local Hugging Face Transformers, ONNX runtime |
| Embedding model | BAAI/bge-small-en-v1.5 (384 dimensions) |
| LLM provider | Groq |
| Primary model | `qwen/qwen3.8-27b` |
| Fallback model | `openai/gpt-oss-120b` |
| Observability | Langfuse |

## 4. RAG Pipeline

1. Curated plant-care content is ingested into the `knowledge_chunks` table.
2. Content is split into chunks and embedded as 384-dimensional vectors.
3. A user's question is embedded using the same embedding model.
4. The vector store retrieves relevant knowledge chunks.
5. Retrieved context is made available to the agent when generating its response. Only chunks scoring at least 0.6 similarity are returned, at most four by default.

**Current knowledge base content:** the deployed `knowledge_chunks` table holds the five plant-care documents (snake plant, money plant, watering basics, soil guide, common diseases; 23 chunks). The six policy documents (payments, returns, cancellation, shipping, order tracking, buying on NIVA) are not ingested until the policy review is signed off, so policy questions are answered by directing users to support.

**Cold start:** the embedding model (about 34 MB) is downloaded on first use and cached on the container's disk. After each restart or redeploy, the first care question is slower while it downloads.

Embeddings are generated locally with `@huggingface/transformers` using the quantized ONNX model. The vector column is configured as `vector(384)`.

## 5. Agent and Tool Calling

The agent can choose from seven predefined tools:

| Tool | Purpose |
|---|---|
| `search_knowledge_base` | Retrieve relevant plant-care knowledge |
| `search_products` | Search the product catalogue |
| `get_payment_options` | Retrieve available payment options |
| `get_my_orders` | Retrieve the signed-in user's orders |
| `get_product_details` | Retrieve product information |
| `check_product_stock` | Check product stock |
| `get_product_price` | Retrieve product pricing |

Tools are implemented by the backend and are read-only. The model does not receive arbitrary SQL access. The backend derives the authenticated user identity from the verified session; the model cannot supply or override a user ID. The authenticated order tool is not exposed to guests.

The agent loop is bounded to a maximum of six model steps and six tool executions per request. User input and conversation history are also size-limited (1,000 characters per message, 10 history turns, 2,000 characters of history, 6,000 characters per tool result).

### Answer checks after the model replies

The backend checks the model's draft before the user sees it:

- **Claim verifier:** ratings, review counts, nursery names, listing counts and rupee amounts in a reply are checked against what the tools returned in the same request. Unsupported claims are reported as issues. Plant-care advice that makes none of these claims is not touched. It is deterministic and makes no model call.
- **Product-answer completeness:** when a price, stock or details tool returned listings, the reply must carry the price, availability and nursery from the tool. The agent asks the model once to fix an incomplete reply, and if it is still incomplete, writes a plain reply from the tool fields alone. Nursery names are also checked against the marketplace's known vendors.
- **Links:** product links are built by the backend from real listings, not written by the model.
- **Plain-text formatting:** replies use plain text and the ₹ price format.

## 6. Model Routing

The assistant uses Groq with a primary and fallback model:

- Primary: `qwen/qwen3.8-27b`
- Fallback: `openai/gpt-oss-120b`

Fallback routing is intended to handle eligible provider failures, including rate limits and selected server, timeout or connection errors. Both models use the configured Groq API credentials.

## 7. Security and Guardrails

- The assistant endpoint is rate limited to 30 messages per 10 minutes per signed-in account, or per IP address for guests (`ASSISTANT_RATE_LIMIT`). The limiter is in memory per instance.
- Tools are explicitly allowlisted and read-only.
- No arbitrary SQL execution is exposed to the model.
- User-specific order access is derived and enforced server-side.
- Guest sessions do not receive the authenticated order tool.
- Tool output, user input, history and agent execution are bounded.
- Sensitive order details are not included in observability traces; user identifiers are hashed.
- Provider credentials must remain server-side and be configured as environment variables. Never commit secrets.

## 8. Observability

Langfuse is used to trace assistant execution. The trace structure captures the assistant request, agent run, model steps, tool calls and knowledge retrieval activity.

Online traces use the service name `niva-backend` and tag `niva-assistant`. Offline evaluation traces use the `evaluation` environment, the `offline-eval` tag and the `offline-replay` run type.

In production, text capture is off (`LANGFUSE_CAPTURE_TEXT=false`), so traces carry lengths and metadata but not question or answer text. Tracing starts only when both Langfuse keys are set.

Available trace data includes tool names and statuses, retrieval metadata, model selection and fallback information, latency, and token usage when reported by the provider.

## 9. Architecture Decisions and Future Improvements

- **RAG plus tools:** retrieved knowledge supports guidance, while tools provide application data that should not be guessed by the model.
- **Backend-controlled access:** authorization and user identity remain outside model control.
- **Bounded execution:** limits on model steps, tool calls and input sizes help control runaway requests and resource use.
- **Model fallback:** a secondary model provides another route when eligible provider failures occur.
- **Evaluation:** results and method are in [NIVA AI Evaluation Report](NIVA-AI-EVALUATION-REPORT.md).
- **Next improvements:** expand and maintain the knowledge base, review low-confidence or incorrect answers, improve evaluation coverage, and monitor latency, token use and fallback frequency.

## 10. Key Learnings

Building the assistant required decisions beyond prompt writing: choosing what belongs in retrieval versus tools, enforcing authorization outside the model, limiting agent execution, handling provider failures, and tracing the full request path. These are core product and reliability considerations for an AI-powered feature.
