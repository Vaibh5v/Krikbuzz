import { Router } from 'express';
import { z } from 'zod';
import {
  controlSimulationController,
  getSimulationStatusController,
} from '../controllers/adminController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';

const router = Router();

const simulateSchema = z.object({
  action: z.enum(['start', 'stop', 'status'], {
    errorMap: () => ({ message: 'Action must be one of: start, stop, status' }),
  }),
  intervalMs: z.number().int().min(500).max(10000).optional(),
});

router.post(
  '/:id/simulate',
  requireAuth,
  requireRole('admin'),
  validateBody(simulateSchema),
  controlSimulationController
);

router.get(
  '/:id/simulate',
  requireAuth,
  requireRole('admin'),
  getSimulationStatusController
);

export default router;

