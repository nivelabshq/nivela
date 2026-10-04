import { useCallback, useEffect, useState } from 'react';
import { ApiRequestError } from './api';
import { forgetIdentity } from './identity';
import { navigate, paths } from './router';

type Load<T> = { data: T | null; error: string | null; loading: boolean; reload: () => void };

/**
 * Loads data from the API when `deps` change.
 * If the server no longer knows the device token (401), it forgets the identity and goes back home.
 */
export function useLoad<T>(load: () => Promise<T>, deps: unknown[]): Load<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let current = true;
    setLoading(true);
    setError(null);
    load()
      .then((d) => current && setData(d))
      .catch((e: unknown) => {
        if (!current) return;
        if (e instanceof ApiRequestError && e.status === 401) {
          forgetIdentity();
          navigate(paths.home, { replace: true });
          return;
        }
        setError(e instanceof Error ? e.message : 'No pudimos cargar esta pantalla.');
      })
      .finally(() => current && setLoading(false));
    return () => {
      current = false;
    };
  }, [...deps, version]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);
  return { data, error, loading, reload };
}
