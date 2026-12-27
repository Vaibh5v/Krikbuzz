import { env } from '../config/env.js';
import { generateBallCommentary } from '../ai/commentaryGenerator.js';
import { insertCommentaryOnce } from '../repositories/commentaryRepository.js';

/**
 * Asynchronous bounded-concurrency commentary queue.
 * Keeps AI calls completely out of the synchronous scoring & ball-broadcast path.
 */
class CommentaryWorker {
  constructor({ concurrency = env.AI_COMMENTARY_CONCURRENCY, maxQueueSize = 200 } = {}) {
    this.concurrency = concurrency;
    this.maxQueueSize = maxQueueSize;
    this.queue = [];
    this.activeCount = 0;
    this.inFlightKeys = new Set();
    this.onCommentaryReady = null;
  }

  setPublisher(fn) {
    this.onCommentaryReady = fn;
  }

  enqueue(ballEvent) {
    const key = `${ballEvent.matchId}:${ballEvent.seq}`;
    if (this.inFlightKeys.has(key)) return false;

    if (this.queue.length >= this.maxQueueSize) {
      console.warn(`[worker:commentary] Queue full (${this.maxQueueSize}); dropping oldest job`);
      const dropped = this.queue.shift();
      if (dropped) this.inFlightKeys.delete(`${dropped.matchId}:${dropped.seq}`);
    }

    this.inFlightKeys.add(key);
    this.queue.push(ballEvent);
    this.#drain();
    return true;
  }

  #drain() {
    while (this.activeCount < this.concurrency && this.queue.length > 0) {
      const ballEvent = this.queue.shift();
      this.activeCount += 1;
      this.#process(ballEvent).finally(() => {
        this.activeCount -= 1;
        this.inFlightKeys.delete(`${ballEvent.matchId}:${ballEvent.seq}`);
        this.#drain();
      });
    }
  }

  async #process(ballEvent) {
    try {
      const generated = await generateBallCommentary(ballEvent);
      const saved = await insertCommentaryOnce({
        matchId: ballEvent.matchId,
        ballSeq: ballEvent.seq,
        text: generated.text,
        generationStatus: generated.generationStatus,
        provider: generated.provider,
      });

      if (saved && this.onCommentaryReady) {
        this.onCommentaryReady(ballEvent.matchId, saved);
      }
    } catch (err) {
      console.error(
        `[worker:commentary] Failed to process ${ballEvent.matchId}#${ballEvent.seq}: ${err.message}`
      );
    }
  }

  getStats() {
    return {
      queued: this.queue.length,
      active: this.activeCount,
      concurrency: this.concurrency,
    };
  }
}

export const commentaryWorker = new CommentaryWorker();

