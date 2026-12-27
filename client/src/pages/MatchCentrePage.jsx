import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../services/api.js';
import { useMatchStream } from '../hooks/useMatchStream.js';
import { useAuth } from '../hooks/useAuth.js';
import { MatchCardsStrip } from '../components/MatchCardsStrip.jsx';
import { LiveScoreboard } from '../components/LiveScoreboard.jsx';
import { RecentBalls } from '../components/RecentBalls.jsx';
import { BallByBallFeed } from '../components/BallByBallFeed.jsx';
import { InningsSummaryCard } from '../components/InningsSummaryCard.jsx';
import { ScorecardView } from '../components/ScorecardView.jsx';
import { OversSummaryView } from '../components/OversSummaryView.jsx';
import { MatchInfoView } from '../components/MatchInfoView.jsx';
import { PredictionCard } from '../components/PredictionCard.jsx';
import { Leaderboard } from '../components/Leaderboard.jsx';
import { FanChat } from '../components/FanChat.jsx';
import { AskMatch } from '../components/AskMatch.jsx';
import { LoadingState } from '../components/LoadingState.jsx';
import { ErrorState } from '../components/ErrorState.jsx';

const CENTRE_TABS = [
  { id: 'commentary', label: 'Commentary' },
  { id: 'scorecard', label: 'Scorecard' },
  { id: 'overs', label: 'Overs' },
  { id: 'info', label: 'Info & Squads' },
];

const SIDEBAR_TABS = [
  { id: 'predict', label: 'Predict' },
  { id: 'chat', label: 'Chat' },
  { id: 'ask', label: 'Ask AI' },
  { id: 'board', label: 'Board' },
];

export function MatchCentrePage() {
  const { sessionExpired, clearSessionExpired } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [matches, setMatches] = useState([]);
  const requestedMatch = searchParams.get('match');
  const [activeMatchId, setActiveMatchId] = useState(requestedMatch || 'demo');
  const [centreTab, setCentreTab] = useState('commentary');
  const [sidebarTab, setSidebarTab] = useState('predict');

  useEffect(() => {
    if (requestedMatch && requestedMatch !== activeMatchId) {
      setActiveMatchId(requestedMatch);
      setCentreTab('commentary');
    }
  }, [requestedMatch, activeMatchId]);

  const [scorecard, setScorecard] = useState(null);
  const [scorecardLoading, setScorecardLoading] = useState(false);
  const [scorecardError, setScorecardError] = useState(null);
  const [scorecardFromCache, setScorecardFromCache] = useState(false);
  const [isOffline, setIsOffline] = useState(() =>
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );

  const [oversData, setOversData] = useState(null);
  const [oversLoading, setOversLoading] = useState(false);
  const [oversError, setOversError] = useState(null);

  const lastScorecardSeqRef = useRef(-1);
  const inflightRef = useRef({ scorecard: false, overs: false });

  useEffect(() => {
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    api
      .listMatches()
      .then((res) => {
        if (!cancelled && res.matches?.length > 0) {
          setMatches(res.matches);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const stream = useMatchStream(activeMatchId);
  const lastBall = stream.balls[stream.balls.length - 1] || null;

  // Keep the active fixture card score in sync with the live WebSocket stream
  useEffect(() => {
    if (!stream.match) return;
    setMatches((prev) =>
      prev.map((m) =>
        m.id === stream.match.id ? { ...m, ...stream.match } : m
      )
    );
  }, [stream.match]);

  const fetchScorecard = useCallback(async (matchId) => {
    if (!matchId || inflightRef.current.scorecard) return;
    inflightRef.current.scorecard = true;
    setScorecardLoading(true);
    try {
      const res = await api.getScorecard(matchId);
      setScorecard(res);
      setScorecardError(null);
      setScorecardFromCache(false);
      try {
        localStorage.setItem(`krikbuzz_cache_scorecard_${matchId}`, JSON.stringify(res));
      } catch {
        // ignore storage quota errors
      }
    } catch (err) {
      // Offline PWA fallback: display last saved scorecard instead of an error screen
      try {
        const raw = localStorage.getItem(`krikbuzz_cache_scorecard_${matchId}`);
        if (raw) {
          setScorecard(JSON.parse(raw));
          setScorecardFromCache(true);
          setScorecardError(null);
          return;
        }
      } catch {
        // ignore corrupt cache
      }
      setScorecardError(err.message || 'Unable to load scorecard.');
    } finally {
      inflightRef.current.scorecard = false;
      setScorecardLoading(false);
    }
  }, []);

  const fetchOvers = useCallback(async (matchId) => {
    if (!matchId || inflightRef.current.overs) return;
    inflightRef.current.overs = true;
    setOversLoading(true);
    try {
      const res = await api.getOvers(matchId);
      setOversData(res);
      setOversError(null);
    } catch (err) {
      setOversError(err.message || 'Unable to load overs summary.');
    } finally {
      inflightRef.current.overs = false;
      setOversLoading(false);
    }
  }, []);

  // Reset cached tab data on match switch
  useEffect(() => {
    setScorecard(null);
    setOversData(null);
    lastScorecardSeqRef.current = -1;
    fetchScorecard(activeMatchId);
  }, [activeMatchId, fetchScorecard]);

  // Refresh scorecard on new balls (throttled cleanly by seq change)
  useEffect(() => {
    const seq = stream.match?.lastSeq ?? 0;
    if (seq === lastScorecardSeqRef.current) return;
    if (centreTab === 'scorecard' || seq === 0 || seq - lastScorecardSeqRef.current >= 2) {
      lastScorecardSeqRef.current = seq;
      fetchScorecard(activeMatchId);
    }
    if (centreTab === 'overs') {
      fetchOvers(activeMatchId);
    }
  }, [stream.match?.lastSeq, centreTab, activeMatchId, fetchScorecard, fetchOvers]);

  // Fetch overs immediately when switching to Overs tab
  useEffect(() => {
    if (centreTab === 'overs') {
      fetchOvers(activeMatchId);
    }
  }, [centreTab, activeMatchId, fetchOvers]);

  const currentInningsCard = scorecard?.innings?.find(
    (inn) => inn.innings === stream.match?.currentInnings
  );

  return (
    <div>
      {(isOffline || scorecardFromCache) && (
        <div className="alert alert-warning cb-offline-banner" role="status">
          Offline mode — showing your cached scoreboard and scorecard. Live updates resume automatically when you reconnect.
        </div>
      )}

      {stream.lastWicketAlert && (
        <div className="cb-wicket-toast" role="alert" aria-live="assertive">
          <div>
            <strong>WICKET!</strong> {stream.lastWicketAlert.batter?.name}{' '}
            <span className="wicket-toast-meta">
              ({(stream.lastWicketAlert.wicket?.kind || 'out').replace(/_/g, ' ')} b{' '}
              {stream.lastWicketAlert.bowler?.name}) •{' '}
              {stream.lastWicketAlert.score?.battingTeam?.abbr}{' '}
              {stream.lastWicketAlert.score?.runs}/{stream.lastWicketAlert.score?.wickets}
            </span>
          </div>
          <button
            type="button"
            className="wicket-toast-close"
            onClick={stream.dismissWicketAlert}
            aria-label="Dismiss wicket alert"
          >
            ✕
          </button>
        </div>
      )}

      {sessionExpired && (
        <div
          className="alert alert-warning"
          style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
        >
          <span>
            Your session expired. Please log in again to continue predicting, chatting, or asking
            questions.
          </span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={clearSessionExpired}>
            Dismiss
          </button>
        </div>
      )}

      <MatchCardsStrip
        matches={matches}
        activeMatchId={activeMatchId}
        onSelectMatch={(id) => {
          setActiveMatchId(id);
          setSearchParams({ match: id });
          setCentreTab('commentary');
        }}
      />

      {stream.loading && <LoadingState label="Connecting to live cricket feed…" />}
      {!stream.loading && stream.error && (
        <ErrorState message={stream.error} onRetry={() => window.location.reload()} />
      )}

      {!stream.loading && !stream.error && stream.match && (
        <div className="match-layout">
          <div className="stack">
            <LiveScoreboard
              match={stream.match}
              connectionState={stream.connectionState}
              lastBall={lastBall}
              currentInningsCard={currentInningsCard}
            />

            {/* Sticky Cricbuzz-inspired match centre navigation tabs */}
            <nav className="centre-tabs-bar scrollable" role="tablist" aria-label="Match centre views">
              {CENTRE_TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={centreTab === tab.id}
                  className={`centre-tab-btn${centreTab === tab.id ? ' active' : ''}`}
                  onClick={() => setCentreTab(tab.id)}
                >
                  {tab.label}
                </button>
              ))}
            </nav>

            {centreTab === 'commentary' && (
              <>
                {stream.inningsSummaries?.[0] && (
                  <InningsSummaryCard summary={stream.inningsSummaries[0]} />
                )}
                <RecentBalls balls={stream.balls} />
                <BallByBallFeed balls={stream.balls} commentaryBySeq={stream.commentaryBySeq} />
              </>
            )}

            {centreTab === 'scorecard' && (
              <>
                {stream.inningsSummaries?.[0] && (
                  <InningsSummaryCard summary={stream.inningsSummaries[0]} />
                )}
                <ScorecardView
                  scorecard={scorecard}
                  loading={scorecardLoading}
                  error={scorecardError}
                  onRetry={() => fetchScorecard(activeMatchId)}
                />
              </>
            )}

            {centreTab === 'overs' && (
              <OversSummaryView
                oversData={oversData}
                loading={oversLoading}
                error={oversError}
                onRetry={() => fetchOvers(activeMatchId)}
              />
            )}

            {centreTab === 'info' && (
              <MatchInfoView match={stream.match} squads={scorecard?.squads} />
            )}
          </div>

          <aside className="stack" aria-label="Match interaction panels">
            <div className="panel-tabs" role="tablist" aria-label="Interactive panels">
              {SIDEBAR_TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={sidebarTab === tab.id}
                  className={`panel-tab-btn${sidebarTab === tab.id ? ' active' : ''}`}
                  onClick={() => setSidebarTab(tab.id)}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {sidebarTab === 'predict' && (
              <>
                <PredictionCard
                  match={stream.match}
                  predictionVersion={stream.predictionVersion}
                />
                <Leaderboard
                  matchId={stream.match.id}
                  leaderboardVersion={stream.leaderboardVersion}
                />
              </>
            )}

            {sidebarTab === 'chat' && (
              <FanChat
                matchId={stream.match.id}
                messages={stream.chatMessages}
                onMessageAccepted={stream.appendChatMessage}
              />
            )}

            {sidebarTab === 'ask' && <AskMatch matchId={stream.match.id} />}

            {sidebarTab === 'board' && (
              <Leaderboard
                matchId={stream.match.id}
                leaderboardVersion={stream.leaderboardVersion}
              />
            )}
          </aside>
        </div>
      )}
    </div>
  );
}
