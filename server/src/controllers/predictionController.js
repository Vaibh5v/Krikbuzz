import {
  fetchMatchLeaderboard,
  fetchMyPredictions,
  submitPrediction,
} from '../services/predictionService.js';
import { getMatchOrThrow } from '../services/matchService.js';

export async function createPredictionController(req, res, next) {
  try {
    const { innings, over, bucket } = req.validatedBody;
    const prediction = await submitPrediction({
      matchId: req.params.id,
      userId: req.user.id,
      innings,
      over,
      bucket,
    });
    return res.status(201).json({ prediction });
  } catch (err) {
    return next(err);
  }
}

export async function getMyPredictionsController(req, res, next) {
  try {
    await getMatchOrThrow(req.params.id);
    const predictions = await fetchMyPredictions(req.params.id, req.user.id);
    return res.status(200).json({ predictions });
  } catch (err) {
    return next(err);
  }
}

export async function getLeaderboardController(req, res, next) {
  try {
    await getMatchOrThrow(req.params.id);
    const leaderboard = await fetchMatchLeaderboard(req.params.id);
    return res.status(200).json({ leaderboard });
  } catch (err) {
    return next(err);
  }
}

