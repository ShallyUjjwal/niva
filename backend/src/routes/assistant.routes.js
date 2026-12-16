import { Router } from 'express';
import { ah, optionalAuth } from '../middleware/auth.js';
import { assistantLimiter } from '../middleware/rateLimit.js';
import { runAgent, AgentError } from '../services/assistant/agent.js';
import { traceChat } from '../services/assistant/observability/trace.js';

const router = Router();

// POST /api/assistant/chat   body: { message: string, history?: [{role, content}], context?: {plants: string[]} }
//
// Open to guests: the agent only has read-only tools over PUBLIC marketplace
// data and the gardening knowledge base, so it needs no identity. optionalAuth
// is used only so signed-in users get a per-account rate-limit bucket; nothing
// the client sends (or the model says) is ever treated as a user id.
router.post('/chat', optionalAuth, assistantLimiter, ah(async (req, res) => {
  try {
    // Identity comes from the verified login only (req.user.sub); guests get none.
    const userId = req.user?.sub ? String(req.user.sub) : undefined;
    const { reply, toolsUsed, links, unverified, context } = await traceChat({ message: req.body?.message, history: req.body?.history, userId }, () => runAgent({
      message: req.body?.message,
      history: req.body?.history,
      context: req.body?.context,
    }, { toolDeps: userId ? { userId } : {} }));
    res.json({ reply, links, toolsUsed: toolsUsed.map((t) => t.name), ...(unverified ? { unverified: true } : {}), ...(context ? { context } : {}) });
  } catch (err) {
    if (!(err instanceof AgentError)) throw err; // → central handler (generic 500)
    if (err.kind === 'invalid_input') return res.status(400).json({ error: err.message });
    if (err.kind === 'not_configured') {
      return res.status(503).json({
        error: 'AI_NOT_CONFIGURED',
        message: 'The plant assistant is not configured on this server.',
      });
    }
    // Upstream/model failures: log a short tag server-side, give the user a calm message.
    console.error(`[assistant] ${err.kind}: ${err.message}${err.detail ? ` (status ${err.detail.status}, code ${err.detail.code})` : ''}`);
    return res.status(503).json({
      error: 'ASSISTANT_UNAVAILABLE',
      message: err.kind === 'all_models_failed'
        ? 'The assistant is temporarily unavailable. Please try again in a few minutes.'
        : err.kind === 'rate_limited'
          ? 'The assistant is busy right now. Please try again in a minute.'
          : 'The assistant could not answer right now. Please try again.',
    });
  }
}));

export default router;
