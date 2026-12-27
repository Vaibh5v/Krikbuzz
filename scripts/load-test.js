/**
 * Krikbuzz Live — 50-Client WebSocket Load & Latency Test
 *
 * Connects 50+ Socket.IO clients to `/ws?matchId=demo&since=<seq>`,
 * records receipt timestamps and sequence numbers, and checks:
 *   1. All clients receive deliveries in strictly increasing sequence order.
 *   2. Zero duplicate sequence numbers per client.
 *   3. Delivery latency spread across clients stays under 1,000 ms.
 *
 * Usage:
 *   node scripts/load-test.js
 *   WS_URL=http://localhost:4000 MATCH_ID=demo CLIENTS=50 OBSERVE_MS=15000 node scripts/load-test.js
 */
import { createRequire } from 'node:module';

const require = createRequire(new URL('../server/package.json', import.meta.url));
const { io } = require('socket.io-client');

const WS_URL = process.env.WS_URL || 'http://localhost:4000';
const MATCH_ID = process.env.MATCH_ID || 'demo';
const NUM_CLIENTS = Number(process.env.CLIENTS || 50);
const OBSERVE_MS = Number(process.env.OBSERVE_MS || 12000);

async function main() {
  console.log(`[load-test] Connecting ${NUM_CLIENTS} clients to ${WS_URL}/ws?matchId=${MATCH_ID} ...`);

  // First fetch the current latest sequence so clients subscribe for live deliveries
  const matchRes = await fetch(`${WS_URL}/api/matches/${encodeURIComponent(MATCH_ID)}`);
  if (!matchRes.ok) {
    throw new Error(`Failed to fetch match state: HTTP ${matchRes.status}`);
  }
  const { match } = await matchRes.json();
  const startSince = Number(match?.lastSeq || 0);
  console.log(`[load-test] Starting live observation from seq > ${startSince} for ${OBSERVE_MS}ms`);

  const stats = [];
  const arrivalBySeq = new Map(); // seq -> [timestamps]
  const sockets = [];

  await Promise.all(
    Array.from({ length: NUM_CLIENTS }, (_, idx) => {
      const clientStat = {
        id: idx + 1,
        connected: false,
        seqs: [],
        duplicates: 0,
        outOfOrder: 0,
      };
      stats.push(clientStat);
      const seen = new Set();

      return new Promise((resolve) => {
        const socket = io(WS_URL, {
          path: '/ws',
          query: { matchId: MATCH_ID, since: String(startSince) },
          transports: ['websocket'],
          reconnection: false,
          timeout: 8000,
        });
        sockets.push(socket);

        const done = () => resolve();
        socket.on('connect', () => {
          clientStat.connected = true;
          done();
        });
        socket.on('connect_error', (err) => {
          clientStat.error = err.message;
          done();
        });
        socket.on('ball', (ev) => {
          const now = Date.now();
          if (ev.seq <= startSince) return;
          if (seen.has(ev.seq)) {
            clientStat.duplicates += 1;
            return;
          }
          if (clientStat.seqs.length > 0 && ev.seq < clientStat.seqs[clientStat.seqs.length - 1]) {
            clientStat.outOfOrder += 1;
          }
          seen.add(ev.seq);
          clientStat.seqs.push(ev.seq);

          if (!arrivalBySeq.has(ev.seq)) arrivalBySeq.set(ev.seq, []);
          arrivalBySeq.get(ev.seq).push(now);
        });
      });
    })
  );

  const connectedCount = stats.filter((s) => s.connected).length;
  console.log(`[load-test] Connected ${connectedCount}/${NUM_CLIENTS} clients`);

  await new Promise((resolve) => setTimeout(resolve, OBSERVE_MS));

  for (const s of sockets) s.disconnect();

  const totalDuplicates = stats.reduce((sum, s) => sum + s.duplicates, 0);
  const totalOutOfOrder = stats.reduce((sum, s) => sum + s.outOfOrder, 0);

  let maxSpreadMs = 0;
  let fullyDeliveredSeqs = 0;
  for (const [seq, times] of [...arrivalBySeq.entries()].sort((a, b) => a[0] - b[0])) {
    const spread = Math.max(...times) - Math.min(...times);
    maxSpreadMs = Math.max(maxSpreadMs, spread);
    if (times.length === connectedCount) fullyDeliveredSeqs += 1;
    console.log(
      `  seq #${seq}: received by ${times.length}/${connectedCount} clients | fan-out spread = ${spread}ms`
    );
  }

  console.log('\n[load-test] Summary');
  console.log(`  Connected clients : ${connectedCount}/${NUM_CLIENTS}`);
  console.log(`  Unique live seqs  : ${arrivalBySeq.size}`);
  console.log(`  Fully delivered   : ${fullyDeliveredSeqs}/${arrivalBySeq.size}`);
  console.log(`  Max fan-out spread: ${maxSpreadMs}ms (SLA < 1000ms)`);
  console.log(`  Duplicates        : ${totalDuplicates}`);
  console.log(`  Out-of-order      : ${totalOutOfOrder}`);

  const passed =
    connectedCount === NUM_CLIENTS &&
    arrivalBySeq.size > 0 &&
    totalDuplicates === 0 &&
    totalOutOfOrder === 0 &&
    maxSpreadMs < 1000;

  if (!passed) {
    console.error('[load-test] FAILED one or more checks.');
    process.exit(1);
  }
  console.log('[load-test] PASSED all delivery, ordering, and latency checks.');
}

main().catch((err) => {
  console.error('[load-test] Fatal error:', err.message);
  process.exit(1);
});

