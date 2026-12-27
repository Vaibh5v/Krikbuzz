import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../services/api.js';
import { createMatchSocket } from '../services/socket.js';
import { notifyWicket } from '../services/notifications.js';

function saveMatchCache(matchId, data) {
  try {
    localStorage.setItem(`krikbuzz_cache_match_${matchId}`, JSON.stringify(data));
  } catch {
    // ignore storage quota errors
  }
}

function loadMatchCache(matchId) {
  try {
    const raw = localStorage.getItem(`krikbuzz_cache_match_${matchId}`);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/**
 * Real-time match stream hook implementing:
 * - Authoritative REST snapshot bootstrap
 * - Race-safe replay-to-live handoff via Socket.IO `/ws?matchId=<id>&since=<seq>`
 * - Strict idempotent ball application (dedup by seq, sorted ascending)
 * - Automatic reconnect recovery from the exact last applied seq
 * - Async commentary merging, live chat, and leaderboard refresh signals
 */
export function useMatchStream(matchId) {
  const [match, setMatch] = useState(null);
  const [balls, setBalls] = useState([]);
  const [commentaryBySeq, setCommentaryBySeq] = useState({});
  const [chatMessages, setChatMessages] = useState([]);
  const [inningsSummaries, setInningsSummaries] = useState([]);
  const [lastWicketAlert, setLastWicketAlert] = useState(null);
  const [connectionState, setConnectionState] = useState('connecting');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [leaderboardVersion, setLeaderboardVersion] = useState(0);
  const [predictionVersion, setPredictionVersion] = useState(0);

  const seenSeqsRef = useRef(new Set());
  const lastSeqRef = useRef(0);
  const socketRef = useRef(null);

  const applyBallEvents = useCallback((incomingList) => {
    if (!Array.isArray(incomingList) || incomingList.length === 0) return;

    const fresh = [];
    for (const ev of incomingList) {
      if (!ev || typeof ev.seq !== 'number') continue;
      if (seenSeqsRef.current.has(ev.seq)) continue;
      seenSeqsRef.current.add(ev.seq);
      fresh.push(ev);
    }
    if (fresh.length === 0) return;

    fresh.sort((a, b) => a.seq - b.seq);
    const highest = fresh[fresh.length - 1];
    if (highest.seq > lastSeqRef.current) {
      lastSeqRef.current = highest.seq;
    }

    // Merge inline commentary if present on replay REST/WS payload
    const newCommentary = {};
    for (const b of fresh) {
      if (b.commentary?.text) {
        newCommentary[b.seq] = {
          ballSeq: b.seq,
          text: b.commentary.text,
          generationStatus: b.commentary.generationStatus || 'fallback',
        };
      }
    }
    if (Object.keys(newCommentary).length > 0) {
      setCommentaryBySeq((prev) => ({ ...prev, ...newCommentary }));
    }

    setBalls((prev) => {
      const merged = [...prev, ...fresh].sort((a, b) => a.seq - b.seq);
      // Keep UI performant with the latest 180 balls in memory
      return merged.slice(-180);
    });

    // Update scoreboard authoritatively strictly from the highest seq snapshot
    if (highest.score) {
      setMatch((prev) => {
        if (!prev) return prev;
        if (highest.seq < (prev.lastSeq || 0)) return prev;
        const nextMatch = {
          ...prev,
          lastSeq: highest.seq,
          currentInnings: highest.score.innings ?? prev.currentInnings,
          displayInnings: highest.score.displayInnings ?? prev.displayInnings,
          battingTeam: highest.score.battingTeam ?? prev.battingTeam,
          bowlingTeam: highest.score.bowlingTeam ?? prev.bowlingTeam,
          runs: highest.score.runs ?? prev.runs,
          wickets: highest.score.wickets ?? prev.wickets,
          legalBalls: highest.score.legalBalls ?? prev.legalBalls,
          overs: highest.score.overs ?? prev.overs,
          runRate: highest.score.runRate ?? prev.runRate,
          target: highest.score.target !== undefined ? highest.score.target : prev.target,
          status: highest.score.status ?? prev.status,
          inningsSummary: highest.score.inningsSummary ?? prev.inningsSummary,
          currentOver: Math.floor((highest.score.legalBalls ?? prev.legalBalls ?? 0) / 6) + 1,
        };
        saveMatchCache(prev.id, nextMatch);
        return nextMatch;
      });
    }
  }, []);

  const appendChatMessage = useCallback((msg) => {
    if (!msg?.id) return;
    setChatMessages((prev) => {
      if (prev.some((existing) => String(existing.id) === String(msg.id))) return prev;
      return [...prev.slice(-99), msg];
    });
  }, []);

  useEffect(() => {
    if (!matchId) return undefined;

    let cancelled = false;
    seenSeqsRef.current = new Set();
    lastSeqRef.current = 0;
    setBalls([]);
    setCommentaryBySeq({});
    setChatMessages([]);
    setInningsSummaries([]);
    setLoading(true);
    setError(null);
    setConnectionState('connecting');

    async function bootstrap() {
      try {
        const [matchRes, chatRes, summaryRes] = await Promise.all([
          api.getMatch(matchId),
          api.getChat(matchId).catch(() => ({ messages: [] })),
          api.getSummaries(matchId).catch(() => ({ summaries: [] })),
        ]);

        if (cancelled) return;
        const latestSeq = Number(matchRes.match?.lastSeq || 0);
        const initialSince = Math.max(0, latestSeq - 120);
        const historyRes = await api.getBalls(matchId, initialSince);

        if (cancelled) return;
        setMatch(matchRes.match);
        saveMatchCache(matchId, matchRes.match);
        setChatMessages(chatRes.messages || []);
        setInningsSummaries(summaryRes.summaries || []);
        if (historyRes.balls?.length > 0) {
          applyBallEvents(historyRes.balls);
        }
        setLoading(false);

        const connectSocket = (sinceSeq) => {
          if (cancelled) return;
          if (socketRef.current) {
            socketRef.current.disconnect();
            socketRef.current = null;
          }

          const socket = createMatchSocket({ matchId, since: sinceSeq });
          socketRef.current = socket;

          socket.on('connect', () => {
            if (cancelled) return;
            setConnectionState('connected');
            // On reconnect, ensure socket knows our exact latest seq for gap recovery
            if (socket.io.opts.query) {
              socket.io.opts.query.since = String(lastSeqRef.current);
            }
          });

          socket.io.on('reconnect_attempt', () => {
            if (cancelled) return;
            if (socket.io.opts.query) {
              socket.io.opts.query.since = String(lastSeqRef.current);
            }
            setConnectionState('reconnecting');
          });

          socket.on('reconnect', () => {
            if (cancelled) return;
            setConnectionState('connected');
            // Explicitly sync any missed balls between disconnect and reconnect
            socket.emit('sync_since', { since: lastSeqRef.current }, (res) => {
              if (res?.balls?.length) applyBallEvents(res.balls);
            });
          });

          socket.on('disconnect', () => {
            if (!cancelled) setConnectionState('disconnected');
          });

          socket.on('connect_error', () => {
            if (!cancelled) setConnectionState('reconnecting');
          });

          socket.on('ball', (ballEvent) => {
            if (cancelled) return;
            const isFresh = !seenSeqsRef.current.has(ballEvent?.seq);
            applyBallEvents([ballEvent]);
            // Fire push/in-app alert strictly for fresh LIVE wickets (never replays)
            if (isFresh && ballEvent?.isWicket && !ballEvent?.replay) {
              setLastWicketAlert(ballEvent);
              notifyWicket(ballEvent);
            }
          });

          socket.on('commentary', (ev) => {
            if (cancelled || !ev?.ballSeq) return;
            setCommentaryBySeq((prev) => ({
              ...prev,
              [ev.ballSeq]: ev,
            }));
          });

          socket.on('chat', (msg) => {
            if (cancelled) return;
            appendChatMessage(msg);
          });

          socket.on('innings_summary', (summary) => {
            if (cancelled || !summary?.innings) return;
            setInningsSummaries((prev) => {
              const filtered = prev.filter((s) => Number(s.innings) !== Number(summary.innings));
              return [summary, ...filtered].sort((a, b) => Number(b.innings) - Number(a.innings));
            });
          });

          socket.on('leaderboard_updated', () => {
            if (!cancelled) {
              setLeaderboardVersion((v) => v + 1);
              setPredictionVersion((v) => v + 1);
            }
          });

          socket.on('prediction_update', () => {
            if (!cancelled) {
              setPredictionVersion((v) => v + 1);
            }
          });

          socket.on('match_status', (payload) => {
            if (cancelled) return;
            setMatch((prev) =>
              prev
                ? {
                    ...prev,
                    status: payload.status ?? prev.status,
                    simulatorRunning:
                      payload.simulatorRunning !== undefined
                        ? payload.simulatorRunning
                        : prev.simulatorRunning,
                  }
                : prev
            );
          });
        };

        connectSocket(lastSeqRef.current);
      } catch (err) {
        if (!cancelled) {
          // Offline PWA fallback: display last-cached match state instead of a blank error screen
          const cached = loadMatchCache(matchId);
          if (cached) {
            setMatch(cached);
            setError(null);
          } else {
            setError(err.message || 'Unable to load match data.');
          }
          setLoading(false);
          setConnectionState('disconnected');
        }
      }
    }

    bootstrap();

    return () => {
      cancelled = true;
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
      }
    };
  }, [matchId, applyBallEvents, appendChatMessage]);

  return {
    match,
    balls,
    commentaryBySeq,
    chatMessages,
    inningsSummaries,
    lastWicketAlert,
    dismissWicketAlert: () => setLastWicketAlert(null),
    connectionState,
    loading,
    error,
    lastSeq: lastSeqRef.current,
    leaderboardVersion,
    predictionVersion,
    appendChatMessage,
  };
}

