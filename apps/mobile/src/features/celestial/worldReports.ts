import {
  findCrossings,
  locationReport,
  type Chart,
  type LocationReport,
} from '@wandering/celestial';
import { WORLD_PLACES } from './worldPlaces';

type Reported = { name: string; report: LocationReport };

let cached: { key: string; result: Promise<Reported[]> } | null = null;

/** Lets the screen draw between chunks of work. */
const breathe = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/**
 * Your lines near each of the world places (Ask your map, 30 Nov 2026). Worked out on this device in
 * small chunks so the screen stays responsive, once per chart, then kept for the session.
 */
export function worldReportsFor(chart: Chart, key: string): Promise<Reported[]> {
  if (cached?.key === key) return cached.result;
  const result = (async () => {
    const crossings = findCrossings(chart);
    const out: Reported[] = [];
    for (let i = 0; i < WORLD_PLACES.length; i += 10) {
      for (const p of WORLD_PLACES.slice(i, i + 10)) {
        out.push({ name: p.name, report: locationReport(chart, p, crossings) });
      }
      await breathe();
    }
    return out;
  })();
  cached = { key, result };
  return result;
}
