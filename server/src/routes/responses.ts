// The API's response shapes (mirrored by src/types/project.ts in the frontend).
import type { Response } from 'express';
import type {
  Keyword as PrismaKeyword,
  KeywordRun as PrismaKeywordRun,
  Pin,
  PinRankResult,
  Project as PrismaProject,
  RankSnapshot,
} from '@prisma/client';
import { prisma } from '../prisma.js';
import { round1 } from '../lib/numbers.js';
import { RunError } from '../services/runs.js';
import type { AllKeywordsRun } from '../services/runManager.js';

export function serializeProject(p: PrismaProject, keywordCount: number) {
  return {
    id: p.id,
    name: p.name,
    businessLabel: p.businessLabel,
    placeId: p.placeId,
    address: p.address,
    lat: p.lat,
    lng: p.lng,
    status: p.status,
    lastRun: p.lastRun ? p.lastRun.toISOString().slice(0, 10) : null,
    keywordCount,
    avgRank: p.avgRank,
    avgRankTrend: p.avgRankTrend,
    visibility: p.visibility,
    visibilityTrend: p.visibilityTrend,
  };
}

export function serializeProjectDetail(
  p: PrismaProject & {
    pins: Pin[];
    rankSnapshots: RankSnapshot[];
    keywords: (PrismaKeyword & { runs: ScanStats[] })[];
  },
) {
  const enabledPins = p.pins.filter((pin) => pin.enabled);
  return {
    ...serializeProject(p, p.keywords.length),
    pinsTracked: enabledPins.filter((pin) => pin.lastCheckedAt !== null).length,
    pinsTotal: enabledPins.length,
    rankHistory: p.rankSnapshots.map((s) => ({
      date: s.date.toISOString().slice(0, 10),
      avgRank: s.avgRank,
      visibility: s.visibility,
    })),
    keywords: p.keywords.map((k) => {
      const [latestScan, previousScan] = k.runs;
      return {
        ...serializeKeyword(k),
        lastScannedAt: latestScan?.date.toISOString() ?? null,
        ...scanTrends(latestScan, previousScan),
      };
    }),
  };
}

type ScanStats = { date: Date; avgRank: number | null; visibility: number | null };

/** Change from one scan to a later one; null when either is missing or has no numbers. */
function scanTrends(later: ScanStats | undefined, earlier: ScanStats | undefined) {
  return {
    avgRankTrend: change(later?.avgRank, earlier?.avgRank),
    visibilityTrend: change(later?.visibility, earlier?.visibility),
  };
}

function change(now: number | null | undefined, before: number | null | undefined) {
  return now != null && before != null ? round1(now - before) : null;
}

export function serializeKeyword(k: PrismaKeyword) {
  return {
    id: k.id,
    text: k.text,
    avgRank: k.avgRank,
    visibility: k.visibility,
  };
}

export function serializeRunSummary(run: PrismaKeywordRun) {
  return { id: run.id, date: run.date.toISOString(), status: run.status };
}

export async function serializeKeywordRun(run: PrismaKeywordRun & { results: PinRankResult[] }) {
  return {
    ...serializeRunSummary(run),
    stopReason: run.stopReason,
    pinsTotal: run.pinsTotal,
    pinsChecked: run.pinsChecked,
    avgRank: run.avgRank,
    visibility: run.visibility,
    ...(await computeRunTrends(run)),
    pinResults: run.results.map((r) => ({
      pinId: r.pinId,
      rank: r.rank,
      checkedAt: r.checkedAt.toISOString(),
    })),
  };
}

/** Response for anything that changes a keyword's runs: the keyword plus the affected run. */
export async function keywordRunResponse(keywordId: string, runId: string) {
  const [keyword, run] = await Promise.all([
    prisma.keyword.findUniqueOrThrow({ where: { id: keywordId } }),
    prisma.keywordRun.findUniqueOrThrow({ where: { id: runId }, include: { results: true } }),
  ]);
  return { keyword: serializeKeyword(keyword), run: await serializeKeywordRun(run) };
}

/** An all-keywords run, with the current keyword's pin progress read from its saved run. */
export async function serializeAllKeywordsRun(allKeywordsRun: AllKeywordsRun) {
  const { current } = allKeywordsRun;
  const currentRun = current
    ? await prisma.keywordRun.findUnique({ where: { id: current.runId } })
    : null;
  return {
    status: allKeywordsRun.status,
    stopReason: allKeywordsRun.stopReason,
    keywordsTotal: allKeywordsRun.keywordsTotal,
    keywordsDone: allKeywordsRun.keywordsDone,
    current:
      current && currentRun
        ? { ...current, pinsChecked: currentRun.pinsChecked, pinsTotal: currentRun.pinsTotal }
        : null,
  };
}

export function serializePin(p: Pin) {
  return {
    id: p.id,
    lat: p.lat,
    lng: p.lng,
    enabled: p.enabled,
    lastCheckedAt: p.lastCheckedAt ? p.lastCheckedAt.toISOString() : null,
  };
}

/** Sends a RunError as its HTTP status; returns false for any other error. */
export function serializeActiveRun(
  run: PrismaKeywordRun & { keyword: { text: string; project: { id: string; name: string } } },
) {
  return {
    runId: run.id,
    projectId: run.keyword.project.id,
    projectName: run.keyword.project.name,
    keywordId: run.keywordId,
    keywordText: run.keyword.text,
    pinsChecked: run.pinsChecked,
    pinsTotal: run.pinsTotal,
  };
}

export function sendRunError(res: Response, err: unknown) {
  if (err instanceof RunError) {
    res.status(err.status).json({ error: err.message });
    return true;
  }
  return false;
}

/** Change since the keyword's previous run that has numbers. */
async function computeRunTrends(run: PrismaKeywordRun) {
  const previous = await prisma.keywordRun.findFirst({
    where: { keywordId: run.keywordId, date: { lt: run.date }, pinsChecked: { gt: 0 } },
    orderBy: { date: 'desc' },
  });
  return scanTrends(run, previous ?? undefined);
}
