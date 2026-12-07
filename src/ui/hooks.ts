import { useEffect, useState } from 'react';

/** Async loading with a {data, error, loading} state and a manual reload(). */
export function useLoader<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [state, setState] = useState<{ data?: T; error?: string; loading: boolean }>({ loading: true });
  const [n, setN] = useState(0);

  useEffect(() => {
    let stale = false;
    setState((s) => ({ ...s, loading: true }));
    fn().then(
      (data) => !stale && setState({ data, loading: false }),
      (e) => !stale && setState({ error: String(e?.message ?? e), loading: false }),
    );
    return () => { stale = true; };
  }, [...deps, n]);

  return { ...state, reload: () => setN((x) => x + 1) };
}
