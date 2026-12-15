import { useEffect, useRef } from 'react';
import { api } from './api';

const POLL_INTERVAL_MS = 2000;

/**
 * While `path` is set, re-reads it every couple of seconds and reports each update, until
 * `isFinished` says to stop (e.g. a run that is no longer Running). A failed read is
 * reported and retried.
 */
export function usePolling<T>({
  path,
  isFinished,
  onUpdate,
  onError,
}: {
  path: string | null;
  isFinished: (data: T) => boolean;
  onUpdate: (data: T) => void;
  onError: (err: Error) => void;
}) {
  // Latest callbacks without restarting the polling loop when they change identity.
  const callbacks = useRef({ isFinished, onUpdate, onError });
  useEffect(() => {
    callbacks.current = { isFinished, onUpdate, onError };
  });

  useEffect(() => {
    if (!path) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;

    async function poll() {
      try {
        const data = await api<T>(path!);
        if (cancelled) return;
        callbacks.current.onUpdate(data);
        if (callbacks.current.isFinished(data)) return;
      } catch (err) {
        if (cancelled) return;
        callbacks.current.onError(err as Error);
      }
      timer = setTimeout(poll, POLL_INTERVAL_MS);
    }

    timer = setTimeout(poll, POLL_INTERVAL_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [path]);
}
