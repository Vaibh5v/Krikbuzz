import { Router } from 'express';
import { z } from 'zod';
import {
  createPredictionController,
  getLeaderboardController,
  getMyPredictionsController,
} from '../controllers/predictionController.js';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';

const router = Router();

const predictionSchema = z.object({
  innings: z.number().int().min(1, 'Innings must be a positive integer'),
  over: z.number().int().min(1, 'Over must be a positive integer'),
  bucket: z.enum(['0-5', '6-10', '11+'], {
    errorMap: () => ({ message: 'Bucket must be one of: 0-5, 6-10, 11+' }),
  }),
});

router.post('/:id/predictions', requireAuth, validateBody(predictionSchema), createPredictionController);
router.get('/:id/predictions/me', requireAuth, getMyPredictionsController);
router.get('/:id/leaderboard', getLeaderboardController);

export default router;

