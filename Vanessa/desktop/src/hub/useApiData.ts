import { useCallback, useEffect, useRef, useState } from 'react';
import type { Api } from '../api';
/** Sequential requests; polling pauses when hidden and aborts on unmount. */
export function useApiData<T>(
  api: Api | null,
  path: string,
  { interval = 0, enabled = true }: { interval?: number; enabled?: boolean } = {},
) {
  const [value, setValue] = useState<T | null>(null),
    [error, setError] = useState(''),
    [loading, setLoading] = useState(false),
    [revision, setRevision] = useState(0);
  const generation = useRef(0);
  const refresh = useCallback(() => setRevision((n) => n + 1), []);
  useEffect(() => {
    if (!api || !enabled) return;
    const epoch = ++generation.current;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let controller: AbortController | null = null;
    async function load() {
      clearTimeout(timer);
      if (stopped || document.visibilityState === 'hidden') return;
      controller?.abort();
      controller = new AbortController();
      const own = controller;
      setLoading(true);
      try {
        const data = await api!.get<T>(
          path,
          AbortSignal.any([own.signal, AbortSignal.timeout(15000)]),
        );
        if (!stopped && !own.signal.aborted && epoch === generation.current) {
          setValue(data);
          setError('');
        }
      } catch (cause) {
        if (!own.signal.aborted && !stopped)
          setError(cause instanceof Error ? cause.message : 'Local service unavailable.');
      } finally {
        if (!stopped && !own.signal.aborted) {
          setLoading(false);
          if (interval > 0) timer = setTimeout(() => void load(), interval);
        }
      }
    }
    const visible = () => {
      clearTimeout(timer);
      if (document.visibilityState === 'hidden') controller?.abort();
      else void load();
    };
    document.addEventListener('visibilitychange', visible);
    void load();
    return () => {
      stopped = true;
      generation.current++;
      clearTimeout(timer);
      controller?.abort();
      document.removeEventListener('visibilitychange', visible);
    };
  }, [api, path, interval, enabled, revision]);
  return { value, error, loading, refresh, setValue };
}
