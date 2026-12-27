import { Router } from 'express';
import { z } from 'zod';
import {
  getMatchBallsController,
  getMatchCommentaryController,
  getMatchController,
  getMatchOversController,
  getMatchScorecardController,
  getMatchSummariesController,
  listMatchesController,
} from '../controllers/matchController.js';
import { validateQuery } from '../middleware/validate.js';

const router = Router();

const ballsQuerySchema = z.object({
  since: z
    .string()
    .optional()
    .default('0')
    .refine((val) => /^\d+$/.test(val), {
      message: 'Parameter "since" must be a non-negative integer',
    })
    .transform((val) => Number(val)),
  limit: z
    .string()
    .optional()
    .refine((val) => val === undefined || (/^\d+$/.test(val) && Number(val) > 0 && Number(val) <= 5000), {
      message: 'Parameter "limit" must be an integer between 1 and 5000',
    })
    .transform((val) => (val === undefined ? undefined : Number(val))),
});

const sinceQuerySchema = z.object({
  since: z
    .string()
    .optional()
    .default('0')
    .refine((val) => /^\d+$/.test(val), {
      message: 'Parameter "since" must be a non-negative integer',
    })
    .transform((val) => Number(val)),
});

router.get('/', listMatchesController);
router.get('/:id', getMatchController);
router.get('/:id/balls', validateQuery(ballsQuerySchema), getMatchBallsController);
router.get('/:id/commentary', validateQuery(sinceQuerySchema), getMatchCommentaryController);
router.get('/:id/scorecard', getMatchScorecardController);
router.get('/:id/overs', getMatchOversController);
router.get('/:id/summaries', getMatchSummariesController);

export default router;

