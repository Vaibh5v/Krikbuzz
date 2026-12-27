import { Router } from 'express';
import { z } from 'zod';
import { login, me, signup } from '../controllers/authController.js';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { createRateLimiter } from '../middleware/rateLimit.js';

const router = Router();

const signupSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(100, 'Name is too long'),
  email: z.string().trim().email('Valid email address is required').max(255),
  password: z
    .string()
    .min(6, 'Password must be at least 6 characters')
    .max(128, 'Password is too long'),
});

const loginSchema = z.object({
  email: z.string().trim().email('Valid email address is required'),
  password: z.string().min(1, 'Password is required'),
});

const authLimiter = createRateLimiter({
  namespace: 'auth',
  maxRequests: 25,
  windowMs: 60_000,
  keyFn: (req) => req.ip || 'anonymous',
  message: 'Too many authentication attempts. Please wait a minute.',
});

router.post('/signup', authLimiter, validateBody(signupSchema), signup);
router.post('/login', authLimiter, validateBody(loginSchema), login);
router.get('/me', requireAuth, me);

export default router;

