export type LiveTvChannel = {
  id: string;
  name: string;
  url: string;
  kind: "hls" | "youtube";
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
