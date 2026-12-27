import { getMatchOrThrow } from '../services/matchService.js';
import { simulatorManager } from '../simulator/demoSimulator.js';
import { commentaryWorker } from '../workers/commentaryWorker.js';
import { isRedisEnabled } from '../config/redis.js';
import { getActiveProviderName } from '../ai/provider.js';

export async function controlSimulationController(req, res, next) {
  try {
    const matchId = req.params.id;
    const match = await getMatchOrThrow(matchId);
    const { action, intervalMs } = req.validatedBody;

    let simulation;
    if (action === 'start') {
      simulation = await simulatorManager.start(matchId, intervalMs);
    } else if (action === 'stop') {
      simulation = await simulatorManager.stop(matchId);
    } else {
      simulation = simulatorManager.getStatus(matchId);
    }

    const updatedMatch = await getMatchOrThrow(matchId);
    return res.status(200).json({
      match: {
        ...updatedMatch,
        simulatorRunning: simulatorManager.isRunning(match.id) || updatedMatch.simulatorEnabled,
      },
      simulation,
      infrastructure: {
        redisEnabled: isRedisEnabled(),
        aiProvider: getActiveProviderName(),
        commentaryQueue: commentaryWorker.getStats(),
      },
    });
  } catch (err) {
    return next(err);
  }
}

export async function getSimulationStatusController(req, res, next) {
  try {
    const matchId = req.params.id;
    const match = await getMatchOrThrow(matchId);
    return res.status(200).json({
      match: {
        ...match,
        simulatorRunning: simulatorManager.isRunning(matchId) || match.simulatorEnabled,
      },
      simulation: simulatorManager.getStatus(matchId),
      infrastructure: {
        redisEnabled: isRedisEnabled(),
        aiProvider: getActiveProviderName(),
        commentaryQueue: commentaryWorker.getStats(),
      },
    });
  } catch (err) {
    return next(err);
  }
}

