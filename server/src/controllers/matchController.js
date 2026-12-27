import { getAllMatches, getMatchBallsSince, getMatchOrThrow } from '../services/matchService.js';
import { getCommentaryForMatch } from '../repositories/commentaryRepository.js';
import { getInningsSummaries } from '../repositories/inningsSummaryRepository.js';
import {
  getMatchOversSummary,
  getMatchScorecardData,
} from '../repositories/statsRepository.js';
import { getTeamRoster } from '../simulator/matchData.js';
import { simulatorManager } from '../simulator/demoSimulator.js';

export async function listMatchesController(_req, res, next) {
  try {
    const matches = await getAllMatches();
    const enriched = matches.map((m) => ({
      ...m,
      simulatorRunning: simulatorManager.isRunning(m.id) || m.simulatorEnabled,
    }));
    return res.status(200).json({ matches: enriched });
  } catch (err) {
    return next(err);
  }
}

export async function getMatchController(req, res, next) {
  try {
    const match = await getMatchOrThrow(req.params.id);
    return res.status(200).json({
      match: {
        ...match,
        simulatorRunning: simulatorManager.isRunning(match.id) || match.simulatorEnabled,
      },
    });
  } catch (err) {
    return next(err);
  }
}

export async function getMatchBallsController(req, res, next) {
  try {
    const { since, limit } = req.validatedQuery;
    const balls = await getMatchBallsSince(req.params.id, since, limit ?? null);
    return res.status(200).json({ balls });
  } catch (err) {
    return next(err);
  }
}

export async function getMatchCommentaryController(req, res, next) {
  try {
    const since = req.validatedQuery.since;
    await getMatchOrThrow(req.params.id);
    const commentary = await getCommentaryForMatch(req.params.id, since);
    return res.status(200).json({ commentary });
  } catch (err) {
    return next(err);
  }
}

export async function getMatchScorecardController(req, res, next) {
  try {
    const match = await getMatchOrThrow(req.params.id);
    const innings = await getMatchScorecardData(match.id, 4);
    const squads = {
      batting: getTeamRoster(match.battingTeam.abbr, match.battingTeam.name),
      bowling: getTeamRoster(match.bowlingTeam.abbr, match.bowlingTeam.name),
    };
    return res.status(200).json({
      matchId: match.id,
      innings,
      squads,
    });
  } catch (err) {
    return next(err);
  }
}

export async function getMatchOversController(req, res, next) {
  try {
    const match = await getMatchOrThrow(req.params.id);
    const rawInnings = req.query.innings;
    const inningsFilter =
      rawInnings !== undefined && /^\d+$/.test(String(rawInnings))
        ? Number(rawInnings)
        : null;
    const overs = await getMatchOversSummary(match.id, inningsFilter, 24);
    return res.status(200).json({
      matchId: match.id,
      overs,
    });
  } catch (err) {
    return next(err);
  }
}

export async function getMatchSummariesController(req, res, next) {
  try {
    const match = await getMatchOrThrow(req.params.id);
    const summaries = await getInningsSummaries(match.id, 6);
    return res.status(200).json({
      matchId: match.id,
      summaries,
    });
  } catch (err) {
    return next(err);
  }
}

