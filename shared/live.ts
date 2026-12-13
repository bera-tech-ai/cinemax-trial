export type LiveTvChannel = {
  id: string;
  name: string;
  url: string;
  kind: "hls";
  category?: string;
};

export type SportTeam = {
  id: string;
  name: string;
  abbreviation: string;
  avatar: string;
  score: string;
};

export type SportChannel = {
  name: string;
  url: string;
  scheme: string;
  api: string;
  tokenApi: string;
  tag: string;
  colorHex: string;
  /** DRM-locked (DASH/Widevine): the app player cannot play these. */
  drm: boolean;
  /** Liveness from the server's latest probe: true = playlist answered,
   *  false = dead/unreachable, null = not probed. */
  alive: boolean | null;
};

export type SportClip = {
  id: string;
  title: string;
  url: string;
  cover: string;
  source: string;
  matchId: string;
  durationSec: number;
};

export type SportMatch = {
  id: string;
  status: string;
  statusLive: string;
  playType: string;
  playPath: string;
  league: string;
  leagueId: string;
  round: string;
  season: string;
  result: string;
  startTime: number;
  endTime: number;
  team1: SportTeam;
  team2: SportTeam;
  channels: SportChannel[];
  highlights: SportClip[];
  replays: SportClip[];
  live: boolean;
  ended: boolean;
  hasLiveVideo: boolean;
};

export type SportEvent = {
  id: string;
  category: string;
  name: string;
  teamA: string;
  teamB: string;
  teamAFlag: string;
  teamBFlag: string;
  logo: string;
  date: string;
  time: string;
  endDate: string;
  endTime: string;
  links: string;
  linkNames: string[];
  streamCount: number;
  startMs: number;
  endMs: number;
  live: boolean;
  ended: boolean;
};

export type LiveTvData = {
  channels: LiveTvChannel[];
};

export type SportsData = {
  events: SportEvent[];
  matches: SportMatch[];
  highlights: SportClip[];
  replays: SportClip[];
};

export type SportMatchGroup = {
  league: string;
  leagueId: string;
  matches: SportMatch[];
};

export type SportMatchPage = {
  hasMore: boolean;
  matches: SportMatch[];
};

export type MatchEventItem = {
  id: string;
  type: string;
  period: string;
  side: string;
  minute: string;
  playerName: string;
  relatedPlayerName: string;
  homeScore: number;
  awayScore: number;
  reason: string;
};

export type MatchStatItem = {
  code: string;
  label: string;
  home: string;
  away: string;
};

export type MatchStatPeriod = {
  period: string;
  label: string;
  items: MatchStatItem[];
};

export type LineupPlayer = {
  name: string;
  shirtNumber: number;
  position: string;
  captain: boolean;
  rating: string;
};

export type TeamLineup = {
  formation: string;
  color: string;
  starters: LineupPlayer[];
  substitutes: LineupPlayer[];
};

export type MatchLineup = {
  status: string;
  home: TeamLineup | null;
  away: TeamLineup | null;
};

export type H2HMatch = {
  startTime: number;
  status: string;
  homeName: string;
  homeIcon: string;
  homeScore: string;
  awayName: string;
  awayIcon: string;
  awayScore: string;
};

export type H2HGroup = {
  scope: string;
  stageName: string;
  matches: H2HMatch[];
};

export type MatchFlowItem = {
  id: string;
  content: string;
  time: string;
  sort: string;
};

export type StandingRow = {
  rank: number;
  teamName: string;
  abbreviation: string;
  avatar: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDifference: number;
  points: number;
};

export type StandingGroup = {
  group: string;
  rows: StandingRow[];
};
