import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { LiveScoreboard } from '../components/LiveScoreboard.jsx';
import { RecentBalls, getBallChipPresentation } from '../components/RecentBalls.jsx';
import { MatchCardsStrip } from '../components/MatchCardsStrip.jsx';
import { ScorecardView } from '../components/ScorecardView.jsx';
import { BallByBallFeed } from '../components/BallByBallFeed.jsx';
import { InningsSummaryCard } from '../components/InningsSummaryCard.jsx';
import { MatchHeader } from '../components/MatchHeader.jsx';
import { AskMatch } from '../components/AskMatch.jsx';
import { AuthContext } from '../context/AuthContext.jsx';

const sampleMatch = {
  id: 'demo',
  title: 'Mumbai Mariners vs London Monarchs',
  venue: 'Krikbuzz Arena',
  format: 'T20',
  oversLimit: 20,
  status: 'live',
  currentInnings: 1,
  displayInnings: 1,
  battingTeam: { name: 'Mumbai Mariners', abbr: 'MM' },
  bowlingTeam: { name: 'London Monarchs', abbr: 'LM' },
  runs: 64,
  wickets: 2,
  legalBalls: 39,
  overs: '6.3',
  runRate: 9.85,
  target: null,
  lastSeq: 41,
  currentOver: 7,
  isSimulated: true,
  inningsSummary: [],
};

describe('Scoreboard & RecentBalls UI', () => {
  it('renders authoritative score, overs, run rate, and live badge', () => {
    render(<LiveScoreboard match={sampleMatch} connectionState="connected" lastBall={null} />);
    expect(screen.getByTestId('scoreboard-score')).toHaveTextContent('64/2');
    expect(screen.getByTestId('scoreboard-overs')).toHaveTextContent('(6.3 ov)');
    expect(screen.getByTestId('scoreboard-rr')).toHaveTextContent('9.85');
    expect(screen.getByText(/Simulated Demo/i)).toBeInTheDocument();
  });

  it('formats ball chips distinctly for wickets, boundaries, and extras', () => {
    expect(getBallChipPresentation({ deliveryType: 'four', totalRuns: 4 }).label).toBe('4');
    expect(getBallChipPresentation({ deliveryType: 'six', totalRuns: 6 }).label).toBe('6');
    expect(getBallChipPresentation({ deliveryType: 'wicket', totalRuns: 0 }).label).toBe('W');
    expect(getBallChipPresentation({ deliveryType: 'wide', extras: 1 }).label).toBe('1Wd');

    render(
      <RecentBalls
        balls={[
          { seq: 1, over: 1, ballInOver: 1, deliveryType: 'dot', totalRuns: 0, extras: 0 },
          { seq: 2, over: 1, ballInOver: 2, deliveryType: 'four', totalRuns: 4, extras: 0 },
          { seq: 3, over: 1, ballInOver: 3, deliveryType: 'wicket', totalRuns: 0, extras: 0 },
        ]}
      />
    );
    expect(screen.getByText('4')).toBeInTheDocument();
    expect(screen.getByText('W')).toBeInTheDocument();
  });

  it('displays required run rate and target equation when chasing', () => {
    const chaseMatch = {
      ...sampleMatch,
      currentInnings: 2,
      displayInnings: 2,
      runs: 90,
      legalBalls: 60,
      overs: '10.0',
      runRate: 9,
      target: 150,
    };
    render(<LiveScoreboard match={chaseMatch} connectionState="connected" lastBall={null} />);
    expect(screen.getByTestId('scoreboard-rrr')).toHaveTextContent('6.00');
    expect(screen.getByText(/need/i)).toBeInTheDocument();
  });

  it('renders filterable Cricbuzz-style match cards and triggers selection', () => {
    const onSelect = vi.fn();
    render(
      <MatchCardsStrip
        matches={[
          sampleMatch,
          { ...sampleMatch, id: 'upcoming-1', status: 'scheduled', runs: 0, wickets: 0, overs: '0.0', isSimulated: false },
        ]}
        activeMatchId="demo"
        onSelectMatch={onSelect}
      />
    );
    fireEvent.click(screen.getByRole('tab', { name: /Upcoming/i }));
    expect(screen.getByText(/UPCOMING/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('listitem'));
    expect(onSelect).toHaveBeenCalledWith('upcoming-1');
  });

  it('renders batting & bowling scorecard tables and fall of wickets', () => {
    render(
      <ScorecardView
        scorecard={{
          innings: [
            {
              innings: 1,
              displayInnings: 1,
              battingTeam: { name: 'Mumbai Mariners', abbr: 'MM' },
              runs: 48,
              wickets: 1,
              overs: '5.0',
              runRate: 9.6,
              extras: { total: 3, wides: 2, noBalls: 1, byes: 0, legByes: 0 },
              batting: [
                { name: 'Aarav Sharma', runs: 32, balls: 18, fours: 4, sixes: 1, strikeRate: 177.8, isOut: false, dismissal: 'not out' },
              ],
              bowling: [
                { name: 'Jack Hughes', overs: '2.0', maidens: 0, runs: 18, wickets: 1, economy: 9 },
              ],
              fallOfWickets: [
                { seq: 15, wicketNumber: 1, score: 22, over: '2.3', batter: 'Rohan Deshmukh' },
              ],
            },
          ],
        }}
        loading={false}
        error={null}
      />
    );
    expect(screen.getByText(/Aarav Sharma\*/)).toBeInTheDocument();
    expect(screen.getByText('Jack Hughes')).toBeInTheDocument();
    expect(screen.getByText(/22-1/)).toBeInTheDocument();
  });

  it('filters commentary deliveries by boundaries and renders end-of-over banner', () => {
    const balls = Array.from({ length: 6 }, (_, i) => ({
      seq: i + 1,
      innings: 1,
      over: 1,
      ballInOver: i + 1,
      isLegal: true,
      isWicket: false,
      deliveryType: i === 2 ? 'four' : 'dot',
      totalRuns: i === 2 ? 4 : 0,
      extras: 0,
      batter: { name: 'Aarav Sharma' },
      bowler: { name: 'Jack Hughes' },
      score: { runs: i >= 2 ? 4 : 0, wickets: 0, battingTeam: { abbr: 'MM' } },
    }));

    render(<BallByBallFeed balls={balls} commentaryBySeq={{}} />);
    expect(screen.getByText(/Over 1/i)).toBeInTheDocument();
    expect(screen.getByText(/Runs scored:/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: /4s & 6s/i }));
    expect(screen.getAllByRole('article')).toHaveLength(1);
  });

  it('renders G2 innings summary card with 3 highlights and AI badge', () => {
    render(
      <InningsSummaryCard
        summary={{
          innings: 1,
          headline: 'MM reached 184/5 in 20.0 overs.',
          highlights: [
            'Aarav Sharma scored 72 off 44 balls.',
            'Jack Hughes took 3/31 in 4.0 overs.',
            'Over 19 yielded 22 runs.',
          ],
          stats: { battingAbbr: 'MM' },
          generationStatus: 'ai',
        }}
      />
    );
    expect(screen.getByText('INNINGS SUMMARY')).toBeInTheDocument();
    expect(screen.getByText('AI')).toBeInTheDocument();
    expect(screen.getByText(/Aarav Sharma scored 72/i)).toBeInTheDocument();
    expect(screen.getByText(/Over 19 yielded 22/i)).toBeInTheDocument();
  });

  it('shows wicket alerts toggle when Notifications API is supported', () => {
    const orig = window.Notification;
    window.Notification = { permission: 'default', requestPermission: vi.fn().mockResolvedValue('granted') };
    try {
      render(<MatchHeader match={sampleMatch} connectionState="connected" />);
      expect(screen.getByRole('button', { name: /Wicket alerts/i })).toBeInTheDocument();
    } finally {
      window.Notification = orig;
    }
  });

  it('renders voice microphone button in AskMatch when SpeechRecognition is available', () => {
    const orig = window.SpeechRecognition;
    window.SpeechRecognition = class MockSR {
      start() {}
      stop() {}
    };
    try {
      render(
        <AuthContext.Provider value={{ isAuthenticated: true, user: { name: 'Fan' } }}>
          <AskMatch matchId="demo" />
        </AuthContext.Provider>
      );
      expect(screen.getByRole('button', { name: /Ask using voice/i })).toBeInTheDocument();
    } finally {
      window.SpeechRecognition = orig;
    }
  });
});

