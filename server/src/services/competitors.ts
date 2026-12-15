import { prisma } from '../prisma.js';
import { mean, round1 } from '../lib/numbers.js';
import { findRankMovement, padWithNotFound, type RankMovement } from './rankMovement.js';
import { findReviewBaselines } from './reviewBaselines.js';
import { RunError, latestScanArgs, runMetrics } from './runs.js';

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
  /** Change in average rank since about a week earlier; null when not seen on the pins scanned both times. */
  movement: RankMovement | null;
  rating: number | null;
  reviewCount: number | null;
  /** When reviewCount was seen. */
  reviewsSeenAt: string;
  /** Reviews gained (negative: lost) since reviewsSince; null without an earlier observation. */
  reviewChange: number | null;
  reviewsSince: string | null;
}

interface Scan {
  id: string;
  date: Date;
  results: { checkedAt: Date; entries: Entry[] }[];
}

interface Entry {
  placeId: string;
  name: string;
  position: number;
  rating: number | null;
  reviewCount: number | null;
}

/** One business's appearances in the scans. */
interface Sightings {
  /** Positions found, per scan (same order as the scans); pins without it are absent. */
  positionsByScan: number[][];
  latest: Entry;
  latestAt: Date;
}

const scanResultsArgs = { select: { checkedAt: true, entries: true } } as const;

/**
 * Every business in the latest scan of each keyword, with the same metrics as the project's
 * own stats, so the tracked business's row equals the project's average rank and visibility.
 */
export async function getProjectCompetitors(projectId: string) {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    include: {
      keywords: { include: { runs: { ...latestScanArgs, include: { results: scanResultsArgs } } } },
    },
  });
  if (!project) throw new RunError('Project not found', 404);

  const scans = project.keywords.flatMap((k) => k.runs);
  return compareCompetitors({ projectId, trackedPlaceId: project.placeId, scans });
}

/**
 * Every business in one scan of a keyword (the run shown on the keyword's map), with the same
 * metrics as that run's stats.
 */
export async function getRunCompetitors({
  projectId,
  keywordId,
  runId,
}: {
  projectId: string;
  keywordId: string;
  runId: string;
}) {
  const run = await prisma.keywordRun.findFirst({
    where: { id: runId, keywordId, keyword: { projectId } },
    include: { results: scanResultsArgs, keyword: { select: { project: { select: { placeId: true } } } } },
  });
  if (!run) throw new RunError('Run not found', 404);

  return compareCompetitors({ projectId, trackedPlaceId: run.keyword.project.placeId, scans: [run] });
}

async function compareCompetitors({
  projectId,
  trackedPlaceId,
  scans,
}: {
  projectId: string;
  trackedPlaceId: string;
  scans: readonly Scan[];
}) {
  const sightingsByPlace = collectSightings(scans);
  const [baselines, { movementByPlace, ...comparison }] = await Promise.all([
    findReviewBaselines(
      projectId,
      [...sightingsByPlace].map(([placeId, s]) => ({ placeId, scannedAt: s.latestAt })),
    ),
    findRankMovement(scans.map((s) => s.id)),
  ]);

  const competitors: ProjectCompetitor[] = [...sightingsByPlace].map(([placeId, sightings]) => {
    const { latest, latestAt } = sightings;
    const baseline = baselines.get(placeId);
    return {
      placeId,
      name: latest.name,
      isYou: placeId === trackedPlaceId,
      ...rankMetrics(scans, sightings),
      movement: movementByPlace.get(placeId) ?? null,
      rating: latest.rating,
      reviewCount: latest.reviewCount,
      reviewsSeenAt: latestAt.toISOString(),
      reviewChange:
        baseline && latest.reviewCount !== null ? latest.reviewCount - baseline.reviewCount : null,
      reviewsSince: baseline ? baseline.seenAt.toISOString() : null,
    };
  });

  return {
    scans: scans.map((s) => ({ date: s.date.toISOString(), pinsChecked: s.results.length })),
    comparison,
    competitors,
  };
}

/**
 * One business's position at each pin checked in a run, to draw it on the keyword's map in
 * place of the tracked business. Its metrics use the same rules as the run's own stats.
 */
export async function getCompetitorRanks({
  projectId,
  keywordId,
  runId,
  placeId,
}: {
  projectId: string;
  keywordId: string;
  runId: string;
  placeId: string;
}) {
  const run = await prisma.keywordRun.findFirst({
    where: { id: runId, keywordId, keyword: { projectId } },
    include: {
      results: {
        select: { pinId: true, checkedAt: true, entries: { where: { placeId }, select: { position: true } } },
      },
    },
  });
  if (!run) throw new RunError('Run not found', 404);
  // Named from its latest sighting in the project, so it still has a name in a run it's absent from.
  const latestSighting = await prisma.pinResultEntry.findFirst({
    where: { placeId, result: { run: { keyword: { projectId } } } },
    orderBy: { result: { checkedAt: 'desc' } },
    select: { name: true },
  });
  if (!latestSighting) throw new RunError('That business was never seen in this project', 404);

  const pinResults = run.results.map((r) => ({
    pinId: r.pinId,
    rank: r.entries[0]?.position ?? null,
    checkedAt: r.checkedAt.toISOString(),
  }));
  const { avgRank, visibility } = runMetrics(pinResults);
  return { placeId, name: latestSighting.name, avgRank, visibility, pinResults };
}

function collectSightings(scans: readonly Scan[]): Map<string, Sightings> {
  const byPlace = new Map<string, Sightings>();
  scans.forEach((scan, scanIndex) => {
    for (const { checkedAt, entries } of scan.results) {
      for (const entry of entries) {
        const sightings = byPlace.get(entry.placeId) ?? {
          positionsByScan: scans.map(() => []),
          latest: entry,
          latestAt: checkedAt,
        };
        byPlace.set(entry.placeId, sightings);
        sightings.positionsByScan[scanIndex].push(entry.position);
        if (checkedAt > sightings.latestAt) {
          sightings.latest = entry;
          sightings.latestAt = checkedAt;
        }
      }
    }
  });
  return byPlace;
}

function rankMetrics(scans: readonly Scan[], { positionsByScan }: Sightings) {
  const perScan = scans.map((scan, i) =>
    runMetrics(padWithNotFound(positionsByScan[i], scan.results.length)),
  );
  const pinChecks = scans.reduce((total, scan) => total + scan.results.length, 0);
  return {
    // A business is only listed if it was found at some pin, so every scan here has checked
    // pins (latestScanArgs, or the one run that found it) and these are never null.
    avgRank: round1(mean(perScan.map((m) => m.avgRank!))!),
    visibility: round1(mean(perScan.map((m) => m.visibility!))!),
    top20Share: round1((positionsByScan.flat().length / pinChecks) * 100),
  };
}
