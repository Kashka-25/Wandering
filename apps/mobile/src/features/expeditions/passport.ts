import type { Expedition } from '@wandering/local-data';
import type { StampKind } from './Stamp';

export interface PassportStamp {
  key: string;
  expeditionId: string;
  title: string;
  kind: StampKind;
  day: string;
}

/**
 * Every stamp earned (ADR 0021), newest first: one when an expedition was charted, one when it
 * was completed. Stamps stay earned even if a plan changes later.
 */
export function passportStamps(expeditions: readonly Expedition[]): PassportStamp[] {
  const out: PassportStamp[] = [];
  for (const x of expeditions) {
    if (x.chartedOn)
      out.push({
        key: `${x.id}-charted`,
        expeditionId: x.id,
        title: x.title,
        kind: 'charted',
        day: x.chartedOn,
      });
    if (x.completedOn)
      out.push({
        key: `${x.id}-completed`,
        expeditionId: x.id,
        title: x.title,
        kind: 'completed',
        day: x.completedOn,
      });
  }
  // Newest first; on the same day, a completion sits above the charting it followed.
  return out.sort((a, b) =>
    a.day === b.day ? (a.kind === 'completed' ? -1 : 1) : b.day.localeCompare(a.day),
  );
}

/** A slight, steady tilt per stamp, so a page of them looks pressed by hand. */
export const stampTilt = (i: number) => [-8, 5, -3, 9, -11, 2][i % 6] ?? 0;
