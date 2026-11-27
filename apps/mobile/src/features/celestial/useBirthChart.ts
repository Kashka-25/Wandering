import { computeChart, type Chart } from '@wandering/celestial';
import type { BirthChart } from '@wandering/local-data';
import { useMemo } from 'react';
import { useLocalQuery } from '@/data/useLocalQuery';

export type BirthChartState =
  | { status: 'loading' }
  | { status: 'unavailable'; message: string }
  /** No birth details saved yet. */
  | { status: 'none' }
  /** Birth details without a time: nothing can be read from the lines. */
  | { status: 'no-time'; birth: BirthChart }
  | { status: 'ready'; birth: BirthChart; chart: Chart };

/** The person's saved birth details and, when there is a time, their chart (all 40 lines). */
export function useBirthChart(): BirthChartState {
  const q = useLocalQuery((d) => d.birthCharts.mine(), []);
  return useMemo<BirthChartState>(() => {
    if (q.status === 'loading') return { status: 'loading' };
    if (q.status === 'unavailable') return { status: 'unavailable', message: q.message };
    const birth = q.data;
    if (!birth) return { status: 'none' };
    if (!birth.utcInstant) return { status: 'no-time', birth };
    return { status: 'ready', birth, chart: computeChart(new Date(birth.utcInstant)) };
  }, [q]);
}
