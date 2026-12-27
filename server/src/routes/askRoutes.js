import { Router } from 'express';
import { z } from 'zod';
import { askMatchController } from '../controllers/askController.js';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { createRateLimiter } from '../middleware/rateLimit.js';

const router = Router();

const askSchema = z.object({
  question: z
    .string()
    .trim()
    .min(3, 'Question must be at least 3 characters')
    .max(300, 'Question cannot exceed 300 characters'),
});

const askLimiter = createRateLimiter({
  namespace: 'ask',
  maxRequests: 15,
  windowMs: 60_000,
  keyFn: (req) => req.user?.id || req.ip || 'anonymous',
  message: 'Too many Ask the Match requests. Please pause briefly.',
});

router.post('/:id/ask', requireAuth, askLimiter, validateBody(askSchema), askMatchController);

export default router;

