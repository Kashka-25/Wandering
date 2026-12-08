import { useEffect, useState } from 'react';
import { useData, type DataState } from './DataProvider';
import { t } from '@/i18n';

type Ready = Extract<DataState, { status: 'ready' }>;

export type QueryState<T> =
  { status: 'loading' } | { status: 'unavailable'; message: string } | { status: 'ready'; data: T };

/**
 * Runs a read against the on-device database and re-runs it after local writes and syncs.
 * `deps` lists the inputs the query depends on (like useEffect).
 */
export function useLocalQuery<T>(
  query: (data: Ready) => Promise<T>,
  deps: readonly unknown[],
): QueryState<T> {
  const { state, dataVersion } = useData();
  const [result, setResult] = useState<QueryState<T>>({ status: 'loading' });
  const ready = state.status === 'ready' ? state : null;
  const problem = state.status === 'unavailable' || state.status === 'error' ? state.message : null;

  useEffect(() => {
    if (!ready) {
      if (problem) setResult({ status: 'unavailable', message: problem });
      return;
    }
    let cancelled = false;
    query(ready)
      .then((data) => {
        if (!cancelled) setResult({ status: 'ready', data });
      })
      .catch(() => {
        if (!cancelled)
          setResult({
            status: 'unavailable',
            message: t('Your data could not be read on this device.'),
          });
      });
    return () => {
      cancelled = true;
    };
    // The query is re-created every render; its real inputs are passed in `deps`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, dataVersion, problem, ...deps]);

  return result;
}
