import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth';
import { rateLimit } from '../middleware/rateLimit';
import { handler, parseBody } from '../lib/finance';
import {
  askCopilot,
  buildCopilotSummary,
  CopilotProviderError,
  copilotConfigured,
} from '../lib/copilot';

/**
 * POST /api/copilot — real AI Copilot chat.
 * Auth + user-scoped + rate-limited. The Gemini key stays server-side
 * (GEMINI_API_KEY env). Without a key: 503 { code: 'AI_NOT_CONFIGURED' }
 * so the UI can show an honest setup-needed state — never a fake answer.
 */
const router = Router();
router.use(requireAuth);
router.use(rateLimit(30, 15 * 60 * 1000));

const copilotSchema = z.object({
  message: z
    .string({ invalid_type_error: 'Please type a question.' })
    .trim()
    .min(1, 'Please type a question.')
    .max(1000, 'Please keep your question under 1000 characters.'),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        text: z.string().trim().min(1).max(2000),
      }),
    )
    .max(6, 'Conversation history is too long.')
    .optional()
    .default([]),
});

router.post(
  '/',
  handler(async (req, res) => {
    const body = parseBody(copilotSchema, req.body, res);
    if (!body) return;

    if (!copilotConfigured()) {
      res.status(503).json({
        code: 'AI_NOT_CONFIGURED',
        message:
          'The AI Copilot is not switched on yet. Add a free GEMINI_API_KEY (or GROQ_API_KEY) in the server environment to activate it.',
      });
      return;
    }

    try {
      const summary = await buildCopilotSummary(req.userId!);
      const { reply, model } = await askCopilot(summary, body.message, body.history);
      res.json({ reply, model });
    } catch (err) {
      if (err instanceof CopilotProviderError) {
        res.status(502).json({
          code: err.code,
          message: err.message,
          // Safe diagnostics only: status + enum, never provider text.
          ...(err.httpStatus ? { httpStatus: err.httpStatus } : {}),
          ...(err.providerStatus ? { providerStatus: err.providerStatus } : {}),
        });
        return;
      }
      // Always answer JSON (never hang / bare 504 without a body) so the
      // chat can show a clear notification with a code to screenshot.
      console.error('[copilot] unexpected failure', {
        error: err instanceof Error ? err.message.slice(0, 300) : 'unknown',
      });
      res.status(502).json({
        code: 'AI_UNAVAILABLE',
        message: 'Could not reach the AI service. Please try again in a moment.',
      });
    }
  }),
);

export default router;
