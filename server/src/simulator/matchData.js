/**
 * Synthetic squad rosters for simulated demo matches.
 * Clearly fictional player names.
 */
export const SYNTHETIC_TEAMS = {
  MM: {
    name: 'Mumbai Mariners',
    abbr: 'MM',
    batters: [
      { id: 'mm-1', name: 'Aarav Sharma' },
      { id: 'mm-2', name: 'Rohan Deshmukh' },
      { id: 'mm-3', name: 'Kabir Mehta' },
      { id: 'mm-4', name: 'Dev Patel' },
      { id: 'mm-5', name: 'Siddharth Rao' },
      { id: 'mm-6', name: 'Vikram Nair' },
      { id: 'mm-7', name: 'Arjun Kulkarni' },
      { id: 'mm-8', name: 'Pranav Joshi' },
      { id: 'mm-9', name: 'Nikhil Verma' },
      { id: 'mm-10', name: 'Karan Kapoor' },
      { id: 'mm-11', name: 'Tanmay Iyer' },
    ],
    bowlers: [
      { id: 'mm-8', name: 'Pranav Joshi' },
      { id: 'mm-9', name: 'Nikhil Verma' },
      { id: 'mm-10', name: 'Karan Kapoor' },
      { id: 'mm-11', name: 'Tanmay Iyer' },
      { id: 'mm-6', name: 'Vikram Nair' },
    ],
  },
  LM: {
    name: 'London Monarchs',
    abbr: 'LM',
    batters: [
      { id: 'lm-1', name: 'Oliver Grant' },
      { id: 'lm-2', name: 'Harry Bennett' },
      { id: 'lm-3', name: 'Liam Carter' },
      { id: 'lm-4', name: 'Noah Brooks' },
      { id: 'lm-5', name: 'Ethan Clarke' },
      { id: 'lm-6', name: 'Samir Khan' },
      { id: 'lm-7', name: 'George Turner' },
      { id: 'lm-8', name: 'Jack Hughes' },
      { id: 'lm-9', name: 'Theo Edwards' },
      { id: 'lm-10', name: 'Callum Reid' },
      { id: 'lm-11', name: 'Mason Price' },
    ],
    bowlers: [
      { id: 'lm-8', name: 'Jack Hughes' },
      { id: 'lm-9', name: 'Theo Edwards' },
      { id: 'lm-10', name: 'Callum Reid' },
      { id: 'lm-11', name: 'Mason Price' },
      { id: 'lm-6', name: 'Samir Khan' },
    ],
  },
  SS: {
    name: 'Sydney Strikers',
    abbr: 'SS',
    batters: [
      { id: 'ss-1', name: 'Lachlan Cooper' },
      { id: 'ss-2', name: 'Bailey Foster' },
      { id: 'ss-3', name: 'Ryan Mitchell' },
      { id: 'ss-4', name: 'Caleb Ward' },
      { id: 'ss-5', name: 'Max Sullivan' },
      { id: 'ss-6', name: 'Oscar Bell' },
      { id: 'ss-7', name: 'Zac Perry' },
      { id: 'ss-8', name: 'Dylan Ross' },
      { id: 'ss-9', name: 'Blake Morris' },
      { id: 'ss-10', name: 'Jordan Kelly' },
      { id: 'ss-11', name: 'Riley Webb' },
    ],
    bowlers: [
      { id: 'ss-8', name: 'Dylan Ross' },
      { id: 'ss-9', name: 'Blake Morris' },
      { id: 'ss-10', name: 'Jordan Kelly' },
      { id: 'ss-11', name: 'Riley Webb' },
      { id: 'ss-6', name: 'Oscar Bell' },
    ],
  },
  BB: {
    name: 'Bengaluru Blazers',
    abbr: 'BB',
    batters: [
      { id: 'bb-1', name: 'Vivaan Reddy' },
      { id: 'bb-2', name: 'Aditya Menon' },
      { id: 'bb-3', name: 'Ishaan Gupta' },
      { id: 'bb-4', name: 'Reyansh Bhat' },
      { id: 'bb-5', name: 'Kunal Sinha' },
      { id: 'bb-6', name: 'Harsh Shetty' },
      { id: 'bb-7', name: 'Varun Krishnan' },
      { id: 'bb-8', name: 'Yash Gowda' },
      { id: 'bb-9', name: 'Raghav Hegde' },
      { id: 'bb-10', name: 'Manav Jain' },
      { id: 'bb-11', name: 'Deepak Nair' },
    ],
    bowlers: [
      { id: 'bb-8', name: 'Yash Gowda' },
      { id: 'bb-9', name: 'Raghav Hegde' },
      { id: 'bb-10', name: 'Manav Jain' },
      { id: 'bb-11', name: 'Deepak Nair' },
      { id: 'bb-6', name: 'Harsh Shetty' },
    ],
  },
};

export function getTeamRoster(abbr, fallbackName) {
  if (SYNTHETIC_TEAMS[abbr]) return SYNTHETIC_TEAMS[abbr];
  return {
    name: fallbackName || abbr,
    abbr,
    batters: Array.from({ length: 11 }, (_, i) => ({
      id: `${abbr.toLowerCase()}-bat-${i + 1}`,
      name: `${abbr} Batter ${i + 1}`,
    })),
    bowlers: Array.from({ length: 5 }, (_, i) => ({
      id: `${abbr.toLowerCase()}-bowl-${i + 1}`,
      name: `${abbr} Bowler ${i + 1}`,
    })),
  };
}

