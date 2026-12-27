import { Router } from 'express';
import { z } from 'zod';
import { getChatController, postChatController } from '../controllers/chatController.js';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { createRateLimiter } from '../middleware/rateLimit.js';

const router = Router();

const chatSchema = z.object({
  text: z
    .string()
    .trim()
    .min(1, 'Message cannot be empty')
    .max(500, 'Message cannot exceed 500 characters'),
  clientMessageId: z.string().trim().min(1).max(100).optional(),
});

// Strict requirement: maximum 5 messages per user in any rolling 10-second window.
const chatRateLimiter = createRateLimiter({
  namespace: 'chat',
  maxRequests: 5,
  windowMs: 10_000,
  keyFn: (req) => req.user?.id || req.ip || 'anonymous',
  message: 'Rate limit exceeded: maximum 5 chat messages per 10 seconds.',
});

router.get('/:id/chat', getChatController);
router.post('/:id/chat', requireAuth, chatRateLimiter, validateBody(chatSchema), postChatController);

export default router;

