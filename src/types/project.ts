export type ProjectStatus = 'Active' | 'Paused' | 'Inactive';

export interface Project {
  id: string;
  name: string;
  businessLabel: string;
  placeId: string;
  address: string;
  /** Business location from the address lookup; null when it couldn't be found. */
  lat: number | null;
  lng: number | null;
  status: ProjectStatus;
  lastRun: string | null;
  keywordCount: number;
  avgRank: number | null;
  avgRankTrend: number | null;
  visibility: number | null;
  visibilityTrend: number | null;
}

export interface RankHistoryPoint {
  date: string;
  avgRank: number;
  visibility: number;
}

export interface Keyword {
  id: string;
  text: string;
  avgRank: number | null;
  visibility: number | null;
}

export interface ProjectKeyword extends Keyword {
  /** When its latest finished run started; null if it has never been scanned. */
  lastScannedAt: string | null;
  /** Change since the scan before the latest; null without two scans. */
  avgRankTrend: number | null;
  visibilityTrend: number | null;
}

/** Running: pins are being checked in the background. Stopped: ended early (see stopReason). */
export type RunStatus = 'Running' | 'Completed' | 'Stopped';

export interface KeywordRunSummary {
  id: string;
  date: string;
  status: RunStatus;
}

export interface PinRankPoint {
  pinId: string;
  /** null = checked, but the business wasn't in the top 20 (shown as "20+"). */
  rank: number | null;
  checkedAt: string;
}

export interface KeywordRunDetail extends KeywordRunSummary {
  stopReason: string | null;
  pinsTotal: number;
  pinsChecked: number;
  avgRank: number | null;
  avgRankTrend: number | null;
  visibility: number | null;
  visibilityTrend: number | null;
  /** Only pins that were checked in this run appear here. */
  pinResults: PinRankPoint[];
}

/** A run of every keyword of a project, one after another (the latest since the API started). */
export interface AllKeywordsRun {
  status: RunStatus;
  stopReason: string | null;
  keywordsTotal: number;
  /** Keywords whose run completed. */
  keywordsDone: number;
  /** The keyword being checked now, if any. */
  current: {
    keywordId: string;
    keywordText: string;
    runId: string;
    pinsChecked: number;
    pinsTotal: number;
  } | null;
}

/** The keyword run in progress (at most one at a time), for the sidebar. */
export interface ActiveRun {
  runId: string;
  projectId: string;
  projectName: string;
  keywordId: string;
  keywordText: string;
  pinsChecked: number;
  pinsTotal: number;
}

export interface Pin {
  id: string;
  lat: number;
  lng: number;
  enabled: boolean;
  lastCheckedAt: string | null;
}

export interface KeywordDetail extends Keyword {
  pinsTotal: number;
  runs: KeywordRunSummary[];
}

export interface KeywordRunResult {
  keyword: Keyword;
  run: KeywordRunDetail;
}

export interface ProjectDetail extends Project {
  pinsTracked: number;
  pinsTotal: number;
  rankHistory: RankHistoryPoint[];
  keywords: ProjectKeyword[];
}

export interface NewProjectInput {
  name: string;
  businessLabel: string;
  placeId: string;
  address?: string;
}

export interface ProjectUpdateInput {
  name?: string;
  businessLabel?: string;
  placeId?: string;
  address?: string;
  status?: ProjectStatus;
}

export interface ProjectCompetitor {
  placeId: string;
  name: string;
  isYou: boolean;
  /** Mean over the scans (one per keyword); a pin where the business isn't in the top 20 counts as 21. */
  avgRank: number;
  /** Mean over the scans of the % of pins in the top 3. */
  visibility: number;
  /** % of all pin checks where the business is in the top 20. */
  top20Share: number;
  /**
   * Change in average rank since about a week earlier, over the pin checks made both times
   * (positive spotsGained: moved up); null when not seen at any of them.
   */
  movement: { before: number; now: number; spotsGained: number } | null;
  rating: number | null;
  reviewCount: number | null;
  /** When reviewCount was seen. */
  reviewsSeenAt: string;
  /** Reviews gained (negative: lost) since reviewsSince; null without an earlier observation. */
  reviewChange: number | null;
  reviewsSince: string | null;
}

export interface ProjectCompetitors {
  /** The scans compared: each scanned keyword's latest, or the one run viewed on a keyword's map. */
  scans: { date: string; pinsChecked: number }[];
  /** What movement is measured on; daysApart is null when nothing can be compared yet. */
  comparison: { pinChecksCompared: number; keywordsCompared: number; daysApart: number | null };
  competitors: ProjectCompetitor[];
}

/** A competitor's position at each pin checked in a run, to show on the keyword's map. */
export interface CompetitorRanks {
  placeId: string;
  name: string;
  avgRank: number | null;
  visibility: number | null;
  pinResults: PinRankPoint[];
}

export interface PinCompetitor {
  position: number;
  /** Position at this pin in the previous scan; null if it wasn't there or there's no previous scan. */
  previousPosition: number | null;
  /** True when there is a previous scan and this business wasn't in it. */
  isNew: boolean;
  placeId: string;
  name: string;
  rating: number | null;
  reviewCount: number | null;
  /** Reviews gained (negative: lost) since reviewsSince; null without an earlier observation. */
  reviewChange: number | null;
  /** When the earlier count was seen: the observation closest to a week before this scan. */
  reviewsSince: string | null;
  isYou: boolean;
}

export interface PinInsights {
  /** This pin's rank in every run that checked it, oldest first. */
  history: { runId: string; date: string; rank: number | null }[];
  scan: { runId: string; checkedAt: string; rank: number | null } | null;
  previousScan: { runId: string; date: string; rank: number | null } | null;
  competitors: PinCompetitor[];
}

export interface PinBatchResult {
  pins: Pin[];
  /** Maps the temporary ids of newly added pins to their saved ids. */
  idMap: Record<string, string>;
}
