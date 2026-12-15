import { useEffect, useState } from 'react';
import { api } from './api';

/**
 * Reads `path` (nothing while it's null) and again whenever reloadKey changes. A reload keeps
 * showing the current data until the new data arrives; after a change of path, data is null
 * until that path loads, so nothing from the previous path is shown as if it were current.
 */
export function useApiData<T>(path: string | null, reloadKey: string | number = 0) {
  const [loaded, setLoaded] = useState<{ path: string; data: T } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!path) return;
    let cancelled = false;
    setError(null);
    api<T>(path)
      .then((data) => {
        if (!cancelled) setLoaded({ path, data });
      })
      .catch((err: Error) => {
        if (!cancelled) setError(err.message);
      });
    return () => {
      cancelled = true;
    };
  }, [path, reloadKey]);

  return { data: loaded && loaded.path === path ? loaded.data : null, error: path ? error : null };
}
