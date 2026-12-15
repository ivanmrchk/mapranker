import type { Pin } from '@prisma/client';
import { prisma } from '../prisma.js';
import {
  RankEngineBlockedError,
  type RankCheckInput,
  type RankCheckResult,
  type RankEngine,
  type RankSession,
} from '../rank/engine.js';
import {
  RunError,
  checkablePinsWhere,
  finishRun,
  latestRunOrNew,
  loadKeyword,
  recomputeRun,
  refreshStatsAfterCheck,
  savePinResult,
} from './runs.js';

type Keyword = Awaited<ReturnType<typeof loadKeyword>>;

/** A run of every keyword of a project, one after another. Kept in memory only. */
export interface AllKeywordsRun {
  readonly projectId: string;
  readonly keywordsTotal: number;
  status: 'Running' | 'Completed' | 'Stopped';
  stopReason: string | null;
  /** Keywords whose run completed. */
  keywordsDone: number;
  /** The keyword being checked now, if any. */
  current: { keywordId: string; keywordText: string; runId: string } | null;
}

const STOPPED_BY_USER = 'Stopped by you.';
const STOPPED_BY_CAPTCHA =
  'Google asked for a CAPTCHA, so the run stopped. The unchecked pins can be run again later.';

/**
 * Sends rank checks to the engine, one job at a time: a run of one keyword, a run of all a
 * project's keywords, or a single-pin check. Runs work in the background, saving progress
 * pin by pin. Only one job runs at once because they all search from the same IP address,
 * and parallel searches invite CAPTCHAs.
 */
export class RunManager {
  private busyWith: 'run' | 'pin' | null = null;
  private activeRun: { id: string; stopRequested: boolean } | null = null;
  /** The latest all-keywords run since the server started, finished or not. */
  private allKeywordsRun: AllKeywordsRun | null = null;

  constructor(private readonly engine: RankEngine) {}

  /** Creates a run and starts checking its pins in the background; returns the run id at once. */
  async startRun(projectId: string, keywordId: string): Promise<string> {
    this.claimEngine('run');
    try {
      const { runId, keyword, pins } = await this.createRun(projectId, keywordId);
      void this.runOneKeyword(runId, keyword, pins).finally(() => this.releaseEngine());
      return runId;
    } catch (err) {
      this.releaseEngine();
      throw err;
    }
  }

  /**
   * Runs every keyword of the project one after another in the background, in the order
   * they were added. Stops at the first run that doesn't complete (stopped by the user,
   * a CAPTCHA, a failure): the next keywords would most likely end the same way.
   */
  async startAllKeywords(projectId: string): Promise<AllKeywordsRun> {
    this.claimEngine('run');
    try {
      const keywords = await prisma.keyword.findMany({
        where: { projectId },
        orderBy: { createdAt: 'asc' },
        select: { id: true },
      });
      if (keywords.length === 0) throw new RunError('This project has no keywords to run.', 400);
      await this.requireCheckablePins(projectId);

      const allKeywordsRun: AllKeywordsRun = {
        projectId,
        keywordsTotal: keywords.length,
        status: 'Running',
        stopReason: null,
        keywordsDone: 0,
        current: null,
      };
      this.allKeywordsRun = allKeywordsRun;
      void this.runKeywordsInTurn(
        allKeywordsRun,
        keywords.map((k) => k.id),
      ).finally(() => this.releaseEngine());
      return allKeywordsRun;
    } catch (err) {
      this.releaseEngine();
      throw err;
    }
  }

  /** The project's latest all-keywords run since the server started, or null. */
  allKeywordsRunFor(projectId: string): AllKeywordsRun | null {
    return this.allKeywordsRun?.projectId === projectId ? this.allKeywordsRun : null;
  }

  /** Asks the active run to stop after the pin it's checking now. */
  requestStop(runId: string) {
    if (this.activeRun?.id !== runId) throw new RunError('That run is not running.', 409);
    this.activeRun.stopRequested = true;
  }

  /** Stops the project's all-keywords run: the current keyword after its current pin, then no more. */
  requestStopAllKeywords(projectId: string) {
    const current = this.allKeywordsRunFor(projectId)?.current;
    if (!current) throw new RunError('No run of all keywords is going.', 409);
    this.requestStop(current.runId);
  }

  /**
   * Checks one pin now. The result replaces that pin's result in the keyword's latest run
   * (creating a run if the keyword has none), then stats are recalculated.
   */
  async checkPin(projectId: string, keywordId: string, pinId: string): Promise<string> {
    this.claimEngine('pin');
    try {
      const keyword = await loadKeyword(projectId, keywordId);
      const pin = await prisma.pin.findFirst({ where: { id: pinId, projectId, deletedAt: null } });
      if (!pin) throw new RunError('Pin not found', 404);
      if (!pin.enabled) throw new RunError('Pin is disabled', 400);

      const result = await this.checkOnePin(checkInput(keyword, pin));
      const run = await latestRunOrNew(projectId, keywordId);
      await savePinResult({ runId: run.id, pinId, result });
      await refreshStatsAfterCheck({ runId: run.id, keywordId, projectId });
      return run.id;
    } finally {
      this.releaseEngine();
    }
  }

  private async createRun(projectId: string, keywordId: string) {
    const keyword = await loadKeyword(projectId, keywordId);
    const pins = await this.requireCheckablePins(projectId);
    const run = await prisma.keywordRun.create({
      data: { keywordId, date: new Date(), pinsTotal: pins.length, pinsChecked: 0, status: 'Running' },
    });
    this.activeRun = { id: run.id, stopRequested: false };
    return { runId: run.id, keyword, pins };
  }

  /** The pins a run checks: top row first, left to right, so the map fills in like a page. */
  private async requireCheckablePins(projectId: string) {
    const pins = await prisma.pin.findMany({
      where: checkablePinsWhere(projectId),
      orderBy: [{ lat: 'desc' }, { lng: 'asc' }],
    });
    if (pins.length === 0) throw new RunError('This project has no enabled pins to check.', 400);
    return pins;
  }

  /** Never throws: whatever happens, the run ends up Completed or Stopped with a reason. */
  private async runOneKeyword(runId: string, keyword: Keyword, pins: Pin[]) {
    let stopReason: string | null;
    try {
      const session = await this.engine.startSession();
      try {
        stopReason = await this.checkPins({ session, runId, keyword, pins });
      } finally {
        await session.close();
      }
    } catch (err) {
      stopReason = `The run failed: ${(err as Error).message}`;
      console.error(`Run ${runId} failed:`, err);
    }
    await this.endRun(runId, stopReason);
  }

  /**
   * Never throws: the all-keywords run ends up Completed or Stopped with a reason. One
   * session for all keywords, so the engine's pause between searches also falls between
   * one keyword's last pin and the next keyword's first.
   */
  private async runKeywordsInTurn(allKeywordsRun: AllKeywordsRun, keywordIds: string[]) {
    let stopReason: string | null = null;
    try {
      const session = await this.engine.startSession();
      try {
        for (const keywordId of keywordIds) {
          const { runId, keyword, pins } = await this.createRun(allKeywordsRun.projectId, keywordId);
          allKeywordsRun.current = { keywordId, keywordText: keyword.text, runId };
          stopReason = await this.checkPins({ session, runId, keyword, pins });
          await this.endRun(runId, stopReason);
          allKeywordsRun.current = null;
          if (stopReason) break;
          allKeywordsRun.keywordsDone += 1;
        }
      } finally {
        await session.close();
      }
    } catch (err) {
      stopReason = `The run failed: ${(err as Error).message}`;
      console.error(`Run of all keywords for project ${allKeywordsRun.projectId} failed:`, err);
      if (allKeywordsRun.current) await this.endRun(allKeywordsRun.current.runId, stopReason);
      allKeywordsRun.current = null;
    }
    allKeywordsRun.status = stopReason ? 'Stopped' : 'Completed';
    allKeywordsRun.stopReason = stopReason;
  }

  /**
   * Checks the pins one by one, saving each result. Returns why it stopped early, or null
   * when it got through them all. A failed check leaves that pin unchecked and goes on.
   */
  private async checkPins({
    session,
    runId,
    keyword,
    pins,
  }: {
    session: RankSession;
    runId: string;
    keyword: Keyword;
    pins: Pin[];
  }): Promise<string | null> {
    for (const pin of pins) {
      if (this.activeRun?.stopRequested) return STOPPED_BY_USER;
      try {
        const result = await session.check(checkInput(keyword, pin));
        await savePinResult({ runId, pinId: pin.id, result });
        // Keeps the run's numbers current so the page shows them while it's running.
        await recomputeRun(runId);
      } catch (err) {
        if (err instanceof RankEngineBlockedError) return STOPPED_BY_CAPTCHA;
        console.warn(`Check failed for pin ${pin.id} (${keyword.text}):`, (err as Error).message);
      }
    }
    return null;
  }

  /** Marks the run finished and updates all stats; never throws. */
  private async endRun(runId: string, stopReason: string | null) {
    this.activeRun = null;
    try {
      await finishRun({ runId, stopReason });
    } catch (err) {
      console.error(`Couldn't finish run ${runId}:`, err);
    }
  }

  private async checkOnePin(input: RankCheckInput): Promise<RankCheckResult> {
    try {
      const session = await this.engine.startSession();
      try {
        return await session.check(input);
      } finally {
        await session.close();
      }
    } catch (err) {
      if (err instanceof RankEngineBlockedError) {
        throw new RunError('Google asked for a CAPTCHA. Try again later.', 503);
      }
      throw new RunError(`Check failed: ${(err as Error).message}`, 502);
    }
  }

  private claimEngine(job: 'run' | 'pin') {
    if (this.busyWith === 'run') {
      throw new RunError('A run is in progress. Wait for it to finish, or stop it first.', 409);
    }
    if (this.busyWith === 'pin') throw new RunError('Another pin check is in progress.', 409);
    this.busyWith = job;
  }

  private releaseEngine() {
    this.busyWith = null;
  }
}

function checkInput(keyword: Keyword, pin: Pin): RankCheckInput {
  return {
    keyword: keyword.text,
    lat: pin.lat,
    lng: pin.lng,
    placeId: keyword.project.placeId,
    businessName: keyword.project.businessLabel,
  };
}
