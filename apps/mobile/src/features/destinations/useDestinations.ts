import type { Destination } from '@wandering/local-data';
import { useEffect, useState } from 'react';
import { useData } from '@/data/DataProvider';
import { t } from '@/i18n';

export type DestinationsState =
  | { status: 'loading' }
  | { status: 'unavailable'; message: string }
  | { status: 'ready'; destinations: Destination[] };

/** The signed-in user's places from the on-device database. Re-reads after local writes and syncs. */
export function useDestinations(): DestinationsState {
  const { state, dataVersion } = useData();
  const [result, setResult] = useState<DestinationsState>({ status: 'loading' });
  const repo = state.status === 'ready' ? state.destinations : null;
  const problem = state.status === 'unavailable' || state.status === 'error' ? state.message : null;

  useEffect(() => {
    if (!repo) {
      if (problem) setResult({ status: 'unavailable', message: problem });
      return;
    }
    let cancelled = false;
    repo
      .list()
      .then((destinations) => {
        if (!cancelled) setResult({ status: 'ready', destinations });
      })
      .catch(() => {
        if (!cancelled)
          setResult({
            status: 'unavailable',
            message: t('Your places could not be read on this device.'),
          });
      });
    return () => {
      cancelled = true;
    };
  }, [repo, dataVersion, problem]);

  return result;
}

/** One place, kept current the same way. */
export function useDestination(id: string): Destination | null | undefined {
  const { state, dataVersion } = useData();
  const [d, setD] = useState<Destination | null | undefined>(undefined);
  const repo = state.status === 'ready' ? state.destinations : null;
  useEffect(() => {
    if (!repo) return;
    let cancelled = false;
    void repo.get(id).then((x) => {
      if (!cancelled) setD(x);
    });
    return () => {
      cancelled = true;
    };
  }, [repo, id, dataVersion]);
  return d;
}
