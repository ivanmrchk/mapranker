import { useEffect, useRef, useState } from 'react';
import { api } from './api';
import { usePolling } from './usePolling';
import type { AllKeywordsRun } from '../types/project';

/**
 * A project's run of all keywords: reads it, follows it while it's going, starts and stops
 * it. Calls onStatsChanged when a keyword's run ends (or the next begins), so the page can
 * refresh the keywords' stats.
 */
export function useAllKeywordsRun({
  projectId,
  onStatsChanged,
  onError,
}: {
  projectId: string;
  onStatsChanged: () => void;
  onError: (message: string) => void;
}) {
  const path = `/api/projects/${projectId}/run-all-keywords`;
  const [allKeywordsRun, setAllKeywordsRun] = useState<AllKeywordsRun | null>(null);
  const [isStarting, setIsStarting] = useState(false);
  const [isStopping, setIsStopping] = useState(false);
  const onErrorRef = useRef(onError);
  useEffect(() => {
    onErrorRef.current = onError;
  });

  // One may already be going (started before the page opened).
  useEffect(() => {
    let cancelled = false;
    api<AllKeywordsRun | null>(path)
      .then((data) => {
        if (!cancelled) setAllKeywordsRun(data);
      })
      .catch((err: Error) => {
        if (!cancelled) onErrorRef.current(`Couldn't read the run of all keywords: ${err.message}`);
      });
    return () => {
      cancelled = true;
    };
  }, [path]);

  const isRunning = allKeywordsRun?.status === 'Running';
  usePolling<AllKeywordsRun | null>({
    path: isRunning ? path : null,
    isFinished: (update) => update?.status !== 'Running',
    onUpdate: (update) => {
      if (runningKeywordChanged(allKeywordsRun, update)) onStatsChanged();
      if (update?.status !== 'Running') setIsStopping(false);
      setAllKeywordsRun(update);
    },
    onError: (err) => onError(`Couldn't refresh the run of all keywords: ${err.message}`),
  });

  async function start() {
    if (isStarting || isRunning) return;
    setIsStarting(true);
    try {
      setAllKeywordsRun(await api<AllKeywordsRun>(path, { method: 'POST' }));
    } catch (err) {
      onError(`Couldn't start the run of all keywords: ${(err as Error).message}`);
    } finally {
      setIsStarting(false);
    }
  }

  async function stop() {
    if (isStopping || !isRunning) return;
    setIsStopping(true);
    try {
      // The current keyword ends after the pin it's checking; polling picks up the final state.
      await api(`${path}/stop`, { method: 'POST' });
    } catch (err) {
      setIsStopping(false);
      onError(`Couldn't stop the run of all keywords: ${(err as Error).message}`);
    }
  }

  return { allKeywordsRun, isStarting, isStopping, start, stop };
}

/** A keyword's run ended or began, or the whole run ended. */
function runningKeywordChanged(before: AllKeywordsRun | null, after: AllKeywordsRun | null) {
  return before?.current?.runId !== after?.current?.runId || before?.status !== after?.status;
}
