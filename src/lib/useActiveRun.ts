import { useEffect, useState } from 'react';
import { api } from './api';
import type { ActiveRun } from '../types/project';

// Often enough to follow a run's progress, and to notice one started on another page.
const POLL_INTERVAL_MS = 3000;

/**
 * The keyword run in progress anywhere in the app, re-read every few seconds. A failed read
 * (e.g. the API is down) is reported and retried.
 */
export function useActiveRun() {
  const [activeRun, setActiveRun] = useState<ActiveRun | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;

    async function poll() {
      try {
        const run = await api<ActiveRun | null>('/api/active-run');
        if (cancelled) return;
        setActiveRun(run);
        setError(null);
      } catch (err) {
        if (cancelled) return;
        setError((err as Error).message);
      }
      timer = setTimeout(poll, POLL_INTERVAL_MS);
    }

    poll();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, []);

  return { activeRun, error };
}
