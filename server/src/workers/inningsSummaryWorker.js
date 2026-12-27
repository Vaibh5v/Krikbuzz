import { getInningsFactsForSummary } from '../repositories/statsRepository.js';
import { insertInningsSummaryOnce } from '../repositories/inningsSummaryRepository.js';
import { generateInningsSummary } from '../ai/inningsSummaryGenerator.js';

/**
 * Non-blocking async worker that generates and persists a 3-highlight AI innings summary
 * whenever an innings completes. Never delays ball commits or WebSocket broadcasts.
 */
class InningsSummaryWorker {
  constructor() {
    this.inFlight = new Set();
    this.onSummaryReady = null;
  }

  setPublisher(fn) {
    this.onSummaryReady = fn;
  }

  enqueue(matchId, innings) {
    const key = `${matchId}:${innings}`;
    if (this.inFlight.has(key)) return false;
    this.inFlight.add(key);

    this.#process(matchId, innings).finally(() => {
      this.inFlight.delete(key);
    });
    return true;
  }

  async #process(matchId, innings) {
    try {
      const facts = await getInningsFactsForSummary(matchId, innings);
      if (!facts) return;

      const generated = await generateInningsSummary(facts);
      const saved = await insertInningsSummaryOnce({
        matchId,
        innings,
        headline: generated.headline,
        highlights: generated.highlights,
        statsSnapshot: facts,
        generationStatus: generated.generationStatus,
        provider: generated.provider,
      });

      if (saved && this.onSummaryReady) {
        this.onSummaryReady(matchId, saved);
      }
    } catch (err) {
      console.error(`[worker:summary] Failed for ${matchId} inn=${innings}: ${err.message}`);
    }
  }
}

export const inningsSummaryWorker = new InningsSummaryWorker();
